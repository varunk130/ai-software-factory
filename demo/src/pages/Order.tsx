import { useEffect, useState } from "react";
import { type Blueprint, type Kind, type Run, type System, cents, clock, describe, finalRuns, load, partCount, plainProblem, testTotal, useLoad } from "../data";
import { STATIONS, type StationId, line, makes } from "../line";
import { Icon } from "../Icon";
import { Band, Marks, team } from "../parts/look";
import { Part } from "../parts/Part";

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const seconds = (n: number) => (Math.round(n) < 60 ? `${Math.round(n)} seconds` : `${Math.floor(Math.round(n) / 60)} min ${Math.round(n) % 60} s`);
const MODEL = { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus" };

/** One order, station by station. */
export function Order({ s, station }: { s: System; station?: string }) {
  const at = line(s), working = STATIONS.find((x) => at[x.id].state === "now")?.id;
  const here = (STATIONS.find((x) => x.id === station)?.id ?? working ?? "ship") as StationId;
  const n = STATIONS.findIndex((x) => x.id === here), info = STATIONS[n], stop = at[here];
  const go = (id: StationId) => `#/factory/${s.id}/${id}`;
  const usd = STATIONS.reduce((sum, x) => sum + at[x.id].usd, 0);
  const body = stop.state === "waiting" ? <p className="empty">The order hasn't reached this station yet.</p>
    : here === "order" ? <TheOrder s={s} /> : here === "plan" ? <ThePlan s={s} /> : here === "tests" ? <TheTests s={s} /> : here === "build" ? <TheBuild s={s} /> : here === "check" ? <TheCheck s={s} /> : <TheShip s={s} />;
  return (
    <>
      <Band style={team(s.id)} back={<a className="back" href="#/factory">All orders</a>} title={s.blueprint?.name ?? "New order"} lead={at.order.value} side={<dl className="mini"><div><dt>Status</dt><dd>{s.outcome === "released" ? "Released" : s.outcome === "building" ? `At ${STATIONS.find((x) => x.id === working)?.name}` : "Not released"}</dd></div><div><dt>Time</dt><dd>{clock(at.ship.to)}</dd></div><div><dt>Model cost</dt><dd>{cents(usd)}</dd></div></dl>}>
        <ol className="line">{STATIONS.map((x, i) => <li key={x.id}><a href={go(x.id)} className={`${at[x.id].state} ${at[x.id].fixed ? "fixed" : ""}`} aria-current={x.id === here ? "step" : undefined}><span>{i + 1}. {x.name}</span><b>{at[x.id].state === "waiting" ? "Waiting" : i === 0 ? "Received" : at[x.id].value || "Working"}</b></a></li>)}</ol>
      </Band>
      <div className="wrap" style={team(s.id)}>
      <div className="station card">
        <aside>
          <h2>{info.name}</h2><p>{info.does}</p>
          <dl><div><dt>Who</dt><dd>{info.who}</dd></div>{n > 0 && stop.state !== "waiting" && <><div><dt>Time</dt><dd>{seconds(stop.to - stop.from)}</dd></div><div><dt>Model cost</dt><dd>{cents(stop.usd)}</dd></div></>}<div><dt>To pass</dt><dd>{info.gate}</dd></div></dl>
          {stop.state === "done" && n > 0 && <p className={stop.fixed ? "verdict fixed" : "verdict"}><Icon name="check" size={16} />{!stop.fixed ? "Passed" : here === "check" ? "Repaired, then passed" : `${stop.note}, then passed`}</p>}
          {stop.state === "now" && <p className="verdict now">In progress</p>}
        </aside>
        <div className="work">{body}</div>
      </div>
      <nav className="steps" aria-label="Stations">{n > 0 ? <a className="button quiet" href={go(STATIONS[n - 1].id)}>Back to {STATIONS[n - 1].name}</a> : <span />}{n < 5 ? <a className="button" href={go(STATIONS[n + 1].id)}>Next: {STATIONS[n + 1].name}</a> : s.outcome === "released" && <a className="button" href={`#/products/${s.id}`}>See it at work</a>}</nav>
      </div>
    </>
  );
}

function TheOrder({ s }: { s: System }) {
  return (
    <>
      <div className="message"><p className="from"><b>{s.request.from}</b>{s.request.customer}</p><blockquote>{s.request.words}</blockquote></div>
      <h3>What the factory already knew</h3>
      {s.knew.skills ? <ul className="plain-list"><li>{many(s.knew.skills, "skill")} from earlier orders</li>{s.knew.lessons.map((l) => <li key={l.lesson}>{l.lesson}</li>)}</ul> : <p className="soft">{s.outcome === "building" && !s.blueprint ? "Shown when the plan is ready." : "Nothing yet. This was the first order."}</p>}
    </>
  );
}

/** Agents grouped by who has to finish first. */
export function shifts(b: Blueprint) {
  const depth = (id: string): number => Math.max(0, ...b.agents.find((a) => a.id === id)!.after.map((x) => depth(x) + 1));
  const out: Blueprint["agents"][] = [];
  for (const a of b.agents) (out[depth(a.id)] ??= []).push(a);
  return out;
}

function ThePlan({ s }: { s: System }) {
  const b = s.blueprint;
  if (!b) return <p className="soft">The architect is designing the team.</p>;
  const back = s.events.find((e) => e.type === "sent-back" && e.part === "blueprint");
  return (
    <>
      {back?.type === "sent-back" && <p className="notice"><b>Sent back once.</b> {back.problems.map(plainProblem).join(". ")}. The architect added one.</p>}
      <h3>The team</h3>
      <ol className="shifts">{shifts(b).map((group, i) => <li key={i}><h4>Step {i + 1}{group.length > 1 ? ", at the same time" : ""}</h4>{group.map((a) => <div key={a.id}><b>{a.name}</b><p>{a.does}</p><small className={`model ${a.model}`}>Claude {MODEL[a.model]}</small></div>)}</li>)}</ol>
      <div className="three">
        <div><h3><Icon name="connector" />Connects to</h3><ul className="plain-list">{b.connectors.map((c) => <li key={c.id}><b>{c.name}</b> {c.does}</li>)}</ul></div>
        <div><h3><Icon name="skill" />Knows how to</h3><ul className="plain-list">{b.skills.map((c) => <li key={c.id}><b>{c.name}</b> {c.reuse ? "Reused from an earlier order" : c.does}</li>)}</ul></div>
        <div><h3><Icon name="guardrail" />Can't do</h3><ul className="plain-list">{b.guardrails.map((c) => <li key={c.id}><b>{c.name}</b> {c.does}</li>)}</ul></div>
      </div>
    </>
  );
}

function TheTests({ s }: { s: System }) {
  const e = s.events.find((x) => x.type === "tests");
  const [runs, set] = useState<Run[]>([]);
  useEffect(() => { let on = true; void Promise.all(finalRuns(s).map((r) => load<Run>(`${s.base}/${r.file}`))).then((all) => on && set(all), () => {}); return () => { on = false; }; }, [s]);
  if (e?.type !== "tests") return <p className="soft">The tester is writing the tests.</p>;
  return (
    <ul className="exams">{e.scenarios.map((x, i) => {
      const checks = runs.find((r) => r.scenario === x.id)?.checks ?? [];
      return <li key={x.id}><h3>{x.name}<em className={i === 2 ? "exam" : ""}>{i === 2 ? "Final exam" : "Practice"}</em></h3><p className="ask">{x.ask}</p><ul className="plain-list">{checks.map((c) => <li key={c.says}>{c.says}</li>)}</ul></li>;
    })}</ul>
  );
}

const GROUPS: [Kind, string][] = [["connector", "Connectors"], ["skill", "Skills"], ["guardrail", "Guardrails"], ["agent", "Agents"], ["app", "App"]];
function TheBuild({ s }: { s: System }) {
  const [open, setOpen] = useState<string>();
  const b = s.blueprint!, all = makes(s), stop = line(s).build, busy = stop.state === "now", spent = stop.to - stop.from, length = Math.max(busy ? 90 : 1, spent);
  const order = [...b.connectors, ...b.skills, ...b.guardrails, { id: "lead" }, ...b.agents, { id: "app" }].map((x) => x.id), made = new Set(all.filter((x) => x.to !== null).map((x) => x.id)).size;
  const worked = all.reduce((n, x) => n + (x.to ?? spent) - x.from, 0), part = open ? describe(b, open) : undefined;
  const wide = (n: number) => `${(100 * n) / length}%`, tick = length > 100 ? 30 : 15;
  if (open && part) return <><button className="back" onClick={() => setOpen(undefined)}>All parts</button><Part s={s} id={open} kind={part.kind} blueprint={b} /></>;
  return (
    <>
      <p className="big-line">{busy ? `${made} of ${partCount(b)} parts made so far.` : `${many(made, "part")} in ${seconds(spent)}. One after another, they'd take ${seconds(worked)}.`}</p>
      <div className="chart">
        {GROUPS.map(([kind, name]) => (
          <div className="chart-group" key={kind}><h4><Icon name={kind} size={16} />{name}</h4>
            {order.filter((id) => describe(b, id)?.kind === kind && all.some((x) => x.id === id)).map((id) => {
              const mine = all.filter((x) => x.id === id), reused = mine.every((x) => x.to === 0);
              return <button key={id} className="chart-row" onClick={() => setOpen(id)}><span>{describe(b, id)!.name}</span><span className="track">{reused ? <em>Reused, no work needed</em> : mine.map((x, i) => <i key={i} className={x.to === null ? "going" : x.again ? "again" : ""} style={{ left: wide(x.from), width: wide((x.to ?? spent) - x.from) }} title={`${Math.round((x.to ?? spent) - x.from)} seconds`} />)}</span></button>;
            })}
          </div>
        ))}
        <div className="chart-row axis" aria-hidden><span /><span className="track">{Array.from({ length: Math.floor(length / tick) + 1 }, (_, i) => <small key={i} style={{ left: wide(i * tick) }}>{i * tick}s</small>)}</span></div>
      </div>
      <p className="soft">Select a part to read the real file.{all.some((x) => x.again) && " A second bar is a part that failed its test and was made again."}</p>
    </>
  );
}

/** Shows only the lines a repair touched. */
function Changes({ before, after }: { before: string; after: string }) {
  const [a, b] = [before.split("\n"), after.split("\n")];
  const gone = a.filter((l) => l.trim() && !b.includes(l)), added = b.filter((l) => l.trim() && !a.includes(l));
  return <pre className="code diff" tabIndex={0}>{gone.slice(0, 5).map((l, i) => <del key={"a" + i}>{l}</del>)}{added.slice(0, 7).map((l, i) => <ins key={"b" + i}>{l}</ins>)}</pre>;
}

function TheCheck({ s }: { s: System }) {
  const names = s.events.find((x) => x.type === "tests"), jobs = names?.type === "tests" ? names.scenarios.slice(0, 2) : [];
  const runs = s.events.flatMap((e) => (e.type === "run" && e.version !== "final" ? [e] : [])), repairs = s.events.flatMap((e) => (e.type === "repair" ? [e] : []));
  const tries = Math.max(1, ...runs.map((r) => Number(r.version)));
  const b = s.blueprint!;
  return (
    <>
      <table className="scores"><thead><tr><th>Practice job</th>{Array.from({ length: tries }, (_, i) => <th key={i}>{i ? "After repair" : "First try"}</th>)}</tr></thead>
        <tbody>{jobs.map((j) => <tr key={j.id}><th>{j.name}</th>{Array.from({ length: tries }, (_, i) => { const r = runs.find((x) => x.scenario === j.id && x.version === i + 1); return <td key={i}>{r ? <Marks passed={r.passed} total={r.total} /> : "Running"}</td>; })}</tr>)}</tbody></table>
      {repairs.length === 0 && runs.length === 2 && <p className="big-line">Both jobs passed first time, so there was nothing to repair.</p>}
      {repairs.map((r) => (
        <dl className="repair" key={r.version}>
          <div><dt>What failed</dt><dd><ul className="plain-list">{r.failed.slice(0, 3).map((f) => <li key={f.says}>{f.says}</li>)}{r.failed.length > 3 && <li>And {r.failed.length - 3} more</li>}</ul></dd></div>
          <div><dt>Why</dt><dd>{r.cause}</dd></div>
          <div><dt>What changed</dt><dd>{r.change}{r.repairs[0] && <><small>{describe(b, r.repairs[0].part.split("/")[1])?.name}</small><Changes {...r.repairs[0]} /></>}</dd></div>
          {r.lesson && <div><dt>Lesson kept</dt><dd>{r.lesson}</dd></div>}
        </dl>
      ))}
    </>
  );
}

function TheShip({ s }: { s: System }) {
  const exam = s.events.findLast((e) => e.type === "run" && e.version === "final"), run = useLoad<Run>(exam?.type === "run" ? `${s.base}/${exam.file}` : null), b = s.blueprint!;
  const end = s.events.at(-1);
  if (exam?.type !== "run") return <p className="soft">{end?.type === "finished" ? end.reason : "The team is taking its final exam."}</p>;
  return (
    <>
      <p className="big-line">{exam.passed} of {exam.total} checks passed on a job the fixer never saw.</p>
      <p className="ask">{run?.ask}</p>
      <ul className="ticks">{run?.checks.map((c) => <li key={c.says} className={c.ok ? "ok" : "bad"}><Icon name={c.ok ? "check" : "cross"} size={16} />{c.says}</li>)}</ul>
      {s.outcome === "released" && <><h3>What shipped</h3><p>A Claude Code plugin with {b.agents.length + 1} agents, {b.skills.length} skills, {b.connectors.length} connectors, {b.guardrails.length} guardrails and an app. {partCount(b)} parts, {testTotal(s)} tests.</p><div className="buttons"><a className="button quiet" href={`${s.base}/${s.id}.zip`} download><Icon name="down" size={16} />Download the plugin</a></div></>}
    </>
  );
}
