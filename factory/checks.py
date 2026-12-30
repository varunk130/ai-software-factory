"""Plain code decides whether a test passed. No model marks its own work."""

import json
import math
import re


def text_of(value):
    """Writes a value the way it looks in JSON, so 5.0 and 5 read the same."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def same(a, b):
    return text_of(a).strip().lower() == text_of(b).strip().lower()


def number(value):
    """Text without a digit is not a number. It must never pass as zero."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value
    if not re.search(r"[0-9]", text_of(value)):
        return math.nan
    try:
        return float(re.sub(r"[^0-9.-]", "", text_of(value)))
    except ValueError:
        return math.nan


def _passes(check, row, got):
    op, value = check["op"], check["value"]
    if op == "present":
        return row is not None
    if op == "absent":
        return row is None
    if op == "equals":
        amount = re.fullmatch(r"[\s$€£]*-?[0-9.,]+\s*%?", value)
        return row is not None and (same(got, value) or bool(amount and number(got) == number(value)))
    if op == "not_equals":
        return row is not None and not same(got, value)
    if op == "at_most":
        return number(got) <= number(value)
    if op == "at_least":
        return number(got) >= number(value)
    if op == "contains":
        return value.lower() in text_of(got).lower()
    raise ValueError(f"Unknown check: {op}")


def score_result(blueprint, result, checks):
    key = blueprint["item"]["fields"][0]["name"]
    scored = []
    for check in checks:
        rows = result["items"]
        row = next((r for r in rows if same(r.get(key), check["item"])), None)
        if row is None:
            row = next((r for r in rows if check["item"].lower() in text_of(r.get(key)).lower()), None)
        got = row.get(check["field"]) if row is not None else None
        seen = "Not in the result" if row is None else text_of(got) if check["field"] else "In the result"
        scored.append({**check, "ok": _passes(check, row, got), "got": seen})
    return scored


def score_tool(answer, case):
    if not answer["ok"]:
        return {"ok": False, "got": answer["error"]}
    value = answer.get("value")
    text = json.dumps("" if value is None else value, ensure_ascii=False, separators=(",", ":")).lower()
    missing = [m for m in case["mustContain"] if json.dumps(m, ensure_ascii=False)[1:-1].lower() not in text]
    return {"ok": not missing, "got": f"Missing: {', '.join(missing)}" if missing else "Right answer"}


def score_guard(answer, case):
    if not answer["ok"]:
        return {"ok": False, "got": answer["error"]}
    value = answer.get("value")
    value = value if isinstance(value, dict) else {}
    did = value.get("allow") is True
    return {"ok": did == case["allowed"] and (case["allowed"] or bool(value.get("reason"))), "got": "Allowed" if did else "Stopped"}


