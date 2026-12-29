// node factory/cli.mjs renewal-desk      builds one of the saved requests
// node factory/cli.mjs --run renewal-desk "Which renewals are at risk?"      runs a finished team
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSystem } from "./build.mjs";
import { runTeam } from "./team.mjs";

const root = join(import.meta.dirname, "..");
const [first, ...more] = process.argv.slice(2);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));

if (first === "--run") {
  const [id, ...ask] = more;
  const { blueprint } = read(join(root, "systems", id, "record.json"));
  const out = await runTeam(join(root, "systems", id, "plugin"), id, blueprint, ask.join(" "), { onMove: (m) => console.log(`${(m.t / 1000).toFixed(1)}s  ${m.agent}  ${m.type}  ${m.tool ?? ""}`) });
  console.log(JSON.stringify(out.result, null, 2));
} else {
  const file = join(root, "factory/requests", `${first}.json`);
  if (!existsSync(file)) {
    console.error("Say which request to build: renewal-desk, launch-crew or partner-desk");
    process.exit(1);
  }
  const say = { request: () => "Request received", making: (e) => `${e.maker} starts ${e.part}`, made: (e) => `${e.maker} finished ${e.part} ($${e.usd.toFixed(2)}, ${e.seconds}s)`, "sent-back": (e) => `Sent back: ${e.part}\n    ${e.problems.join("\n    ")}`, blueprint: (e) => `Blueprint: ${e.blueprint.name}`, tests: (e) => `${e.count} tests written`, "part-tests": (e) => `Part tests: ${e.results.filter((r) => r.ok).length} of ${e.results.length}`, run: (e) => `Team test ${e.scenario}: ${e.passed} of ${e.total} ($${e.usd.toFixed(2)}, ${e.seconds}s) ${e.error ?? ""}`, repair: (e) => `Repair: ${e.cause} -> ${e.change}`, reused: (e) => `Reused ${e.from}`, finished: (e) => `${e.outcome}. ${e.reason}` };
  const record = await buildSystem(read(file), { emit: (e) => say[e.type] && console.log(`${(e.t / 1000).toFixed(0).padStart(4)}s  ${say[e.type](e)}`) });
  console.log(`$${record.usd.toFixed(2)}, ${Math.round(record.seconds)} seconds`);
  process.exit(record.outcome === "released" ? 0 : 1);
}
