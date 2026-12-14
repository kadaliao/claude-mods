# statusline

English | [简体中文](README.zh-CN.md)

## Codex CLI

The terminal footer uses Codex’s experimental custom status line interface (tested with CLI 0.177.4) and Python 3.9+. Run once from the repository root and keep the checkout in place.

```bash
codex mcp add mods-statusline -- python3 -u "$PWD/statusline/codex/provider.py"
codex features enable tui_extensions_statusline
```

Restart Codex CLI and open `/statusline` → **Choose a status line provider** → **Statusline · Model, Git and usage**. If unavailable, check **Custom status line** in `/experimental`.

The first row shows model, effort, folder, Git and context. The second shows thread input/output tokens, cache hit rate, estimated cost (or credits) and run state. The provider reads the current thread’s local rollout incrementally under `$CODEX_HOME/sessions` (default `~/.codex/sessions`). Git results are cached for up to ten seconds. Large logs load in chunks of at most 2 MiB per refresh. Log metrics show `—` until caught up. Individual records larger than 2 MiB are skipped.

- `TTFT` is the last completed turn’s time to first token.
- `~tok/s` divides turn output by elapsed time after TTFT, excluding recorded tool waits. Overlapping waits count once. `avg` uses total output and adjusted time across timed turns. Missing tool timings and subsequent request delays make both estimates.
- Codex’s USD total takes precedence. When usage totals match, `~$` estimates equivalent API cost per request. `(partial)` includes only priced requests. If none can be priced, the footer shows `$—`. Estimates assume 30-minute cache writes and exclude Fast surcharges, tool fees and discounts. Actual charges may differ.

### Custom pricing

[Bundled rates](codex/prices.json) use standard [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) and [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) pricing. Add or replace entire model entries by ID in `$CODEX_HOME/statusline-prices.json` (default `~/.codex/statusline-prices.json`). Example rates below are USD per million tokens. Restart Codex CLI after editing.

```json
{
  "my-model": {"input": 2, "cached_input": 0.2, "cache_write": 2.5, "output": 10}
}
```

To uninstall, switch back to the built-in footer in `/statusline` and run `codex mcp remove mods-statusline`. Run tests with `python3 statusline/tests/test_codex.py`.

## Claude Code

A two-row, colored status band above the prompt, drawn by the mod itself: no status line command,
no script, no settings to edit.

```
✦ Opus 5.5 high   claude-mods ⎇ main ●2 ⇡1   ctx ▰▰▰▱▱▱▱▱▱▱ 31% 62k/200k
↑ 1.2M in  ↓ 35k out   cache 92%   $1.23   121 tok/s avg 129   TTFT 1.1s
```

![The band above the prompt, updating while Claude works on a task](../docs/statusline/statusline-band.gif)

| Figure | What it is |
| --- | --- |
| `✦ Opus 5.5 high` | The session's model, and the reasoning effort of the latest request |
| `claude-mods` | The session's folder |
| `⎇ main ●2 ⇡1 ⇣0` | Git branch (the short commit when detached), changed files, commits ahead of and behind upstream |
| `ctx ▰▰▰▱▱ 31% 62k/200k` | Context window in use: the latest request's input against the model's window. Green under 50%, yellow under 80%, red above |
| `↑ in` / `↓ out` | Tokens read (input, cache reads and writes included) and written (output) by every model request of the session, subagents included |
| `cache 92%` | Share of those input tokens served from the prompt cache |
| `$1.23` | The session's cost at API prices, as `/cost` totals it |
| `tok/s avg` | Output tokens/s of the latest main-loop request, and the session's token-weighted average |
| `TTFT` | Latest main-loop request: from sending it to its first stream event (network, queueing and prefill) |

Claude Code's own status line input carries no timing of the model's stream, so the mod hooks
`turn.step`, the streaming event of each model request, and times the chunks as they arrive. A
request that generates fewer than 50 tokens or streams for less than 250 ms (a lone tool call)
arrives in one burst, so it leaves the shown tok/s alone; it still counts toward the average.

### Install

At the prompt of a terminal session:

```
/plugin install statusline --marketplace kadaliao/claude-mods
```

or from a shell:

```bash
claude plugin marketplace add kadaliao/claude-mods
claude plugin install statusline@kadaliao
```

The band shows from the next session, or after `/reload-plugins`. `ctrl+x ctrl+a` (or the `[-]`
beside it) collapses it.

If you had `tps-meter` installed, it is replaced by this mod: `claude plugin uninstall tps-meter@kadaliao`.

### Updating

Auto-update is off for a third-party marketplace until you turn it on: in `/plugin`, open
Marketplaces, pick kadaliao and choose **Enable auto-update**, and new versions install at start.

Without it, statusline reads its `plugin.json` on GitHub at most once a day, and when a newer
version is out it says so once per version, with the commands that install it:

```bash
claude plugin marketplace update kadaliao
claude plugin update statusline@kadaliao
```

then `/reload-plugins`. It only tells you; it never installs anything. The check reaches
raw.githubusercontent.com and sends nothing of yours; with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`
set it does not run.

### How it refreshes

The band redraws after every model request, slash command and turn, and every 10 seconds. Git is
read with `git status --porcelain=2 --branch` on session start, on each prompt, after `Bash`,
`Edit`, `Write` and `NotebookEdit` tool calls, after each turn, and on the 10-second tick.

### Limits

- Token totals count model requests made through the conversation loop (main and subagents).
  Requests made outside it (compaction, title generation, other plugins' `$.model.complete`) are in
  the cost but not in the token totals.
- Totals survive a hot reload and a resumed session (kept in the plugin store, the latest 50
  sessions). `/clear` starts them over.
- The band is drawn on the terminal and desktop surfaces; a survey takes its place while it shows.
  What other mods draw above the prompt (the [danmaku](../danmaku/) lanes, say) stays, above it.
- Mods (function hooks) are an early-access API of Claude Code and may change between releases.
  Built and tested on Claude Code 2.1.304.

### Development

```bash
claude --plugin-dir ~/workspace/claude-mods/statusline   # a session with the working copy loaded
claude plugin validate ~/workspace/claude-mods/statusline
claude plugin test ~/workspace/claude-mods/statusline
```

License: MIT
