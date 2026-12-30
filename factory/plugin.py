"""Puts the parts together as a plugin: a folder of plain files that Claude Code can load.

The factory is Python. The parts inside a plugin are JavaScript, because the same code has to run
in the browser (the app) and beside Claude Code (the connectors and guardrails).
"""

import json
import re
import shutil
from pathlib import Path

KIT = Path(__file__).parent / "kit"


def put(folder, file, content):
    full = Path(folder) / file
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_text(content if isinstance(content, str) else json.dumps(content, indent=2, ensure_ascii=False) + "\n", "utf-8")


def one_line(text):
    return json.dumps(re.sub(r"\s+", " ", str(text)).strip(), ensure_ascii=False)


def tool_name(plugin, ref):
    connector, tool = ref.split(".")
    return f"mcp__plugin_{plugin}_{connector}__{tool}"


def hooks(command):
    return {"hooks": {"PreToolUse": [{"matcher": "mcp__.*", "hooks": [{"type": "command", "command": command}]}]}}


def write_plugin(folder, plugin_id, blueprint, made):
    """made: connectors {id: {data, code}}, skills, agents, lead, guardrails, app."""
    folder = Path(folder)
    shutil.rmtree(folder, ignore_errors=True)
    put(folder, ".claude-plugin/plugin.json", {"name": plugin_id, "version": "1.0.0", "description": blueprint["does"], "license": "MIT", "author": {"name": "AI Software Factory"}})
    put(folder, "README.md", readme(plugin_id, blueprint))
    for c in blueprint["connectors"]:
        tools = [{
            "name": t["name"],
            "description": f"{t['does']}. {'Changes something outside the team.' if t['writes'] else 'Reads only.'}",
            "inputSchema": {"type": "object", "properties": {i["name"]: {"type": i["type"], "description": i["means"]} for i in t["inputs"]}, "required": [i["name"] for i in t["inputs"] if i["required"]]},
        } for t in c["tools"]]
        put(folder, f"connectors/{c['id']}/connector.json", {"id": c["id"], "name": c["name"], "tools": tools})
        put(folder, f"connectors/{c['id']}/data.json", made["connectors"][c["id"]]["data"])
        put(folder, f"connectors/{c['id']}/tools.mjs", made["connectors"][c["id"]]["code"])
    put(folder, ".mcp.json", {"mcpServers": {c["id"]: {"command": "node", "args": ["${CLAUDE_PLUGIN_ROOT}/kit/connector.mjs", c["id"]]} for c in blueprint["connectors"]}})
    for s in blueprint["skills"]:
        skill = made["skills"][s["id"]]
        put(folder, f"skills/{s['id']}/SKILL.md", f"---\nname: {s['id']}\ndescription: {one_line(skill['description'])}\n---\n\n{skill['body'].strip()}\n")
    start = one_line(f"Starts the {blueprint['name']} team. {blueprint['does']}.")
    put(folder, "skills/start/SKILL.md", f"---\nname: start\ndescription: {start}\ndisable-model-invocation: true\n---\n\n{made['lead']['body'].strip()}\n")
    for a in blueprint["agents"]:
        agent = made["agents"][a["id"]]
        # An agent with no tools of its own still needs a tool list, or it would get every tool there is.
        tools = ", ".join(tool_name(plugin_id, t) for t in a["tools"]) or "Read"
        skills = "skills:\n" + "\n".join(f"  - {s}" for s in a["skills"]) + "\n" if a["skills"] else ""
        put(folder, f"agents/{a['id']}.md", f"---\nname: {a['id']}\ndescription: {one_line(agent['description'])}\nmodel: {a['model']}\ntools: {tools}\n{skills}---\n\n{agent['body'].strip()}\n")
    put(folder, "guardrails/guardrails.json", [{k: g[k] for k in ("id", "name", "rule", "tools")} for g in blueprint["guardrails"]])
    for g in blueprint["guardrails"]:
        put(folder, f"guardrails/{g['id']}.mjs", made["guardrails"][g["id"]]["code"])
    put(folder, "hooks/hooks.json", hooks('node "${CLAUDE_PLUGIN_ROOT}/kit/guard.mjs"'))
    put(folder, "app/app.mjs", made["app"]["code"])
    put(folder, "app/style.css", made["app"]["style"])
    (folder / "kit").mkdir()
    for file in ("connector.mjs", "guard.mjs", "try.mjs"):
        shutil.copyfile(KIT / file, folder / "kit" / file)


def locked_copy(source, target, guard):
    """A copy whose guardrails run inside the sandbox. Used for every run the factory does itself."""
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(source, target)
    (Path(target) / ".mcp.json").unlink()
    put(target, "hooks/hooks.json", hooks(guard))


def readme(plugin_id, b):
    parts = [
        *(f"- Agent: {a['name']}. {a['does']}." for a in b["agents"]),
        *(f"- Skill: {s['name']}. {s['does']}." for s in b["skills"]),
        *(f"- Connector: {c['name']}. {c['does']}." for c in b["connectors"]),
        *(f"- Guardrail: {g['name']}. {g['does']}." for g in b["guardrails"]),
        f"- App: {b['app']['name']}. {b['app']['does']}.",
    ]
    return f"""# {b['name']}

{b['does']}. Built by the AI Software Factory. The company data inside is made up.

## Use it

```bash
claude --plugin-dir ./{plugin_id}
```

Then type `/{plugin_id}:start` and say what you need.

## What is inside

{chr(10).join(parts)}

To use real company systems, replace the connectors in `.mcp.json` with your own. Keep the tool names the same.
"""
