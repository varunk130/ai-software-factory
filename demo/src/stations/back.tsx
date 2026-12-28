import { useState } from "react";
import { cents, clock, count, machineTime, provenProblems, RECORDED } from "../data";
import { go, useJob } from "../context";
import { Decide, NextStation } from "../parts/Decide";
import { ProductFrame } from "../parts/ProductFrame";
import { Mark, Tabs, Working } from "../parts/ui";
import { StationHead, useStation } from "./front";

export function Release() {
  const s = useStation("release", 300);
  const { run, builds, live } = useJob();
  const [version, show] = useState<"after" | "before">("after");
  const [step, setStep] = useState(0);
  const r = s.job.release;
  if (!r) return <StationHead id="release" {...s} />;
  const before = r.previous && !live ? `${builds.replace(/[^/]+$/, "base")}/purchase-approvals` : null;
  return (
    <>
      <StationHead id="release" {...s}>This is the real product the factory built, running on this page. Try to break it.</StationHead>
      <section className="panel product-panel">
        <div className="switch">
          {before ? (
            <div role="group" aria-label="Version">
              <button aria-pressed={version === "before"} onClick={() => show("before")}>Before ({r.previous})</button>
              <button aria-pressed={version === "after"} onClick={() => show("after")}>After ({r.version})</button>
            </div>
          ) : <h2>{r.product} {r.version}</h2>}
          <p>Change who is signed in, or the date, to try different situations.</p>
        </div>
        <ProductFrame key={version} title={`${r.product}, ${version}`} folder={version === "before" && before ? before : `${builds}/${r.attempts}`} />
      </section>
      <section className="panel rollout">
        <div><h2>Roll it out</h2><p>{step === 0 ? "Nobody has it yet." : `${r.steps[step - 1]} ${step === 1 ? "has" : "have"} it now.`} A sample of how a release would go. No real customers are involved.</p></div>
        <ol>{r.steps.map((name, i) => <li key={name} className={i < step ? "on" : ""}>{name}</li>)}</ol>
        <div className="choices">
          <button className="main" disabled={step >= r.steps.length} onClick={() => setStep(step + 1)}>{step === 0 ? `Start with ${run.request.customer === "Your idea" ? "one customer" : r.steps[0]}` : "Widen it"}</button>
          <button disabled={step === 0} onClick={() => setStep(0)}>Roll back</button>
        </div>
      </section>
      {s.done && <NextStation to="tell">Tell the customer</NextStation>}
    </>
  );
}

export function Tell() {
  const s = useStation("tell", 1600);
  const { run, choices } = useJob();
  const l = s.job.launch;
  const job = s.job;
  const c = count(job.attempts.at(-1)?.results);
  const others = RECORDED.filter((id) => id !== run.id);
  return (
    <>
      <StationHead id="tell" {...s} />
      <section className="panel">
        <Working names={s.busy} />
        {l && <Tabs tabs={[
          { label: "Customer message", body: <div className="letter"><h3>{l.message.subject}</h3>{l.message.body.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div> },
          { label: "Sales note", body: <div className="letter"><h3>{l.sales.headline}</h3><ul>{l.sales.points.map((p) => <li key={p}>{p}</li>)}</ul><p><b>{l.sales.question}</b></p><p>{l.sales.answer}</p></div> },
          { label: `Claims checked (${l.claims.length})`, body: <table className="groups claims"><tbody>{l.claims.map((x) => <tr key={x.claim}><td><Mark ok={x.ok} /></td><th>{x.claim}</th><td>{!x.ok ? "Nothing backs this up" : x.rules.length ? `Proven by ${x.rules.join(", ")}` : x.knownProblems?.length ? "A known problem in the release record" : "In the approved list of what was left out"}</td></tr>)}</tbody></table> },
        ]} />}
      </section>
      <Decide station="tell" ready={s.done} />
      {choices.tell && (
        <section className="panel finished">
          <h2>{job.release?.product} went from request to release</h2>
          <dl className="numbers">
            <div><dt>Machine time</dt><dd>{clock(machineTime(run.events))}</dd></div>
            <div><dt>Model use at list price</dt><dd>{cents(run.spent)}</dd></div>
            <div><dt>Tests passing</dt><dd>{c.passed} of {c.total}</dd></div>
            <div><dt>Problems fixed before release</dt><dd>{provenProblems(job).filter((p) => p.severity !== "minor").length + job.attempts.slice(0, -1).reduce((n, a) => n + (a.results ?? []).flatMap((g) => g.tests).filter((t) => !t.ok).length, 0)}</dd></div>
          </dl>
          <p className="onward">
            <button className="main" onClick={() => go("start")}>Pick another job</button>
            <button onClick={() => go(`job/${others[0]}/choose`)}>{others[0] === "everwend-history" ? "See a request it refuses" : "See the next job"}</button>
          </p>
        </section>
      )}
    </>
  );
}
