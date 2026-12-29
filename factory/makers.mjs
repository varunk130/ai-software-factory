// Every maker gets one page of instructions, only what it needs to know, and a fixed form to fill in.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { agent } from "../app-line/factory/claude.mjs";

export const SMART = "claude-opus-5-6";
export const QUICK = "claude-sonnet-5-6";
const page = (name) => readFileSync(join(import.meta.dirname, "makers", `${name}.md`), "utf8").replace(/^---[\s\S]*?---\s*/, "");

const text = { type: "string" };
const flag = { type: "boolean" };
const list = (items) => ({ type: "array", items });
const object = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const oneOf = (...values) => ({ type: "string", enum: values });
const show = (tag, value) => `<${tag}>\n${typeof value === "string" ? value : JSON.stringify(value, null, 1)}\n</${tag}>`;
const ask = (r) => show("request", `${r.customer}, ${r.from}:\n${r.words}`);
const learned = (lessons) => (lessons.length ? show("lessons_from_earlier_builds", lessons.map((l) => `- ${l.lesson}`).join("\n")) : "");

const make = (name, { left, budget = 1.5, model = QUICK, prompt, schema }) => agent({ instructions: page(name), prompt: prompt.filter(Boolean).join("\n\n"), schema: object(schema), model, budget: Math.max(0.01, Math.min(budget, left)) });

export const BLUEPRINT = {
  name: text,
  does: text,
  connectors: list(object({ id: text, name: text, does: text, tools: list(object({ name: text, does: text, writes: flag, inputs: list(object({ name: text, type: oneOf("string", "number", "boolean"), required: flag, means: text })) })) })),
  skills: list(object({ id: text, name: text, does: text, reuse: text })),
  agents: list(object({ id: text, name: text, does: text, model: oneOf("haiku", "sonnet", "opus"), tools: list(text), skills: list(text), after: list(text), handsBack: text })),
  guardrails: list(object({ id: text, name: text, does: text, rule: text, tools: list(text) })),
  app: object({ name: text, does: text }),
  item: object({ one: text, many: text, fields: list(object({ name: text, label: text, type: oneOf("text", "number", "choice"), choices: list(text), means: text })) }),
};

export const drawBlueprint = (r, { library, lessons, problems, left }) =>
  make("architect", {
    left,
    model: SMART,
    prompt: [ask(r), show("skill_library", library.length ? library : "Empty."), learned(lessons), "Write tool references as `connector-id.tool_name` in agents and guardrails.", problems ? show("fix_these_problems_in_your_last_blueprint", problems) : ""],
    schema: BLUEPRINT,
  });

export const writeWorld = (r, blueprint, { lessons, problems, left }) =>
  make("tester", {
    left,
    model: SMART,
    budget: 2.5,
    prompt: [ask(r), show("blueprint", blueprint), learned(lessons), "`json` and `input` are JSON written as text.", problems ? show("fix_these_problems_in_your_last_answer", problems) : ""],
    schema: {
      data: list(object({ connector: text, json: text })),
      toolCases: list(object({ connector: text, tool: text, input: text, mustContain: list(text) })),
      guardCases: list(object({ guardrail: text, tool: text, input: text, allowed: flag })),
      scenarios: list(object({ id: text, name: text, ask: text, checks: list(object({ says: text, item: text, field: text, op: oneOf("present", "absent", "equals", "not_equals", "at_most", "at_least", "contains"), value: text })) })),
    },
  });

const repair = (problems, before) => (problems ? `${show("your_last_version", before)}\n\n${show("what_went_wrong", problems)}\n\nReturn the corrected version.` : "");

export const makeConnector = (part, data, { problems, before, left }) => make("connector-maker", { left, prompt: [show("connector", part), show("data", data), repair(problems, before)], schema: { code: text } });

export const makeSkill = (r, blueprint, part, { lessons, left }) =>
  make("skill-maker", { left, prompt: [ask(r), show("skill_to_write", part), show("used_by", blueprint.agents.filter((a) => a.skills.includes(part.id)).map(({ name, does, handsBack }) => ({ name, does, handsBack }))), show("final_result_row", blueprint.item), learned(lessons)], schema: { description: text, body: text } });

export const makeAgent = (r, blueprint, part, { lessons, left }) =>
  make("agent-maker", {
    left,
    prompt: [ask(r), show("blueprint", blueprint), part === "lead" ? "Write the instructions for the LEAD agent. It returns the final result in a fixed form: `headline` (the answer in up to 14 words), `items` (one row for each " + blueprint.item.one + " in scope, using the item fields) and `actions` (every message or change that was drafted, with status `waiting`, `done` or `blocked`). Busy people read it, so every text field is one plain sentence or phrase of up to 20 words. Only a draft that will be sent to someone may be longer." : show("agent_to_write", part), learned(lessons)],
    schema: { description: text, body: text },
  });

export const makeGuardrail = (r, blueprint, part, { problems, before, left }) =>
  make("guardrail-maker", { left, prompt: [ask(r), show("guardrail", part), show("tools", blueprint.connectors.flatMap((c) => c.tools.map((t) => ({ tool: `${c.id}.${t.name}`, inputs: t.inputs })))), repair(problems, before)], schema: { code: text } });

export const makeApp = (r, blueprint, { problems, before, left }) =>
  make("app-maker", { left, model: SMART, budget: 2, prompt: [ask(r), show("app", blueprint.app), show("item", blueprint.item), repair(problems, before)], schema: { code: text, style: text } });

export const findCause = (r, blueprint, { parts, work, failed, lessons, left }) =>
  make("fixer", {
    left,
    model: SMART,
    budget: 2,
    prompt: [ask(r), show("blueprint", blueprint), show("parts", parts), show("what_each_agent_did", work), show("failed_tests", failed), learned(lessons), "`part` is the name of a file exactly as listed in parts. `content` replaces everything inside that file."],
    schema: { cause: text, change: text, lesson: text, repairs: list(object({ part: text, content: text })), wrongTests: list(object({ says: text, why: text })) },
  });
