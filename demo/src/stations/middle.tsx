import { useEffect, useRef, useState } from "react";
import { cents, clock, count, machineTime, plural, provenProblems, type Activity, type Attempt } from "../data";
import { calm, useJob } from "../context";
import { Decide, NextStation } from "../parts/Decide";
import { RunChecks } from "../parts/ProductFrame";
import { Markdown } from "../parts/Markdown";
import { Code, Diff, Mark, Tabs, TestName, Working } from "../parts/ui";
import { StationHead, useStation } from "./front";

const FAULT = { build: "Build is wrong", rule: "Rule is wrong", check: "Check is wrong" };
const DID = { read: "Read", edit: "Changed", write: "Wrote", say: "Said" } as const;

/** Types out the newest piece of code. */
function Typed({ activity }: { activity: Activity }) {
  const code = activity.after ?? "";
  const [n, set] = useState(calm() ? code.length : 0);
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => { set(calm() ? code.length : 0); }, [code]);
  useEffect(() => {
    if (n >= code.length) return;
    const t = setTimeout(() => set((x) => x + Math.max(8, Math.ceil(code.length / 45))), 24);
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
    return () => clearTimeout(t);
  }, [n, code]);
  return <pre className="code typing" ref={box} tabIndex={0} aria-label={`Code written to ${activity.file}`}>{code.slice(0, n)}</pre>;
}

export function Build() {
  const s = useStation("build", 14000);
  const tries = s.job.attempts;
  const last = tries.at(-1);
  const use = s.job.agents.filter((a) => a.station === "build");
  return (
    <>
      <StationHead id="build" {...s}>The builder sees the approved rules and its own folder. It can't open the hidden tests, run programs or reach the network.</StationHead>
      <section className="panel">
        {s.done || !last ? (
          <>
            <Working names={s.busy} />
            {tries.length > 0 && <Tabs key={tries.length} start={tries.length - 1} tabs={tries.map((a) => ({ label: `Attempt ${a.n}${a === tries.at(-1) ? "" : ", sent back"}`, body: <Built attempt={a} use={use[a.n - 1]} /> }))} />}
          </>
        ) : <Building attempt={last} busy={s.busy} />}
      </section>
      {s.done && <NextStation to="check">See what the checks found</NextStation>}
    </>
  );
}

function Building({ attempt, busy }: { attempt: Attempt; busy: string[] }) {
  const code = attempt.activity.findLast((a) => a.after);
  return (
    <div className="bench">
      <div>
        <Working names={busy.length ? busy : [`Builder, attempt ${attempt.n}`]} />
        <ol className="log">{attempt.activity.slice(-9).map((a, i) => <li key={attempt.activity.length + i}>{a.kind === "search" ? "Looked through its files" : `${DID[a.kind]} ${a.file ?? "what it will do next"}`}</li>)}</ol>
      </div>
      <div>{code ? <><h3>{code.file}</h3><Typed activity={code} /></> : <Code text="Reading the starting files" />}</div>
    </div>
  );
}

function Built({ attempt, use }: { attempt: Attempt; use?: { usd: number; seconds: number; model?: string } }) {
  const files = Object.entries(attempt.patch);
  const added = files.reduce((n, [, p]) => n + p.split("\n").filter((l) => l[0] === "+").length, 0);
  const order = [...files].sort(([a], [b]) => Number(b.startsWith("src/")) - Number(a.startsWith("src/")) || a.localeCompare(b));
  return (
    <>
      <Markdown text={attempt.note ?? ""} />
      <p>{plural(files.length, "file")} and {added.toLocaleString("en-US")} new lines compared with the starting point{use && `, in ${clock(use.seconds)} for ${cents(use.usd)}`}.</p>
      <Tabs tabs={order.map(([f, p]) => ({ label: f.replace("src/", ""), body: <Diff file={f} patch={p} /> }))} />
    </>
  );
}

