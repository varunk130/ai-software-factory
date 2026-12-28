import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppContext, JobContext, go, useApp, useRoute } from "./context";
import { derive, load, machineTime, reached, ROLES, STATIONS, clock, cents, type Ev, type Role, type Run, type StationId } from "./data";
import { Approve, Build, Checks } from "./stations/middle";
import { Choose, Lock, Specify } from "./stations/front";
import { Release, Tell } from "./stations/back";
import { Overview } from "./pages/Overview";
import { Start } from "./pages/Start";
import { Results } from "./pages/Results";
import { Agents, Locks, RunIt } from "./pages/How";

const SCREENS: Record<StationId, () => React.ReactNode> = { choose: Choose, specify: Specify, lock: Lock, build: Build, check: Checks, approve: Approve, release: Release, tell: Tell };
const LAST = "factory.last-job";

export function App() {
  const route = useRoute();
  const [role, setRole] = useState<Role | null>(null);
  const [canBuildLive, setLive] = useState(false);
  useEffect(() => {
    // Only a copy of this page running on someone's own computer can build live.
    if (!["localhost", "127.0.0.1"].includes(location.hostname)) return;
    fetch("api/health").then((r) => r.json()).then((h) => setLive(h?.factory === true)).catch(() => {});
  }, []);
  const [page, id, station] = route;
  const body = page === "start" ? <Start /> : page === "results" ? <Results /> : page === "agents" ? <Agents /> : page === "locks" ? <Locks /> : page === "run" ? <RunIt />
    : page === "job" && id ? <JobPage key={id} id={id} station={(STATIONS.find((s) => s.id === station)?.id ?? "choose") as StationId} /> : <Overview />;
  useEffect(() => {
    const name = { start: "Jobs", results: "Results", agents: "Agents and skills", locks: "Locks", run: "Run it yourself", job: STATIONS.find((s) => s.id === station)?.name }[page ?? ""];
    document.title = name ? `${name} | AI Software Factory` : "AI Software Factory";
  }, [page, station]);
  return (
    <AppContext.Provider value={{ role, setRole, canBuildLive }}>
      <a className="jump" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById("content")?.focus(); }}>Skip to the content</a>
      <Top page={page} />
      <main id="content" tabIndex={-1}>{body}</main>
      <footer><p>The customers, people and deal values are made up. The builds, tests, costs and times are real and recorded. MIT license.</p><a href="https://github.com/varunk130/ai-software-factory">Code on GitHub</a></footer>
    </AppContext.Provider>
  );
}

function Top({ page }: { page?: string }) {
  const { role, setRole } = useApp();
  const [open, setOpen] = useState<string | null>(null);
  const close = () => setOpen(null);
  const link = (to: string, label: string, on: boolean) => <a href={`#/${to}`} aria-current={on ? "page" : undefined} onClick={close}>{label}</a>;
  const menu = (id: string, label: string, on: boolean, items: React.ReactNode) => (
    <div className="menu" onMouseEnter={() => setOpen(id)} onMouseLeave={close} onKeyDown={(e) => e.key === "Escape" && close()} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}>
      <button aria-expanded={open === id} data-on={on || undefined} onClick={() => setOpen(open === id ? null : id)}>{label}</button>
      {open === id && <div className="drop">{items}</div>}
    </div>
  );
  const view = (r: Role | null) => {
    setRole(r);
    close();
    if (!r) return;
    const job = location.hash.match(/job\/([\w-]+)/)?.[1] ?? sessionStorage.getItem(LAST) ?? "helix-ai-spend";
    const owned = STATIONS.find((s) => s.owner === r)!.id;
    go(`job/${job === "everwend-history" && r !== "product" ? "helix-ai-spend" : job}/${owned}`);
  };
  return (
    <header className="top">
      <a className="brand" href="#/" onClick={close}><svg viewBox="0 0 32 32" aria-hidden><path d="M2 30V14l8 5v-5l8 5v-5l8 5V4h4v26z" /></svg>AI Software Factory</a>
      <nav aria-label="Main">
        {link("", "Overview", !page)}
        {link("start", "Watch it work", page === "start" || page === "job")}
        {link("results", "Results", page === "results")}
        {menu("how", "How it's built", ["agents", "locks", "run"].includes(page ?? ""), <>{link("agents", "Agents and skills", page === "agents")}{link("locks", "Locks and limits", page === "locks")}{link("run", "Run it yourself", page === "run")}</>)}
      </nav>
      {menu("role", role ? `Viewing as ${ROLES[role].short}` : "View as", !!role, <>
        {(Object.keys(ROLES) as Role[]).map((r) => <button key={r} aria-pressed={role === r} onClick={() => view(r)}>{ROLES[r].name}</button>)}
        {role && <button onClick={() => view(null)}>Everyone</button>}
      </>)}
    </header>
  );
}

const memory = new Map<string, { seen: Set<string>; choices: Record<string, string> }>();

