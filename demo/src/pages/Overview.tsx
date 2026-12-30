import type { ReactNode } from "react";
import { type System, partCount, testTotal } from "../data";
import { Icon } from "../Icon";
import { STATIONS } from "../line";
import { Hundred, Mosaic, team } from "../parts/look";
import { Ribbons } from "../parts/Ribbons";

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

/** Two columns, before and after, drawn to the same scale. */
function Columns({ from, to }: { from: [string, number, string]; to: [string, number, string] }) {
  const top = Math.max(from[1], to[1]);
  return (
    <div className="columns" role="img" aria-label={`${from[0]}: ${from[2]}. ${to[0]}: ${to[2]}.`}>
      {[from, to].map(([when, n, label], i) => <p key={when} className={i ? "now" : ""}><b>{label}</b><i style={{ height: `${((100 * n) / top).toFixed(2)}px` }} /><span>{when}</span></p>)}
    </div>
  );
}
function Problem({ n, says, source, answer }: { n: number; says: string; source: ReactNode; answer: string }) {
  return <li className="problem"><div className="top"><Hundred now={n} says={`${n} of 100`} /><div><strong>{n}%</strong><p>{says}</p>{source}</div></div><p className="answer"><Icon name="check" /><span>{answer}</span></p></li>;
}
const IN_SHORT: Record<string, string> = { order: "Plain words come in", plan: "Design the team", tests: "Write hidden tests", build: "Make every part", check: "Practice, then repair", ship: "Pass a final exam" };

export function Overview({ systems }: { systems: System[] }) {
  return (
    <>
      <section className="band hero"><div className="wrap">
        <div className="hero-top">
          <div>
            <h1>A software factory for AI agent teams</h1>
            <p className="lead">Describe a piece of business work. The factory designs the team, builds every part, tests it and ships it.</p>
            <div className="buttons"><a className="button" href="#/factory">Open the factory</a><a className="button quiet" href="#/products">See finished teams</a></div>
          </div>
          <div className="short"><h2>TLDR</h2><dl>
            <div><dt>Problem</dt><dd>Companies are running AI agents they don't fully trust.</dd></div>
            <div><dt>Why now</dt><dd>Agents are live in 71% of large US companies, up from 40% last year.</dd></div>
            <div><dt>Opportunity</dt><dd>Business spending on agent software is forecast at $383 billion in 2027.</dd></div>
            <div><dt>Solution</dt><dd>A factory that ships an agent team only after it passes hidden tests.</dd></div>
            <div><dt>Status</dt><dd>{systems.length} teams built and tested. No company uses it yet.</dd></div>
          </dl></div>
        </div>
        <div className="flow">
        <ol className="stations">{STATIONS.map((x, i) => <li key={x.id}><b>{i + 1}. {x.name}</b><span>{IN_SHORT[x.id]}</span></li>)}</ol>
        <ul className="legend">{systems.map((s) => <li key={s.id} style={team(s.id)}><i />{s.blueprint!.name}</li>)}</ul>
        <Ribbons systems={systems} />
        <p className="reading"><span>Four real orders. The thicker the ribbon, the longer it took.</span><span><i className="badge-key"><Icon name="again" size={13} /></i>Sent back, fixed, then passed</span></p>
        </div>
      </div></section>

      <div className="wrap">
        <section className="block">
          <h2>The problems it solves</h2>
          <ul className="problems">
            <Problem n={70} says="of leaders testing agents don't feel they can trust and govern them" source={<Source of="deloitte">Deloitte, Aug 2026</Source>} answer="A guardrail checks every action that changes something" />
            <Problem n={12} says="of teams are very sure they'd notice an agent getting worse" source={<Source of="langchain">LangChain, Dec 2026</Source>} answer="Tests are written first and kept, so anyone can run them again" />
            <Problem n={5} says="of companies call their processes highly prepared for agents" source={<Source of="deloitte">Deloitte, Aug 2026</Source>} answer="A few plain sentences are enough to start" />
          </ul>
        </section>

        <section className="block">
          <h2>The opportunity and the trends</h2>
          <div className="bento">
            <figure className="tile-big">
              <figcaption><strong>$1.08 trillion</strong>Forecast business spending on agents in 2030, up from $383 billion in 2027. Most of it is built into other software.</figcaption>
              <div className="money" role="img" aria-label="2027: 19 squares. 2030: 54 squares. Each square is about 20 billion dollars.">{([["2027", 19], ["2030", 54]] as const).map(([year, n]) => <div key={year}><span>{year}</span><p>{Array.from({ length: n }, (_, i) => <i key={i} />)}</p></div>)}</div>
              <p className="note">Each square is about $20 billion. <Source of="gartner">Gartner, Oct 2026, reported by Software Strategies</Source></p>
            </figure>
            <figure className="tile-wide"><Hundred now={71} before={40} says="40 of 100 in 2025, 71 of 100 in 2026" /><figcaption><strong>71%</strong>of large US companies have agents live<span className="keys"><span><i className="before" />40% in 2025</span><span><i className="now" />Added in 2026</span></span><Source of="zapier">Zapier, Sept 2026</Source></figcaption></figure>
            <figure><Columns from={["Start", 100, "1×"]} to={["Month 4", 427, "4.3×"]} /><figcaption>Use of agents that work in teams<Source of="databricks">Databricks customers, Jan 2026</Source></figcaption></figure>
            <figure><Columns from={["No tests", 1, "1×"]} to={["Tests", 6, "Nearly 6×"]} /><figcaption>AI projects that go live, at companies that test them<Source of="databricksTests">Databricks customers, Jan 2026</Source></figcaption></figure>
            <figure className="warm"><Columns from={["2025", 16, "16%"]} to={["2026", 33, "33%"]} /><figcaption>Teams that call security their top blocker<Source of="langchain">LangChain, Dec 2026</Source></figcaption></figure>
          </div>
        </section>

        <section className="block">
          <h2>What it has built</h2>
          <ul className="built">{systems.map((x) => <li key={x.id} style={team(x.id)}><a href={`#/products/${x.id}`}><Mosaic b={x.blueprint!} /><div><small>{x.request.team}</small><h3>{x.blueprint!.name}</h3><p>{x.blueprint!.does}</p><small>{partCount(x.blueprint!)} parts, {testTotal(x)} tests</small></div></a></li>)}</ul>
        </section>
      </div>
    </>
  );
}
