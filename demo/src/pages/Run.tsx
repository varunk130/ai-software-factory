import { useEffect, useMemo, useState } from "react";
import { type Move, type Run as RunData, type System, cents, clock, describe, finalRuns, gather, isReleased, useLoad } from "../data";
import { Graph } from "../Graph";
import { Icon } from "../Icon";
import { AppFrame } from "../parts/AppFrame";
import { Player, Switch } from "../parts/Player";
import { usePlay } from "../play";
import { runState } from "../run-state";
import { kindOf } from "../build-state";
import { Part } from "../parts/Part";

const words = (s: string) => s.replaceAll("_", " ");
const none: Move[] = [];

function Feed({ s, moves }: { s: System; moves: Move[] }) {
  const b = s.blueprint!, name = (id: string) => describe(b, id)?.name ?? id;
  const [open, setOpen] = useState<number>();
  const rows = moves.map((m, i) => ({ m, i })).filter(({ m }) => m.type !== "answer").slice(-9).reverse();
  return (
    <ol className="feed">
      {rows.map(({ m, i }) => {
        const more = m.type === "start" ? m.task : m.type === "done" ? m.report : m.type === "stopped" ? m.reason : m.type === "call" ? [Object.entries(m.input).map(([k, v]) => `${words(k)}: ${String(v)}`).join("\n"), (moves.slice(i).find((x) => x.type === "answer" && x.agent === m.agent && x.tool === m.tool) as { output?: string } | undefined)?.output].filter(Boolean).join("\n\n") : "";
        const line = m.type === "start" ? <><b>{name(m.agent)}</b> starts</> : m.type === "done" ? <><b>{name(m.agent)}</b> hands over</> : m.type === "stopped" ? <><b>{name(m.guardrail)}</b> stopped a call</> : m.type === "call" ? <><b>{name(m.agent)}</b> uses {name(m.tool.split(".")[0])}{m.times ? `, ${m.times} times` : ""}</> : null;
        return <li key={i} className={m.type}><button aria-expanded={open === i} onClick={() => setOpen(open === i ? undefined : i)}><Icon name={m.type === "stopped" ? "guardrail" : m.type === "call" ? "connector" : m.type === "done" ? "check" : "agent"} size={16} /><span>{line}</span><time>{clock(m.t / 1000)}</time></button>{open === i && <pre className="code">{more || "Nothing to show"}</pre>}</li>;
      })}
    </ol>
  );
}

export function Run({ systems, id, live }: { systems: System[]; id?: string; live?: System }) {
  const all = [...systems, ...(live && isReleased(live) ? [live] : [])];
  const s = all.find((x) => x.id === id) ?? all[0];
  const jobs = finalRuns(s);
  const [pickedJob, setJob] = useState(0);
  const job = jobs[pickedJob] ?? jobs[0];
  const run = useLoad<RunData>(`${s.base}/${job.file}`);
  const moves = useMemo(() => (run ? gather(run.moves) : none), [run]);
  const play = usePlay(moves, { id: s.id + job.id + (run ? 1 : 0), speed: 3, least: 620, most: 1700 });
  const [view, setView] = useState<"team" | "result">("team");
  const [part, setPart] = useState<string>();
  useEffect(() => { setJob(0); }, [s.id]);
  useEffect(() => { setView("team"); setPart(undefined); }, [s.id, job.id]);
  useEffect(() => { if (play.playing) setPart(undefined); }, [play.playing]);
  useEffect(() => { if (play.ended && moves.length) { const t = setTimeout(() => setView("result"), 900); return () => clearTimeout(t); } }, [play.ended, moves.length]);
  const shown = moves.slice(0, play.shown), b = s.blueprint!;
  const { status, flows } = runState(b, shown, play.ended);
  return (
    <div className="studio">
      <div className="studio-top"><Switch label="System" options={all.map((x) => ({ id: x.id, name: x.blueprint!.name }))} value={s.id} onChange={(x) => (location.hash = `#/run/${x}`)} /><Switch label="View" options={[{ id: "team", name: "Team" }, { id: "result", name: "Result" }]} value={view} onChange={(v) => { if (v === "result") play.seek(1); setView(v); }} /></div>
      <div className="jobs" role="group" aria-label="Job">{jobs.map((j, i) => <button key={j.id} aria-pressed={j === job} onClick={() => setJob(i)}>{j.ask.length > 125 ? j.name : j.ask}</button>)}</div>
      {view === "result" && run ? <div className="stage whole"><AppFrame base={s.base} result={run.result} title={b.app.name} /></div> : (
        <div className="stage">
          <div className="canvas"><Graph key={s.id} blueprint={b} status={status} flows={play.playing ? flows : []} picked={part} onPick={(x) => { play.pause(); if (x === "app") { play.seek(1); setView("result"); } else setPart(x === part ? undefined : x); }} label={`${b.name} at work`} /></div>
          <aside className="panel">{part ? <Part s={s} id={part} kind={kindOf(b, part)} blueprint={b} onClose={() => setPart(undefined)} /> : <><h2>Activity</h2><Feed s={s} moves={shown} /></>}</aside>
        </div>
      )}
      <Player play={{ ...play, toggle: () => { if (view === "result") setView("team"); play.toggle(); } }} left={clock((shown.at(-1)?.t ?? 0) / 1000)} right={cents(job.usd)} />
    </div>
  );
}
