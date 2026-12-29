// Reruns every recorded check against every recorded build and compares the results. No model is used.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { folderFingerprint } from "./line.mjs";
import { readTests, runChecks } from "./sandbox.mjs";

const root = join(import.meta.dirname, "..");
let wrong = 0, total = 0;
for (const id of readdirSync(join(root, "runs")).filter((d) => existsSync(join(root, "runs", d, "record.json")))) {
  const dir = join(root, "runs", id);
  const { events, request } = JSON.parse(readFileSync(join(dir, "record.json"), "utf8"));
  // A rule can change during a job, so each attempt is checked with the tests that were locked at the time.
  let locked = {};
  const proofs = {};
  for (const e of events) {
    if (e.type === "checks-locked") locked = e.files;
    if (e.type === "built" && folderFingerprint(join(dir, `attempt-${e.attempt}`)) !== e.fingerprint) {
      console.log(`${id}, attempt ${e.attempt}: the files are not the ones that were recorded`);
      wrong++;
    }
    if (e.type === "checked") {
      const build = join(dir, `attempt-${e.attempt}`);
      const now = await runChecks(build, {
        "House checks": { "house.test.js": readFileSync(join(root, "factory/house/house.test.js"), "utf8") },
        "Existing tests": readTests(join(root, request.base, "tests")),
        "Builder's own tests": readTests(join(build, "tests")),
        "Rule tests": { "rules.test.js": locked["rules.test.js"] },
        "Customer scenarios": { "customer.test.js": locked["customer.test.js"] },
        ...(Object.keys(proofs).length ? { "Earlier review problems": { ...proofs } } : {}),
      }, { recorded: true });
      const list = (groups) => new Map(groups.filter((g) => g.name !== "File checks").flatMap((g) => g.tests.map((t) => [g.name + "\n" + t.name, t.ok])));
      const recorded = list(e.results), reran = list(now);
      const tests = [...new Set([...recorded.keys(), ...reran.keys()])];
      const different = tests.filter((k) => recorded.get(k) !== reran.get(k));
      total += tests.length;
      wrong += different.length;
      console.log(`${id}, attempt ${e.attempt}: ${tests.length - different.length} of ${tests.length} match the recording`);
      different.forEach((k) => console.log("  different: " + k.replace("\n", ", ")));
    }
    if (e.type === "reviewed") for (const p of e.problems) if (p.proven && p.severity !== "minor") proofs[p.file] = p.proof;
  }
}
console.log(wrong ? `${wrong} results are different` : `All ${total} results match`);
process.exit(wrong || !total ? 1 : 0);
