#!/usr/bin/env node
// DotTrim MCP server — lets AI coding tools (Claude Code, Cursor, ...) call DotTrim (https://www.odwo.kr/dottrim/en/).
// Two tools: dottrim_clean (tidy pixel art, keep the background) and dottrim_sprite (remove the background, restore the dots).
// Images are read from and written to local files; the conversion runs on the DotTrim server.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { resolve, dirname, basename, extname, join } from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const VERSION = '0.1.1';
const BASE = (process.env.DOTTRIM_URL || 'https://www.odwo.kr').replace(/\/+$/, '');
const MAX_BYTES = 40 << 20;

// Any PNG or JPEG → PNG bytes (the server reads PNG only)
async function toPng(path) {
  const buf = await readFile(path), ext = extname(path).toLowerCase();
  if (buf.length > MAX_BYTES) throw new Error(`File is larger than ${MAX_BYTES >> 20} MB.`);
  if (buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return buf;
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    const j = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 1024 });
    const png = new PNG({ width: j.width, height: j.height }); png.data = Buffer.from(j.data);
    return PNG.sync.write(png);
  }
  throw new Error(`Unsupported image format${ext ? ` (${ext})` : ''}. Use PNG or JPEG (convert WebP/GIF to PNG first).`);
}

// Nearest-neighbour upscale, so a 1-dot-=-1-pixel result can be saved bigger for a game
function upscale(pngBytes, k) {
  if (k <= 1) return pngBytes;
  const src = PNG.sync.read(pngBytes), W = src.width * k, H = src.height * k, out = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = ((Math.floor(y / k) * src.width) + Math.floor(x / k)) * 4, t = (y * W + x) * 4;
    out.data[t] = src.data[s]; out.data[t + 1] = src.data[s + 1]; out.data[t + 2] = src.data[s + 2]; out.data[t + 3] = src.data[s + 3];
  }
  return PNG.sync.write(out);
}

// With a size, the server places the sprite on a canvas the shape of the input picture (as the web page does before
// saving): cut it down to the sprite itself
function cropToObject(pngBytes) {
  const im = PNG.sync.read(pngBytes); let x0 = im.width, y0 = im.height, x1 = -1, y1 = -1;
  for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) if (im.data[(y * im.width + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === im.width - 1 && y1 === im.height - 1)) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) im.data.copy(out.data, y * w * 4, ((y0 + y) * im.width + x0) * 4, ((y0 + y) * im.width + x1 + 1) * 4);
  return { png: PNG.sync.write(out), width: w, height: h };
}

async function callDotTrim(query, png) {
  let r;
  try {
    r = await fetch(`${BASE}/dottrim/api/clear?${query}`, {
      method: 'POST', body: png, signal: AbortSignal.timeout(120000),
      headers: { 'content-type': 'image/png', 'x-dottrim-client': `mcp/${VERSION}` }
    });
  } catch (e) { throw new Error(`Could not reach DotTrim (${BASE}): ${e.message}`); }
  let j = {}; try { j = await r.json(); } catch {}
  if (r.status === 429) throw new Error(`Daily limit reached (${j.me && j.me.daily || 50} new images per day per IP address). Running the same image again with other settings is free. Try again tomorrow (Korea time).`);
  if (!r.ok || !j.png) {
    const why = { size: 'the image is too large (max 4096 px on the long side)', image: 'the file is not a readable image', busy: 'the server is busy, try again in a moment', engine: 'the conversion failed for this image', sheet: 'bad sheet settings' }[j.error] || j.error || `HTTP ${r.status}`;
    throw new Error(`DotTrim could not convert the image: ${why}.`);
  }
  return j;
}

async function run(kind, a) {
  const input = resolve(a.input_path);
  try { await stat(input); } catch { throw new Error(`Input file not found: ${input}`); }
  const png = await toPng(input), q = new URLSearchParams();
  if (kind === 'clean') { q.set('mode', 'dot'); if (a.dot_size) q.set('px', String(a.dot_size)); }
  else { if (a.outline === false) q.set('outline', '0'); if (a.size) q.set('size', String(a.size)); }
  if (a.colors) q.set('k', String(a.colors));
  const j = await callDotTrim(q.toString(), png);
  let raw = Buffer.from(j.png, 'base64');
  if (kind === 'sprite' && a.size) { const c = cropToObject(raw); if (c) { raw = c.png; j.width = c.width; j.height = c.height; } }
  const scale = a.scale || 1, outBytes = upscale(raw, scale);
  const output = resolve(a.output_path || join(dirname(input), `${basename(input, extname(input))}_dottrim.png`));
  await writeFile(output, outBytes);
  const lines = [
    `Saved: ${output}`,
    `Result: ${j.width}×${j.height} dots${scale > 1 ? `, saved at ×${scale} (${j.width * scale}×${j.height * scale} px)` : ' (1 dot = 1 px)'}.`,
    kind === 'clean' && j.step > 1 ? `Dot size in the input: about ${Math.round(j.step * 100) / 100} px.` : '',
    j.me && j.me.left != null ? `Daily images left: ${j.me.left}/${j.me.daily}.` : ''
  ].filter(Boolean);
  const content = [{ type: 'text', text: lines.join('\n') }];
  if (raw.length < 900_000) content.push({ type: 'image', data: raw.toString('base64'), mimeType: 'image/png' });
  return { content };
}

const wrap = kind => async a => { try { return await run(kind, a); } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; } };
const common = {
  input_path: z.string().describe('Path to the input image (PNG or JPEG).'),
  output_path: z.string().optional().describe('Where to save the result PNG. Default: <input name>_dottrim.png next to the input.'),
  colors: z.union([z.literal(8), z.literal(16), z.literal(32)]).optional().describe('Limit the palette to this many colors. Default: automatic.'),
  scale: z.number().int().min(1).max(16).optional().describe('Save the result this many times bigger (nearest neighbour). Default 1 = one dot per pixel.')
};

const server = new McpServer({ name: 'dottrim', version: VERSION });
server.registerTool('dottrim_clean', {
  title: 'DotTrim: clean pixel art',
  description: 'Turn an AI-generated, blurry or resized pixel-art image into clean, real pixel art: finds the dot grid and gives every dot one solid color. Keeps the background — use for scenes, backgrounds and tiles. The result is saved as a PNG with one dot = one pixel (use scale to save it bigger).',
  inputSchema: { ...common, dot_size: z.number().min(1).max(64).optional().describe('Size of one dot in the input, in pixels. Default: detected automatically.') }
}, wrap('clean'));
server.registerTool('dottrim_sprite', {
  title: 'DotTrim: cut out a sprite',
  description: 'Remove the background of a character, item or prop and restore clean pixels. The result is a transparent PNG with one dot = one pixel, with a dark outline by default. Use for sprites and game objects on a plain or noisy background.',
  inputSchema: { ...common,
    outline: z.boolean().optional().describe('Add a 1-dot dark outline around the sprite. Default true.'),
    size: z.union([z.literal(16), z.literal(24), z.literal(32), z.literal(48), z.literal(64)]).optional().describe('Shrink the sprite so its longer side is this many dots. Default: keep the detected size.') }
}, wrap('sprite'));

await server.connect(new StdioServerTransport());