export function Checks() {
  const s = useStation("check", 4200);
  const { builds, live } = useJob();
  const tries = s.job.attempts.filter((a) => a.results);
  return (
    <>
      <StationHead id="check" {...s}>Failures go back to the builder as behavior, never as test code. After three attempts it goes to a person.</StationHead>
      <section className="panel">
        <Working names={s.busy} />
        {tries.length > 0 && <Tabs key={`${tries.length}-${s.playing}`} start={s.done ? 0 : tries.length - 1} tabs={tries.map((a) => ({ label: `Attempt ${a.n}${a === tries.at(-1) ? "" : ", sent back"}`, body: <Result attempt={a} next={tries[tries.indexOf(a) + 1]} last={a === tries.at(-1) && s.done} reviewing={a === tries.at(-1) && s.busy.includes("Independent reviewer")} /> }))} />}
      </section>
      {s.done && <Decide station="check" ready next={{ follow: null, builder: null }}>
        <p>The referee is a different model from the one that wrote the code. Its ruling needs your agreement.</p>
        {!live && <p>In the recording, the referee's ruling was followed.</p>}
      </Decide>}
      {s.done && tries.length > 0 && <RunChecks folder={`${builds}/${tries.at(-1)!.n}`} />}
      {s.done && <NextStation to="approve">Go to the approval</NextStation>}
    </>
  );
}

function Result({ attempt, next, last, reviewing }: { attempt: Attempt; next?: Attempt; last: boolean; reviewing: boolean }) {
  const ruled = new Set((attempt.rulings ?? []).map((r) => r.check));
  const failed = attempt.results!.flatMap((g) => g.tests.filter((t) => !t.ok && !ruled.has(t.name) && !attempt.aside?.includes(t.name)).map((t) => ({ ...t, group: g.name })));
  const problems = attempt.review?.problems ?? [];
  return (
    <div className="two wide-right">
      <div>
        <table className="groups">
          <tbody>
            {attempt.results!.map((g) => {
              const c = count([g]);
              return <tr key={g.name}><td><Mark ok={c.passed === c.total} /></td><th>{g.name}</th><td>{c.passed} of {c.total}</td></tr>;
            })}
            <tr><td>{attempt.review ? <Mark ok={!problems.some((p) => p.proven && p.severity !== "minor")} /> : null}</td><th>Independent review</th><td>{attempt.review ? (problems.length ? plural(problems.length, "problem") : "No problems") : reviewing ? "Working" : "Waits for the tests"}</td></tr>
          </tbody>
        </table>
      </div>
      <div className="found">
        {attempt.rulings && attempt.rulings.length > 0 && <><h3>Referee's ruling</h3>{attempt.rulings.map((r) => (
          <div key={r.check} className="ruling"><p><b className={`grade ${r.fault}`}>{FAULT[r.fault]}</b> <TestName name={r.check} /></p><p>{r.why}</p>{r.newRule && <p><b>New rule:</b> {r.newRule}</p>}</div>
        ))}</>}
        {failed.length > 0 && <><h3>Failed</h3><ul className="tests">{failed.map((t) => <li key={t.group + t.name}><TestName name={t.name} /><small>{t.group}</small></li>)}</ul></>}
        {attempt.review && <><h3>What the reviewer found</h3><p>{attempt.review.summary}</p>
          {problems.map((p) => (
            <details key={p.title} className="problem">
              <summary><b className={`grade ${p.severity}`}>{p.severity}</b> {p.title}</summary>
              <p>{p.whatGoesWrong}</p>
              <p>{p.proven ? "Proven: the reviewer wrote a test that fails on this build." : "Not proven: the reviewer's test didn't fail, so this doesn't hold up the release."}</p>
              <Code text={p.proof} label="The reviewer's test" />
            </details>
          ))}</>}
        {next && <p className="sent">Sent back to the builder for attempt {next.n}.</p>}
        {last && !failed.length && attempt.review && <p>Ready for a person to decide.</p>}
      </div>
    </div>
  );
}

export function Approve() {
  const s = useStation("approve", 300);
  const { run } = useJob();
  const job = s.job;
  const last = job.attempts.at(-1);
  const c = count(last?.results);
  const fixed = provenProblems(job).filter((p) => p.attempt !== last?.n);
  const failed = job.attempts.slice(0, -1).flatMap((a) => (a.results ?? []).flatMap((g) => g.tests.filter((t) => !t.ok)));
  const open = job.questions.approve?.open ?? [];
  const minor = (last?.review?.problems ?? []).filter((p) => !p.proven || p.severity === "minor");
  const upTo = run.events.findIndex((e) => e.station === "approve");
  const spent = job.agents.reduce((n, a) => n + a.usd, 0);
  return (
    <>
      <StationHead id="approve" {...s}>Everything known about this exact build, on one page</StationHead>
      <div className="two">
        <section className="panel">
          <h2>Evidence</h2>
          <dl className="facts">
            <dt>Tests</dt><dd>{c.passed} of {c.total} pass on this exact build</dd>
            <dt>Attempts</dt><dd>{plural(job.attempts.length, "attempt")}</dd>
            <dt>Changed</dt><dd>{last?.changed.join(", ")}</dd>
            {!!last?.aside?.length || job.release?.checksSetAside?.length ? <><dt>Set aside</dt><dd>{(last?.aside ?? []).map((a) => a.replace(/^\[[^\]]+\]\s*/, "")).join("; ")}</dd></> : null}
            <dt>Took</dt><dd>{clock(machineTime(run.events.slice(0, upTo)))} and {cents(spent)} of model use at list price</dd>
          </dl>
        </section>
        <section className="panel">
          <h2>{open.length ? "Still open" : "Found and fixed on the way"}</h2>
          {open.length > 0 && <ul className="plain">{open.map((o) => <li key={o.title}><b>{o.title.replace(/^\[[^\]]+\]\s*/, "")}</b><br />{o.from === "Independent review" ? o.detail : o.from}</li>)}</ul>}
          {!open.length && (fixed.length + failed.length ? <ul className="plain">{[...new Set(failed.map((f) => f.name))].map((name) => <li key={name}>Failed check: <TestName name={name} /></li>)}{fixed.map((f) => <li key={f.title}>{f.title}</li>)}</ul> : <p>Nothing failed on the way here.</p>)}
          {!open.length && minor.length > 0 && <><h3>Known and not blocking</h3><ul className="plain">{minor.map((m) => <li key={m.title}>{m.title}</li>)}</ul></>}
        </section>
      </div>
      <Decide station="approve" ready={s.done} next={{ approve: "release", accept: "release" }} />
    </>
  );
}
