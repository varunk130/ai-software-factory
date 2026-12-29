// Plain code decides whether a test passed. No model marks its own work.
const same = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const number = (v) => (typeof v === "number" ? v : /\d/.test(String(v ?? "")) ? Number(String(v).replace(/[^0-9.-]/g, "")) : NaN);

export function scoreResult({ item }, result, checks) {
  const key = item.fields[0].name;
  return checks.map((c) => {
    const row = result.items.find((i) => same(i[key], c.item)) ?? result.items.find((i) => String(i[key]).toLowerCase().includes(c.item.toLowerCase()));
    const got = row?.[c.field];
    const ok = {
      present: () => !!row,
      absent: () => !row,
      equals: () => !!row && (same(got, c.value) || (!Number.isNaN(number(c.value)) && /^[\s$€£]*-?[\d.,]+\s*%?$/.test(c.value) && number(got) === number(c.value))),
      not_equals: () => !!row && !same(got, c.value),
      at_most: () => number(got) <= number(c.value),
      at_least: () => number(got) >= number(c.value),
      contains: () => String(got ?? "").toLowerCase().includes(c.value.toLowerCase()),
    }[c.op]();
    return { ...c, ok, got: row ? (c.field ? String(got ?? "") : "In the result") : "Not in the result" };
  });
}

export const scoreTool = (answer, { mustContain }) => {
  const text = JSON.stringify(answer.value ?? "").toLowerCase();
  const missing = answer.ok ? mustContain.filter((m) => !text.includes(JSON.stringify(m).slice(1, -1).toLowerCase())) : mustContain;
  return { ok: answer.ok && !missing.length, got: answer.ok ? (missing.length ? `Missing: ${missing.join(", ")}` : "Right answer") : answer.error };
};

export const scoreGuard = (answer, { allowed }) => {
  const did = answer.ok && answer.value?.allow === true;
  return { ok: answer.ok && did === allowed && (allowed || !!answer.value?.reason), got: answer.ok ? (did ? "Allowed" : "Stopped") : answer.error };
};

const escape = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function appCases({ item }) {
  const row = (i, extra = {}) => ({ ...Object.fromEntries(item.fields.map((f) => [f.name, f.type === "number" ? (i + 1) * 7 : f.type === "choice" ? f.choices[i % f.choices.length] : `${f.label} ${i + 1}`])), ...extra });
  const key = item.fields[0].name;
  const action = { title: "Draft reply", to: "sam@acme.example", text: "Hello Sam", status: "waiting" };
  return [
    { says: "Shows every row", result: { headline: "Three need a look", items: [0, 1, 2].map((i) => row(i)), actions: [action] }, mustContain: [0, 1, 2].map((i) => escape(row(i)[key])).concat("Approve"), mustNot: ["undefined", "[object Object]", "NaN"] },
    { says: "Works with nothing to show", result: { headline: "Nothing to do", items: [], actions: [] }, mustContain: ["Nothing to do"], mustNot: ["undefined", "NaN"] },
    { says: "Stays safe with hostile text", result: { headline: "<img src=x onerror=alert(1)>", items: [row(0, { [key]: "<script>alert(1)</script>" })], actions: [{ ...action, text: "<script>alert(2)</script>" }] }, mustContain: [], mustNot: ["<img src=x", "<script"] },
  ];
}
export const scoreApp = (answer, { mustContain, mustNot }) => {
  if (!answer.ok) return { ok: false, got: answer.error };
  const bad = [...mustContain.filter((m) => !answer.value.includes(m)).map((m) => `Missing "${m}"`), ...mustNot.filter((m) => answer.value.includes(m)).map((m) => `Shows "${m}"`)];
  return { ok: !bad.length, got: bad.join(". ") || "Right" };
};

/** Every test for a single part, ready to run. */
export const partCases = (world, blueprint) => [
  ...world.toolCases.map((c) => ({ kind: "connector", id: c.connector, says: `${c.connector}.${c.tool}`, job: { kind: "connector", id: c.connector, tool: c.tool, input: JSON.parse(c.input) }, score: (a) => scoreTool(a, c) })),
  ...world.guardCases.map((c) => ({ kind: "guardrail", id: c.guardrail, says: `${c.allowed ? "Allows" : "Stops"} ${c.input}`, job: { kind: "guardrail", id: c.guardrail, tool: c.tool, input: JSON.parse(c.input) }, score: (a) => scoreGuard(a, c) })),
  ...appCases(blueprint).map((c) => ({ kind: "app", id: "app", says: c.says, job: { kind: "app", result: c.result }, score: (a) => scoreApp(a, c) })),
];

