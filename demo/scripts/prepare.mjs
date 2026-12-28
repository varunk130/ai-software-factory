import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exportRun } from "./export.mjs";

const root = join(import.meta.dirname, "../..");
const out = join(import.meta.dirname, "../public");
for (const d of ["builds", "runs"]) {
  rmSync(join(out, d), { recursive: true, force: true });
  mkdirSync(join(out, d), { recursive: true });
}
cpSync(join(root, "products/purchase-approvals"), join(out, "builds/base/purchase-approvals"), { recursive: true });

const ids = readdirSync(join(root, "runs")).filter((id) => existsSync(join(root, "runs", id, "record.json")));
for (const id of ids) exportRun(join(root, "runs", id), out, id);

const skills = readdirSync(join(root, "skills")).filter((s) => existsSync(join(root, "skills", s, "SKILL.md"))).map((id) => {
  const text = readFileSync(join(root, "skills", id, "SKILL.md"), "utf8");
  return { id, description: text.match(/^description: (.*)$/m)[1], body: text.replace(/^---[\s\S]*?---\s*/, "") };
});
writeFileSync(join(out, "runs/skills.json"), JSON.stringify(skills));
cpSync(join(root, "experiments/wrong-rule/results.json"), join(out, "runs/wrong-rule.json"));
console.log(`Prepared ${ids.length} runs and ${skills.length} skills`);
