import { useEffect, useMemo, useState } from "react";
import { type System, cents, clock, finalRuns, gather, partCount, testTotal, useLoad, type Run } from "../data";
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

const Waffle = ({ n, label }: { n: number; label: string }) => <div className="waffle" role="img" aria-label={label}>{Array.from({ length: 100 }, (_, i) => <i key={i} className={i < n ? "on" : ""} style={{ transitionDelay: `${i * 6}ms` }} />)}</div>;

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
  const time = systems.reduce((n, s) => n + s.seconds, 0) / systems.length, usd = systems.reduce((n, s) => n + s.usd, 0) / systems.length;
  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <h1><span>Describe the work.</span> <span>Get an AI team.</span></h1>
          <p>This factory designs, builds and tests the whole system.</p>
          <div className="buttons"><a className="button" href="#/build"><Icon name="play" size={16} />Watch a build</a><a className="button quiet" href="#/run">See a team work</a></div>
        </div>
        <Hero systems={systems} />
      </section>
      <section className="why" aria-label="Why this matters">
        <article><h2>The problem</h2><div className="pair"><figure><Waffle n={71} label="71 of 100" /><figcaption><b>71%</b> of large companies run AI agents</figcaption></figure><figure className="low"><Waffle n={12} label="12 of 100" /><figcaption><b>12%</b> of teams are very sure they'd spot one getting worse</figcaption></figure></div><small className="source"><a href="https://zapier.com/blog/ai-agents-survey/">Zapier, Sept 2026</a> and <a href="https://langchain.com/state-of-agent-engineering">LangChain, Dec 2026</a></small></article>
        <article><h2>The opportunity</h2><div className="bars" role="img" aria-label="Companies that test their AI get nearly 6 times more of it live"><div><i style={{ height: "16.7%" }} /><span>No test tools</span></div><div className="big"><i style={{ height: "100%" }} /><span>Test tools</span></div><p><b>Nearly 6×</b> more AI goes live where it gets tested</p></div><small className="source"><a href="https://www.databricks.com/blog/enterprise-ai-agent-trends-top-use-cases-governance-evaluations-and-more">Databricks, Jan 2026</a>, its own customers</small></article>
        <article><h2>The answer</h2><dl className="answer"><div><dt>systems built</dt><dd>{systems.length}</dd></div><div><dt>working parts</dt><dd>{parts}</dd></div><div><dt>tests passed</dt><dd>{tests}</dd></div><div><dt>average build</dt><dd>{clock(time)}</dd></div></dl><small className="source">Average model cost {cents(usd)} at list price.</small></article>
      </section>
      <section className="examples"><h2>Built by the factory</h2><div className="example-row">{systems.map((s) => <Example key={s.id} s={s} />)}</div></section>
    </>
  );
}