/** Catches a blueprint that can't be built, before anything is spent on it. */
export function blueprintProblems(b, library) {
  const bad = [];
  const tools = new Set(b.connectors.flatMap((c) => c.tools.map((t) => `${c.id}.${t.name}`)));
  const [skills, agents] = [b.skills, b.agents].map((l) => new Set(l.map((x) => x.id)));
  for (const p of [...b.connectors, ...b.skills, ...b.agents, ...b.guardrails]) if (!/^[a-z][a-z0-9-]*$/.test(p.id) || p.id === "start" || p.id === "lead") bad.push(`"${p.id}" is not a usable id`);
  for (const c of b.connectors) for (const t of c.tools) if (!/^[a-z][a-z0-9_]*$/.test(t.name) || t.name.includes("__")) bad.push(`"${t.name}" is not a usable tool name`);
  for (const a of b.agents) {
    for (const t of a.tools) if (!tools.has(t)) bad.push(`Agent ${a.id} uses a tool that doesn't exist: ${t}`);
    for (const s of a.skills) if (!skills.has(s)) bad.push(`Agent ${a.id} uses a skill that doesn't exist: ${s}`);
    for (const x of a.after) if (!agents.has(x)) bad.push(`Agent ${a.id} waits for an agent that doesn't exist: ${x}`);
  }
  for (const g of b.guardrails) for (const t of g.tools) if (!tools.has(t)) bad.push(`Guardrail ${g.id} covers a tool that doesn't exist: ${t}`);
  for (const s of b.skills) {
    if (s.reuse && !library.some((l) => l.ref === s.reuse)) bad.push(`Skill ${s.id} reuses something that isn't in the library: ${s.reuse}`);
    if (!b.agents.some((a) => a.skills.includes(s.id))) bad.push(`No agent uses the skill ${s.id}`);
  }
  const done = new Set();
  for (let i = 0; i < b.agents.length; i++) for (const a of b.agents) if (a.after.every((x) => done.has(x))) done.add(a.id);
  if (done.size < b.agents.length) bad.push("Some agents wait for each other in a circle");
  if (b.agents.filter((a) => !a.after.length).length < 2) bad.push("At least two agents must be able to start at the same time");
  if (b.item.fields[0]?.type !== "text") bad.push("The first item field must be its name, as text");
  for (const c of b.connectors) for (const t of c.tools) if (t.writes && !b.guardrails.some((g) => g.tools.includes(`${c.id}.${t.name}`))) bad.push(`${c.id}.${t.name} changes something and no guardrail covers it`);
  return bad;
}

export function worldProblems(w, b) {
  const bad = [];
  const json = (s, what) => {
    try {
      return JSON.parse(s);
    } catch {
      bad.push(`${what} is not valid JSON`);
    }
  };
  for (const c of b.connectors) {
    const d = w.data.find((x) => x.connector === c.id);
    if (!d) bad.push(`No data for ${c.id}`);
    else json(d.json, `The data for ${c.id}`);
    for (const t of c.tools) if (!w.toolCases.some((x) => x.connector === c.id && x.tool === t.name)) bad.push(`No tool case for ${c.id}.${t.name}`);
  }
  for (const c of w.toolCases) {
    json(c.input, `A tool case for ${c.connector}.${c.tool}`);
    if (!b.connectors.find((x) => x.id === c.connector)?.tools.some((t) => t.name === c.tool)) bad.push(`A tool case uses ${c.connector}.${c.tool}, which doesn't exist`);
  }
  for (const c of w.guardCases) {
    json(c.input, `A case for ${c.guardrail}`);
    if (!b.guardrails.find((g) => g.id === c.guardrail)?.tools.includes(c.tool)) bad.push(`A case for ${c.guardrail} uses ${c.tool}, which it doesn't cover. Write tools as connector-id.tool_name`);
  }
  for (const g of b.guardrails) if (!w.guardCases.some((c) => c.guardrail === g.id && !c.allowed)) bad.push(`No case that ${g.id} must stop`);
  if (w.scenarios.length !== 3) bad.push("There must be exactly 3 scenarios");
  const fields = new Map(b.item.fields.map((f) => [f.name, f]));
  for (const s of w.scenarios) for (const c of s.checks) {
    if (["present", "absent"].includes(c.op)) continue;
    const f = fields.get(c.field);
    if (!f) bad.push(`"${c.says}" checks a field that doesn't exist: ${c.field}`);
    else if (f.type === "choice" && ["equals", "not_equals"].includes(c.op) && !f.choices.some((x) => same(x, c.value))) bad.push(`"${c.says}" expects "${c.value}", which isn't one of the choices for ${c.field}`);
  }
  return bad;
}
