#!/usr/bin/env node
// Usage:
//   node app-line/factory/cli.mjs <request id> [--accept-recommended]
//   node app-line/factory/cli.mjs --idea "what someone needs" [--accept-recommended]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { runRequest } from "./run.mjs";
import { ownIdea } from "./idea.mjs";

const root = join(import.meta.dirname, "..");
const args = process.argv.slice(2);
const auto = args.includes("--accept-recommended");
const idea = args.includes("--idea") ? args[args.indexOf("--idea") + 1] : null;
const id = args.find((a) => !a.startsWith("--") && a !== idea);
const file = id && /^[\w-]+$/.test(id) && join(root, "requests", id + ".json");

if (!idea && !(file && existsSync(file))) {
  console.log("Requests you can run:\n" + readdirSync(join(root, "requests")).map((f) => "  " + f.replace(".json", "")).join("\n") + '\n\nOr start from your own idea:\n  node app-line/factory/cli.mjs --idea "An app that..."');
  process.exit(id ? 1 : 0);
}
const request = idea ? ownIdea(idea) : JSON.parse(readFileSync(file, "utf8"));
const outDir = join(root, auto && !idea ? "runs" : "live-runs", request.id);
const io = auto ? null : createInterface({ input: process.stdin, output: process.stdout });
const time = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

const result = await runRequest(request, {
  outDir,
  emit(e) {
    const line = {
      "agent-start": () => `${e.agent} started`,
      "agent-done": () => `${e.agent} finished in ${e.seconds}s, $${e.usd.toFixed(2)} (${e.model})`,
      "request-check": () => `Request check: ${e.check.verdict}. ${e.check.reason}`,
      spec: () => `Specification: ${e.spec.product}, ${e.spec.rules.length} rules\n${e.spec.rules.map((r) => `         ${r.id} ${r.rule}`).join("\n")}\n${e.spec.decisions.map((d) => `         ? ${d.question} ${d.recommended}`).join("\n")}`,
      "checks-locked": () => `Checks locked: ${e.today.map((g) => `${g.name} ${g.tests.length}`).join(", ")}`,
      built: () => `Built: ${e.changed.join(", ")}`,
      checked: () => e.results.map((g) => `${g.name} ${g.tests.filter((t) => t.ok).length}/${g.tests.length}${g.tests.filter((t) => !t.ok).map((t) => `\n           failed: ${t.name} (${t.error?.message?.split("\n")[0]})`).join("")}`).join("\n         "),
      settled: () => `Referee: ${e.rulings.map((r) => `\n         ${r.fault} is wrong: ${r.check}\n           ${r.why}${r.newRule ? `\n           new rule: ${r.newRule}` : ""}`).join("")}`,
      reviewed: () => `Review: ${e.problems.length ? e.problems.map((p) => `\n         ${p.severity}${p.proven ? ", proven" : ", not proven"}: ${p.title}`).join("") : "no problems found"}`,
      released: () => `Released ${e.release.product} ${e.release.version}`,
      decision: () => `Decision (${e.owner}): ${e.choice}, by ${e.by}`,
      finished: () => `${e.outcome}: ${e.reason}`,
    }[e.type];
    if (line) console.log(`${time(e.t)}  ${line()}`);
  },
  async decide(q) {
    if (auto) return { choice: q.recommended, by: "recording" };
    console.log(`\n${q.question}`);
    q.options.forEach((o, i) => console.log(`  ${i + 1}. ${o.label}${o.id === q.recommended ? " (suggested)" : ""}`));
    for (;;) {
      const pick = q.options[Number(await io.question("Your choice: ")) - 1];
      if (pick) return { choice: pick.id, by: "person" };
    }
  },
});
io?.close();
console.log(`\nSaved to ${outDir.replace(root + "/", "")}. Model use: $${result.spent.toFixed(2)} at list price.`);
