// Can scenarios written from the customer's words catch a specification that is wrong?
// Usage: node experiments/wrong-rule/run.mjs 5
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runChecks } from "../../factory/sandbox.mjs";
import { writeCustomerTests } from "../../factory/stations.mjs";

const here = import.meta.dirname;
const read = (f) => readFileSync(join(here, f), "utf8");
const spec = JSON.parse(read("spec.json"));
const words = read("request.md").split("\n").slice(1).join("\n").trim();
const request = { customer: "Northwind Logistics", from: "through their account manager", words };
const promises = readFileSync(join(here, "../../products/purchase-approvals/PROMISES.md"), "utf8");
// The function list only. The behavior column is left out because it gives away the rules.
const functions = { stateShape: spec.stateChanges, functions: spec.interface.map((i) => ({ signature: i.signature })) };

const tries = Number(process.argv[2] ?? 5);
const rules = (await runChecks(join(here, "build"), { rules: { "rules.test.js": read("rules.test.js") } }))[0].tests;
console.log(`Tests from the rules: ${rules.filter((t) => t.ok).length} of ${rules.length} pass`);

const results = await Promise.all(Array.from({ length: tries }, async (_, i) => {
  const { output, usage } = await writeCustomerTests(request, { interface: functions }, { cwd: here, promises, rulesFile: "src/approvals.js", rulesCode: read("before.js") });
  writeFileSync(join(here, `try-${i + 1}.test.js`), output.file);
  return { try: i + 1, usd: usage.usd, model: usage.model };
}));
writeFileSync(join(here, "calls.json"), JSON.stringify({ date: new Date().toISOString().slice(0, 10), calls: results }, null, 1) + "\n");
await import("./score.mjs");
