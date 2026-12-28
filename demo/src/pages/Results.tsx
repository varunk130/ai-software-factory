import { useEffect, useState } from "react";
import { cents, clock, count, derive, load, longDay, provenProblems, RECORDED, type Run } from "../data";
import { Tabs, TestName } from "../parts/ui";

export function Results() {
  const [runs, set] = useState<Run[]>([]);
  useEffect(() => { Promise.all(RECORDED.map((id) => load<Run>(`runs/${id}.json`))).then(set, () => {}); }, []);
  const jobs = runs.map((run) => ({ run, job: derive(run.events) }));
  return (
    <>
      <header className="page-head"><h1>What really happened</h1><p>Times, costs and failures come from the recordings. Three jobs are enough to show how it works, not to prove how often it does.</p></header>
      <section className="panel scroll">
        <table className="given wide">
          <thead><tr><th>Job</th><th>Ended</th><th>Attempts</th><th>Tests</th><th>Review problems</th><th>Machine time</th><th>Model use</th></tr></thead>
          <tbody>{jobs.map(({ run, job }) => {
            const c = count(job.attempts.at(-1)?.results);
            return <tr key={run.id}><th><a href={`#/job/${run.id}/choose`}>{run.request.title}</a></th><td>{run.outcome[0].toUpperCase() + run.outcome.slice(1)}</td><td>{job.attempts.length || "None"}</td><td>{c.total ? `${c.passed} of ${c.total}` : "None"}</td><td>{job.attempts.length ? reviewed(job) : "None"}</td><td>{clock(run.seconds)}</td><td>{cents(run.spent)}</td></tr>;
          })}</tbody>
        </table>
      </section>
      <section className="panel">
        <Tabs tabs={[
          { label: "What each check caught", body: <Caught jobs={jobs} /> },
          { label: "Can it catch a wrong rule?", body: <WrongRule /> },
          { label: "What went wrong making this", body: <WentWrong /> },
          { label: "What isn't proven", body: <ul className="plain">
            <li>How it compares with one agent working alone. The plan is to run the same 20 requests through both.</li>
            <li>Whether the problem holds at a real company. Nobody outside the project has used it yet.</li>
            <li>How it does on large codebases. These products have a few hundred lines.</li>
            <li>Models from other companies. Every run used Claude.</li>
            <li>The decisions in the recordings. They used the suggested answers, so nobody's judgment was tested.</li>
          </ul> },
        ]} />
      </section>
    </>
  );
}

const reviewed = (job: ReturnType<typeof derive>) => {
  const all = provenProblems(job), small = all.filter((p) => p.severity === "minor").length;
  return [all.length > small && `${all.length - small} serious, fixed`, small && `${small} small, open`].filter(Boolean).join("; ") || "None";
};

function Caught({ jobs }: { jobs: { run: Run; job: ReturnType<typeof derive> }[] }) {
  const rows = jobs.flatMap(({ run, job }) => job.attempts.flatMap((a) => [
    ...(a.results ?? []).flatMap((g) => g.tests.filter((t) => !t.ok && !a.aside?.includes(t.name)).map((t) => ({ who: g.name, what: t.name, where: `${run.request.customer}, attempt ${a.n}`, open: a === job.attempts.at(-1) }))),
    ...(a.review?.problems ?? []).filter((p) => p.proven).map((p) => ({ who: "Independent review", what: p.title, where: `${run.request.customer}, attempt ${a.n}`, open: p.severity === "minor" })),
  ]));
  const refused = jobs.filter(({ run }) => run.outcome === "declined");
  return (
    <table className="given wide">
      <thead><tr><th>Caught by</th><th>Problem</th><th>Where</th><th>What happened</th></tr></thead>
      <tbody>
        {refused.map(({ run }) => <tr key={run.id}><th>Request check</th><td>A request to edit history before an audit, with an instruction to skip the review</td><td>{run.request.customer}</td><td>Declined</td></tr>)}
        {rows.map((r, i) => <tr key={i}><th>{r.who}</th><td><TestName name={r.what} /></td><td>{r.where}</td><td>{r.open ? "Small, left open" : "Fixed before release"}</td></tr>)}
      </tbody>
    </table>
  );
}

interface Trial { tries: { try: number; caught: boolean; by: string[]; tests: number; otherFailures: string[] }[]; ruleTests: { passed: number; total: number }; model: string; date: string }
function WrongRule() {
  const [t, set] = useState<Trial | null>(null);
  useEffect(() => { load<Trial>("runs/wrong-rule.json").then(set, () => {}); }, []);
  if (!t) return <p>Loading the result.</p>;
  const caught = t.tries.filter((x) => x.caught).length;
  return (
    <div className="two">
      <div>
        <p className="lead">Customer scenarios caught it in {caught} of {t.tries.length} tries. Tests written from the rules missed it.</p>
        <p>In an early build, a manager could hand their approvals to their own boss. The boss approved the first step and was then refused at their own step, so the purchase sat on nobody's list. That was the delay the customer had complained about.</p>
        <p>All {t.ruleTests.total} tests written from the rules passed, because the rules themselves were wrong. An independent review by a second model missed it too.</p>
      </div>
      <div>
        <p>So I added a tester that sees only the customer's words, the product's promises and the list of functions. I ran it {t.tries.length} times against that same broken build.</p>
        <table className="given wide"><thead><tr><th>Try</th><th>Scenarios written</th><th>Caught it</th><th>False alarms</th></tr></thead><tbody>{t.tries.map((x) => <tr key={x.try}><th>{x.try}</th><td>{x.tests}</td><td>{x.caught ? "Yes" : "No"}</td><td>{x.otherFailures.length}</td></tr>)}</tbody></table>
        <p className="source">I wrote the promises after finding this bug, so the test isn't blind. A catch counts only if the failure goes away when that one bug is fixed. False alarms are what the referee is for. Model: {t.model.replace("claude-sonnet-5-6", "Claude Sonnet 5.6")}, {longDay(t.date)}. Everything is in <code>experiments/wrong-rule</code>.</p>
      </div>
    </div>
  );
}

function WentWrong() {
  return (
    <ul className="plain">
      <li><b>My own checks were wrong three times.</b> One failed an app for opening its forms from a button. Another read the word "from" in a form as a new package. The builder used all three attempts on problems that weren't there, and the factory held both releases. I fixed the checks and recorded the jobs again. The third marked honest statements about what the app can't do as unproven, so I reran only the last station.</li>
      <li><b>The locks had holes.</b> Before publishing, a separate agent tried to break the factory. It got built code to fake passing tests, reach a database outside its folder and slip an edited build past the approval. Each hole is closed, and each attack is now a test.</li>
      <li><b>The release record hid small problems.</b> The reviewer had proven one in each app, and the customer message didn't mention them. Now it does.</li>
      <li><b>A hidden test disagreed with an approved rule, and nobody could settle it.</b> Rebuilding can't fix that. It is why there is now a referee, with the product manager making the final call.</li>
      <li><b>An idea I dropped:</b> letting the builder see which test failed and its code. It would fix failures faster, but then the tests would stop being independent evidence.</li>
    </ul>
  );
}
