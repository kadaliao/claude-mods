"""A Codex statusline provider using newline-delimited MCP over stdio."""

import json
import subprocess
import sys
import time
from functools import lru_cache
from pathlib import Path

from metrics import metrics, valid


URI = "ui://mods-statusline/footer"
TOOL = {
    "name": "statusline",
    "title": "Statusline · Model, Git and usage",
    "description": "Show the current model and agent state in the Codex footer.",
    "inputSchema": {"type": "object", "properties": {}},
    "_meta": {
        "openai/ui": {"entrypoints": [{"type": "statusline", "resourceUri": URI}]}
    },
}


def tokens(n):
    for scale, suffix in ((1_000_000, "M"), (1_000, "k")):
        if n >= scale:
            return f"{n / scale:.1f}".removesuffix(".0") + suffix
    return str(n)


@lru_cache(maxsize=16)
def git_status(cwd, interval):
    # Codex polls every second. Cache Git only, keyed by directory and 10s bucket.
    try:
        result = subprocess.run(
            ["git", "--no-optional-locks", "-c", "core.fsmonitor=false",
             "status", "--porcelain=2", "--branch"],
            cwd=cwd, capture_output=True, timeout=1, check=True,
            encoding="utf-8", errors="replace", stdin=subprocess.DEVNULL,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    branch = oid = ""
    changes = ahead = behind = 0
    for line in result.stdout.splitlines():
        if line.startswith("# branch.head "):
            branch = line.split(" ", 2)[2]
        elif line.startswith("# branch.oid "):
            oid = line.split(" ", 2)[2][:7]
        elif line.startswith("# branch.ab "):
            _, _, ahead, behind = line.split()
            ahead, behind = int(ahead), -int(behind)
        elif line.startswith(("1 ", "2 ", "u ", "? ")):
            changes += 1
    if branch == "(detached)":
        branch = oid
    if not branch:
        return ""
    return " ".join([f"⎇ {branch}"] + [
        f"{symbol}{count}" for symbol, count in
        (("●", changes), ("⇡", ahead), ("⇣", behind)) if count
    ])


def field(label, color):
    return {"type": "text", "props": {"color": color}, "children": [label]}


def row(fields):
    return {
        "type": "row", "props": {"gap": 2, "rowGap": 0, "wrap": "wrap"},
        "children": fields,
    }


def render(state):
    thread = state.get("thread") or {}
    model = thread.get("model") or {}
    name = model.get("display_name") or model.get("id") or "Codex"
    effort = model.get("reasoning_level") or ""
    top = [field(f"✦ {name} {effort}".rstrip(), "status-model")]
    cwd = (thread.get("workspace") or {}).get("cwd")
    if cwd:
        top.append(field(Path(cwd).name or cwd, "status-path"))
        if branch := git_status(cwd, int(time.monotonic() // 10)):
            top.append(field(branch, "status-branch"))

    usage = thread.get("usage") or {}
    def numbers(key):
        values = usage.get(key)
        if not isinstance(values, dict):
            return {}
        return {k: v for k, v in values.items() if valid(v)}

    context = numbers("context")
    used, size = context.get("used_tokens"), context.get("context_window_size")
    pct = context.get("used_percentage")
    if pct is None and size and used is not None:
        pct = used * 100 / size
    if pct is not None:
        filled = max(0, min(10, int(pct / 10 + 0.5)))
        bar = "▰" * filled + "▱" * (10 - filled)
        detail = f" {tokens(used)}/{tokens(size)}" if size and used is not None else ""
        color = "green" if pct < 50 else "yellow" if pct < 80 else "red"
        top.append(field(f"ctx {bar} {pct:.0f}%{detail}", color))

    bottom = []
    total = numbers("total")
    inputs, outputs = total.get("total_input_tokens"), total.get("output_tokens")
    cached = total.get("cache_read_input_tokens")
    if inputs is not None:
        bottom.append(field(f"↑ {tokens(inputs)} in", "status-usage"))
    if outputs is not None:
        bottom.append(field(f"↓ {tokens(outputs)} out", "status-usage"))
    if inputs and cached is not None:
        bottom.append(field(f"cache {cached / inputs:.0%}", "status-usage"))
    cost = numbers("cost")
    if thread.get("id") or total or cost:
        thread_id = thread.get("id")
        price, speed, ttft = metrics(thread_id if isinstance(thread_id, str) else None, total, cost)
        bottom.extend([field(price, "status-limit"), field(speed, "status-usage"),
                       field(ttft, "status-metadata")])
    if agent := (thread.get("agent") or {}).get("state"):
        bottom.append(field(agent, "status-state"))
    rows = [row(top)]
    if bottom:
        rows.append(row(bottom))
    return {"type": "col", "props": {"gap": 0}, "children": rows}


def respond(method, params):
    if method == "initialize":
        return {
            "protocolVersion": "2025-06-18",
            "capabilities": {"tools": {}, "resources": {}},
            "serverInfo": {"name": "mods-statusline", "version": "1.0"},
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [TOOL]}
    if method == "tools/call":
        if params.get("name") != TOOL["name"]:
            raise ValueError("Unknown tool name")
        return {
            "content": [{"type": "text", "text": f"The statusline resource is {URI}."}]
        }
    if method == "resources/list":
        return {
            "resources": [
                {"name": "footer", "uri": URI, "mimeType": "application/json"}
            ]
        }
    if method == "resources/templates/list":
        return {"resourceTemplates": []}
    if method == "resources/read":
        if params.get("uri") != URI:
            raise ValueError("Unknown resource URI")
        state = params.get("_meta", {}).get("com.openai/codex-statusline-state", {})
        return {
            "contents": [
                {
                    "uri": URI,
                    "mimeType": "application/json",
                    "text": json.dumps(render(state), ensure_ascii=False),
                }
            ]
        }
    raise KeyError(method)


def main():
    for line in sys.stdin.buffer:
        reply = {"jsonrpc": "2.0", "id": None}
        try:
            request = json.loads(line)
            if not isinstance(request, dict) or not isinstance(
                request.get("method"), str
            ):
                reply["error"] = {"code": -32600, "message": "Invalid request"}
            elif "id" not in request:
                continue
            else:
                reply["id"] = request["id"]
                reply["result"] = respond(request["method"], request.get("params", {}))
        except json.JSONDecodeError:
            reply["error"] = {"code": -32700, "message": "Parse error"}
        except KeyError:
            reply["error"] = {"code": -32601, "message": "Method not found"}
        except (TypeError, ValueError, AttributeError):
            reply["error"] = {"code": -32602, "message": "Invalid parameters"}
        print(json.dumps(reply), flush=True)


if __name__ == "__main__":
    main()
