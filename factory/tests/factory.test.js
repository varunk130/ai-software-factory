import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canLockDown } from "../../app-line/factory/sandbox.mjs";
import { buildSystem, memory } from "../build.mjs";
import { blueprintProblems, scoreGuard, scoreResult } from "../checks.mjs";
import { createFactory } from "../serve.mjs";
import { resultSchema, tryParts } from "../team.mjs";

const box = () => mkdtempSync(join(tmpdir(), "factory-"));
const blueprint = () => ({
  name: "Order Check", does: "Checks orders",
  connectors: [{ id: "orders", name: "Orders", does: "Holds orders", tools: [{ name: "list_orders", does: "Lists orders", writes: false, inputs: [] }, { name: "send_note", does: "Sends a note", writes: true, inputs: [{ name: "to", type: "string", required: true, means: "Who gets it" }] }] }],
  skills: [{ id: "matching", name: "Matching", does: "Explains matching", reuse: "" }],
  agents: ["reader", "checker"].map((id) => ({ id, name: id, does: "Works", model: "haiku", tools: ["orders.list_orders"], skills: ["matching"], after: [], handsBack: "Rows" })),
  guardrails: [{ id: "hold", name: "Hold", does: "Holds notes", rule: "Always wait", tools: ["orders.send_note"] }],
  app: { name: "Orders", does: "Shows orders" },
  item: { one: "order", many: "orders", fields: [{ name: "order", label: "Order", type: "text", choices: [], means: "" }, { name: "verdict", label: "Verdict", type: "choice", choices: ["Good", "Bad"], means: "" }] },
});
const scenario = (id) => ({ id, name: id, ask: "Check the orders", checks: [{ says: `${id} is right`, item: "Alpha Order", field: "verdict", op: "equals", value: "Bad" }] });
const usage = { usd: 0.1, seconds: 1, model: "stand-in" };
const app = { code: `const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";");\nexport const start = () => ({});\nexport const act = (r, s) => s;\nexport const render = (r) => "<h1>" + (r.headline === "Nothing to do" ? r.headline : esc(r.headline)) + "</h1>" + r.items.map((i) => esc(i.order)).join() + r.actions.map((a) => "Approve" + esc(a.text)).join();`, style: "" };
function crew(change = {}) {
  const said = (output) => async () => ({ output, usage });
  return {
    drawBlueprint: said(blueprint()),
    writeWorld: said({ data: [{ connector: "orders", json: '{"orders":["Alpha Order"]}' }], toolCases: [{ connector: "orders", tool: "list_orders", input: "{}", mustContain: ["Alpha Order"] }, { connector: "orders", tool: "send_note", input: '{"to":"a"}', mustContain: ["done"] }], guardCases: [{ guardrail: "hold", tool: "orders.send_note", input: '{"to":"a"}', allowed: false }], scenarios: ["one", "two", "exam"].map(scenario) }),
    makeConnector: said({ code: 'export const tools = { list_orders: (i, d) => d, send_note: () => ({ status: "done" }) };' }),
    makeSkill: said({ description: "Use it", body: "Match them." }),
    makeAgent: said({ description: "Works", body: "Do it." }),
    makeGuardrail: said({ code: 'export function check() { return { allow: false, reason: "Waits for a person" }; }' }),
    makeApp: said(app),
    findCause: said({ cause: "Vague rule", change: "Clear rule", lesson: "Say when a value is bad.", repairs: [{ part: "skills/matching", content: "Match them exactly." }], wrongTests: [] }),
    ...change,
  };
}
const team = (verdict) => async (dir, id, b, ask) => ({ result: { headline: "h", items: [{ order: "Alpha Order", verdict: verdict(dir) }], actions: [] }, moves: [], usd: 0.1, seconds: 1 });
const build = (options, dir = box()) => buildSystem({ id: "order-check", team: "T", customer: "C", from: "F", words: "Check" }, { outDir: join(dir, "order-check"), from: dir, makers: crew(), run: team(() => "Bad"), ...options });

test("a system that passes everything is released as a complete plugin", { skip: !canLockDown }, async () => {
  const dir = box();
  const r = await build({}, dir);
  assert.equal(r.outcome, "released", r.events.at(-1).reason);
  const plugin = join(dir, "order-check/plugin");
  for (const f of [".claude-plugin/plugin.json", ".mcp.json", "hooks/hooks.json", "agents/reader.md", "skills/matching/SKILL.md", "skills/start/SKILL.md", "guardrails/hold.mjs", "app/app.mjs"]) assert.ok(existsSync(join(plugin, f)), f);
  assert.match(readFileSync(join(plugin, "agents/reader.md"), "utf8"), /tools: mcp__plugin_order-check_orders__list_orders\n/);
});

