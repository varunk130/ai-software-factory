import { useEffect, useMemo, useRef, useState } from "react";
import { plainProblem, type Ev, type Run, type System, calm, cents, clock, describe, load, testTotal, useLoad } from "../data";
import { buildState, kindOf } from "../build-state";
import { Graph } from "../Graph";
import { Icon } from "../Icon";
import { Part } from "../parts/Part";
import { Player, Switch } from "../parts/Player";
import { usePlay } from "../play";

const PHASES = ["Plan", "Build", "Test", "Ship"];
const NAMES: Record<string, string> = { architect: "Architect", tester: "Tester", fixer: "Fixer" };

function Typed({ text }: { text: string }) {
  const [n, set] = useState(calm() ? text.length : 0);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (calm()) return set(text.length);
    set(0);
    const timer = setInterval(() => set((x) => { if (x >= text.length) clearInterval(timer); return x + Math.max(7, text.length / 70); }), 24);
    return () => clearInterval(timer);
  }, [text]);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [n]);
  return <pre className="code" ref={box} tabIndex={0}>{text.slice(0, n)}</pre>;
}

/** Shows only the lines a repair touched. */
export function Changes({ before, after }: { before: string; after: string }) {
  const [a, b] = [before.split("\n"), after.split("\n")];
  const gone = a.filter((l) => l.trim() && !b.includes(l)), added = b.filter((l) => l.trim() && !a.includes(l));
  return <pre className="code diff" tabIndex={0}>{gone.slice(0, 6).map((l, i) => <del key={"a" + i}>{l}</del>)}{added.slice(0, 10).map((l, i) => <ins key={"b" + i}>{l}</ins>)}</pre>;
}

function Now({ s, e, events }: { s: System; e: Ev | undefined; events: Ev[] }) {
  const state = buildState(events), b = state.blueprint;
  const file = e?.type === "run" ? `${s.base}/${e.file}` : null;
  const run = useLoad<Run>(file);
  if (!e) return null;
  switch (e.type) {
    case "request": return <><h2>The request</h2><blockquote>{s.request.words}</blockquote><p className="from">{s.request.from}, {s.request.customer}</p></>;
    case "making": return <><h2><span className="pulse" />{NAMES[e.maker]}</h2><p className="big-line">{e.maker === "architect" ? "Designing the team" : e.maker === "tester" ? "Writing hidden tests before anything is built" : "Finding what went wrong"}</p>{e.maker === "architect" && <blockquote>{s.request.words}</blockquote>}</>;
    case "blueprint": return <><h2>Blueprint</h2><p className="big-line">{e.blueprint.name}</p><ul className="counts">{([["agent", e.blueprint.agents.length + 1, "agents"], ["skill", e.blueprint.skills.length, "skills"], ["connector", e.blueprint.connectors.length, "connectors"], ["guardrail", e.blueprint.guardrails.length, "guardrails"], ["app", 1, "app"]] as const).map(([k, n, name]) => <li key={k} className={k}><Icon name={k} /><b>{n}</b> {name}</li>)}</ul></>;
    case "tests": return <><h2>Hidden tests</h2><p className="big-line">{e.count} tests, written first</p><ul className="rows">{e.scenarios.map((x, i) => <li key={x.id}><b>{x.name}</b><small>{i === 2 ? "Final exam" : "Practice"}</small></li>)}</ul></>;
    case "part": { const d = b && describe(b, e.id); return <><h2 className={e.kind}><Icon name={e.kind} />{d?.name}</h2>{state.reused[e.id] && <p className="tag">Reused from an earlier build</p>}<Typed text={e.content} /></>; }
    case "sent-back": return <><h2 className="guardrail"><Icon name="cross" />Sent back</h2><p className="big-line">{(b && describe(b, e.part)?.name) ?? (e.part === "blueprint" ? "The blueprint" : e.part)}</p><ul className="rows">{[...new Set(e.problems.map(plainProblem))].slice(0, 5).map((p) => <li key={p}>{p}</li>)}</ul></>;
    case "part-tests": { const ok = e.results.filter((r) => r.ok).length; return <><h2>Testing each part</h2><p className="big-line">{ok} of {e.results.length} pass</p><div className="matrix">{e.results.map((r, i) => <i key={i} className={r.ok ? "ok" : "bad"} title={`${r.says}: ${r.got}`} />)}</div></>; }
    case "run-start": { const t = events.find((x) => x.type === "tests"), job = t?.type === "tests" ? t.scenarios.find((x) => x.id === e.scenario) : undefined; return <><h2><span className="pulse" />{e.version === "final" ? "Final exam" : "Testing the team"}</h2><p className="big-line">{job?.name}</p><blockquote>{job?.ask}</blockquote></>; }
    case "run": return <><h2>{e.version === "final" ? "Final exam" : "Testing the team"}</h2><p className="big-line">{e.passed} of {e.total} pass</p><ul className="rows checks">{(run?.checks ?? []).map((c) => <li key={c.says} className={c.ok ? "ok" : "bad"}><Icon name={c.ok ? "check" : "cross"} size={15} />{c.says}</li>)}</ul></>;
    case "repair": return <><h2><Icon name="again" />Repaired</h2><p className="big-line">{e.cause}</p><p>{e.change}</p>{e.repairs[0] && <><p className="tag">{(b && describe(b, e.repairs[0].part.split("/")[1])?.name) ?? e.repairs[0].part}</p><Changes {...e.repairs[0]} /></>}{e.lesson && <p className="lesson"><b>Lesson kept:</b> {e.lesson}</p>}</>;
    case "finished": return e.outcome === "released"
      ? <><h2><Icon name="check" />Shipped</h2><p className="big-line">{b?.name} is ready</p><dl className="facts"><div><dt>Tests</dt><dd>{testTotal({ ...s, events })}</dd></div><div><dt>Time</dt><dd>{clock(e.t / 1000)}</dd></div><div><dt>Model cost</dt><dd>{cents(state.usd)}</dd></div></dl><div className="buttons"><a className="button" href={`#/run/${s.id}`}><Icon name="play" size={16} />Put it to work</a><a className="button quiet" href={`${s.base}/${s.id}.zip`} download><Icon name="down" size={16} />Plugin</a></div></>
      : <><h2 className="guardrail"><Icon name="cross" />Not shipped</h2><p className="big-line">{e.reason}</p></>;
    default: return null;
  }
}

