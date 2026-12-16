# open-file

English | [简体中文](README.zh-CN.md)

Click a file path in Claude's replies to open the file beside the conversation. The paths Claude
writes (`src/app.ts:42`, `README.md`, `~/notes/todo.txt`, an absolute path) become links; a click
opens the file in a pane on the right, highlighted, with line numbers, scrolled to the line the
path names. A picture opens as large as the pane holds it, with buttons to turn it. Each file gets a
tab of its own. And an issue or pull request Claude names as `owner/repo#123` links to the host the
repository is on, a GitHub Enterprise one too, not always to github.com.

```
⏺ Fixed it in src/app.ts:42 and         │ register.tsx   app.ts                        ✕
  updated README.md.                    │ src/app.ts:42
                                        │ 120 行
                                        │
                                        │ 41 // the line before
                                        │ 42 const fixed = true        ← highlighted
                                        │ 43 // the line after
```

![Clicking the paths in Claude's reply: two code files and a picture open in tabs on the right, scrolled to their lines, and the picture is turned](../docs/open-file/open-file-pane.gif)

## Install

At the prompt of a terminal session:

```
/plugin install open-file --marketplace kadaliao/claude-mods
```

Or from a shell:

```bash
claude plugin marketplace add kadaliao/claude-mods
claude plugin install open-file@kadaliao
```

It needs fullscreen rendering: type `/tui fullscreen` once if you are not on it. The main screen
reports no clicks to a mod, and opens a pane above the prompt rather than beside the conversation.
The links of `owner/repo#123` are fixed on either screen.

### Updating

Auto-update is off for a third-party marketplace until you turn it on: in `/plugin`, open
Marketplaces, pick kadaliao and choose **Enable auto-update**, and new versions install at start.

Without it, open-file reads its `plugin.json` on GitHub at most once a day, and when a newer
version is out it says so once per version, with the commands that install it:

```bash
claude plugin marketplace update kadaliao
claude plugin update open-file@kadaliao
```

then `/reload-plugins`. It only tells you; it never installs anything. The check reaches
raw.githubusercontent.com and sends nothing of yours; with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`
set it does not run.

## Use

- **Which paths**: relative to the session's folder, absolute, or starting with `~/`; in plain
  text, in backticks, or as a markdown link (`[app](src/app.ts#L42)`). A line number after the
  path, `:42`, `:42:7`, `:42-50` or `#L42`, scrolls to that line. A path glued to Chinese text
  is still found (`看一下src/app.ts文件`), and so is one with spaces or Chinese in it
  (`/Users/me/Desktop/截图 2026-11-25.png`): the mod reads it on past them and links the
  longest reading that is a file.
- **Only files that exist** become links. A path to a folder or to nothing stays plain text, and so
  does anything in a fenced code block or a URL.
- **Click** a path: its file opens in a tab of its own. Click an open file's path again and its tab
  comes forward at the line clicked. Two files with the same name are told apart by their folder in
  the tab (`danmaku/README.md`).
- **Tabs**: click one to show it, or its `✕` to close it. Escape at an empty prompt closes the tab
  shown. Up to 8 at once: a ninth file closes the one opened first.
- **Scroll**: the mouse wheel over the pane, or click into it, then the arrow keys and Page Up / Page
  Down.
- **ctrl- or alt-click** a path to open it in your system's default app instead.
- A file Claude edits (Edit, Write) while its tab is open is drawn again with the change.

## Pictures

A path to a picture (`shot.png`, `photo.jpg`, `~/Downloads/a.heic`) opens the picture in its tab
in place of its bytes:

```
                                        │ assets/shot.png
                                        │ 2880×1800 · PNG · 1.2 MB · 向右转了 90°
                                        │ [ ↺ 左转 ]  [ ↻ 右转 ]  [ 还原 ]
                                        │
                                        │   (the picture, fitted to the pane)
```

- **Size**: as large as the pane holds it whole; a small picture is drawn at most twice its own
  size.
- **Turning**: `↺ 左转` and `↻ 右转` turn it a quarter, `还原` sets it back. With the pane clicked
  into, `l`, `r` and `0` do the same. Only the view turns: the file is never written. A tab keeps
  its turn when you click the path again.
- **Photos** are set upright as their EXIF orientation says, as a photo viewer does.
- **Formats**: PNG and JPEG are decoded by the mod itself. GIF (its first frame), WebP, HEIC,
  TIFF, BMP and the rest go through macOS's `sips`, which makes a PNG of them in the temporary
  folder; the mod reads it and removes it. Without `sips` (not on a Mac), those say they cannot
  be shown. SVG opens as text.
- The terminal must draw pictures: kitty, Ghostty, or iTerm2 3.5 and later, as for
  [peek](../peek/). Elsewhere the tab shows the picture's name and size in its place.

## Issue and pull request links

When Claude writes `owner/repo#123`, Claude Code links it to the host of the session's own git
remote, whatever repository it names, and to github.com when the session's folder is no
repository. So in a folder of notes beside your company's checkouts, `frodo/frodo#16046` opens
`https://github.com/frodo/frodo/issues/16046`. The mod draws each such reference whose repository it
knows as a link to that repository's host instead:

```
⏺ Pushed a fix to frodo/frodo#16046.    →  https://github.example.com/frodo/frodo/issues/16046
```

- **Where it learns a repository's host**: the git remotes of the session's folder, of the folders
  in it and beside it (each `.git/config` read, no command run; a worktree's from its main
  repository), and of each folder a tool call works in: a file Claude reads or edits, a `cd` or
  `git -C` in a command. Also from what a tool call writes or prints: a pull request's or issue's
  address (`https://github.example.com/frodo/frodo/pull/16046`), a git remote, gh's
  `-R HOST/OWNER/REPO`. The session's own repository wins over the folders beside it, and what a
  later call shows wins over what an earlier one did.
- **Kept**: the 500 repositories seen last are kept in the mod's store, so a reference links right
  at once in the next session and in a resumed one.
- **A repository it has not met** is left as Claude Code links it. So is a bare `#123`, a
  reference in code, and every reference where Claude Code links none (a nested GitLab path, a
  Bitbucket, Codeberg or Gitea host, a reply past 1,000 lines). A link goes where Claude Code's would
  on that host: `/issues/123`, which GitHub sends on to the pull request when it is one, and
  `/-/issues/123` on gitlab.com.
- A reply drawn before the mod learned its repository is drawn again once it has, in fullscreen.
  The main screen draws a reply once, so there it stays as first drawn.
- With `FORCE_HYPERLINK=0` Claude Code links no reference, and the mod leaves them too.

## Terminals

The links are the terminal's own hyperlinks. Where Claude Code does not know the terminal draws
them (herdr, for one), it writes each link as its text followed by the URL, and only a click on the
URL part opens it. So the mod sets `FORCE_HYPERLINK=1` when a session starts, unless you set it
yourself, and the links then show as the path alone. Commands Claude runs inherit the variable, and
a few command-line tools then print their own links as escape codes in their output. Set
`FORCE_HYPERLINK=0` before Claude Code starts to keep it off.

## How it works

- Each block of a reply passes the mod before it is drawn. The mod finds what looks like a path,
  asks the file system whether it is a file, and draws the block as Claude Code draws a reply, with
  those paths as `file:` links whose clicks it answers. A block with no file in it is left to
  Claude Code.
- The pane is one per file, its id a hash of the path, so the same file is always the same tab.
  The file is read when its tab is drawn and again when it changes.
- A picture is decoded once per version of the file (a 12-megapixel photo takes under half a
  second), kept no larger than 2048 pixels a side, then shrunk to the pane and turned for each
  drawing. The PNG and JPEG decoders are [peek](../peek/)'s, copied, so each mod installs on its
  own.
- A reply's `owner/repo#123` whose repository's host is known is written as a markdown link to it
  before Claude Code draws the block, which keeps the link as written. Folders are listed only below
  your home folder, never the home folder itself.
- No model is called, and nothing leaves your machine except the daily update check (see Updating).

## Limits

- A picture over 40 MB is not read whole: it goes through `sips`, which shrinks it first. Pixels
  past 2048 a side are not kept, which is more than any pane shows.
- Only Claude's replies: paths in a tool's row (`Read(src/app.ts)`) or in your own prompt are not
  links.
- In plain text a path with spaces or Chinese in it is found when it starts with a folder in
  ASCII (`/Users/…`, `~/…`, `docs/…`); one that starts with Chinese (`截图/a.png`) is found only
  in backticks or as a markdown link. Its reading stops at Chinese punctuation (`，。；`) and at two
  spaces.
- Claude Code has no way for a mod to bring an open tab forward, so clicking an open file closes
  its tab and opens it again, as the last tab.
- A large file shows about 90,000 characters of lines around the line clicked, and a file over 2 MB
  is read from its start only. A binary file shows a line saying so.
- Drawn on the terminal only. Mods (function hooks) are an early-access API of Claude Code and may
  change between releases. Built and tested on Claude Code 2.1.332; the issue links on 2.1.348.

## Development

```bash
claude --plugin-dir ~/workspace/claude-mods/open-file   # a session that loads the working copy
claude plugin validate ~/workspace/claude-mods/open-file
claude plugin test ~/workspace/claude-mods/open-file
```

License: MIT