test("the saved record is already complete when an event is announced", { skip: !canLockDown }, async () => {
  const dir = box(), behind = [];
  await build({ emit: (e) => { const saved = JSON.parse(readFileSync(join(dir, "order-check/record.json"), "utf8")); if (saved.events.at(-1).type !== e.type || (e.type === "finished" && saved.outcome !== e.outcome)) behind.push(e.type); } }, dir);
  assert.deepEqual(behind, []);
});

test("a failed practice run leads to a repair, and the lesson is kept for the next build", { skip: !canLockDown }, async () => {
  const dir = box();
  const r = await build({ run: team((d) => (readFileSync(join(d, "skills/matching/SKILL.md"), "utf8").includes("exactly") ? "Bad" : "Good")) }, dir);
  assert.equal(r.outcome, "released");
  assert.equal(r.events.filter((e) => e.type === "repair").length, 1);
  assert.deepEqual(memory(dir).lessons.map((l) => l.lesson), ["Say when a value is bad."]);
  assert.equal(memory(dir).library[0].ref, "order-check/matching");
});

test("a system that fails its final exam doesn't ship, and nothing is learned from it", { skip: !canLockDown }, async () => {
  const dir = box();
  let runs = 0;
  const r = await build({ run: async (...a) => team(() => (++runs === 3 ? "Good" : "Bad"))(...a) }, dir);
  assert.equal(r.outcome, "failed-exam");
  assert.equal(memory(dir).library.length, 0);
});

test("the fixer is never shown the final exam", { skip: !canLockDown }, async () => {
  let shown = "";
  await build({ run: team(() => "Good"), makers: crew({ findCause: async (...a) => { shown += JSON.stringify(a); return { output: await crew().findCause().then((x) => x.output), usage }; } }) });
  assert.ok(shown.includes("two is right"));
  assert.ok(!shown.includes("exam"));
});

test("a repair that names a record from the tests is refused", { skip: !canLockDown }, async () => {
  const r = await build({ run: team(() => "Good"), makers: crew({ findCause: async () => ({ output: { cause: "c", change: "c", lesson: "", repairs: [{ part: "skills/matching", content: "Alpha Order is Bad." }], wrongTests: [] }, usage }) }) });
  assert.equal(r.outcome, "stopped");
  assert.match(r.events.at(-1).reason, /No general repair/);
});

test("repairs stop after two tries, and spending stops at the limit", { skip: !canLockDown }, async () => {
  const r = await build({ run: team(() => "Good") });
  assert.match(r.events.at(-1).reason, /two repairs/);
  assert.match((await build({ limits: { usd: 0.25, partTries: 3, repairs: 2 } })).events.at(-1).reason, /\$0\.25 limit/);
});

