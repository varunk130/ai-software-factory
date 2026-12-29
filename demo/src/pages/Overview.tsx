import { type ReactNode, useEffect, useMemo, useState } from "react";
import { type System, cents, finalRuns, gather, partCount, testTotal, useLoad, type Run } from "../data";
import { buildState } from "../build-state";
import { runState } from "../run-state";
import { Graph } from "../Graph";
import { Icon } from "../Icon";
import { AppFrame } from "../parts/AppFrame";
import { usePlay } from "../play";

const ASK: Record<string, string> = { "renewal-desk": "Find the renewals we could lose, and draft what to offer.", "launch-crew": "Turn customer feedback into what we build next.", "partner-desk": "Review partner applications and draft replies." };

function Hero({ systems }: { systems: System[] }) {
  const [n, setN] = useState(0);
  const s = systems[n % systems.length];
  const first = finalRuns(s)[0];
  const run = useLoad<Run>(first ? `${s.base}/${first.file}` : null);
  const plan = useMemo(() => {
    const b = s.events.find((e) => e.type === "blueprint");
    if (b?.type !== "blueprint") return [];
    const parts = s.events.filter((e) => e.type === "blueprint" || e.type === "part");
    return [{ t: 0, type: "request" as const }, ...parts].map((e, i) => ({ ...e, t: i * 1000 }));
  }, [s]);
  const moves = useMemo(() => gather(run?.moves ?? []).map((m, i) => ({ m, t: (plan.length + 2 + i) * 1000 })), [run, plan]);
  const script = useMemo(() => [...plan.map((e) => ({ t: e.t, e, m: undefined })), ...moves.map(({ m, t }) => ({ t, m, e: undefined }))], [plan, moves]);
  const play = usePlay(script, { speed: 1000 / 420, least: 420, most: 420, id: s.id });
  useEffect(() => {
    if (!play.ended || systems.length < 2) return;
    const wait = setTimeout(() => setN((x) => (x + 1) % systems.length), 2600);
    return () => clearTimeout(wait);
  }, [play.ended, systems.length]);
  const shown = script.slice(0, play.shown);
  const built = buildState(shown.flatMap((x) => (x.e ? [x.e] : [])));
  const doing = shown.flatMap((x) => (x.m ? [x.m] : []));
  const live = doing.length && s.blueprint ? runState(s.blueprint, doing, play.ended) : null;
  return (
    <section className="hero-stage" aria-label="A team being built and put to work">
      <div className="ask"><span>{ASK[s.id] ?? s.request.words}</span></div>
      <div className="hero-graph">{built.blueprint && s.blueprint && <Graph key={s.id} blueprint={s.blueprint} status={live ? live.status : built.status} flows={live?.flows} label={`${s.blueprint.name}: ${s.blueprint.agents.length + 1} agents`} />}</div>
      <div className="hero-foot">
        <span role="status">{live ? (play.ended ? "Done" : "Working") : "Building"}</span>
        <div className="dots" role="group" aria-label="Choose an example">{systems.map((x, i) => <button key={x.id} aria-pressed={x === s} aria-label={x.blueprint?.name} onClick={() => setN(i)} />)}</div>
        <button className="plain" onClick={play.toggle}>{play.playing ? "Pause" : "Play"}</button>
      </div>
    </section>
  );
}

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

const Waffle = ({ n }: { n: number }) => <div className="waffle" aria-hidden>{Array.from({ length: 100 }, (_, i) => <i key={i} className={i < n ? "on" : ""} />)}</div>;

/** Two columns, before and after, drawn to the same scale. */
function Rise({ kind, from, to, says, source }: { kind: string; from: [string, number, string]; to: [string, number, string]; says: string; source: ReactNode }) {
  const top = Math.max(from[1], to[1]);
  return (
    <figure className={`rise ${kind}`}>
      <div className="columns" role="img" aria-label={`${from[0]}: ${from[2]}. ${to[0]}: ${to[2]}.`}>
        {[from, to].map(([when, n, label], i) => <div key={when} className={i ? "now" : ""}><b>{label}</b><i style={{ height: `calc((100% - 60px) * ${(n / top).toFixed(4)})` }} /><span>{when}</span></div>)}
      </div>
      <figcaption>{says}{source}</figcaption>
    </figure>
  );
}

function Problem({ n, says, source, kind, answer, proof }: { n: number; says: string; source: ReactNode; kind: "guardrail" | "check" | "agent"; answer: string; proof: string }) {
  return (
    <li>
      <div className="trouble"><Waffle n={n} /><p><b>{n}%</b> {says}</p>{source}</div>
      <div className="solved"><Icon name={kind} size={20} /><p>{answer}</p><strong>{proof}</strong></div>
    </li>
  );
}

