// Reruns every part test and rescores every recorded run. Uses no model.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { partCases, scoreResult } from "./checks.mjs";
import { tryParts } from "./team.mjs";

const systems = join(import.meta.dirname, "..", "systems");
const read = (...f) => JSON.parse(readFileSync(join(systems, ...f), "utf8"));
let right = 0, wrong = 0;
const mark = (ok, what) => (ok ? right++ : (wrong++, console.log(`Different: ${what}`)));

for (const id of readdirSync(systems).filter((d) => existsSync(join(systems, d, "record.json")))) {
  const record = read(id, "record.json"), world = read(id, "tests.json"), { blueprint } = record;
  const cases = partCases(world, blueprint);
  const answers = await tryParts(join(systems, id, "plugin"), cases.map((c) => c.job), { recorded: true });
  cases.forEach((c, i) => mark(c.score(answers[i]).ok, `${id}, ${c.says}`));
  for (const e of record.events.filter((x) => x.type === "run")) {
    const run = read(id, e.file);
    const again = scoreResult(blueprint, run.result, run.checks.map(({ ok, got, ...c }) => c));
    again.forEach((c, i) => mark(c.ok === run.checks[i].ok, `${id}, ${e.scenario}: ${c.says}`));
    mark(again.filter((c) => c.ok).length === e.passed, `${id}, ${e.scenario}: the score on record`);
  }
}
console.log(wrong ? `${wrong} of ${right + wrong} results are different` : `All ${right} results match the recordings`);
process.exit(wrong ? 1 : 0);
