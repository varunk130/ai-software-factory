"""Runs a finished agent team in Claude Code and writes down every move it makes."""

import json
import re
import shlex
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

from .claude import AgentError, stream, tidy
from .makers import QUICK, without_header
from .plugin import locked_copy, tool_name
from .sandbox import CAN_LOCK_DOWN, CLEAN, SANDBOX, command, node, profile


def try_parts(plugin_dir, jobs, recorded=False):
    """Runs code the factory wrote, with no network and nothing to read but the plugin folder.

    recorded: the code is already saved in this repository, so it may be rerun without the macOS sandbox.
    """
    if not CAN_LOCK_DOWN and not recorded:
        raise RuntimeError("New parts only run on macOS, where the system can lock them down.")
    box = Path(plugin_dir).resolve()
    args = ["--permission", f"--allow-fs-read={box}", "--max-old-space-size=256", str(box / "kit/try.mjs")]
    try:
        ran = subprocess.run(command(box, args), input=json.dumps(jobs), cwd=box, env=CLEAN, timeout=15, capture_output=True, encoding="utf-8", errors="replace")
        out, err = ran.stdout, ran.stderr
    except subprocess.TimeoutExpired:
        out, err = "", "The part ran for too long"
    try:
        answers = json.loads(out.split("\u0001")[-1])
        if isinstance(answers, list) and len(answers) == len(jobs):
            return answers
    except ValueError:
        pass
    return [{"ok": False, "error": (err or "The part stopped without an answer")[:300]} for _ in jobs]


def result_schema(blueprint):
    def field(f):
        if f["type"] == "number":
            return {"type": ["number", "null"]}
        return {"type": "string", "enum": f["choices"]} if f["type"] == "choice" else {"type": "string"}

    def form(properties):
        return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}

    text = {"type": "string"}
    return form({
        "headline": text,
        "items": {"type": "array", "items": form({f["name"]: field(f) for f in blueprint["item"]["fields"]})},
        "actions": {"type": "array", "items": form({"title": text, "to": text, "text": text, "status": {"type": "string", "enum": ["waiting", "done", "blocked"]}})},
    })


def clip(text, length):
    return text[:length] + "…" if len(text) > length else text


def words(content):
    return content if isinstance(content, str) else "\n".join(c.get("text") or "" for c in content or [])


def run_team(plugin_dir, plugin_id, blueprint, ask, budget=2, on_move=lambda move: None):
    """Returns result, moves, usd and seconds. A move is one thing an agent did, with the time it happened."""
    if not CAN_LOCK_DOWN:
        raise RuntimeError("Agent teams only run on macOS, where the system can lock their code down.")
    base = Path(tempfile.mkdtemp(prefix="factory-team-")).resolve()
    plugin, work, rules = base / "plugin" / plugin_id, base / "work", base / "rules.sb"
    try:
        locked_copy(plugin_dir, plugin, shlex.join([SANDBOX, "-f", str(rules), node(), str(plugin / "kit/guard.mjs")]))
        rules.write_text(profile(plugin), "utf-8")
        work.mkdir()
        servers = {f"plugin_{plugin_id}_{c['id']}": {"command": SANDBOX, "args": ["-f", str(rules), node(), str(plugin / "kit/connector.mjs"), c["id"]]} for c in blueprint["connectors"]}
        lead = without_header((plugin / "skills/start/SKILL.md").read_text("utf-8"))
        team = "\n".join(f"- {plugin_id}:{a['id']} ({a['does']}){', after ' + ' and '.join(a['after']) if a['after'] else ', can start at once'}" for a in blueprint["agents"])
        args = [
            "-p", "--output-format", "stream-json", "--verbose", "--forward-subagent-text",
            "--plugin-dir", str(plugin), "--mcp-config", json.dumps({"mcpServers": servers}), "--strict-mcp-config",
            "--model", QUICK, "--system-prompt", f"{lead}\n\n## Your team\n\nUse these exact names for subagent_type:\n{team}\n\nNever run a teammate in the background. Today is 28 December 2026.",
            "--restricted", "--tools", "Agent,Read", "--allowedTools", "Agent", *(tool_name(plugin_id, f"{c['id']}.{t['name']}") for c in blueprint["connectors"] for t in c["tools"]),
            "--permission-mode", "dontAsk", "--setting-sources", "", "--no-session-persistence",
            "--max-budget-usd", str(max(0.01, budget)), "--json-schema", json.dumps(result_schema(blueprint)),
        ]
        return follow(args, work, plugin_id, ask, on_move)
    finally:
        shutil.rmtree(base, ignore_errors=True)


