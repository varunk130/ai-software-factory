import { type Ev, type System, partCount, testTotal } from "./data";

export type StationId = "order" | "plan" | "tests" | "build" | "check" | "ship";
export const STATIONS: { id: StationId; name: string; does: string; who: string; gate: string }[] = [
  { id: "order", name: "Order", does: "A team asks for something in plain words.", who: "A person", gate: "Plain words are enough" },
  { id: "plan", name: "Plan", does: "An architect designs the agent team, its tools and its limits.", who: "Architect, Claude Opus", gate: "Every action that changes something has a guardrail" },
  { id: "tests", name: "Tests", does: "A tester invents company data with traps in it and writes the tests, before anything is built.", who: "Tester, Claude Opus", gate: "The makers never see the tests" },
  { id: "build", name: "Build", does: "Every part gets its own maker. They all work at the same time.", who: "One maker per part, Claude Sonnet and Opus", gate: "Every part passes its own tests" },
  { id: "check", name: "Check", does: "The new team does two practice jobs. A fixer repairs what fails.", who: "The new team, then a fixer", gate: "Both practice jobs pass, with two repairs at most" },
  { id: "ship", name: "Ship", does: "One last job, which the fixer has never seen, decides if the team ships.", who: "The new team, scored by code", gate: "The final exam passes" },
];
export interface Stop { state: "done" | "now" | "waiting" | "failed"; from: number; to: number; usd: number; value: string; note: string; fixed: boolean }
type Find<T extends Ev["type"]> = Extract<Ev, { type: T }>;
const only = <T extends Ev["type"]>(events: Ev[], type: T) => events.filter((e): e is Find<T> => e.type === type);

/** Works out where an order is on the line, from the events so far. Recordings and live orders use the same code. */
export function line(s: System, now?: number): Record<StationId, Stop> {
  const ev = s.events, end = now ?? s.clock ?? ev.at(-1)?.t ?? 0;
  const plan = only(ev, "blueprint")[0], tests = only(ev, "tests")[0], first = only(ev, "run-start")[0], exam = only(ev, "run-start").find((e) => e.version === "final"), fin = only(ev, "finished")[0];
  const marks = [0, 0, plan?.t, tests?.t, first?.t, exam?.t, fin?.t]; // when each station begins, and the end
  const begun = [true, true, !!plan, !!tests, !!first, !!exam];
  const current = fin ? (fin.outcome === "released" ? 6 : begun.lastIndexOf(true)) : begun.lastIndexOf(true);
  const back = only(ev, "sent-back"), runs = only(ev, "run"), repairs = only(ev, "repair");
  const partTests = only(ev, "part-tests").at(-1), last = runs.filter((r) => r.version === "final").at(-1);
  const score = (version: number) => { const r = runs.filter((x) => x.version === version); return r.length === 2 ? `${r.reduce((n, x) => n + x.passed, 0)} of ${r.reduce((n, x) => n + x.total, 0)}` : ""; };
  const value: Record<StationId, [string, string]> = {
    order: [[s.request.team, s.request.customer].filter(Boolean).join(", "), ""],
    plan: [plan ? `${partCount(plan.blueprint)} parts` : "", back.some((b) => b.part === "blueprint") ? "Sent back once" : "Passed first time"],
    tests: [tests ? `${s.tests ?? (fin?.outcome === "released" ? testTotal(s) : tests.count)} tests` : "", "Written first"],
    build: [partTests ? `${new Set(only(ev, "part").map((p) => p.id)).size} parts made` : `${only(ev, "part").length} made so far`, back.some((b) => b.part !== "blueprint") ? "1 part redone" : "Passed first time"],
    check: [score(1), repairs.length ? score(repairs.length + 1) ? `Repaired, ${score(repairs.length + 1)}` : "Repairing" : score(1) ? "Passed first time" : ""],
    ship: [last ? `${last.passed} of ${last.total}` : "", fin ? (fin.outcome === "released" ? "Released" : "Not released") : ""],
  };
  return Object.fromEntries(STATIONS.map(({ id }, i) => {
    const from = (marks[i] ?? end) / 1000, to = (marks[i + 1] ?? end) / 1000;
    const inside = ev.filter((e) => (e.type === "made" || e.type === "run") && e.t / 1000 > from && e.t / 1000 <= to + 0.001);
    const note = value[id][1], fixed = { order: false, plan: back.some((b) => b.part === "blueprint"), tests: false, build: back.some((b) => b.part !== "blueprint"), check: repairs.length > 0, ship: false }[id];
    const state = i < current ? "done" : i > current ? "waiting" : fin ? "failed" : "now";
    return [id, { state, from, to, usd: inside.reduce((n, e) => n + (e as { usd: number }).usd, 0), value: state === "waiting" ? "" : value[id][0], note: state === "waiting" || (state === "now" && id !== "check") ? "" : note, fixed: fixed && state !== "waiting" }];
  })) as Record<StationId, Stop>;
}

/** The same order as it stood at a moment in time. */
export function asOf(s: System, t: number): System {
  const events = s.events.filter((e) => e.t <= t), plan = only(events, "blueprint")[0];
  return { ...s, events, tests: testTotal(s), outcome: events.length === s.events.length ? s.outcome : "building", blueprint: plan?.blueprint ?? null };
}

/** When each part was being made, in seconds from the start of the Build station. */
export function makes(s: System) {
  const open = new Map<string, number>(), out: { id: string; from: number; to: number | null; again: boolean }[] = [];
  const start = only(s.events, "tests")[0]?.t ?? 0;
  for (const e of s.events) {
    if (e.t < start || (e.type !== "making" && e.type !== "made" && e.type !== "reused")) continue;
    if (e.type === "reused") { out.push({ id: e.id, from: 0, to: 0, again: false }); continue; }
    if (e.part === "team" || e.part === "tests") continue;
    if (e.type === "making") open.set(e.part, e.t);
    else if (open.has(e.part)) { out.push({ id: e.part, from: (open.get(e.part)! - start) / 1000, to: (e.t - start) / 1000, again: out.some((x) => x.id === e.part) }); open.delete(e.part); }
  }
  for (const [id, t] of open) out.push({ id, from: (t - start) / 1000, to: null, again: false });
  return out;
}
