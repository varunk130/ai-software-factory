// Runs only the last station again for a finished job, and keeps every earlier message in earlier-messages.json.
// The list of open problems in the release record is worked out again from the recorded review.
// Usage: node app-line/factory/retell.mjs <job> "why it was run again"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tellCustomer } from "./run.mjs";

const [id, reason] = process.argv.slice(2);
const dir = join(import.meta.dirname, "../runs", id);
const file = join(dir, "record.json");
const record = JSON.parse(readFileSync(file, "utf8"));
if (record.outcome !== "released" || !reason) throw new Error("Give a released job and a reason");

const cut = record.events.findIndex((e) => e.station === "tell");
const first = record.events.slice(cut);
const events = record.events.slice(0, cut);
const offset = events.at(-1).t, began = Date.now();
const add = (type, station, data) => events.push({ t: offset + Date.now() - began, type, station, ...data });
const spec = events.filter((e) => e.type === "spec").at(-1).spec;
const { release } = events.find((e) => e.type === "released");
const review = events.filter((e) => e.type === "reviewed").at(-1);
release.openProblems = review.problems.filter((p) => p.proven).map((p) => ({ from: "Independent review", title: p.title, detail: p.whatGoesWrong }));
const box = join(tmpdir(), "retell-" + id);
mkdirSync(box, { recursive: true });

const why = await tellCustomer({
  request: record.request, spec, release, box: { cwd: box }, send: add,
  work: async (station, agent, promise) => {
    add("agent-start", station, { agent });
    const { output, usage } = await promise;
    add("agent-done", station, { agent, ...usage });
    return output;
  },
  ask: async (station, owner, q) => {
    add("waiting", station, { owner, ...q });
    add("decision", station, { owner, choice: q.recommended, by: "recording" });
    return { choice: q.recommended };
  },
});
add("finished", null, { outcome: "released", reason: why });
const spent = events.filter((e) => e.type === "agent-done").reduce((n, e) => n + e.usd, 0);
const kept = join(dir, "earlier-messages.json");
const earlier = existsSync(kept) ? JSON.parse(readFileSync(kept, "utf8")) : [];
writeFileSync(kept, JSON.stringify([...earlier, { whyItWasRunAgain: reason, events: first }], null, 1) + "\n");
writeFileSync(join(dir, "release.json"), JSON.stringify(release, null, 1) + "\n");
writeFileSync(file, JSON.stringify({ ...record, events, spent, seconds: events.at(-1).t / 1000, rerun: { station: "tell", reason } }, null, 1) + "\n");
console.log(why);
