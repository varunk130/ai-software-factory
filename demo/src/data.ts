import { useEffect, useState } from "react";

export type Kind = "agent" | "skill" | "connector" | "guardrail" | "app";
export interface Field { name: string; label: string; type: "text" | "number" | "choice"; choices: string[] }
export interface Blueprint {
  name: string; does: string;
  connectors: { id: string; name: string; does: string; tools: { name: string; does: string; writes: boolean }[] }[];
  skills: { id: string; name: string; does: string; reuse: string }[];
  agents: { id: string; name: string; does: string; model: "haiku" | "sonnet" | "opus"; tools: string[]; skills: string[]; after: string[] }[];
  guardrails: { id: string; name: string; does: string; tools: string[] }[];
  app: { name: string; does: string };
  item: { one: string; many: string; fields: Field[] };
}
export interface PartTest { kind: Kind; id: string; says: string; ok: boolean; got: string }
export interface Check { says: string; item: string; ok: boolean; got: string; op: string; value: string }
export interface Repair { part: string; before: string; after: string }
interface Base { t: number }
export type Ev = Base & (
  | { type: "request" }
  | { type: "making"; maker: string; part: string }
  | { type: "made"; maker: string; part: string; usd: number; seconds: number; model: string }
  | { type: "sent-back"; part: string; problems: string[] }
  | { type: "blueprint"; blueprint: Blueprint }
  | { type: "tests"; count: number; scenarios: { id: string; name: string; ask: string }[] }
  | { type: "reused"; id: string; from: string }
  | { type: "part"; kind: Kind; id: string; content: string }
  | { type: "part-tests"; round: number | string; results: PartTest[] }
  | { type: "run-start"; scenario: string; version: number | string }
  | { type: "run"; scenario: string; version: number | string; file: string; passed: number; total: number; usd: number; seconds: number; error?: string }
  | { type: "repair"; version: number; cause: string; change: string; lesson: string; repairs: Repair[]; wrongTests: { says: string; why: string }[]; failed: { says: string; got: string }[] }
  | { type: "finished"; outcome: string; reason: string }
  | { type: "move"; scenario: string; move: Move }
);
export type Move = { t: number; agent: string } & (
  | { type: "start"; task: string }
  | { type: "call"; tool: string; input: Record<string, unknown>; times?: number }
  | { type: "answer"; tool: string; ok: boolean; output: string }
  | { type: "stopped"; tool: string; guardrail: string; reason: string }
  | { type: "done"; ok: boolean; report: string }
);
export interface Result { headline: string; items: Record<string, unknown>[]; actions: { title: string; to: string; text: string; status: string }[] }
export interface Run { scenario: string; ask: string; version: number | string; result: Result; moves: Move[]; usd: number; seconds: number; checks: Check[] }
export interface System {
  id: string; request: { id: string; team: string; customer: string; from: string; words: string }; outcome: string; usd: number; seconds: number;
  blueprint: Blueprint | null; knew: { skills: number; lessons: { from: string; lesson: string }[] }; lessons: string[]; events: Ev[]; base: string;
}

const cache = new Map<string, Promise<unknown>>();
export function load<T>(path: string): Promise<T> {
  if (!cache.has(path)) cache.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(`Couldn't load ${path}`); return r.json(); }).catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path) as Promise<T>;
}
export function useLoad<T>(path: string | null) {
  const [got, set] = useState<{ path: string | null; value?: T }>({ path: null });
  useEffect(() => {
    let on = true;
    if (path) load<T>(path).then((value) => on && set({ path, value }), () => {});
    return () => { on = false; };
  }, [path]);
  return got.path === path ? got.value : undefined;
}
export const loadSystem = async (id: string, root = "systems"): Promise<System> => ({ ...(await load<System>(`${root}/${id}/record.json`)), base: `${root}/${id}` });
export async function loadSystems() {
  return Promise.all((await load<string[]>("systems/index.json")).map((id) => loadSystem(id)));
}

export const cents = (n: number) => "$" + n.toFixed(2);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isReleased = (s: System) => s.outcome === "released";

/** The final version of each scenario's run. */
export function finalRuns(s: System) {
  const names = s.events.find((e) => e.type === "tests")?.scenarios ?? [];
  return names.flatMap((n) => {
    const last = s.events.findLast((e) => e.type === "run" && e.scenario === n.id);
    return last?.type === "run" ? [{ ...n, file: last.file, passed: last.passed, total: last.total, seconds: last.seconds, usd: last.usd }] : [];
  });
}
export function testTotal(s: System) {
  const parts = s.events.findLast((e) => e.type === "part-tests");
  return (parts?.type === "part-tests" ? parts.results.length : 0) + finalRuns(s).reduce((n, r) => n + r.total, 0);
}
export const partCount = (b: Blueprint) => b.agents.length + 1 + b.skills.length + b.connectors.length + b.guardrails.length + 1;

/** Where a part's file lives inside the plugin. */
export const fileOf = (kind: Kind, id: string) => (kind === "agent" ? (id === "lead" ? "skills/start/SKILL.md" : `agents/${id}.md`) : kind === "skill" ? `skills/${id}/SKILL.md` : kind === "connector" ? `connectors/${id}/tools.mjs` : kind === "guardrail" ? `guardrails/${id}.mjs` : "app/app.mjs");
export function describe(b: Blueprint, id: string): { kind: Kind; name: string; does: string } | undefined {
  if (id === "lead") return { kind: "agent", name: "Lead", does: "Runs the team" };
  if (id === "app") return { kind: "app", ...b.app };
  const find = (kind: Kind, list: { id: string; name: string; does: string }[]) => { const x = list.find((i) => i.id === id); return x && { kind, name: x.name, does: x.does }; };
  return find("agent", b.agents) ?? find("skill", b.skills) ?? find("connector", b.connectors) ?? find("guardrail", b.guardrails);
}

/** Agents often use one connector many times in a row. That becomes one move, with a count. */
export function gather(moves: Move[]) {
  const out: Move[] = [];
  const open = new Map<string, Extract<Move, { type: "call" }>>();
  for (const m of moves) {
    if (m.type === "call") {
      const key = `${m.agent} ${m.tool.split(".")[0]}`, known = open.get(key);
      if (known) { known.times = (known.times ?? 1) + 1; continue; }
      const first = { ...m };
      open.set(key, first);
      out.push(first);
    } else if (m.type === "answer") {
      if (!out.some((x) => x.type === "answer" && x.agent === m.agent && x.tool.split(".")[0] === m.tool.split(".")[0])) out.push(m);
    } else {
      // One stop per guardrail and agent says it all.
      if (m.type === "stopped" && out.some((x) => x.type === "stopped" && x.agent === m.agent && x.guardrail === m.guardrail)) continue;
      out.push(m);
    }
  }
  return out;
}

/** Puts a machine-written problem in plain words. The recording keeps the original. */
export function plainProblem(text: string) {
  const open = text.match(/^[\w-]+\.([\w-]+) changes something and no guardrail covers it$/);
  if (open) return `"${open[1].replace(/[_-]/g, " ")}" had no guardrail`;
  if (/^Allows \{/.test(text)) return "It stopped a call that should go through";
  if (/^Stops \{/.test(text)) return "It let through a call that should stop";
  return text.length > 150 ? text.slice(0, 150) + "…" : text;
}
