import { useEffect, useState } from "react";
import { cents, clock, derive, dollars, load, provenProblems, RECORDED, type Run } from "../data";
import { go, useApp } from "../context";

const SHOWS: Record<string, string> = {
  "helix-ai-spend": "Builds a new product from a blank page",
  "northwind-cover": "Changes a product that customers already use",
  "everwend-history": "Refuses a request that would mislead an auditor",
};

export function Start() {
  const [runs, set] = useState<Run[]>([]);
  useEffect(() => { Promise.all(RECORDED.map((id) => load<Run>(`runs/${id}.json`))).then(set, () => {}); }, []);
  return (
    <>
      <header className="page-head"><h1>Pick a job for the factory</h1><p>Each one is a real build, recorded as it happened. You make the decisions along the way.</p></header>
      <div className="jobs">
        {runs.map((r) => {
          const job = derive(r.events);
          const fixes = provenProblems(job).length;
          return (
            <article key={r.id} className="job-card">
              <h2>{SHOWS[r.id]}</h2>
              <p className="for">{r.request.customer}: {r.request.title.toLowerCase().replace(/\bai\b/g, "AI")}</p>
              <p>{r.request.value ? `${dollars(r.request.value)}, ${r.request.valueNote}` : ""}</p>
              <dl className="facts"><dt>Took</dt><dd>{clock(r.seconds)}, {cents(r.spent)}</dd><dt>Ended</dt><dd>{r.outcome === "released" ? `Released after ${job.attempts.length === 1 ? "one attempt" : `${job.attempts.length} attempts`}${fixes ? `, ${fixes} review ${fixes === 1 ? "problem" : "problems"} fixed` : ""}` : r.outcome === "declined" ? "Declined, with a safer option" : "Held, not released"}</dd></dl>
              <button className="main" onClick={() => go(`job/${r.id}/choose`)}>Start this job</button>
            </article>
          );
        })}
      </div>
      <OwnIdea />
    </>
  );
}

function OwnIdea() {
  const { canBuildLive } = useApp();
  const [words, setWords] = useState("");
  const [state, set] = useState<{ busy?: boolean; problem?: string }>({});
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    set({ busy: true });
    try {
      const r = await fetch("api/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      go(`job/${d.id}/choose`);
    } catch (x) {
      set({ problem: x instanceof Error && x.message ? x.message : "The factory didn't answer. Check that it is still running." });
    }
  };
  return (
    <section className="panel own">
      <div><h2>Build your own idea</h2><p>{canBuildLive ? "Describe something a person at work needs. The factory builds it now, using your Claude account, and stops to ask you at each decision." : "The factory builds live on a Mac with Claude Code. This public page can only play recordings, because it has no AI model connected."}</p></div>
      {canBuildLive ? (
        <form onSubmit={send}>
          <label htmlFor="idea">What do they need?</label>
          <textarea id="idea" rows={3} required minLength={20} maxLength={3000} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Our office has six meeting rooms and people book them in a spreadsheet..." />
          {state.problem && <p role="alert" className="problem-text">{state.problem}</p>}
          <button className="main" disabled={state.busy}>{state.busy ? "Starting" : "Start building"}</button>
        </form>
      ) : <button onClick={() => go("run")}>How to run it</button>}
    </section>
  );
}
