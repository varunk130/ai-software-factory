// Scores the saved scenarios. No model is used, so anyone can repeat it:
//   node experiments/wrong-rule/score.mjs
// A scenario caught the bug if it fails on the broken build and passes once only that bug is fixed.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runChecks } from "../../factory/sandbox.mjs";

const here = import.meta.dirname;
const { date, calls } = JSON.parse(readFileSync(join(here, "calls.json"), "utf8"));
const check = async (build, source) => (await runChecks(join(here, build), { t: { "t.test.js": source } }, { recorded: true }))[0].tests;

const rules = await check("build", readFileSync(join(here, "rules.test.js"), "utf8"));
const tries = [];
for (const f of readdirSync(here).filter((f) => /^try-\d+\.test\.js$/.test(f)).sort()) {
  const source = readFileSync(join(here, f), "utf8");
  const [broken, fixed] = await Promise.all([check("build", source), check("fixed", source)]);
  const failed = broken.filter((t) => !t.ok).map((t) => t.name);
  const passesNow = new Set(fixed.filter((t) => t.ok).map((t) => t.name));
  const by = failed.filter((n) => passesNow.has(n));
  tries.push({ try: Number(f.match(/\d+/)[0]), tests: broken.length, caught: by.length > 0, by, otherFailures: failed.filter((n) => !passesNow.has(n)) });
}
const result = { date, model: calls[0].model, ruleTests: { passed: rules.filter((t) => t.ok).length, total: rules.length }, tries };
writeFileSync(join(here, "results.json"), JSON.stringify(result, null, 1) + "\n");
console.log(`Tests written from the rules: ${result.ruleTests.passed} of ${result.ruleTests.total} pass on the broken build`);
for (const t of tries) console.log(`Try ${t.try}: ${t.caught ? "caught it" : "missed it"}, ${t.by.length} of ${t.tests} scenarios${t.otherFailures.length ? `, ${t.otherFailures.length} other failures` : ""}`);