/** Counts up between events, so a long step doesn't look stuck. */
function LiveClock({ seconds }: { seconds: number }) {
  const [more, set] = useState(0);
  useEffect(() => { const from = Date.now(); set(0); const timer = setInterval(() => set((Date.now() - from) / 1000), 1000); return () => clearInterval(timer); }, [seconds]);
  return <span className="player-time">{clock(seconds + more)}</span>;
}

function NewBuild({ canBuild, onBuilt }: { canBuild: boolean; onBuilt: (id: string) => void }) {
  const [words, set] = useState(""), [problem, setProblem] = useState("");
  const begin = async () => {
    const r = await fetch("/api/builds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words }) }).catch(() => null);
    const got = await r?.json().catch(() => null);
    if (r?.ok) onBuilt(got.id);
    else setProblem(got?.error ?? "The factory didn't answer. Check that it's still running.");
  };
  if (!canBuild) return <div className="new"><h1>Build your own</h1><p>Live builds run on your own Mac with Claude Code.</p><pre className="code">git clone https://github.com/varunk130/ai-software-factory{"\n"}cd ai-software-factory{"\n"}npm install && npm start</pre></div>;
  return (
    <form className="new" onSubmit={(e) => { e.preventDefault(); void begin(); }}>
      <h1><label htmlFor="words">What work should the team do?</label></h1>
      <textarea id="words" rows={5} value={words} onChange={(e) => set(e.target.value)} placeholder="Every Friday, check supplier invoices against our orders and flag anything that doesn't match. Nothing gets paid without me." />
      <div className="buttons"><button className="button" disabled={words.trim().length < 30}><Icon name="play" size={16} />Build it</button><span className="soft">Allow up to 20 minutes. Uses your Claude plan.</span></div>
      {problem && <p role="alert" className="bad-text">{problem}</p>}
    </form>
  );
}

export function Build({ systems, id, canBuild, live, onLive }: { systems: System[]; id?: string; canBuild: boolean; live?: System; onLive: (id: string) => void }) {
  const s = id === "new" ? undefined : ([...systems, ...(live ? [live] : [])].find((x) => x.id === id) ?? systems[0]);
  const isLive = !!s && s === live && s.outcome === "building";
  const events = useMemo(() => s?.events.filter((e) => e.type !== "move") ?? [], [s]);
  const play = usePlay(events, { id: s?.id ?? "new", live: isLive, speed: 9, least: 420, most: 2400 });
  const [picked, pick] = useState<string>();
  useEffect(() => pick(undefined), [s?.id]);
  useEffect(() => { if (play.playing) pick(undefined); }, [play.playing]);
  const shown = events.slice(0, play.shown), state = buildState(shown);
  const mark = (test: (e: Ev) => boolean) => play.marks[events.findIndex(test)] ?? 1;
  const marks = [{ name: "Plan", at: 0 }, { name: "Build", at: mark((e) => e.type === "tests") }, { name: "Test", at: mark((e) => e.type === "part-tests") }];
  const options = [...systems, ...(live ? [live] : [])].map((x) => ({ id: x.id, name: x.blueprint?.name ?? "Your build" }));
  useEffect(() => { if (s) finalRunsAhead(s); }, [s]);
  return (
    <div className="studio">
      <div className="studio-top"><Switch label="System" options={[...options, { id: "new", name: "Build your own" }]} value={s?.id ?? "new"} onChange={(x) => (location.hash = `#/build/${x}`)} />{s && <ol className="phases">{PHASES.map((p, i) => <li key={p} className={i < state.phase || state.phase === 3 ? "past" : i === state.phase ? "now" : ""} aria-current={i === state.phase ? "step" : undefined}>{p}</li>)}</ol>}</div>
      {!s ? <NewBuild canBuild={canBuild} onBuilt={onLive} /> : (
        <>
          <div className="stage">
            <div className="canvas">{state.blueprint ? <Graph key={s.id} blueprint={state.blueprint} status={state.status} picked={picked} onPick={(x) => { play.pause(); pick(x === picked ? undefined : x); }} label={`Parts of ${state.blueprint.name}`} /> : <div className="waiting"><span className="orb" /><p>{isLive ? "Designing your team" : "Reading the request"}</p></div>}</div>
            <aside className="panel" aria-live="off">{picked && state.blueprint ? <Part s={s} id={picked} kind={kindOf(state.blueprint, picked)} blueprint={state.blueprint} events={shown} onClose={() => pick(undefined)} /> : <Now s={s} e={state.now} events={shown} />}</aside>
          </div>
          {isLive ? <div className="player live"><span className="pulse" /><b>Live</b><LiveClock seconds={state.seconds} /><span className="player-cost">{cents(state.usd)}</span></div> : <Player play={play} left={clock(state.seconds)} right={cents(state.usd)} marks={marks} />}
        </>
      )}
    </div>
  );
}
const finalRunsAhead = (s: System) => s.events.forEach((e) => e.type === "run" && void load(`${s.base}/${e.file}`).catch(() => {}));
