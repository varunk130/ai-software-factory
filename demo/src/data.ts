export type Role = "product" | "engineering" | "gtm";
export const ROLES: Record<Role, { name: string; short: string; does: string }> = {
  product: { name: "Product manager", short: "Product", does: "decides what is worth building and answers the questions agents can't" },
  engineering: { name: "Engineering lead", short: "Engineering", does: "decides whether the evidence is good enough to release" },
  gtm: { name: "Go-to-market lead", short: "Go-to-market", does: "decides what the customer and the sales team hear" },
};

export type StationId = "choose" | "specify" | "lock" | "build" | "check" | "approve" | "release" | "tell";
export interface Station { id: StationId; name: string; owner: Role | null; line: string }
export const STATIONS: Station[] = [
  { id: "choose", name: "Choose", owner: "product", line: "Is this worth building, and is it safe?" },
  { id: "specify", name: "Specify", owner: "product", line: "Agree what it must do" },
  { id: "lock", name: "Lock the checks", owner: null, line: "Decide what counts as working, before anything is built" },
  { id: "build", name: "Build", owner: null, line: "Write the software in a locked folder" },
  { id: "check", name: "Check", owner: null, line: "Test it, review it and send problems back" },
  { id: "approve", name: "Approve", owner: "engineering", line: "Decide from the evidence" },
  { id: "release", name: "Release", owner: "engineering", line: "Use it, then roll it out in steps" },
  { id: "tell", name: "Tell the customer", owner: "gtm", line: "Say only what the record can prove" },
];

export interface Request {
  id: string; kind: "new" | "change"; base: string; title: string; customer: string; from: string; words: string;
  value?: number; valueNote?: string; alsoAsked?: number; answerBy?: string;
}
export interface TestResult { name: string; ok: boolean; file?: string; error?: { name?: string; code?: string; message?: string } }
export interface Group { name: string; tests: TestResult[] }
export interface Check { need: string; verdict: "build" | "ask" | "refuse"; reason: string; brokenPromises: string[]; ignoredInstructions: string[]; saferOption: string; question: string; reply: string }
export interface Spec {
  product: string; title: string; problem: string;
  rules: { id: string; rule: string }[];
  interface: { stateShape: string; functions: { signature: string; returns: string; errors: string[] }[] };
  screens: { tab: string; canDo: string }[];
  decisions: { question: string; options: string[]; recommended: string; why: string; chosen?: boolean }[];
  leftOut: string[];
}
export interface Problem { severity: "critical" | "major" | "minor"; title: string; whatGoesWrong: string; proof: string; proven: boolean; file: string }
export interface Ruling { check: string; fault: "build" | "rule" | "check"; why: string; newRule: string }
export interface Activity { kind: "read" | "search" | "edit" | "write" | "say"; file?: string; text?: string; before?: string; after?: string }
export interface Release { product: string; version: string; previous: string | null; build: string; changed: string[]; attempts: number; rulesProven: string[]; openProblems: { from: string; title: string; detail?: string }[]; checksSetAside?: string[]; steps: string[] }
export interface Launch { message: { subject: string; body: string }; sales: { headline: string; points: string[]; question: string; answer: string }; claims: { claim: string; rules: string[]; knownProblems?: string[]; ok: boolean }[] }
export interface Question { question: string; options: { id: string; label: string }[]; recommended: string; open?: Release["openProblems"] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ev = { t: number; type: string; station: StationId | null; [key: string]: any };
export interface Run { id: string; request: Request; startedAt: string; outcome: string; spent: number; seconds: number; events: Ev[] }

export interface Attempt { n: number; activity: Activity[]; note?: string; changed: string[]; patch: Record<string, string>; results?: Group[]; aside?: string[]; rulings?: Ruling[]; review?: { summary: string; problems: Problem[] } }
export interface AgentUse { agent: string; station: StationId; model?: string; usd: number; seconds: number; done: boolean }
export interface Job {
  check?: Check; spec?: Spec; locked?: { files: Record<string, string>; today: Group[]; fingerprint: string };
  attempts: Attempt[]; release?: Release; launch?: Launch; agents: AgentUse[];
  questions: Partial<Record<StationId, Question>>; decisions: Partial<Record<StationId, { choice: string; by: string }>>;
  outcome?: { outcome: string; reason: string };
}

/** Rebuilds everything the screens show from the list of events. Works the same for a recording and a live run. */
export function derive(events: Ev[]): Job {
  const job: Job = { attempts: [], agents: [], questions: {}, decisions: {} };
  const attempt = (n: number) => (job.attempts[n - 1] ??= { n, activity: [], changed: [], patch: {} });
  for (const e of events) {
    switch (e.type) {
      case "agent-start": job.agents.push({ agent: e.agent, station: e.station!, usd: 0, seconds: 0, done: false }); break;
      case "agent-done": {
        const a = job.agents.findLast((x) => x.agent === e.agent && !x.done);
        if (a) Object.assign(a, { model: e.model, usd: e.usd, seconds: e.seconds, done: true });
        break;
      }
      case "request-check": job.check = e.check; break;
      case "spec": job.spec = e.spec; break;
      case "checks-locked": job.locked = { files: e.files, today: e.today, fingerprint: e.fingerprint }; break;
      case "activity": attempt(e.attempt).activity.push(e as unknown as Activity); break;
      case "built": Object.assign(attempt(e.attempt), { note: e.note, changed: e.changed, patch: e.patch }); break;
      case "checked": Object.assign(attempt(e.attempt), { results: e.results, aside: e.aside ?? [] }); break;
      case "settled": attempt(e.attempt).rulings = e.rulings; break;
      case "reviewed": attempt(e.attempt).review = { summary: e.summary, problems: e.problems }; break;
      case "released": job.release = e.release; break;
      case "launch": job.launch = e.launch; break;
      case "waiting": job.questions[e.station!] = e as unknown as Question; break;
      case "decision": job.decisions[e.station!] = { choice: e.choice, by: e.by }; break;
      case "finished": job.outcome = { outcome: e.outcome, reason: e.reason }; break;
    }
  }
  return job;
}

/** The stations this job really went through. */
export const reached = (events: Ev[]) => STATIONS.filter((s) => events.some((e) => e.station === s.id));
export const count = (groups: Group[] = []) => { const all = groups.flatMap((g) => g.tests); return { passed: all.filter((t) => t.ok).length, total: all.length }; };
export const provenProblems = (job: Job) => job.attempts.flatMap((a) => (a.review?.problems ?? []).filter((p) => p.proven).map((p) => ({ ...p, attempt: a.n })));

export const RECORDED = ["helix-ai-spend", "northwind-cover", "everwend-history"] as const;
const cache = new Map<string, Promise<unknown>>();
export function load<T>(path: string): Promise<T> {
  if (!cache.has(path)) cache.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(`Couldn't load ${path}`); return r.json(); }).catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path) as Promise<T>;
}

export const dollars = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
export const cents = (n: number) => "$" + n.toFixed(2);
/** Seconds the factory worked, leaving out the time it waited for a person. */
export function machineTime(events: Ev[]) {
  let waited = 0, since: number | null = null;
  for (const e of events) {
    if (e.type === "waiting") since = e.t;
    if (e.type === "decision" && since !== null) { waited += e.t - since; since = null; }
  }
  return ((since ?? events.at(-1)?.t ?? 0) - waited) / 1000;
}

export function clock(seconds: number) {
  const all = Math.round(seconds), m = Math.floor(all / 60), s = all % 60;
  return m ? `${m} min ${s} s` : `${s} s`;
}
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export const longDay = (iso: string) => new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
