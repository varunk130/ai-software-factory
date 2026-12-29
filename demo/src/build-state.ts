import { type Blueprint, type Ev, type Kind, describe } from "./data";
import type { Flow, Status } from "./Graph";

export interface BuildState {
  blueprint?: Blueprint; status: Record<string, Status>; phase: 0 | 1 | 2 | 3; usd: number; seconds: number; flows: Flow[];
  now: Ev | undefined; making: number; reused: Record<string, string>;
}
const all = (b: Blueprint) => ["lead", ...b.agents.map((a) => a.id), ...b.skills.map((s) => s.id), ...b.connectors.map((c) => c.id), ...b.guardrails.map((g) => g.id), "app"];

/** Everything the build screen shows, worked out from the events so far. Recordings and live builds use the same code. */
export function buildState(events: Ev[]): BuildState {
  const s: BuildState = { status: {}, phase: 0, usd: 0, seconds: 0, flows: [], now: undefined, making: 0, reused: {} };
  const set = (ids: string[], to: Status) => ids.forEach((id) => (s.status[id] = to));
  for (const e of events) {
    s.seconds = e.t / 1000;
    if (e.type !== "made" && e.type !== "making" && e.type !== "move" && e.type !== "reused") s.now = e;
    if (e.type === "making" && (e.maker === "architect" || e.maker === "tester" || e.maker === "fixer")) s.now = e;
    switch (e.type) {
      case "blueprint": s.blueprint = e.blueprint; set(all(e.blueprint), "drawn"); break;
      case "tests": s.phase = 1; break;
      case "making": s.making++; if (e.part in s.status) s.status[e.part] = "making"; break;
      case "made": s.making--; s.usd += e.usd; break;
      case "reused": s.reused[e.id] = e.from; break;
      case "part": s.status[e.id] = "ready"; break;
      case "sent-back": if (e.part in s.status) s.status[e.part] = "failed"; break;
      case "part-tests": s.phase = 2; for (const r of e.results) s.status[r.id] = "passed"; for (const r of e.results) if (!r.ok) s.status[r.id] = "failed"; break;
      case "run-start": s.phase = 2; s.blueprint?.agents.forEach((a) => (s.status[a.id] = "busy")); s.status.lead = "busy"; break;
      case "run": s.usd += e.usd; break;
      case "repair": for (const r of e.repairs) s.status[r.part.split("/")[1]] = "ready"; break;
      case "finished": if (e.outcome === "released") { s.phase = 3; set(Object.keys(s.status), "passed"); } break;
    }
  }
  if (s.blueprint && s.phase === 2 && s.now?.type === "run") { /* agents settle once their run is in */ s.blueprint.agents.forEach((a) => s.status[a.id] === "busy" && (s.status[a.id] = "ready")); }
  return s;
}
export const kindOf = (b: Blueprint | undefined, id: string): Kind => (b && describe(b, id)?.kind) || "agent";