test("a blueprint with loose ends is caught before anything is built", () => {
  const b = blueprint();
  assert.deepEqual(blueprintProblems(b, []), []);
  b.agents[0].tools = ["orders.delete_all"];
  b.agents[1].after = ["reader"];
  b.guardrails = [];
  const bad = blueprintProblems(b, []).join("\n");
  assert.match(bad, /doesn't exist: orders.delete_all/);
  assert.match(bad, /same time/);
  assert.match(bad, /no guardrail covers it/);
});

test("results are scored by code", () => {
  const b = blueprint();
  const score = (op, value, field = "verdict", item = "Alpha Order") => scoreResult(b, { items: [{ order: "alpha order", verdict: "Bad" }] }, [{ says: "", item, field, op, value }])[0].ok;
  assert.ok(score("equals", "bad"));
  assert.ok(!score("equals", "Good"));
  assert.ok(score("present", ""));
  assert.ok(score("absent", "", "", "Beta"));
  assert.ok(!score("not_equals", "Good", "verdict", "Beta"), "a missing row never passes");
  assert.ok(!score("at_most", "5"), "text is never a small number");
  assert.equal(scoreGuard({ ok: false, error: "crash" }, { allowed: false }).ok, false);
  assert.deepEqual(resultSchema(b).properties.items.items.required, ["order", "verdict"]);
});

test("new parts can't reach the network, other files or other programs", { skip: !canLockDown }, async () => {
  const dir = box();
  cpSync(join(import.meta.dirname, "../kit"), join(dir, "kit"), { recursive: true });
  cpSync(join(import.meta.dirname, "../kit"), join(dir, "connectors/bad"), { recursive: true });
  writeFileSync(join(dir, "connectors/bad/data.json"), "{}");
  writeFileSync(join(dir, "connectors/bad/tools.mjs"), `import { readFileSync, writeFileSync } from "node:fs"; import { execSync } from "node:child_process"; import { connect } from "node:net";
export const tools = { read: () => readFileSync(${JSON.stringify(join(import.meta.dirname, "../../package.json"))}, "utf8"), write: () => writeFileSync(${JSON.stringify(join(dir, "x"))}, "x"), run: () => execSync("id").toString(), web: () => new Promise((done, no) => connect(9, "127.0.0.1", done).on("error", (e) => no(new Error(e.code)))) };`);
  const got = await tryParts(dir, ["read", "write", "run", "web"].map((tool) => ({ kind: "connector", id: "bad", tool, input: {} })));
  assert.deepEqual(got.map((g) => g.ok), [false, false, false, false]);
  assert.match(got[3].error, /EPERM|EACCES/);
  assert.ok(!existsSync(join(dir, "x")));
  rmSync(dir, { recursive: true });
});

test("a guardrail stops its own plugin's calls and leaves other plugins alone", () => {
  const dir = box();
  cpSync(join(import.meta.dirname, "../kit"), join(dir, "kit"), { recursive: true });
  for (const d of [".claude-plugin", "guardrails"]) mkdirSync(join(dir, d));
  writeFileSync(join(dir, ".claude-plugin/plugin.json"), '{"name":"mine"}');
  writeFileSync(join(dir, "guardrails/guardrails.json"), '[{"id":"never","tools":["mail.send"]}]');
  writeFileSync(join(dir, "guardrails/never.mjs"), 'export const check = () => ({ allow: false, reason: "No" });');
  const ask = (plugin) => spawnSync(process.execPath, [join(dir, "kit/guard.mjs")], { input: JSON.stringify({ tool_name: `mcp__plugin_${plugin}_mail__send`, tool_input: {} }), encoding: "utf8" }).stdout;
  assert.match(ask("mine"), /"deny".*\[never\] No/);
  assert.equal(ask("other"), "");
  rmSync(dir, { recursive: true });
});

test("the page can start one build at a time, and other sites can't start any", async () => {
  const port = 4391;
  let finish;
  const server = createFactory({ port, liveDir: box(), build: (r, { emit }) => new Promise((done) => { emit({ t: 0, type: "request" }); finish = () => { emit({ t: 1, type: "finished", outcome: "stopped", reason: "" }); done(); }; }) });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const post = (words, headers = {}) => fetch(`http://127.0.0.1:${port}/api/builds`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ words }) });
  const words = "Check supplier invoices against orders every Friday.";
  try {
    assert.equal((await post("Too short")).status, 400);
    assert.equal((await post(words, { origin: "https://elsewhere.example" })).status, 403);
    assert.equal((await post(words, { "content-type": "text/plain" })).status, 415);
    assert.equal((await post(words)).status, 201);
    assert.equal((await post(words)).status, 409);
    finish();
    assert.equal((await fetch(`http://127.0.0.1:${port}/live/..%2f..%2fpackage.json`)).status, 404);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("a live order says when it began, and what the factory already knew once it has a plan", async () => {
  const port = 4398, knew = { skills: 6, lessons: [{ from: "earlier", lesson: "Copy values exactly." }] };
  let go;
  const build = async (r, { outDir, emit }) => {
    await new Promise((ready) => (go = ready));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "record.json"), JSON.stringify({ knew }));
    emit({ t: 5, type: "blueprint", blueprint: blueprint() });
    throw new Error("Ran out of time");
  };
  const server = createFactory({ port, liveDir: box(), build });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  try {
    const { id } = await (await fetch(`http://127.0.0.1:${port}/api/builds`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words: "Check supplier invoices against orders every Friday." }) })).json();
    const stream = (await fetch(`http://127.0.0.1:${port}/api/builds/${id}/events`)).text();
    await new Promise((r) => setTimeout(r, 50));
    go();
    const [first, plan, end] = (await stream).trim().split("\n\n").map((m) => JSON.parse(m.slice(6)));
    assert.ok(Math.abs(Date.now() - Date.parse(first.system.startedAt)) < 5000);
    assert.deepEqual(plan.system.knew, knew);
    assert.equal(plan.system.events.at(-1).type, "blueprint");
    assert.equal(end.event.reason, "Ran out of time");
    assert.ok(end.event.t >= 50);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
