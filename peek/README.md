# peek

English | [简体中文](README.zh-CN.md)

> [!WARNING]
> **Deprecated.** Claude Code draws image thumbnails itself in fullscreen rendering
> (`/tui fullscreen`): in Ghostty and kitty since 2.1.353, in iTerm2 3.7.9 or later since 2.1.354.
> They cover what peek does (Reads, folded Reads, screenshots from MCP tools, pasted pictures) and
> WebP too, and a click enlarges them. With both on, every picture is drawn twice, so uninstall peek:
>
> ```bash
> claude plugin uninstall peek@kadaliao
> ```
>
> peek is still of use where Claude Code draws no thumbnails: outside fullscreen, in tmux inside
> iTerm2, in iTerm2 3.5 to 3.7.8, and on third-party providers (Bedrock, Vertex and the like). It
> stays installable for those, and gets fixes for serious problems only.
>
> In herdr, Claude Code's thumbnails are drawn at once, and herdr (0.9.5) lags while a picture is on
> screen (see [herdr](#herdr)). `CLAUDE_CODE_IMAGE_THUMBNAILS=0` turns them off.

See the pictures Claude looks at. When Claude reads an image file, or takes a screenshot (Claude
in Chrome, the built-in browser, computer use, any MCP tool that returns a picture), the picture
is drawn under that row of the conversation, so you see what Claude sees instead of a line that
says `Read image (142KB)`. A picture you paste into a prompt is drawn under your prompt too.

```
⏺ Read(docs/screenshot.png)
  ⎿  Read image (142.3KB)
     ┌────────────────────────────┐
     │        the picture         │
     └────────────────────────────┘
```

![Claude reads a screenshot: a thumbnail under its row, drawn large in place with a click on 放大, and back](../docs/peek/peek-zoom.gif)

## Install

At the prompt of a terminal session:

```
/plugin install peek --marketplace kadaliao/claude-mods
```

Or from a shell:

```bash
claude plugin marketplace add kadaliao/claude-mods
claude plugin install peek@kadaliao
```

There is nothing to type after that: the next picture Claude reads shows up under its row.

### Updating

Auto-update is off for a third-party marketplace until you turn it on: in `/plugin`, open
Marketplaces, pick kadaliao and choose **Enable auto-update**, and new versions install at start.

Without it, peek reads its `plugin.json` on GitHub at most once a day, and when a newer
version is out it says so once per version, with the commands that install it:

```bash
claude plugin marketplace update kadaliao
claude plugin update peek@kadaliao
```

then `/reload-plugins`. It only tells you; it never installs anything. The check reaches
raw.githubusercontent.com and sends nothing of yours; with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`
set it does not run.

## Use

- **One picture**: a thumbnail about 5 rows tall under the row that returned it.
- **A pasted picture**: the same thumbnail, under your prompt.
- **Several Reads folded into one line** ("Read 3 files"): their thumbnails side by side under
  that line, 4 rows each, up to 12.
- **放大 (zoom)**: under fullscreen rendering (`/tui fullscreen`) a button under the pictures
  draws them large in place with a click, up to 30 rows, the full width and no taller than the
  screen; it then reads 缩小, and a second click takes them back. A folded line's pictures zoom
  together. The main screen reports no clicks, so there the button is not drawn.
  A zoomed PNG or JPEG is not decoded in peek: it goes to the terminal as a temporary file the
  terminal reads and scales itself, so it grows at once and at the picture's full sharpness.
  Terminals read no JPEG, so macOS's sips turns it into a PNG first; where there is no sips, a
  JPEG goes as its pixels. So does every picture on a terminal that reads no files (iTerm2,
  tmux), and pictures over 4 million pixels. The files go when the session ends.
- **ctrl+o**: the expanded transcript draws every picture large, up to 30 rows and the full width.
  With verbose on (Verbose output in `/config`) every row is already expanded and peek cannot tell
  ctrl+o apart, so pictures keep the size the `size` option sets; set it to `large` for bigger ones.

## Terminals

The pictures are the terminal's own: kitty, Ghostty, iTerm2 3.5 or later under fullscreen
rendering (`/tui fullscreen`), and tmux 3.3 or later in one of those, with `allow-passthrough`
and `focus-events` on. On any other terminal peek adds nothing, and the rows stay as Claude Code
draws them.

It finds out by itself, on the first picture of a session. Claude Code turns pictures on only for
terminals it recognises; on one it does not, peek says once, under the first picture's row, what
to do there, and not again on that terminal:

- A terminal that draws kitty pictures but goes unrecognised (a terminal multiplexer such as
  herdr, say): set `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1` before Claude Code starts. Once for good,
  in `~/.claude/settings.json`:

  ```json
  { "env": { "CLAUDE_CODE_FORCE_TERMINAL_IMAGES": "1" } }
  ```

  or for one session, `CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1 claude`. It applies to every terminal
  Claude Code then runs in, so set it in settings only where they all draw kitty pictures. A mod
  cannot set it for you: Claude Code decides before any mod runs.
- iTerm2: pictures need fullscreen rendering, `/tui fullscreen`.
- tmux: what Claude Code says tmux needs (`allow-passthrough` and `focus-events` on, tmux 3.3 or
  later).

### herdr

While a pane shows a picture, herdr (0.9.5) lags badly: typing, scrolling and animations stutter,
while the same session run straight in Ghostty stays smooth.
So in herdr (peek reads `HERDR_ENV`) pictures wait for you: under the row a line says
`[图片 name size]`, and in fullscreen 显示 under it draws the picture large and 隐藏 takes it away;
outside fullscreen ctrl+o draws it. Once it is gone, herdr runs smoothly again. Set the `herdr`
option to `always` to draw them as anywhere else.

peek's click only holds back its own pictures: set `CLAUDE_CODE_IMAGE_THUMBNAILS=0` in herdr as
well, or Claude Code draws its thumbnails there all the same.

## Options

| Option | Values | Default |
| --- | --- | --- |
| `size` | `small` (about 5 rows), `large` (up to 16 rows, the full width) | `small` |
| `herdr` | `click` (in herdr, drawn on a click on 显示 or under ctrl+o), `always` (drawn as anywhere) | `click` |

Set them in `/plugin`, or in `~/.claude/settings.json` under `pluginConfigs.peek`.

## How it works

- Each row of the conversation passes the mod before it is kept. Pictures in a tool's result are
  filed under that tool call, pictures pasted into a prompt under that prompt, and the row's
  drawing reads them from there. A resumed session reads them back from the conversation, and
  finds a pasted picture's prompt by the `[Image #1]` in its text.
- A mod has no image library, so peek carries its own decoders: PNG (with its own inflate) and
  JPEG (the decoder of [jpeg-js](https://github.com/jpeg-js/jpeg-js), from pdf.js). A picture
  larger than its box is shrunk before it goes to the terminal, once per size it is drawn at.
- A short section of the system prompt (a few dozen tokens, terminal sessions only) tells Claude
  that the pictures it reads are shown, so "show me a picture" is answered by reading it, not by
  opening it in Preview.
- No model is called, and nothing leaves your machine except the daily update check (see Updating).

## Limits

- WebP and GIF pictures are not drawn: a line says so in their place.
- The bytes of the last 100 pictures of a session are kept; an older row says it let them go.
- Outside fullscreen, rows already printed to the terminal stay as they were drawn. On a terminal
  that draws no pictures, the first picture can stay as a `[图片 …]` line, as the check takes a
  second.
- Drawn on the terminal only. Mods (function hooks) are an early-access API of Claude Code and may
  change between releases. Built and tested on Claude Code 2.1.332.

## Development

```bash
claude --plugin-dir ~/workspace/claude-mods/peek   # a session that loads the working copy
claude plugin validate ~/workspace/claude-mods/peek
claude plugin test ~/workspace/claude-mods/peek
```

License: MIT. `hooks/jpeg.ts` keeps the notices of jpeg-js (BSD-3-Clause) and pdf.js (Apache-2.0).
