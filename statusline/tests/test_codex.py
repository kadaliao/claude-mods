import json
import os
from datetime import datetime
from unittest.mock import patch
from uuid import UUID
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PROVIDER = Path(__file__).resolve().parents[1] / "codex" / "provider.py"
sys.path.insert(0, str(PROVIDER.parent))
import metrics

URI = "ui://mods-statusline/footer"


def read(thread):
    return ("resources/read", {
        "uri": URI,
        "_meta": {"com.openai/codex-statusline-state": {"thread": thread}},
    })


def exchange(*requests):
    lines = [json.dumps({"jsonrpc": "2.0", "id": i, "method": method, "params": params})
             for i, (method, params) in enumerate(requests)]
    output = subprocess.check_output(
        [sys.executable, "-u", str(PROVIDER)], input="\n".join(lines) + "\n",
        text=True, timeout=5,
    )
    return [json.loads(line) for line in output.splitlines()]


def rows(reply):
    resource, = reply["result"]["contents"]
    assert resource["uri"] == URI and resource["mimeType"] == "application/json"
    tree = json.loads(resource["text"])
    assert tree["type"] == "col"
    return [[field["children"][0] for field in row["children"]] for row in tree["children"]]


class CodexTests(unittest.TestCase):
    def test_discovery_and_thread_switch(self):
        thread = {
            "id": "a", "model": {"display_name": "GPT", "reasoning_level": "high"},
            "agent": {"state": "working"},
            "usage": {
                "context": {"used_tokens": 62000, "context_window_size": 200000},
                "total": {"total_input_tokens": 1000, "cache_read_input_tokens": 920,
                          "output_tokens": 35},
                "cost": {"total_cost_usd": 1.23},
            },
        }
        discovery, first, second = exchange(("tools/list", {}), read(thread), read({"id": "b"}))
        tool, = discovery["result"]["tools"]
        self.assertEqual(tool["_meta"]["openai/ui"]["entrypoints"],
                         [{"type": "statusline", "resourceUri": URI}])
        self.assertEqual(rows(first), [
            ["✦ GPT high", "ctx ▰▰▰▱▱▱▱▱▱▱ 31% 62k/200k"],
            ["↑ 1k in", "↓ 35 out", "cache 92%", "$1.23", "— tok/s avg —", "TTFT —", "working"],
        ])
        self.assertEqual(rows(second), [["✦ Codex"], ["$—", "— tok/s avg —", "TTFT —"]])

    def test_git_and_zero_usage(self):
        with tempfile.TemporaryDirectory() as cwd:
            subprocess.run(["git", "init", "-q", "-b", "main"], cwd=cwd, check=True)
            (Path(cwd) / "new.txt").touch()
            reply, = exchange(read({"workspace": {"cwd": cwd}, "usage": {
                "total": {"total_input_tokens": 0, "cache_read_input_tokens": 0},
                "cost": {"total_credits": 0},
            }}))
            self.assertEqual(rows(reply), [
                ["✦ Codex", Path(cwd).name, "⎇ main ●1"], ["↑ 0 in", "$— 0.00 credits", "— tok/s avg —", "TTFT —"],
            ])

    def test_completed_turns_and_standard_price(self):
        uid = "01a2733c-2951-7000-8000-000000000000"
        day = datetime.fromtimestamp(int(uid[:8] + uid[9:13], 16) / 1000)
        with tempfile.TemporaryDirectory() as root, patch.dict(os.environ, CODEX_HOME=root):
            folder = Path(root) / "sessions" / day.strftime("%Y/%m/%d")
            folder.mkdir(parents=True)
            path = folder / f"rollout-test-{uid}.jsonl"
            with path.open("w") as stream:
                for turn, count, duration in [("a", 100, 2000), ("b", 150, 4000)]:
                    usage = {"input_tokens": 1000, "cached_input_tokens": 500,
                             "output_tokens": count}
                    print(json.dumps({"type": "token_usage_record", "payload": {
                        "model": "gpt-6.3-astra", "turn_id": turn,
                        "usage": usage, "turn_token_usage": usage}}), file=stream)
                    print(json.dumps({"type": "event_msg", "payload": {
                        "type": "task_complete", "duration_ms": duration,
                        "time_to_first_token_ms": 1000, "turn_id": turn}}), file=stream)
            request = read({"id": uid, "usage": {"total": {"total_input_tokens": 2000,
                            "cache_read_input_tokens": 1000, "output_tokens": 250}}})
            first, again = exchange(request, request)
            self.assertEqual(rows(first)[1][-3:], ["~$0.0184", "~50 tok/s avg ~62", "TTFT 1.00s"])
            self.assertEqual(rows(first), rows(again))

    def test_unknown_uri_does_not_stop_reader(self):
        error, valid = exchange(("resources/read", {"uri": "ui://other"}), read({}))
        self.assertEqual(error["error"]["code"], -32602)
        self.assertEqual(rows(valid), [["✦ Codex"]])



