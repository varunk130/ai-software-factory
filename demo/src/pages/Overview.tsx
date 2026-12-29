import type { ReactNode } from "react";
import { type System, clock } from "../data";
import { STATIONS, line } from "../line";

/** Every market figure was published in 2026. The README lists who was asked. */
const SOURCES = {
  zapier: "https://zapier.com/blog/ai-agents-survey/",
  databricks: "https://www.databricks.com/resources/ebook/state-of-ai-agents",
  databricksTests: "https://www.databricks.com/blog/enterprise-ai-agent-trends-top-use-cases-governance-evaluations-and-more",
  langchain: "https://langchain.com/state-of-agent-engineering",
  deloitte: "https://www.deloitte.com/us/en/about/press-room/deloitte-survey-examines-ai-readiness-agentic-ai-success",
  gartner: "https://softwarestrategiesblog.com/2026/12/07/roundup-agentic-ai-forecasts-market-estimates-2027/",
};
const Source = ({ of, children }: { of: keyof typeof SOURCES; children: string }) => <small className="source"><a href={SOURCES[of]} target="_blank" rel="noreferrer">{children}</a></small>;


/** Two bars, before and after, drawn to the same scale. */
function Rise({ from, to, says, source }: { from: [string, number, string]; to: [string, number, string]; says: string; source: ReactNode }) {
  const top = Math.max(from[1], to[1]);
  return (
    <figure className="rise">
      <figcaption>{says}</figcaption>
      <div role="img" aria-label={`${from[0]}: ${from[2]}. ${to[0]}: ${to[2]}.`}>
        {[from, to].map(([when, n, label], i) => <p key={when} className={i ? "now" : ""}><span>{when}</span><i><u style={{ width: `${((100 * n) / top).toFixed(2)}%` }} /></i><b>{label}</b></p>)}
      </div>
      {source}
    </figure>
  );
}

export function Overview({ systems }: { systems: System[] }) {
  const s = systems[0], at = line(s);
  const story: Record<string, string> = {
    order: "A weekly list of renewals at risk",
    plan: `${at.plan.value} designed`,
    tests: `${at.tests.value}, written first`,
    build: `${at.build.value} in ${Math.round(at.build.to - at.build.from)} seconds`,
    check: `${at.check.value} right, repaired once`,
    ship: `${at.ship.value} on the final exam`,
  };
  return (
    <>
      <section className="hero">
        <div>
          <h1>A software factory for AI agent teams</h1>
          <p className="lead">Describe a piece of business work. The factory designs the team, builds every part, tests it and ships it.</p>
          <div className="buttons"><a className="button" href="#/factory">Open the factory</a><a className="button quiet" href="#/products">See finished teams</a></div>
        </div>
        <div className="card short"><h2>TLDR</h2><dl>
          <div><dt>Problem</dt><dd>Companies are running AI agents they don't fully trust.</dd></div>
          <div><dt>Why now</dt><dd>Agents are live in 71% of large US companies, up from 40% last year.</dd></div>
          <div><dt>Opportunity</dt><dd>Business spending on agent software is forecast at $383 billion in 2027.</dd></div>
          <div><dt>Solution</dt><dd>A factory that ships an agent team only after it passes hidden tests.</dd></div>
          <div><dt>Status</dt><dd>{systems.length} teams built and tested. No company uses it yet.</dd></div>
        </dl></div>
      </section>

      <section className="block">
        <div className="block-top"><h2>How the factory works</h2><p className="soft">One real order, from request to release in {clock(s.seconds)}</p></div>
        <ol className="flow card">{STATIONS.map((x, i) => <li key={x.id}><a href={`#/factory/${s.id}/${x.id}`}><span>{i + 1}</span><h3>{x.name}</h3><p>{x.does}</p><b>{story[x.id]}</b></a></li>)}</ol>
        <p className="loop">If a check fails, the work goes back for repair. Every repair leaves a lesson for the next order.</p>
      </section>

      <section className="block">
        <h2>The problems it solves</h2>
        <table className="solves card"><thead><tr><th>Problem</th><th>What the factory does</th></tr></thead><tbody>
          <tr><td><b>70%</b><p>of leaders testing agents don't feel they can trust and govern them<Source of="deloitte">Deloitte, Aug 2026</Source></p></td><td>Puts a guardrail on every action that changes something. It's code that runs first, whatever the agent decides.</td></tr>
          <tr><td><b>12%</b><p>of teams are very sure they'd notice an agent getting worse<Source of="langchain">LangChain, Dec 2026</Source></p></td><td>Writes the tests first and keeps them, so anyone can run them again.</td></tr>
          <tr><td><b>5%</b><p>of companies call their processes highly prepared for agents<Source of="deloitte">Deloitte, Aug 2026</Source></p></td><td>Starts from a few plain sentences and designs the process, tools and limits.</td></tr>
        </tbody></table>
      </section>

      <div className="market">
        <section className="block"><h2>The trends</h2><div className="card rises">
          <Rise says="Large US companies with agents live" from={["2025", 40, "40%"]} to={["2026", 71, "71%"]} source={<Source of="zapier">Zapier, Sept 2026</Source>} />
          <Rise says="Use of agents that work in teams" from={["Start", 100, "1×"]} to={["Month 4", 427, "4.3×"]} source={<Source of="databricks">Databricks customers, Jan 2026</Source>} />
          <Rise says="Teams that call security their top blocker" from={["2025", 16, "16%"]} to={["2026", 33, "33%"]} source={<Source of="langchain">LangChain, Dec 2026</Source>} />
        </div></section>
        <section className="block"><h2>The opportunity</h2><div className="card rises">
          <Rise says="Forecast business spending on agents, mostly built into other software" from={["2027", 382.7, "$383B"]} to={["2030", 1077.6, "$1.08T"]} source={<Source of="gartner">Gartner, Oct 2026, reported by Software Strategies</Source>} />
          <Rise says="AI projects that go live, at companies that test them" from={["Don't test", 1, "1×"]} to={["Test", 6, "Nearly 6×"]} source={<Source of="databricksTests">Databricks customers, Jan 2026</Source>} />
        </div></section>
      </div>

      <section className="block">
        <h2>What it has built</h2>
        <ul className="built">{systems.map((x) => <li key={x.id}><a className="card" href={`#/products/${x.id}`}><small>{x.request.team}</small><h3>{x.blueprint!.name}</h3><p>{x.blueprint!.does}</p></a></li>)}</ul>
      </section>
    </>
  );
}
