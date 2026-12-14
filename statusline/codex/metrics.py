"""Incremental, thread-local measurements for the Codex CLI footer."""

import json
import os
import time
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from uuid import UUID

READ_BYTES = 2 * 1024 * 1024
READ_SECONDS = 0.075
TOOLS = {"CommandExecution", "McpToolCall", "WebSearch", "FileChange",
         "DynamicToolCall", "CollabAgentToolCall", "ImageGeneration", "ViewImage"}


def home():
    return Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")


def valid(value):
    return type(value) in (int, float) and 0 <= value <= 2**53 - 1


@lru_cache(maxsize=1)
def prices():
    result = {}
    for path in (Path(__file__).with_name("prices.json"), home() / "statusline-prices.json"):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                result.update(data)
        except (OSError, ValueError, RecursionError):
            continue
    return result


def price(model, inputs, cached, writes, output):
    rates = prices().get(model)
    if not isinstance(rates, dict) or cached + writes > inputs:
        return None
    if "long" in rates:
        tier = rates["long"]
        if not isinstance(tier, dict) or not valid(tier.get("above")):
            return None
        if inputs > tier["above"]:
            rates = tier
    amount = 0
    for key, count in (("input", inputs - cached - writes), ("cached_input", cached),
                       ("cache_write", writes), ("output", output)):
        if count:
            if not valid(rates.get(key)):
                return None
            amount += count * rates[key]
    return amount / 1_000_000


def candidates(uid):
    root = home() / "sessions"
    pattern = f"rollout-*-{uid}.jsonl"
    if uid.version == 7:
        try:
            day = datetime.fromtimestamp((uid.int >> 80) / 1000)
            for offset in (0, -1, 1):
                folder = root / (day + timedelta(days=offset)).strftime("%Y/%m/%d")
                yield from folder.glob(pattern)
        except (ValueError, OverflowError, OSError):
            pass
    # Yield between folders so looking for older IDs can span several polls.
    for folder in root.glob("*/*/*"):
        yield from folder.glob(pattern)
        yield None


def tool_ms(intervals, start, end):
    """Count overlapping tool waits only once, clipped to the post-TTFT window."""
    elapsed = 0
    for left, right in sorted(intervals):
        elapsed += max(0, min(right, end) - max(left, start))
        start = max(start, right)
    return elapsed


