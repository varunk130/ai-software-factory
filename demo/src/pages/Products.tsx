import { useMemo, useState } from "react";
import { type Move, type Run, type System, cents, describe, finalRuns, isReleased, useLoad, words } from "../data";
import { Icon } from "../Icon";
import { Band, team } from "../parts/look";
import { AppFrame } from "../parts/AppFrame";
import { Switch } from "../parts/Switch";
import { shifts } from "./Order";

const plain = (s: string) => s.replace(/\*\*|`|^#+ /gm, "").trim();

/** What each agent did in one job, in the order the team works. */
export function shiftReport(moves: Move[], agents: string[]) {
  return agents.map((id) => {
    const mine = moves.filter((m) => m.agent === id), start = mine.find((m) => m.type === "start"), done = mine.findLast((m) => m.type === "done");
    const used = new Map<string, number>();
    for (const m of mine) if (m.type === "call") used.set(m.tool.split(".")[0], (used.get(m.tool.split(".")[0]) ?? 0) + 1);
    const stops = mine.flatMap((m) => (m.type === "stopped" ? [m] : []));
    return { id, ran: !!start || mine.length > 0, seconds: start && done ? (done.t - start.t) / 1000 : 0, used: [...used], stops: stops.filter((x, i) => stops.findIndex((y) => y.guardrail === x.guardrail) === i).map((x) => ({ ...x, times: stops.filter((y) => y.guardrail === x.guardrail).length })), report: done?.type === "done" ? plain(done.report) : "" };
  });
}

/** Finished teams doing their job. */
export function Products({ systems, id }: { systems: System[]; id?: string }) {
  const all = systems.filter(isReleased), s = all.find((x) => x.id === id) ?? all[0], b = s.blueprint!;
  const jobs = finalRuns(s);
  const [picked, pick] = useState<Record<string, string>>({});
  const job = jobs.find((j) => j.id === picked[s.id]) ?? jobs[0];
  const run = useLoad<Run>(`${s.base}/${job.file}`);
  const report = useMemo(() => shiftReport(run?.moves ?? [], [...shifts(b).flat().map((a) => a.id), "lead"]).filter((x) => x.ran && (x.id !== "lead" || x.used.length || x.stops.length)), [run, b]);
  return (
    <>
      <Band style={team(s.id)} title="Products" lead="Finished teams at work. Pick a team and a job to see what it did and what it delivered.">
        <Switch label="Team" options={all.map((x) => ({ id: x.id, name: x.blueprint!.name }))} value={s.id} onChange={(x) => (location.hash = `#/products/${x}`)} />
      </Band>
      <div className="wrap" style={team(s.id)}>
      <div className="desk card">
        <section className="did">
          <label htmlFor="job">Job</label>
          <select id="job" value={job.id} onChange={(e) => pick({ ...picked, [s.id]: e.target.value })}>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select>
          <blockquote>{job.ask}</blockquote>
          <h2>What the team did</h2>
          <ol>{report.map((r) => (
            <li key={r.id}><details><summary><b>{describe(b, r.id)?.name}</b><time>{r.seconds ? `${Math.round(r.seconds)} s` : ""}</time><small>{r.used.length ? `Used ${r.used.map(([t, n]) => `${describe(b, t)?.name ?? t}${n > 1 ? ` ${n} times` : ""}`).join(", ")}` : "Worked from the others' findings"}</small></summary><p>{r.report || "No written report."}</p></details>
              {r.stops.map((x) => <p className="stopped" key={x.guardrail}><Icon name="guardrail" size={16} /><span><b>{describe(b, x.guardrail)?.name}</b> stopped this agent{x.times > 1 ? ` ${x.times} times` : ""}. {words(x.reason)}</span></p>)}
            </li>
          ))}</ol>
          <p className="soft">Finished in {Math.round(job.seconds)} seconds for {cents(job.usd)}.</p>
        </section>
        <section className="made"><div className="window"><h2>What the team delivered</h2></div>{run && <AppFrame base={s.base} result={run.result} title={b.app.name} />}</section>
      </div>
      </div>
    </>
  );
}