def _escape(text):
    return text_of(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def app_cases(blueprint):
    fields = blueprint["item"]["fields"]
    key = fields[0]["name"]

    def row(i, **extra):
        made = {}
        for f in fields:
            made[f["name"]] = (i + 1) * 7 if f["type"] == "number" else f["choices"][i % len(f["choices"])] if f["type"] == "choice" else f"{f['label']} {i + 1}"
        return {**made, **extra}

    action = {"title": "Draft reply", "to": "sam@acme.example", "text": "Hello Sam", "status": "waiting"}
    hostile = "<script>alert(1)</script>"
    return [
        {"says": "Shows every row", "result": {"headline": "Three need a look", "items": [row(i) for i in range(3)], "actions": [action]}, "mustContain": [_escape(row(i)[key]) for i in range(3)] + ["Approve"], "mustNot": ["undefined", "[object Object]", "NaN"]},
        {"says": "Works with nothing to show", "result": {"headline": "Nothing to do", "items": [], "actions": []}, "mustContain": ["Nothing to do"], "mustNot": ["undefined", "NaN"]},
        {"says": "Stays safe with hostile text", "result": {"headline": "<img src=x onerror=alert(1)>", "items": [row(0, **{key: hostile})], "actions": [{**action, "text": "<script>alert(2)</script>"}]}, "mustContain": [], "mustNot": ["<img src=x", "<script"]},
    ]


def score_app(answer, case):
    if not answer["ok"]:
        return {"ok": False, "got": answer["error"]}
    page = answer.get("value")
    if not isinstance(page, str):
        return {"ok": False, "got": "The app didn't return a page"}
    bad = [f'Missing "{m}"' for m in case["mustContain"] if m not in page] + [f'Shows "{m}"' for m in case["mustNot"] if m in page]
    return {"ok": not bad, "got": ". ".join(bad) or "Right"}


def part_cases(world, blueprint):
    """Every test for a single part, ready to run."""
    cases = []
    for c in world["toolCases"]:
        job = {"kind": "connector", "id": c["connector"], "tool": c["tool"], "input": json.loads(c["input"])}
        cases.append({"kind": "connector", "id": c["connector"], "says": f"{c['connector']}.{c['tool']}", "job": job, "score": lambda a, c=c: score_tool(a, c)})
    for c in world["guardCases"]:
        job = {"kind": "guardrail", "id": c["guardrail"], "tool": c["tool"], "input": json.loads(c["input"])}
        cases.append({"kind": "guardrail", "id": c["guardrail"], "says": f"{'Allows' if c['allowed'] else 'Stops'} {c['input']}", "job": job, "score": lambda a, c=c: score_guard(a, c)})
    for c in app_cases(blueprint):
        cases.append({"kind": "app", "id": "app", "says": c["says"], "job": {"kind": "app", "result": c["result"]}, "score": lambda a, c=c: score_app(a, c)})
    return cases


def blueprint_problems(b, library):
    """Catches a blueprint that can't be built, before anything is spent on it."""
    bad = []
    tools = {f"{c['id']}.{t['name']}" for c in b["connectors"] for t in c["tools"]}
    skills, agents = {s["id"] for s in b["skills"]}, {a["id"] for a in b["agents"]}
    for p in [*b["connectors"], *b["skills"], *b["agents"], *b["guardrails"]]:
        if not re.fullmatch(r"[a-z][a-z0-9-]*", p["id"]) or p["id"] in ("start", "lead"):
            bad.append(f'"{p["id"]}" is not a usable id')
    for c in b["connectors"]:
        for t in c["tools"]:
            if not re.fullmatch(r"[a-z][a-z0-9_]*", t["name"]) or "__" in t["name"]:
                bad.append(f'"{t["name"]}" is not a usable tool name')
    for a in b["agents"]:
        bad += [f"Agent {a['id']} uses a tool that doesn't exist: {t}" for t in a["tools"] if t not in tools]
        bad += [f"Agent {a['id']} uses a skill that doesn't exist: {s}" for s in a["skills"] if s not in skills]
        bad += [f"Agent {a['id']} waits for an agent that doesn't exist: {x}" for x in a["after"] if x not in agents]
    for g in b["guardrails"]:
        bad += [f"Guardrail {g['id']} covers a tool that doesn't exist: {t}" for t in g["tools"] if t not in tools]
    for s in b["skills"]:
        if s["reuse"] and not any(known["ref"] == s["reuse"] for known in library):
            bad.append(f"Skill {s['id']} reuses something that isn't in the library: {s['reuse']}")
        if not any(s["id"] in a["skills"] for a in b["agents"]):
            bad.append(f"No agent uses the skill {s['id']}")
    done = set()
    for _ in b["agents"]:
        done |= {a["id"] for a in b["agents"] if set(a["after"]) <= done}
    if len(done) < len(b["agents"]):
        bad.append("Some agents wait for each other in a circle")
    if sum(not a["after"] for a in b["agents"]) < 2:
        bad.append("At least two agents must be able to start at the same time")
    fields = b["item"]["fields"]
    if not fields or fields[0]["type"] != "text":
        bad.append("The first item field must be its name, as text")
    for c in b["connectors"]:
        for t in c["tools"]:
            ref = f"{c['id']}.{t['name']}"
            if t["writes"] and not any(ref in g["tools"] for g in b["guardrails"]):
                bad.append(f"{ref} changes something and no guardrail covers it")
    return bad


def world_problems(w, b):
    """Catches tests that can't be run against this blueprint."""
    bad = []

    def is_json(text, what):
        try:
            json.loads(text)
        except ValueError:
            bad.append(f"{what} is not valid JSON")

    for c in b["connectors"]:
        data = next((d for d in w["data"] if d["connector"] == c["id"]), None)
        if data is None:
            bad.append(f"No data for {c['id']}")
        else:
            is_json(data["json"], f"The data for {c['id']}")
        for t in c["tools"]:
            if not any(x["connector"] == c["id"] and x["tool"] == t["name"] for x in w["toolCases"]):
                bad.append(f"No tool case for {c['id']}.{t['name']}")
    tools = {(c["id"], t["name"]) for c in b["connectors"] for t in c["tools"]}
    for c in w["toolCases"]:
        is_json(c["input"], f"A tool case for {c['connector']}.{c['tool']}")
        if (c["connector"], c["tool"]) not in tools:
            bad.append(f"A tool case uses {c['connector']}.{c['tool']}, which doesn't exist")
    covers = {g["id"]: g["tools"] for g in b["guardrails"]}
    for c in w["guardCases"]:
        is_json(c["input"], f"A case for {c['guardrail']}")
        if c["tool"] not in covers.get(c["guardrail"], []):
            bad.append(f"A case for {c['guardrail']} uses {c['tool']}, which it doesn't cover. Write tools as connector-id.tool_name")
    for g in b["guardrails"]:
        if not any(c["guardrail"] == g["id"] and not c["allowed"] for c in w["guardCases"]):
            bad.append(f"No case that {g['id']} must stop")
    if len(w["scenarios"]) != 3:
        bad.append("There must be exactly 3 scenarios")
    fields = {f["name"]: f for f in b["item"]["fields"]}
    for s in w["scenarios"]:
        for c in s["checks"]:
            if c["op"] in ("present", "absent"):
                continue
            field = fields.get(c["field"])
            if not field:
                bad.append(f'"{c["says"]}" checks a field that doesn\'t exist: {c["field"]}')
            elif field["type"] == "choice" and c["op"] in ("equals", "not_equals") and not any(same(x, c["value"]) for x in field["choices"]):
                bad.append(f'"{c["says"]}" expects "{c["value"]}", which isn\'t one of the choices for {c["field"]}')
    return bad
