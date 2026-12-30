"""Every maker gets one page of instructions, only what it needs to know, and a fixed form to fill in."""

import json
import re
from pathlib import Path

from .claude import REVIEWER as SMART
from .claude import WORKER as QUICK
from .claude import agent

PAGES = Path(__file__).parent / "makers"


def without_header(page):
    return re.sub(r"\A---.*?---\s*", "", page, count=1, flags=re.S)


TEXT = {"type": "string"}
FLAG = {"type": "boolean"}


def many(items):
    return {"type": "array", "items": items}


def form(**properties):
    return {"type": "object", "properties": properties, "required": list(properties), "additionalProperties": False}


def one_of(*values):
    return {"type": "string", "enum": list(values)}


def show(tag, value):
    return f"<{tag}>\n{value if isinstance(value, str) else json.dumps(value, indent=1, ensure_ascii=False)}\n</{tag}>"


def ask(request):
    return show("request", f"{request['customer']}, {request['from']}:\n{request['words']}")


def learned(lessons):
    return show("lessons_from_earlier_builds", "\n".join(f"- {x['lesson']}" for x in lessons)) if lessons else ""


def make(name, prompt, schema, left, budget=1.5, model=QUICK):
    page = without_header((PAGES / f"{name}.md").read_text("utf-8"))
    return agent("\n\n".join(p for p in prompt if p), page, schema=form(**schema), model=model, budget=max(0.01, min(budget, left)))


FIELD = form(name=TEXT, label=TEXT, type=one_of("text", "number", "choice"), choices=many(TEXT), means=TEXT)
INPUT = form(name=TEXT, type=one_of("string", "number", "boolean"), required=FLAG, means=TEXT)
BLUEPRINT = {
    "name": TEXT,
    "does": TEXT,
    "connectors": many(form(id=TEXT, name=TEXT, does=TEXT, tools=many(form(name=TEXT, does=TEXT, writes=FLAG, inputs=many(INPUT))))),
    "skills": many(form(id=TEXT, name=TEXT, does=TEXT, reuse=TEXT)),
    "agents": many(form(id=TEXT, name=TEXT, does=TEXT, model=one_of("haiku", "sonnet", "opus"), tools=many(TEXT), skills=many(TEXT), after=many(TEXT), handsBack=TEXT)),
    "guardrails": many(form(id=TEXT, name=TEXT, does=TEXT, rule=TEXT, tools=many(TEXT))),
    "app": form(name=TEXT, does=TEXT),
    "item": form(one=TEXT, many=TEXT, fields=many(FIELD)),
}


def draw_blueprint(request, *, library, lessons, problems=None, left):
    return make("architect", [
        ask(request),
        show("skill_library", library or "Empty."),
        learned(lessons),
        "Write tool references as `connector-id.tool_name` in agents and guardrails.",
        show("fix_these_problems_in_your_last_blueprint", problems) if problems else "",
    ], BLUEPRINT, left, model=SMART)


def write_world(request, blueprint, *, lessons, problems=None, left):
    check = form(says=TEXT, item=TEXT, field=TEXT, op=one_of("present", "absent", "equals", "not_equals", "at_most", "at_least", "contains"), value=TEXT)
    return make("tester", [
        ask(request),
        show("blueprint", blueprint),
        learned(lessons),
        "`json` and `input` are JSON written as text.",
        show("fix_these_problems_in_your_last_answer", problems) if problems else "",
    ], {
        "data": many(form(connector=TEXT, json=TEXT)),
        "toolCases": many(form(connector=TEXT, tool=TEXT, input=TEXT, mustContain=many(TEXT))),
        "guardCases": many(form(guardrail=TEXT, tool=TEXT, input=TEXT, allowed=FLAG)),
        "scenarios": many(form(id=TEXT, name=TEXT, ask=TEXT, checks=many(check))),
    }, left, budget=2.5, model=SMART)


def repair(problems, before):
    return f"{show('your_last_version', before)}\n\n{show('what_went_wrong', problems)}\n\nReturn the corrected version." if problems else ""


def make_connector(part, data, *, problems=None, before=None, left):
    return make("connector-maker", [show("connector", part), show("data", data), repair(problems, before)], {"code": TEXT}, left)


def make_skill(request, blueprint, part, *, lessons, left):
    used_by = [{k: a[k] for k in ("name", "does", "handsBack")} for a in blueprint["agents"] if part["id"] in a["skills"]]
    return make("skill-maker", [ask(request), show("skill_to_write", part), show("used_by", used_by), show("final_result_row", blueprint["item"]), learned(lessons)], {"description": TEXT, "body": TEXT}, left)


def make_agent(request, blueprint, part, *, lessons, left):
    lead = (
        "Write the instructions for the LEAD agent. It returns the final result in a fixed form: `headline` (the answer in up to 14 words), "
        f"`items` (one row for each {blueprint['item']['one']} in scope, using the item fields) and `actions` (every message or change that was drafted, "
        "with status `waiting`, `done` or `blocked`). Busy people read it, so every text field is one plain sentence or phrase of up to 20 words. "
        "Only a draft that will be sent to someone may be longer."
    )
    return make("agent-maker", [ask(request), show("blueprint", blueprint), lead if part == "lead" else show("agent_to_write", part), learned(lessons)], {"description": TEXT, "body": TEXT}, left)


def make_guardrail(request, blueprint, part, *, problems=None, before=None, left):
    tools = [{"tool": f"{c['id']}.{t['name']}", "inputs": t["inputs"]} for c in blueprint["connectors"] for t in c["tools"]]
    return make("guardrail-maker", [ask(request), show("guardrail", part), show("tools", tools), repair(problems, before)], {"code": TEXT}, left)


def make_app(request, blueprint, *, problems=None, before=None, left):
    return make("app-maker", [ask(request), show("app", blueprint["app"]), show("item", blueprint["item"]), repair(problems, before)], {"code": TEXT, "style": TEXT}, left, budget=2, model=SMART)


def find_cause(request, blueprint, *, parts, work, failed, lessons, left):
    return make("fixer", [
        ask(request),
        show("blueprint", blueprint),
        show("parts", parts),
        show("what_each_agent_did", work),
        show("failed_tests", failed),
        learned(lessons),
        "`part` is the name of a file exactly as listed in parts. `content` replaces everything inside that file.",
    ], {
        "cause": TEXT,
        "change": TEXT,
        "lesson": TEXT,
        "repairs": many(form(part=TEXT, content=TEXT)),
        "wrongTests": many(form(says=TEXT, why=TEXT)),
    }, left, budget=2, model=SMART)
