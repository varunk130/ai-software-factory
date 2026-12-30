"""One agent call, through Claude Code on this computer.

Each maker gets only the tools it needs, and file tools can't leave the folder they start in.
"""

import json
import os
import subprocess
import threading
from pathlib import Path

WORKER = "claude-sonnet-5-6"
REVIEWER = "claude-opus-5-6"


class AgentError(Exception):
    """A call that failed. It still cost something, so the usage travels with it."""

    def __init__(self, message, usage=None, moves=None):
        super().__init__(message)
        self.usage = usage or {}
        self.moves = moves or []


def tidy(number, places=1):
    """Rounds, and writes whole numbers without a decimal point."""
    value = round(number, places)
    return int(value) if value == int(value) else value


def stream(args, text, on_message, cwd=None, timeout=None):
    """Runs Claude Code, hands over each JSON message as it arrives, and returns what it wrote to stderr."""
    try:
        child = subprocess.Popen(["claude", *args], cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    except FileNotFoundError as error:
        if cwd and not Path(cwd).exists():
            raise
        raise AgentError("Claude Code isn't installed. See https://claude.com/claude-code") from error
    errors = []

    def send():
        try:
            child.stdin.write(text)
            child.stdin.close()
        except BrokenPipeError:
            pass

    helpers = [threading.Thread(target=send, daemon=True), threading.Thread(target=lambda: errors.append(child.stderr.read()), daemon=True)]
    for helper in helpers:
        helper.start()
    clock = threading.Timer(timeout, child.kill) if timeout else None
    if clock:
        clock.start()
    try:
        for line in child.stdout:
            try:
                message = json.loads(line)
            except ValueError:
                continue
            if isinstance(message, dict):
                on_message(message)
        child.wait()
    finally:
        if clock:
            clock.cancel()
        if child.poll() is None:
            child.kill()
            child.wait()
        for helper in helpers:
            helper.join(5)
        child.stdout.close()
        child.stderr.close()
    return "".join(errors)


def agent(prompt, instructions, cwd=None, tools="", schema=None, model=WORKER, budget=1, on_activity=lambda activity: None):
    """Returns (output, usage)."""
    args = [
        "-p", "--output-format", "stream-json", "--verbose",
        "--model", model,
        "--system-prompt", instructions,
        "--restricted", "--tools", tools, "--permission-mode", "acceptEdits",
        "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
        "--max-budget-usd", str(budget),
    ]
    if schema:
        args += ["--json-schema", json.dumps(schema)]
    final = {}

    def short(path=""):
        return os.path.relpath(path, cwd) if cwd and os.path.isabs(path) else path

    def read(message):
        if message.get("type") == "result":
            final.update(message)
        if message.get("type") != "assistant":
            return
        for part in message.get("message", {}).get("content") or []:
            if part.get("type") == "text" and not schema:
                on_activity({"kind": "say", "text": part["text"]})
            if part.get("type") != "tool_use":
                continue
            name, given = part["name"], part["input"]
            file = short(given.get("file_path", ""))
            if name == "Read":
                on_activity({"kind": "read", "file": file})
            elif name in ("Glob", "Grep"):
                on_activity({"kind": "search", "text": given.get("pattern")})
            elif name == "Edit":
                on_activity({"kind": "edit", "file": file, "before": given.get("old_string"), "after": given.get("new_string")})
            elif name == "Write":
                on_activity({"kind": "write", "file": file, "after": given.get("content")})

    errors = stream(args, prompt, read, cwd=cwd)
    if not final:
        raise AgentError(errors.strip()[:400] or "The agent stopped without an answer")
    models = final.get("modelUsage") or {}
    usage = {
        "model": max(models, key=lambda name: models[name].get("costUSD", 0)) if models else model,
        "usd": final.get("total_cost_usd") or 0,
        "seconds": tidy((final.get("duration_ms") or 0) / 1000),
        "turns": final.get("num_turns"),
    }
    if final.get("is_error") or (schema and not final.get("structured_output")):
        reached = final.get("subtype") == "error_max_budget_usd"
        raise AgentError("An agent reached its spending limit" if reached else str(final.get("result") or final.get("subtype"))[:400], usage)
    return (final["structured_output"] if schema else final.get("result")), usage