class Notes:
    """Turns the messages of a running team into a list of moves."""

    def __init__(self, plugin_id, on_move):
        self.began, self.prefix, self.on_move = time.monotonic(), f"mcp__plugin_{plugin_id}_", on_move
        self.moves, self.final = [], {}
        self.calls, self.who, self.said = {}, {}, {}

    def move(self, **what):
        full = {"t": round((time.monotonic() - self.began) * 1000), **what}
        self.moves.append(full)
        self.on_move(full)

    def read(self, message):
        kind, parent = message.get("type"), message.get("parent_tool_use_id")
        if kind == "result":
            self.final = message
        if kind not in ("assistant", "user"):
            return
        agent = self.who.get(parent) if parent else "lead"
        content = (message.get("message") or {}).get("content")
        for part in content if isinstance(content, list) else []:
            if part["type"] == "tool_use":
                self.started(part, agent)
            elif part["type"] == "tool_result":
                self.answered(part)
            elif part["type"] == "text" and kind == "assistant" and parent:
                self.said[parent] = part["text"].strip()

    def started(self, part, agent):
        if part["name"] in ("Agent", "Task"):
            name = str(part["input"].get("subagent_type") or "").split(":")[-1]
            self.who[part["id"]] = name
            self.move(type="start", agent=name, task=clip(part["input"].get("prompt") or "", 1500))
        elif part["name"].startswith(self.prefix):
            tool = part["name"][len(self.prefix):].replace("__", ".", 1)
            self.calls[part["id"]] = {"agent": agent, "tool": tool}
            self.move(type="call", agent=agent, tool=tool, input=part["input"])

    def answered(self, part):
        use, failed = part.get("tool_use_id"), bool(part.get("is_error"))
        text = words(part.get("content"))
        if use in self.calls:
            stop = re.search(r"\[([a-z0-9-]+)\] (.+)", text, re.S)
            if failed and stop:
                self.move(type="stopped", **self.calls[use], guardrail=stop[1], reason=clip(stop[2].strip(), 300))
            else:
                self.move(type="answer", **self.calls[use], ok=not failed, output=clip(text, 1200))
        elif use in self.who:
            report = re.sub(r"\A.*?The report follows:\s*", "", text, count=1, flags=re.S)
            report = re.sub(r"\s*(agentId:|<usage>).*\Z", "", report, count=1, flags=re.S)
            self.move(type="done", agent=self.who[use], ok=not failed, report=clip(self.said.get(use, report.strip()), 4000))


def follow(args, cwd, plugin_id, ask, on_move):
    notes = Notes(plugin_id, on_move)
    errors = stream(args, ask, notes.read, cwd=cwd, timeout=600)
    final = notes.final
    usage = {"usd": final.get("total_cost_usd") or 0, "seconds": tidy(time.monotonic() - notes.began), "models": {name: m.get("costUSD") for name, m in (final.get("modelUsage") or {}).items()}}
    if not final.get("structured_output"):
        reached = final.get("subtype") == "error_max_budget_usd"
        raise AgentError("The team reached its spending limit" if reached else str(final.get("result") or errors or "The team stopped without an answer")[:400], usage, notes.moves)
    return {"result": final["structured_output"], "moves": notes.moves, **usage}
