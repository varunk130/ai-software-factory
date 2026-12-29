// Puts the parts together as a plugin: a folder of plain files that Claude Code can load.
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const kit = join(import.meta.dirname, "kit");
const put = (dir, file, content) => {
  const full = join(dir, file);
  mkdirSync(join(full, ".."), { recursive: true });
  writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content, null, 2) + "\n");
};
const line = (s) => JSON.stringify(String(s).replace(/\s+/g, " ").trim());

export const toolName = (plugin, ref) => {
  const [connector, tool] = ref.split(".");
  return `mcp__plugin_${plugin}_${connector}__${tool}`;
};

/** made: { connectors: { id: { data, code } }, skills, agents, lead, guardrails, app } */
export function writePlugin(dir, id, blueprint, made) {
  rmSync(dir, { recursive: true, force: true });
  put(dir, ".claude-plugin/plugin.json", { name: id, version: "1.0.0", description: blueprint.does, license: "MIT", author: { name: "AI Software Factory" } });
  put(dir, "README.md", readme(id, blueprint));
  for (const c of blueprint.connectors) {
    put(dir, `connectors/${c.id}/connector.json`, {
      id: c.id,
      name: c.name,
      tools: c.tools.map((t) => ({
        name: t.name,
        description: `${t.does}. ${t.writes ? "Changes something outside the team." : "Reads only."}`,
        inputSchema: { type: "object", properties: Object.fromEntries(t.inputs.map((i) => [i.name, { type: i.type, description: i.means }])), required: t.inputs.filter((i) => i.required).map((i) => i.name) },
      })),
    });
    put(dir, `connectors/${c.id}/data.json`, made.connectors[c.id].data);
    put(dir, `connectors/${c.id}/tools.mjs`, made.connectors[c.id].code);
  }
  put(dir, ".mcp.json", { mcpServers: Object.fromEntries(blueprint.connectors.map((c) => [c.id, { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/kit/connector.mjs", c.id] }])) });
  for (const s of blueprint.skills) put(dir, `skills/${s.id}/SKILL.md`, `---\nname: ${s.id}\ndescription: ${line(made.skills[s.id].description)}\n---\n\n${made.skills[s.id].body.trim()}\n`);
  put(dir, "skills/start/SKILL.md", `---\nname: start\ndescription: ${line(`Starts the ${blueprint.name} team. ${blueprint.does}.`)}\ndisable-model-invocation: true\n---\n\n${made.lead.body.trim()}\n`);
  for (const a of blueprint.agents) {
    const { description, body } = made.agents[a.id];
    // An agent with no tools of its own still needs a tool list, or it would get every tool there is.
    const tools = a.tools.map((t) => toolName(id, t)).join(", ") || "Read";
    put(dir, `agents/${a.id}.md`, `---\nname: ${a.id}\ndescription: ${line(description)}\nmodel: ${a.model}\ntools: ${tools}\n${a.skills.length ? `skills:\n${a.skills.map((s) => `  - ${s}`).join("\n")}\n` : ""}---\n\n${body.trim()}\n`);
  }
  put(dir, "guardrails/guardrails.json", blueprint.guardrails.map(({ id, name, rule, tools }) => ({ id, name, rule, tools })));
  for (const g of blueprint.guardrails) put(dir, `guardrails/${g.id}.mjs`, made.guardrails[g.id].code);
  put(dir, "hooks/hooks.json", { hooks: { PreToolUse: [{ matcher: "mcp__.*", hooks: [{ type: "command", command: 'node "${CLAUDE_PLUGIN_ROOT}/kit/guard.mjs"' }] }] } });
  put(dir, "app/app.mjs", made.app.code);
  put(dir, "app/style.css", made.app.style);
  mkdirSync(join(dir, "kit"));
  for (const f of ["connector.mjs", "guard.mjs", "try.mjs"]) copyFileSync(join(kit, f), join(dir, "kit", f));
}

/** A copy whose guardrails run inside the sandbox. Used for every run the factory does itself. */
export function lockedCopy(from, to, wrap) {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
  rmSync(join(to, ".mcp.json"));
  put(to, "hooks/hooks.json", { hooks: { PreToolUse: [{ matcher: "mcp__.*", hooks: [{ type: "command", command: wrap }] }] } });
}

export const readPart = (dir, file) => readFileSync(join(dir, file), "utf8");

const readme = (id, b) => `# ${b.name}

${b.does}. Built by the AI Software Factory. The company data inside is made up.

## Use it

\`\`\`bash
claude --plugin-dir ./${id}
\`\`\`

Then type \`/${id}:start\` and say what you need.

## What is inside

${[...b.agents.map((a) => `- Agent: ${a.name}. ${a.does}.`), ...b.skills.map((s) => `- Skill: ${s.name}. ${s.does}.`), ...b.connectors.map((c) => `- Connector: ${c.name}. ${c.does}.`), ...b.guardrails.map((g) => `- Guardrail: ${g.name}. ${g.does}.`), `- App: ${b.app.name}. ${b.app.does}.`].join("\n")}

To use real company systems, replace the connectors in \`.mcp.json\` with your own. Keep the tool names the same.
`;