function JobPage({ id, station }: { id: string; station: StationId }) {
  const live = id.startsWith("idea-") || id.startsWith("live-");
  const [run, setRun] = useState<Run | null>(null);
  const [problem, setProblem] = useState("");
  const kept = useMemo(() => { if (!memory.has(id)) memory.set(id, { seen: new Set(), choices: {} }); return memory.get(id)!; }, [id]);
  const [picked, setChoices] = useState(kept.choices);
  const viewing = useRef(station);
  viewing.current = station;
  useEffect(() => {
    if (!live) {
      sessionStorage.setItem(LAST, id);
      load<Run>(`runs/${encodeURIComponent(id)}.json`).then(setRun).catch(() => setProblem("This job couldn't be loaded. Go back to the list and pick another."));
      return;
    }
    let at: Ev["station"] | undefined;
    const source = new EventSource(`api/runs/${encodeURIComponent(id)}/events`);
    source.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.run) { setRun(d.run); at = d.run.events.at(-1)?.station; }
      else setRun((r) => r && { ...r, events: [...r.events, d.event as Ev], outcome: d.event.type === "finished" ? d.event.outcome : r.outcome, spent: r.spent + (d.event.type === "agent-done" ? d.event.usd : 0), seconds: d.event.t / 1000 });
      // Keep up with the factory if the person was watching. Stay on Release, so they can try the product.
      const next = d.event?.station;
      if (next && next !== at) {
        if (at === viewing.current && at !== "release") go(`job/${id}/${next}`);
        at = next;
      }
      if (d.event?.type === "finished") source.close();
    };
    source.onerror = () => { if (source.readyState === EventSource.CLOSED) setProblem("The connection to the factory on this computer was lost."); };
    return () => source.close();
  }, [id, live]);
  const choose = useCallback((s: StationId, choice: string, answers?: string[]) => {
    kept.choices = { ...kept.choices, [s]: choice };
    setChoices(kept.choices);
    if (live) fetch(`api/runs/${encodeURIComponent(id)}/decide`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ station: s, choice, answers }) }).catch(() => setProblem("The decision didn't reach the factory. Check that it is still running."));
  }, [id, live, kept]);
  if (problem) return <section className="panel"><p role="alert">{problem}</p><p className="onward"><a href="#/start">Back to the jobs</a></p></section>;
  if (!run) return <p className="working" role="status"><span className="belt" aria-hidden />Loading the job</p>;
  const Screen = SCREENS[station];
  const choices = live ? Object.fromEntries(run.events.filter((e) => e.type === "decision").map((e) => [e.station, e.choice])) : picked;
  const visited = reached(run.events).some((s) => s.id === station);
  return (
    <JobContext.Provider value={{ run, live, builds: live ? `live/builds/${id}` : `builds/${id}`, seen: kept.seen, markSeen: (k) => kept.seen.add(k), choices, choose }}>
      <div className="job">
        <Ticket station={station} live={live} />
        <div className="bench-area"><RoleBar station={station} />{visited ? <Screen key={station} /> : <NotHere live={live} />}</div>
      </div>
    </JobContext.Provider>
  );
}

function NotHere({ live }: { live: boolean }) {
  return <section className="panel"><h1>{live ? "Not there yet" : "This job never got here"}</h1><p>{live ? "The factory is still working on an earlier station." : "The request was refused at the first station, so nothing was built."}</p></section>;
}

function Ticket({ station, live }: { station: StationId; live: boolean }) {
  return (
    <JobContext.Consumer>{({ run, choices }) => {
      const there = reached(run.events);
      const at = STATIONS.findIndex((s) => s.id === station);
      const waiting = live ? derive(run.events) : null;
      const open = run.events.findLast((e) => e.type === "waiting");
      const pending = live && open && !run.events.some((e) => e.type === "decision" && e.t >= open.t && e.station === open.station) ? open.station : null;
      const now = live ? run.events.at(-1)?.station : null;
      return (
        <aside className="ticket" aria-label="Job ticket">
          <p className="kind">{live ? "Building live" : run.request.kind === "new" ? "New product" : "Product change"}</p>
          <h2>{(live && derive(run.events).spec?.product) || run.request.title}</h2>
          <p className="for">{run.request.customer}</p>
          <ol>
            {STATIONS.map((s, i) => {
              const been = there.includes(s);
              const stamped = live ? been && (now !== s.id || !!waiting?.outcome) && pending !== s.id : been && (i < at || !!choices[s.id]);
              return (
                <li key={s.id} data-state={pending === s.id ? "waiting" : stamped ? "stamped" : "open"}>
                  <a href={`#/job/${run.id}/${s.id}`} aria-current={s.id === station ? "step" : undefined} aria-disabled={!been || undefined} tabIndex={been ? 0 : -1} onClick={(e) => !been && e.preventDefault()}>
                    <span className="stamp" aria-hidden>{stamped ? "✓" : i + 1}</span>
                    <span>{s.name}{s.owner && <small>{ROLES[s.owner].short}</small>}</span>
                  </a>
                </li>
              );
            })}
          </ol>
          <p className="meter">{live ? `${clock(machineTime(run.events))} so far, ${cents(run.spent)}` : <>Recorded {new Date(run.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}<br />{clock(run.seconds)}, {cents(run.spent)}</>}</p>
        </aside>
      );
    }}</JobContext.Consumer>
  );
}

function RoleBar({ station }: { station: StationId }) {
  const { role } = useApp();
  return (
    <JobContext.Consumer>{({ run }) => {
      if (!role) return null;
      const mine = STATIONS.filter((s) => s.owner === role && reached(run.events).includes(s));
      const i = mine.findIndex((s) => s.id === station);
      return (
        <div className="rolebar">
          <p><b>{ROLES[role].name}</b> {ROLES[role].does}.</p>
          <div>{mine.map((s, k) => <button key={s.id} aria-pressed={k === i} onClick={() => go(`job/${run.id}/${s.id}`)}>{s.name}</button>)}</div>
        </div>
      );
    }}</JobContext.Consumer>
  );
}
