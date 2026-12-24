# claude-mods

English | [简体中文](README.zh-CN.md)

Mods for [Claude Code](https://code.claude.com): plugins of function hooks that change Claude Code's
own interface and behaviour. Each mod lives in its own directory with its own
`.claude-plugin/plugin.json`, and the repository is a plugin marketplace named `kadaliao`, so each
mod installs separately.

| Mod | What it does |
| --- | --- |
| [statusline](statusline/) | A two-row status band above the prompt: model, folder, git branch, context window, tokens in/out, cache rate, API cost, tokens/s and TTFT<br><img src="docs/statusline/statusline-band.png" width="600" alt="statusline: the two-row band above the prompt"> |
| [prompt-en](prompt-en/) | English under each prompt: a translation when you write in another language, corrections or other ways to say it when you write in English; long prompts condensed, pasted code folded; a vocabulary book (`/vocab`) to review what it taught, in the terminal or on your phone. Or all of it in Japanese<br><img src="docs/prompt-en/thumb.png" width="684" alt="prompt-en: a Chinese prompt and its English underneath"> |
| [danmaku](danmaku/) | Bilibili-style bullet comments (danmaku) flying in a few lanes above the prompt while Claude works, heckling what it does: instant reactions to a `rm -rf` or a failing test, and quips a small model writes every few seconds. Or philosophers of many schools instead: their lines, with who said them, or their own heckles from their school's point of view; in Chinese, English or both<br><img src="docs/danmaku/danmaku-lanes.gif" width="600" alt="danmaku: comments flying above the prompt while Claude works"> |
| [ambience](ambience/) | Sounds for what Claude does (a command's click, an edit's pop, a fanfare when tests pass, a sad trombone when they fail, a chime when the turn ends), a notification after a long turn, and a live tally of the turn's work under the prompt<br><img src="docs/ambience/ambience-tally.png" width="600" alt="ambience: the turn's tally under the prompt"> |
| [peek](peek/) (deprecated) | **Deprecated: Claude Code now draws image thumbnails itself; see [when peek is still of use](peek/README.md).** The pictures Claude looks at, drawn in the conversation: a thumbnail under each Read or screenshot (Claude in Chrome, computer use, any MCP tool) and under each pasted picture, large under ctrl+o or with a click in fullscreen, drawn with the terminal's own pictures<br><img src="docs/peek/peek-zoom.gif" width="600" alt="peek: a screenshot Claude read, drawn large in place"> |
| [open-file](open-file/) | Click a file path in Claude's replies (`src/app.ts:42`, `README.md`, `~/notes/todo.txt`) to open the file in a pane on the right, highlighted and scrolled to the line it names, one tab per file; a picture opens fitted to the pane, and turns with a click; in fullscreen. And `owner/repo#123` links to the host the repository is on, not always github.com<br><img src="docs/open-file/open-file-pane.gif" width="600" alt="open-file: paths in a reply opened in tabs beside the conversation"> |

To install one, type this at the prompt of a Claude Code terminal session:

```
/plugin install <mod> --marketplace kadaliao/claude-mods
```

Or from a shell:

```bash
claude plugin marketplace add kadaliao/claude-mods
claude plugin install <mod>@kadaliao
```

Each directory's README covers what the mod does, how it works, and its limits. Mods are an
early-access API of Claude Code and may change between releases.

## Updating

An installed mod runs the copy made when it was installed. To pick up new commits:

```bash
claude plugin marketplace update kadaliao
claude plugin update <mod>@kadaliao
```

then run `/reload-plugins` in an open session, or start a new one.

Auto-update is off for a third-party marketplace until you turn it on: in `/plugin`, open
Marketplaces, pick kadaliao and choose **Enable auto-update**.

Without it, each mod reads its `plugin.json` on GitHub at most once a day and, when a newer
version is out, says so once per version with the commands above. It never installs anything,
and with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` set it does not check.

## Local development

```bash
git clone git@github.com:kadaliao/claude-mods.git ~/workspace/claude-mods
claude --plugin-dir ~/workspace/claude-mods/statusline
```

`--plugin-dir` loads the working copy for that session and reloads it as you save. Uninstall the
GitHub copy first (`claude plugin uninstall <mod>@kadaliao`) if both should not run at once.

License: MIT
