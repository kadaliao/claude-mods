# claude-mods

[English](README.md) | 简体中文

[Claude Code](https://code.claude.com) 的 mod：用 function hooks 写的插件，改的是 Claude Code 自己的界面和行为。每个 mod 一个目录，各有自己的 `.claude-plugin/plugin.json`；整个仓库是一个名为 `kadaliao` 的插件市场，每个 mod 可以单独安装。

| Mod | 作用 |
| --- | --- |
| [statusline](statusline/) | 输入框上方两行状态栏：模型、目录、git 分支、上下文窗口、读写 token、缓存率、API 计价、token 速率和 TTFT<br><img src="docs/statusline/statusline-band.png" width="600" alt="statusline：输入框上方的两行状态栏"> |
| [prompt-en](prompt-en/) | 每条 prompt 下方一行英文：其他语言给译文，英文给纠错或别的说法；长 prompt 给精简版，粘贴的代码折叠成标签；附带生词本（`/vocab`），在终端或手机上复习它教过的说法。也可以换成日语<br><img src="docs/prompt-en/thumb.png" width="684" alt="prompt-en：中文 prompt 下方的英文译文"> |
| [danmaku](danmaku/) | Claude 干活时输入框上方几条轨道飘 B 站风格弹幕，实时吐槽它在干什么：`rm -rf`、测试挂了这类事马上有反应，其余由小模型每隔几秒写几句。也可以换成各家哲学名言（附人名和流派），或让哲学家从自己流派的角度吐槽；中文、英文或双语<br><img src="docs/danmaku/danmaku-lanes.gif" width="600" alt="danmaku：Claude 干活时输入框上方飞过的弹幕"> |
| [ambience](ambience/) | 给 Claude 的动作配音效（跑命令咔哒、改文件啵、测试通过放号角、失败放悲伤长号、一轮结束响铃），长任务结束发系统通知，输入框下方实时显示本轮战报<br><img src="docs/ambience/ambience-tally.png" width="600" alt="ambience：输入框下方的本轮战报"> |
| [peek](peek/)（已废弃） | **已废弃：Claude Code 已经自带图片缩略图，[哪些情况还用得上 peek](peek/README.zh-CN.md)。** 把 Claude 看过的图画在对话里：每次 Read 或截图（Claude in Chrome、computer use、任何 MCP 工具）和每张粘贴的图下面一张缩略图，ctrl+o 或全屏模式下点「放大」看大图，用终端自己的图片功能画<br><img src="docs/peek/peek-zoom.gif" width="600" alt="peek：Claude 读过的截图在对话里原地放大"> |
| [open-file](open-file/) | 点 Claude 回复里的文件路径（`src/app.ts:42`、`README.md`、`~/notes/todo.txt`），文件在右侧面板打开，带高亮并滚到路径指明的那一行，每个文件一个标签页；图片缩放到面板大小显示，点一下就能旋转；需要全屏模式。另外 `owner/repo#123` 链接到仓库实际所在的站点，不再一律指向 github.com<br><img src="docs/open-file/open-file-pane.gif" width="600" alt="open-file：回复里的路径在对话旁的标签页里打开"> |

安装某个 mod，在 Claude Code 终端会话的输入框里输入：

```
/plugin install <mod> --marketplace kadaliao/claude-mods
```

或者在 shell 里：

```bash
claude plugin marketplace add kadaliao/claude-mods
claude plugin install <mod>@kadaliao
```

每个目录的 README 说明 mod 的作用、原理和限制。mod 是 Claude Code 的 early access API，版本之间可能变化。

## 更新

已安装的 mod 跑的是安装时拷贝的那一份。要拿到新提交：

```bash
claude plugin marketplace update kadaliao
claude plugin update <mod>@kadaliao
```

然后在已打开的会话里运行 `/reload-plugins`，或者开一个新会话。

第三方插件市场默认不自动更新。想自动拿到新版本，在 `/plugin` → Marketplaces → kadaliao 里选 **Enable auto-update**。

没开自动更新时，每个 mod 每天最多一次读取 GitHub 上自己的 `plugin.json`，发现新版本就弹一条提示，附上上面的更新命令，每个版本只提示一次。它只提醒，不会替你安装；设了 `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` 时不检查。

## 本地开发

```bash
git clone git@github.com:kadaliao/claude-mods.git ~/workspace/claude-mods
claude --plugin-dir ~/workspace/claude-mods/statusline
```

`--plugin-dir` 让这个会话加载工作副本，保存文件时自动重新加载。如果不想和 GitHub 装的那份同时运行，先卸载它（`claude plugin uninstall <mod>@kadaliao`）。

许可证：MIT（License: MIT）
