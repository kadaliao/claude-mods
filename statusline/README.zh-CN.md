# statusline

[English](README.md) | 简体中文

## Codex CLI

使用 Codex 的实验性自定义状态栏接口（本地验证版本 0.177.4），需要 Python 3.9+。在仓库根目录运行一次，保留此目录供 Codex 启动服务。

```bash
codex mcp add mods-statusline -- python3 -u "$PWD/statusline/codex/provider.py"
codex features enable tui_extensions_statusline
```

重启 Codex CLI，打开 `/statusline` → **Choose a status line provider** → **Statusline · Model, Git and usage**。如果找不到该功能，在 `/experimental` 检查 **Custom status line**。仅适用于终端。

页脚第一行显示模型、推理强度、目录、Git 和上下文。第二行显示当前线程的输入输出 token、缓存命中率、估算费用（或 credits）和运行状态。插件按线程 ID 增量读取本机 `$CODEX_HOME/sessions`（默认 `~/.codex/sessions`）下的会话记录。Git 信息最多缓存约 10 秒。大日志按每次最多 2 MiB 分批读取，追上日志前相关指标显示 `—`。单条超过 2 MiB 的记录会跳过。

- `TTFT` 取最近完成回合的首 token 等待时间。
- `~tok/s` 用该回合输出 token 数除以扣除 TTFT 和已记录工具等待后的耗时。重叠的工具时间只扣一次。`avg` 用全部可计时回合的总输出除以对应总耗时。日志可能缺少工具计时，也可能包含后续请求的等待，因此两者都是估算值。
- 优先显示 Codex 返回的美元金额。日志用量和线程总量一致时，`~$` 表示按请求估算的 API 等价费用。`(partial)` 只累计有价格的请求，全部未知则显示 `$—`。估算按 30 分钟缓存写入计价，未计 Fast 加价、工具费和折扣。实际扣费以账单为准。

### 自定义价格

[内置价格](codex/prices.json) 参考 [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) 和 [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) 标准价。可在 `$CODEX_HOME/statusline-prices.json`（默认 `~/.codex/statusline-prices.json`）按模型 ID 添加或完整替换价格。单位为美元／百万 token。以下为示例，修改后重启 Codex CLI。

```json
{
  "my-model": {"input": 2, "cached_input": 0.2, "cache_write": 2.5, "output": 10}
}
```

卸载时在 `/statusline` 切回内置状态栏，再运行 `codex mcp remove mods-statusline`。测试用 `python3 statusline/tests/test_codex.py`。

## Claude Code

输入框上方的两行彩色状态栏，由 mod 自己绘制：不需要状态栏命令、不需要脚本、不用改设置。

```
✦ Opus 5.5 high   claude-mods ⎇ main ●2 ⇡1   ctx ▰▰▰▱▱▱▱▱▱▱ 31% 62k/200k
↑ 1.2M in  ↓ 35k out   cache 92%   $1.23   121 tok/s avg 129   TTFT 1.1s
```

![Claude 干活时，输入框上方的状态栏实时更新](../docs/statusline/statusline-band.gif)

| 内容 | 含义 |
| --- | --- |
| `✦ Opus 5.5 high` | 当前会话的模型，以及最近一次请求的推理强度（effort） |
| `claude-mods` | 当前目录名 |
| `⎇ main ●2 ⇡1 ⇣0` | git 分支（detached 时显示短 commit）、改动文件数、领先/落后上游的提交数 |
| `ctx ▰▰▰▱▱ 31% 62k/200k` | 上下文窗口占用：最近一次请求的输入占模型窗口的比例。50% 以下绿、80% 以下黄、以上红 |
| `↑ in` / `↓ out` | 本会话所有模型请求（含子代理）读入的 token（输入，含缓存读写）和写出的 token（输出） |
| `cache 92%` | 输入 token 中由 prompt cache 命中的比例 |
| `$1.23` | 按 API 价格计算的本会话费用，与 `/cost` 的总计一致 |
| `tok/s avg` | 主会话最近一次请求的每秒输出 token 数，以及本会话按 token 加权的平均值 |
| `TTFT` | 主会话最近一次请求从发出到收到第一个流式事件的时间（网络、排队和 prefill） |

Claude Code 传给状态栏的输入里没有模型流式输出的计时，所以这个 mod 挂在 `turn.step`（每次模型请求的流式事件）上，按到达时间给每个分块计时。生成不到 50 个 token、或流式不到 250 ms 的请求（比如单个工具调用）是一口气到达的，算不出速度，所以不更新显示的 tok/s，但仍计入平均值。

### 安装

在终端会话的输入框里：

```
/plugin install statusline --marketplace kadaliao/claude-mods
```

或者在 shell 里：

```bash
claude plugin marketplace add kadaliao/claude-mods
claude plugin install statusline@kadaliao
```

下一个会话起生效，或者在已打开的会话里运行 `/reload-plugins`。`ctrl+x ctrl+a`（或旁边的 `[-]`）可以折叠。

如果之前装了 `tps-meter`，它已被这个 mod 取代：`claude plugin uninstall tps-meter@kadaliao`。

### 更新

第三方插件市场默认不自动更新。建议在 `/plugin` → Marketplaces → kadaliao 里选 **Enable auto-update**，之后新版本会在启动时自动装上。

没开自动更新也没关系：statusline 每天最多一次读取 GitHub 上的 `plugin.json`，发现新版本时弹一条提示，每个版本只提示一次，附上更新命令：

```bash
claude plugin marketplace update kadaliao
claude plugin update statusline@kadaliao
```

然后运行 `/reload-plugins`。它只提醒，不会替你安装。检查只访问 raw.githubusercontent.com，不发送你的任何内容；设了 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 时不检查。

### 刷新时机

每次模型请求、斜杠命令和回合结束后重绘，另外每 10 秒刷新一次。git 信息用 `git status --porcelain=2 --branch` 读取，时机是会话开始、每次提交输入、`Bash`/`Edit`/`Write`/`NotebookEdit` 工具调用之后、每个回合结束后，以及 10 秒一次的定时刷新。

### 限制

- token 总数统计的是对话循环（主会话和子代理）发出的模型请求。循环之外的请求（压缩、标题生成、其他插件的 `$.model.complete`）算进了费用，但不算进 token 总数。
- 总数在热重载和恢复会话（resume）后保留（存在插件 store 里，保留最近 50 个会话）。`/clear` 会清零。
- 只在终端和桌面端绘制；有调查问卷时让位给问卷。别的 mod 画在输入框上方的内容（比如 [danmaku](../danmaku/) 的弹幕轨道）会保留，放在状态栏上面。
- mod（function hooks）是 Claude Code 的 early access API，版本之间可能变化。在 Claude Code 2.1.304 上构建和测试。

### 开发

```bash
claude --plugin-dir ~/workspace/claude-mods/statusline   # 加载工作副本的会话
claude plugin validate ~/workspace/claude-mods/statusline
claude plugin test ~/workspace/claude-mods/statusline
```

许可证：MIT（License: MIT）
