import { useEffect, useState } from "react";
import { cents, clock, count, derive, load, type Run } from "../data";
import { go } from "../context";
import { ProductFrame } from "../parts/ProductFrame";
import { Tabs } from "../parts/ui";
import { Payoff } from "../parts/Payoff";

const HARVARD = "https://fion.ac/jellyfish.pdf";
const OCTOVERSE = "https://blog.github.com/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/";
const SURVEY = "https://survey.stackoverflow.co/2026/ai";

export function Overview() {
  const [run, set] = useState<Run | null>(null);
  useEffect(() => { load<Run>("runs/helix-ai-spend.json").then(set, () => {}); }, []);
  const job = run && derive(run.events);
  const tests = count(job?.attempts.at(-1)?.results);
  return (
    <div className="overview">
      <section className="hero">
        <div className="pitch">
          <h1>One paragraph from a customer became this working app</h1>
          <blockquote>{run?.request.words ?? ""}<cite>{run && `${run.request.from}, ${run.request.customer} (a made-up customer)`}</cite></blockquote>
          <p>A line of AI agents wrote the rules, built the app, tested it and fixed what failed. People decide what gets built, what gets released and what the customer hears.</p>
          <p className="onward"><button className="main" onClick={() => go("job/helix-ai-spend/choose")}>Watch it being built</button><button onClick={() => go("start")}>See all the jobs</button></p>
        </div>
        <figure>
          {run && job?.release && <ProductFrame title={`${job.release.product}, built by the factory`} folder={`builds/helix-ai-spend/${job.release.attempts}`} />}
          {run && job && <figcaption>{job.release?.product}: {clock(run.seconds)} of machine time, {cents(run.spent)} of model use, {tests.passed} tests passing. It works, so click around.</figcaption>}
        </figure>
      </section>

      <section className="panel brief">
        <h2>The short version</h2>
        <dl>
          <dt>Status</dt><dd>Working today. Three recorded jobs to walk through, and it builds small web apps live from an idea you type, on a Mac with Claude Code. Every build so far used Claude models. No company has used it yet.</dd>
          <dt>Problem</dt><dd>Agents write code faster than people can trust it. Companies that adopted them opened 36% more code changes and finished about 14% more work, while each change took 56% longer to get through review.</dd>
          <dt>Why now</dt><dd>By September 2026, more than 40% of pull requests (proposed code changes) on GitHub started with an agent, up from 17% in March.</dd>
          <dt>Idea</dt><dd>Give the person approving a release evidence they can check in minutes: tests the builder never saw, scenarios from the customer's own words, and a second model that has to prove every problem it reports.</dd>
        </dl>
      </section>

      <section className="panel">
        <Tabs tabs={[
          { label: "The problem in numbers", body: <Numbers /> },
          { label: "What it can do", body: <CanDo /> },
          { label: "Who does what", body: <WhoDoesWhat /> },
          { label: "What it could be worth", body: <Payoff /> },
        ]} />
      </section>
    </div>
  );
}

function Numbers() {
  const rows: [string, number][] = [["Code changes opened", 35.7], ["Work finished", 13.7], ["Time from review to merge", 56.1]];
  return (
    <div className="two">
      <figure className="bars">
        <figcaption><b>After companies adopted coding agents</b></figcaption>
        {rows.map(([label, v]) => <div key={label}><span>{label}</span><i style={{ width: `${v * 1.3}%` }} /><b>+{v}%</b></div>)}
        <p className="source">655 firms, January 2021 to August 2026. "Work finished" counts Jira issues and is borderline significant. <a href={HARVARD}>Chen and Stratton, Harvard, December 16, 2026</a>. A working paper, not yet peer reviewed.</p>
      </figure>
      <div className="stat-list">
        <p><b>40%+</b> of GitHub pull requests in September 2026 started with an agent's first draft, up from 17% in March. <a href={OCTOVERSE}>GitHub Octoverse, October 28, 2026</a></p>
        <p><b>48%</b> of developers trust AI output when they can easily verify it. Only 16% extend that trust to most tasks, and that leaves out important work decisions. <a href={SURVEY}>Stack Overflow Developer Survey 2026</a></p>
        <p>That gap is the reason this factory puts its effort into checking instead of writing more code.</p>
      </div>
    </div>
  );
}

function CanDo() {
  const rows: [string, string, string, string][] = [
    ["Build a new product", "Turns a paragraph into a working app with its own rules, screens and tests", "job/helix-ai-spend/choose", "Watch it"],
    ["Change an existing one", "Adds a feature and proves the old behavior still works", "job/northwind-cover/choose", "Watch it"],
    ["Say no", "Refuses an unsafe request and offers something safer", "job/everwend-history/choose", "Watch it"],
    ["Find its own mistakes", "Hidden tests and a second model catch problems, and the builder fixes them before release", "job/helix-ai-spend/check", "See one it caught"],
    ["Prepare the launch", "Writes the customer message and sales note, and checks each claim against the tests", "job/helix-ai-spend/tell", "Read them"],
    ["Build your idea", "Runs live on a Mac with Claude Code and stops for your decisions", "run", "How to run it"],
  ];
  return <table className="given wide"><tbody>{rows.map(([a, b, to, label]) => <tr key={a}><th>{a}</th><td>{b}</td><td><a href={`#/${to}`}>{label}</a></td></tr>)}</tbody></table>;
}

function WhoDoesWhat() {
  return (
    <table className="given wide">
      <thead><tr><th>Station</th><th>Agents do</th><th>A person decides</th></tr></thead>
      <tbody>
        {[
          ["Choose", "Find the real need, spot unsafe requests, ignore instructions hidden in the text", "Product manager: is it worth building?"],
          ["Specify", "Write testable rules and list the choices they can't make", "Product manager: what should it do?"],
          ["Lock, build, check", "Write hidden tests, build, test, review, fix", "Product manager: only when a check and a rule disagree"],
          ["Approve, release", "Put the evidence on one page", "Engineering lead: is it good enough to release?"],
          ["Tell the customer", "Draft the message and tie each claim to a passing test", "Go-to-market lead: what do they hear?"],
        ].map(([a, b, c]) => <tr key={a}><th>{a}</th><td>{b}</td><td>{c}</td></tr>)}
      </tbody>
    </table>
  );
}