class Meter:
    def __init__(self):
        self.path = self.identity = self.search = None
        self.retry = self.offset = 0
        self.pending = b""
        self.skipping = False
        self.turn = None
        self.waits = []
        self.output = self.tokens = self.elapsed = 0
        self.speed = self.ttft = None
        self.usage = [0, 0, 0]
        self.amount = 0.0
        self.partial = False
        self.ready = False

    def consume(self, record):
        p = record.get("payload")
        if not isinstance(p, dict):
            return
        turn = p.get("turn_id")
        if record.get("type") == "token_usage_record":
            usage = p.get("usage")
            if isinstance(usage, dict):
                counts = (usage.get("input_tokens"), usage.get("cached_input_tokens", 0),
                          usage.get("cache_write_input_tokens", 0), usage.get("output_tokens"))
                if all(valid(n) for n in counts):
                    inputs, cached, _, output = counts
                    self.usage = [x + y for x, y in zip(self.usage, (inputs, cached, output))]
                    model = p.get("model")
                    cost = price(model, *counts) if isinstance(model, str) else None
                    if cost is None:
                        self.partial = True
                    else:
                        self.amount += cost
            total = p.get("turn_token_usage")
            output = total.get("output_tokens") if isinstance(total, dict) else None
            self.turn = turn
            self.output = output if valid(output) else 0
        elif record.get("type") == "event_msg":
            kind = p.get("type")
            if kind == "task_started":
                self.waits.clear()
                self.turn, self.output = turn, 0
            elif kind == "item_completed":
                item = p.get("item")
                if isinstance(item, dict) and item.get("type") in TOOLS:
                    left, right = p.get("started_at_ms"), p.get("completed_at_ms")
                    if valid(left) and valid(right) and right > left:
                        self.waits.append((turn, left, right))
            elif kind == "task_complete":
                self.finish(p, record.get("timestamp"))

    def finish(self, p, timestamp):
        ttft, duration = p.get("time_to_first_token_ms"), p.get("duration_ms")
        self.ttft = ttft if valid(ttft) else None
        self.speed = None
        turn, self.turn = self.turn, None
        waits, self.waits = self.waits, []
        if not turn or turn != p.get("turn_id") or self.ttft is None or not valid(duration):
            return
        elapsed = duration - ttft
        if waits and isinstance(timestamp, str):
            try:
                end = round(datetime.fromisoformat(timestamp.replace("Z", "+00:00")).timestamp() * 1000)
                elapsed -= tool_ms([(a, b) for t, a, b in waits if t == turn], end - elapsed, end)
            except (ValueError, OSError, OverflowError):
                pass
        if elapsed > 0 and self.output > 0:
            self.tokens += self.output
            self.elapsed += elapsed
            self.speed = 1000 * self.output / elapsed

    def refresh(self, uid):
        deadline = time.monotonic() + READ_SECONDS
        if self.path is None:
            if time.monotonic() < self.retry:
                return
            if self.search is None:
                self.search = candidates(uid)
            for path in self.search:
                if path:
                    self.path, self.search = path, None
                    break
                if time.monotonic() >= deadline:
                    return
            else:
                self.search = None
                self.retry = time.monotonic() + 10
                return
        with self.path.open("rb") as stream:
            stat = os.fstat(stream.fileno())
            identity = (stat.st_dev, stat.st_ino)
            if self.identity != identity or stat.st_size < self.offset:
                path = self.path
                self.__init__()
                self.path, self.identity = path, identity
            stream.seek(self.offset)
            stop = min(stat.st_size, self.offset + READ_BYTES)
            while self.offset < stop and time.monotonic() < deadline:
                chunk = stream.readline(stop - self.offset)
                if not chunk:
                    break
                self.offset += len(chunk)
                # Large tool outputs can occupy many polls. Never accumulate
                # an unbounded JSON line or parse its tail as a new event.
                if self.skipping or len(self.pending) + len(chunk) > READ_BYTES:
                    self.skipping = not chunk.endswith(b"\n")
                    self.pending = b""
                    continue
                line = self.pending + chunk
                if not line.endswith(b"\n"):
                    self.pending = line
                    break
                self.pending = b""
                if not any(tag in line for tag in (b'token_usage_record', b'task_complete',
                                                   b'task_started', b'item_completed')):
                    continue
                try:
                    self.consume(json.loads(line))
                except (ValueError, TypeError, AttributeError, RecursionError):
                    continue
            self.ready = self.offset == stat.st_size and not self.pending and not self.skipping


@lru_cache(maxsize=8)
def meter_for(uid):
    return Meter()


def metrics(thread_id, total, cost):
    meter = None
    try:
        uid = UUID(thread_id)
        meter = meter_for(uid)
        meter.refresh(uid)
    except (OSError, ValueError, AttributeError, TypeError):
        if meter:
            meter.__init__()
    if not meter or not meter.ready:
        meter = Meter()
    usd = cost.get("total_cost_usd")
    if valid(usd):
        label = f"${usd:.2f}"
    else:
        totals = [total.get(k) for k in ("total_input_tokens", "cache_read_input_tokens", "output_tokens")]
        label = "$—"
        if meter.usage == totals and any(totals) and (not meter.partial or meter.amount):
            label = f"~${meter.amount:.4f}" + (" (partial)" if meter.partial else "")
        if valid(cost.get("total_credits")):
            label += f" {cost['total_credits']:.2f} credits"
    speed = f"~{meter.speed:.0f}" if meter.speed is not None else "—"
    avg = f"~{1000 * meter.tokens / meter.elapsed:.0f}" if meter.elapsed else "—"
    ttft = "—"
    if meter.ttft is not None:
        ttft = f"{meter.ttft}ms" if meter.ttft < 1000 else f"{meter.ttft / 1000:.2f}s"
    return label, f"{speed} tok/s avg {avg}", f"TTFT {ttft}"