function Example({ s }: { s: System }) {
  const first = finalRuns(s)[0];
  const run = useLoad<Run>(first ? `${s.base}/${first.file}` : null);
  const b = s.blueprint!;
  return (
    <a className="example" href={`#/run/${s.id}`}>
      <div className="peek" aria-hidden inert>{run && <AppFrame base={s.base} result={run.result} title={b.app.name} />}</div>
      <div className="example-text">
        <small>{s.request.team}</small>
        <h3>{b.name}</h3>
        <span className="tally">{([["agent", b.agents.length + 1], ["skill", b.skills.length], ["connector", b.connectors.length], ["guardrail", b.guardrails.length]] as const).map(([k, n]) => <span key={k} className={`k ${k}`} title={`${n} ${k}s`}><Icon name={k} size={15} />{n}</span>)}</span>
      </div>
    </a>
  );
}

export function Overview({ systems }: { systems: System[] }) {
  const tests = systems.reduce((n, s) => n + testTotal(s), 0), parts = systems.reduce((n, s) => n + partCount(s.blueprint!), 0);
  const guardrails = systems.reduce((n, s) => n + s.blueprint!.guardrails.length, 0);
  const time = systems.reduce((n, s) => n + s.seconds, 0) / systems.length, usd = systems.reduce((n, s) => n + s.usd, 0) / systems.length;
  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1><span>Describe the work.</span> <span>Get an AI team.</span></h1>
          <p>A software factory that designs, builds and tests teams of AI agents.</p>
          <div className="buttons"><a className="button" href="#/build"><Icon name="play" size={16} />Watch a build</a><a className="button quiet" href="#/run">See a team work</a></div>
        </div>
        <div className="short"><h2>TLDR</h2><dl>
          <div><dt>Problem</dt><dd>Companies are running AI agents they don't fully trust.</dd></div>
          <div><dt>Why now</dt><dd>Agents are live in 71% of large US companies, up from 40% last year.</dd></div>
          <div><dt>Opportunity</dt><dd>Business spending on agent software is forecast at $383 billion in 2027.</dd></div>
          <div><dt>Solution</dt><dd>A factory that builds the whole team and ships only what passes hidden tests.</dd></div>
          <div><dt>Status</dt><dd>{systems.length} teams built and tested. No company uses it yet.</dd></div>
        </dl></div>
      </section>

      <div className="market">
        <section className="card"><h2>The trends</h2>
          <div className="rises">
            <Rise kind="agent" from={["2025", 40, "40%"]} to={["2026", 71, "71%"]} says="Large US companies with agents live" source={<Source of="zapier">Zapier, Sept 2026</Source>} />
            <Rise kind="connector" from={["Start", 100, "1×"]} to={["Month 4", 427, "4.3×"]} says="Use of agents that work in teams" source={<Source of="databricks">Databricks customers, Jan 2026</Source>} />
            <Rise kind="guardrail" from={["2025", 16, "16%"]} to={["2026", 33, "33%"]} says="Teams that call security their top blocker" source={<Source of="langchain">LangChain, Dec 2026</Source>} />
          </div>
        </section>
        <section className="card"><h2>The opportunity</h2>
          <div className="rises">
            <Rise kind="skill" from={["2027", 382.7, "$383B"]} to={["2030", 1077.6, "$1.08T"]} says="Forecast business spending on agents, mostly built into other software" source={<Source of="gartner">Gartner, Oct 2026, reported by Software Strategies</Source>} />
            <figure className="six"><b>Nearly 6×</b><figcaption>more AI goes live at companies that test it<Source of="databricksTests">Databricks customers, Jan 2026</Source></figcaption></figure>
          </div>
        </section>
      </div>

      <section className="card problems"><h2>The problems it solves</h2>
        <ul>
          <Problem n={70} says="of leaders testing agents don't feel they can trust and govern them" source={<Source of="deloitte">Deloitte, Aug 2026</Source>} kind="guardrail" answer="A guardrail checks every action that changes something." proof={`${guardrails} guardrails built`} />
          <Problem n={12} says="of teams are very sure they'd notice an agent getting worse" source={<Source of="langchain">LangChain, Dec 2026</Source>} kind="check" answer="Every team comes with tests you can run again." proof={`${tests} tests passed`} />
          <Problem n={5} says="of companies call their processes highly prepared for agents" source={<Source of="deloitte">Deloitte, Aug 2026</Source>} kind="agent" answer="Start from a few plain sentences. The factory designs the rest." proof={`About ${Math.round(time / 60)} minutes to build`} />
        </ul>
      </section>

      <section className="examples"><h2>Watch it build</h2><Hero systems={systems} /></section>
      <section className="examples"><h2>Built by the factory</h2><div className="example-row">{systems.map((s) => <Example key={s.id} s={s} />)}</div><p className="soft made">{parts} working parts in all. Average model cost {cents(usd)} a team, at list price.</p></section>
    </>
  );
}
