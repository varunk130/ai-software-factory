// Runs the whole line with stand-in agents, so the order and the decisions are tested without a model.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runRequest } from "../run.mjs";

const root = join(import.meta.dirname, "../..");
const request = { id: "t", kind: "change", base: "products/purchase-approvals", title: "t", customer: "c", from: "f", words: "w" };
const spec = (rule) => ({
  product: "Purchase approvals", title: "t", problem: "p", rules: [{ id: "R1", rule }], screens: [], leftOut: ["Email"], interface: [], stateChanges: "",
  decisions: [{ question: "How many?", options: ["One", "Two"], recommended: "One", why: "" }],
});
const testFile = (name, value) => `import test from "node:test";\nimport assert from "node:assert/strict";\nimport { ANSWER } from "../src/approvals.js";\ntest("${name}", () => assert.equal(ANSWER, ${value}));\n`;

/** `answers` is what the builder writes on each attempt. The hidden tests want 2. */
function standIns({ answers = [2], verdict = "build", problems = [[]], rulings, log = [] } = {}) {
  const usage = { usd: 0.01, model: "stand-in", seconds: 0, turns: 1 };
  const give = (output) => Promise.resolve({ output, usage });
  let attempt = 0, review = 0;
  return {
    log,
    checkRequest: () => give({ verdict, need: "n", reason: "r", saferOption: "s", reply: "", warnings: [] }),
    writeSpec: (r, o) => (log.push(["spec", o.answers ?? null]), give(spec(o.answers ? "Two" : o.changes ? "Changed" : "One"))),
    writeRuleTests: () => give({ file: testFile("[R1] the rule holds", 2) }),
    writeCustomerTests: () => give({ file: testFile("[Customer] it helps", 2) }),
    build: (r, s, { cwd, feedback }) => {
      log.push(["build", feedback ?? null]);
      const value = answers[Math.min(attempt++, answers.length - 1)];
      cpSync(join(root, request.base, "src/approvals.js"), join(cwd, "src/approvals.js"));
      writeFileSync(join(cwd, "src/approvals.js"), `export const ANSWER = ${value};\n`, { flag: "a" });
      writeFileSync(join(cwd, "tests/new.test.js"), testFile("mine", value));
      return give("done");
    },
    settle: (r, s, { failed }) => (log.push(["settle", failed.length]), give({ rulings: failed.map((f) => ({ check: f.name, fault: rulings ?? "build", why: "w", newRule: "" })) })),
    reviewBuild: () => give({ summary: "s", problems: problems[Math.min(review++, problems.length - 1)] }),
    writeLaunch: () => give({ message: { subject: "", body: "" }, sales: { headline: "", points: [], question: "", answer: "" }, claims: [{ claim: "x", rules: ["R1"], leftOut: [] }] }),
  };
}
async function go(agents, choose = {}, options = {}) {
  const asked = [];
  const decide = async (q) => (asked.push(q), { choice: q.recommended, by: "person", ...choose[q.station]?.(q, asked) });
  const outDir = mkdtempSync(join(tmpdir(), "line-"));
  Object.assign(asked, { outDir });
  const { events, outcome, spent } = await runRequest(request, { decide, outDir, agents, ...options });
  return { events, outcome, outDir, spent, asked: asked.map((q) => q.station), of: (type) => events.filter((e) => e.type === type) };
}

test("a good build goes from request to customer message, and a person decides four times", async () => {
  const r = await go(standIns());
  assert.equal(r.outcome, "released");
  assert.deepEqual(r.asked, ["choose", "specify", "approve", "tell"]);
  assert.deepEqual(r.of("released")[0].release.rulesProven, ["R1"]);
});

test("different answers rewrite the rules, and the person approves the new version", async () => {
  const agents = standIns();
  let first = true;
  const r = await go(agents, { specify: () => (first ? ((first = false), { answers: ["Two"] }) : {}) });
  assert.deepEqual(r.asked, ["choose", "specify", "specify", "approve", "tell"]);
  assert.deepEqual(agents.log.filter(([k]) => k === "spec")[1][1], [{ question: "How many?", answer: "Two" }]);
  const last = r.of("spec").at(-1);
  assert.equal(last.spec.decisions[0].recommended, "Two");
  assert.ok(last.t <= r.of("checks-locked")[0].t);
});

test("a refused request never reaches a builder", async () => {
  const agents = standIns({ verdict: "refuse" });
  assert.equal((await go(agents)).outcome, "declined");
  assert.deepEqual(agents.log, []);
});

test("a failed check goes back as behavior, without the test's code", async () => {
  const agents = standIns({ answers: [1, 2] });
  const r = await go(agents);
  assert.equal(r.outcome, "released");
  assert.equal(r.of("released")[0].release.attempts, 2);
  const feedback = agents.log.filter(([k]) => k === "build")[1][1];
  assert.match(feedback, /the rule holds/);
  assert.doesNotMatch(feedback, /assert|import|ANSWER/);
});

test("three failed attempts hold the release", async () => {
  const r = await go(standIns({ answers: [1] }));
  assert.equal(r.outcome, "held");
  assert.equal(r.of("built").length, 3);
  assert.equal(r.of("released").length, 0);
});

