// Runs before every connector call. If any guardrail says no, the call never happens.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let text = "";
for await (const chunk of process.stdin) text += chunk;
const { tool_name, tool_input } = JSON.parse(text);
const [, plugin, connector, tool] = tool_name.match(/^mcp__plugin_([a-z0-9-]+)_([a-z0-9-]+)__(\w+)$/) ?? [];
// Another plugin may have a connector with the same name. These rules are only for this one.
if (plugin !== JSON.parse(readFileSync(join(root, ".claude-plugin", "plugin.json"), "utf8")).name) process.exit(0);

const no = (guardrail, reason) => {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `[${guardrail}] ${reason}` } }));
  process.exit(0);
};
for (const { id, tools } of JSON.parse(readFileSync(join(root, "guardrails", "guardrails.json"), "utf8"))) {
  if (!tools.includes(`${connector}.${tool}`)) continue;
  try {
    const { check } = await import(pathToFileURL(join(root, "guardrails", `${id}.mjs`)).href);
    const answer = check(`${connector}.${tool}`, tool_input);
    if (answer?.allow !== true) no(id, answer?.reason ?? "Not allowed");
  } catch {
    no(id, "This guardrail could not run, so the call was stopped");
  }
}
