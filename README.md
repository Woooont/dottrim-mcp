# DotTrim MCP

Let your AI coding agent clean up pixel art. **DotTrim** turns AI-generated, blurry or resized pixel art into clean, game-ready pixel art — one solid color per dot — and cuts sprites out of their background.

This MCP server gives Claude Code, Cursor and other MCP clients two tools:

| Tool | What it does | Use it for |
|---|---|---|
| `dottrim_clean` | Finds the dot grid and gives every dot one color. Keeps the background. | Scenes, backgrounds, tiles |
| `dottrim_sprite` | Removes the background and restores clean pixels. Transparent PNG, dark outline by default. | Characters, items, props |

Results are saved as PNG with **one dot = one pixel** (use `scale` to save them bigger).

> "Clean up `assets/raw/knight.png` as a 32-dot sprite and save it to `assets/sprites/knight.png` at 4× scale."

Web version: https://www.odwo.kr/dottrim/en/ · API docs: https://www.odwo.kr/dottrim/api-docs/

## No install: use the link

DotTrim also runs as a remote MCP server. Add this URL (Streamable HTTP) and give images as a public link or base64:

```
https://www.odwo.kr/dottrim/mcp
```

```sh
claude mcp add --transport http dottrim https://www.odwo.kr/dottrim/mcp
```

The package below works with files on your computer instead (reads the input, saves the result).

## Install

Needs Node.js 18 or newer.

**Claude Code**

```sh
claude mcp add dottrim -- npx -y dottrim-mcp
```

**Cursor, Claude Desktop, Windsurf, …** (MCP config JSON)

```json
{
  "mcpServers": {
    "dottrim": {
      "command": "npx",
      "args": ["-y", "dottrim-mcp"]
    }
  }
}
```

## Tools

### `dottrim_clean`

| Argument | Type | Default | |
|---|---|---|---|
| `input_path` | string | — | PNG or JPEG |
| `output_path` | string | `<name>_dottrim.png` next to the input | |
| `dot_size` | number 1–64 | auto | Size of one dot in the input, in pixels |
| `colors` | 8, 16 or 32 | auto | Palette size |
| `scale` | integer 1–16 | 1 | Save the result this many times bigger |

### `dottrim_sprite`

| Argument | Type | Default | |
|---|---|---|---|
| `input_path` | string | — | PNG or JPEG |
| `output_path` | string | `<name>_dottrim.png` next to the input | |
| `size` | 16, 24, 32, 48 or 64 | keep | Shrink so the longer side is this many dots |
| `outline` | boolean | true | 1-dot dark outline |
| `colors` | 8, 16 or 32 | auto | Palette size |
| `scale` | integer 1–16 | 1 | Save the result this many times bigger |

## Limits and privacy

- Free, no account, no daily limit for MCP.
- Images up to 4096 px on the long side, PNG or JPEG.
- Images are sent to the DotTrim server (www.odwo.kr) for conversion and are not stored, except when an automatic quality check flags a result: then the image and result are kept for 3 days to find the cause. See the [privacy policy](https://www.odwo.kr/privacy/) (Korean).

## Settings

| Environment variable | Default |
|---|---|
| `DOTTRIM_URL` | `https://www.odwo.kr` |

## License

MIT