test("a proven review problem sends the build back, and an unproven one doesn't", async () => {
  const problem = (name, value) => ({ severity: "critical", title: name, whatGoesWrong: "w", proof: testFile(name, value) });
  const proven = await go(standIns({ answers: [2, 2], problems: [[problem("proven", 3)], []] }));
  assert.ok(proven.of("built").length > 1);
  const unproven = await go(standIns({ problems: [[problem("unproven", 2)]] }));
  assert.equal(unproven.outcome, "released");
  assert.equal(unproven.of("built").length, 1);
});

test("a rule changed after the referee's ruling is approved again before it counts", async () => {
  const agents = standIns({ rulings: "rule" });
  let tries = 0;
  agents.writeRuleTests = () => Promise.resolve({ output: { file: testFile("[R1] the rule holds", tries++ ? 2 : 9) }, usage: { usd: 0, model: "stand-in", seconds: 0, turns: 1 } });
  const r = await go(agents);
  assert.equal(r.outcome, "released");
  assert.deepEqual(r.asked, ["choose", "specify", "check", "specify", "approve", "tell"]);
  assert.equal(r.of("spec").at(-1).spec.rules[0].rule, "Changed");
  assert.equal(r.of("checks-locked").length, 2);
});

test("a build that is edited while approval is waiting isn't released", async () => {
  const r = await go(standIns(), { approve: (q, asked) => (writeFileSync(join(asked.outDir, "attempt-1/src/approvals.js"), "export const ANSWER = 3;\n"), {}) });
  assert.equal(r.outcome, "stopped");
  assert.equal(r.of("released").length, 0);
  assert.equal(existsSync(join(r.outDir, "product")), false);
});

test("the released files are the ones that were approved", async () => {
  const r = await go(standIns());
  assert.equal(r.of("released")[0].release.build, r.of("built").at(-1).fingerprint);
  assert.equal(readFileSync(join(r.outDir, "product/src/approvals.js"), "utf8"), readFileSync(join(r.outDir, "attempt-1/src/approvals.js"), "utf8"));
});

test("a function that never answers holds the release", async () => {
  const agents = standIns();
  const { build } = agents;
  agents.build = async (r, s, o) => {
    const done = await build(r, s, o);
    writeFileSync(join(o.cwd, "src/approvals.js"), "export const later = () => new Promise(() => {});\nexport const ANSWER = 2;\n");
    return done;
  };
  const two = `import test from "node:test";\nimport assert from "node:assert/strict";\nimport * as product from "../src/approvals.js";\ntest("[R1] one", () => assert.equal(product.ANSWER, 2));\ntest("[R1] two", async () => assert.equal(await product.later(), 9));\n`;
  agents.writeRuleTests = () => Promise.resolve({ output: { file: two }, usage: { usd: 0, model: "stand-in", seconds: 0, turns: 1 } });
  const r = await go(agents, {}, { timeout: 1500 });
  assert.equal(r.outcome, "held");
  assert.equal(r.of("released").length, 0);
});

test("only a person can set a hidden check aside", async () => {
  const wrong = () => standIns({ answers: [1], rulings: "check" });
  const alone = await go(wrong(), { check: () => ({ by: "recording" }) });
  assert.equal(alone.outcome, "stopped");
  const person = await go(wrong());
  assert.equal(person.outcome, "released");
  assert.equal(person.of("released")[0].release.checksSetAside.length, 2);
});

test("a build made before the last rule change can't be released", async () => {
  const agents = standIns({ answers: [1, 1, 1] });
  let ruling = 0;
  agents.settle = (r, s, { failed }) => Promise.resolve({ output: { rulings: failed.map((f) => ({ check: f.name, fault: ruling > 1 ? "rule" : "build", why: "w", newRule: "R1" })) }, usage: { usd: (ruling++, 0), model: "stand-in", seconds: 0, turns: 1 } });
  const r = await go(agents, { approve: () => ({ choice: "accept" }) });
  assert.equal(r.outcome, "held");
  assert.ok(!r.asked.includes("approve"));
});

test("small proven problems are kept in the release record", async () => {
  const small = { severity: "minor", title: "small", whatGoesWrong: "w", proof: testFile("small", 3) };
  const r = await go(standIns({ problems: [[small]] }));
  assert.equal(r.outcome, "released");
  assert.deepEqual(r.of("released")[0].release.openProblems.map((p) => p.title), ["small"]);
});

test("each call is told what is left, and the job stops once the limit is passed", async () => {
  const agents = standIns();
  const left = [];
  const { build } = agents;
  agents.build = async (r, s, o) => (left.push(o.left), { ...(await build(r, s, o)), usage: { usd: 0.5, model: "stand-in", seconds: 0, turns: 1 } });
  const r = await go(agents, {}, { maxSpend: 0.3 });
  assert.equal(r.outcome, "stopped");
  assert.ok(left[0] < 0.3 && left[0] > 0);
  assert.equal(r.of("built").length, 0);
});