class MeterTests(unittest.TestCase):
    uid = UUID("12345678-1234-4234-8234-123456789abc")

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, CODEX_HOME=tmp.name)
        env.start()
        self.addCleanup(env.stop)
        metrics.prices.cache_clear()
        metrics.meter_for.cache_clear()
        self.addCleanup(metrics.prices.cache_clear)
        self.addCleanup(metrics.meter_for.cache_clear)
        folder = Path(tmp.name) / "sessions/2024/01/01"
        folder.mkdir(parents=True)
        self.path = folder / f"rollout-test-{self.uid}.jsonl"

    def append(self, kind, **fields):
        with self.path.open("a") as stream:
            print(json.dumps({"type": kind, "timestamp": "1970-01-01T00:00:10Z",
                              "payload": {"turn_id": "t", **fields}}), file=stream)

    def usage(self, model="gpt-6.2-sol"):
        self.append("token_usage_record", model=model, usage={"input_tokens": 1000,
                    "output_tokens": 100}, turn_token_usage={"output_tokens": 100})

    def finish(self, ttft=1000):
        self.append("event_msg", type="task_complete", time_to_first_token_ms=ttft,
                    duration_ms=6000)

    def result(self, n=1):
        return metrics.metrics(str(self.uid), {"total_input_tokens": 1000*n,
                               "cache_read_input_tokens": 0, "output_tokens": 100*n}, {})

    def test_overlap_clipping_and_legacy_id(self):
        self.usage()
        for a, b in [(4000, 6000), (5500, 8000), (10000, 12000)]:
            self.append("event_msg", type="item_completed", item={"type": "CommandExecution"},
                        started_at_ms=a, completed_at_ms=b)
        self.finish()
        self.assertEqual(self.result(), ("~$0.0064", "~50 tok/s avg ~50", "TTFT 1.00s"))

    def test_invalid_record_and_recovery(self):
        self.path.write_bytes(b'{broken task_complete\n')
        self.usage()
        self.finish("bad")
        self.assertEqual(self.result(), ("~$0.0064", "— tok/s avg —", "TTFT —"))
        self.usage()
        self.finish()
        self.assertEqual(self.result(2)[1], "~20 tok/s avg ~20")

    def test_mixed_rates_and_partial_total(self):
        (metrics.home() / "statusline-prices.json").write_text(
            '{"custom":{"input":1,"output":10},"broken":{"input":"oops"}}')
        self.usage("unknown")
        self.usage("custom")
        self.usage()
        self.usage("broken")
        self.assertEqual(self.result(4)[0], "~$0.0084 (partial)")
        self.assertEqual(self.result(3)[0], "$—")

    def test_long_context_threshold(self):
        self.assertAlmostEqual(metrics.price("gpt-6.3-astra", 272000, 0, 0, 0), 2.176)
        self.assertAlmostEqual(metrics.price("gpt-6.3-astra", 272001, 0, 0, 0), 4.352016)

    def test_bounded_reads_partial_line_and_truncation(self):
        self.path.write_bytes(b'x' * (metrics.READ_BYTES + 100) + b'\n')
        self.usage()
        self.finish()
        with self.path.open("ab") as stream:
            stream.write(b'{"type":')
        meter = metrics.meter_for(self.uid)
        self.assertEqual(self.result()[0], "$—")
        self.assertLessEqual(meter.offset, metrics.READ_BYTES)
        self.assertEqual(self.result()[0], "$—")
        with self.path.open("ab") as stream:
            stream.write(b'"ignored"}\n')
        self.assertEqual(self.result()[0], "~$0.0064")
        self.assertEqual(meter.tokens, 100)
        self.path.write_bytes(b'')
        self.assertEqual(self.result()[2], "TTFT —")

    def test_bad_snapshot_preserves_valid_fields(self):
        reply, = exchange(read({"id": str(self.uid), "usage": {
            "total": {"total_input_tokens": "oops", "output_tokens": 17},
            "context": {"used_percentage": "oops"}, "cost": {"total_cost_usd": []}}}))
        self.assertEqual(rows(reply)[1][0], "↓ 17 out")


if __name__ == "__main__":
    unittest.main()
