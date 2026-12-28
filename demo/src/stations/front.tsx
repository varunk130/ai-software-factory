import { useEffect, useState } from "react";
import { STATIONS, dollars, longDay, type Ev, type StationId } from "../data";
import { derive } from "../data";
import { useJob, useReplay } from "../context";
import { Decide, NextStation } from "../parts/Decide";
import { Code, Mark, Tabs, TestName, Working } from "../parts/ui";

export function useStation(id: StationId, total?: number) {
  const { run, live, seen, markSeen } = useJob();
  const own = run.events.filter((e) => e.station === id && e.type !== "decision");
  const replay = useReplay(own, `${run.id}/${id}`, live, seen, markSeen, total);
  const first = own[0] ? run.events.indexOf(own[0]) : 0;
  const before = run.events.slice(0, first).filter((e) => e.station !== id);
  const job = derive([...before, ...replay.shown] as Ev[]);
  const busy = job.agents.filter((a) => a.station === id && !a.done).map((a) => a.agent);
  // A live station is finished once it asks a person something, the work moves past it, or the job ends.
  const last = own.at(-1);
  const order = (s: Ev["station"]) => STATIONS.findIndex((x) => x.id === s);
  const moved = !!last && (last.type === "waiting" || run.outcome !== "running" || run.events.slice(run.events.lastIndexOf(last)).some((e) => order(e.station) > order(id)));
  return { ...replay, job, busy, done: own.length > 0 && (live ? moved : !replay.playing) };
}

export function StationHead({ id, playing, finish, children }: { id: StationId; playing: boolean; finish(): void; children?: React.ReactNode }) {
  const s = STATIONS.find((x) => x.id === id)!;
  return (
    <header className="station-head">
      <div><h1>{s.name}</h1><p>{children ?? s.line}</p></div>
      {playing && <button className="quiet" onClick={finish}>Skip to the result</button>}
    </header>
  );
}

const VERDICT = { build: "Build it", ask: "Ask first", refuse: "Refuse it" };

export function Choose() {
  const s = useStation("choose", 1600);
  const { run, choices, live } = useJob();
  const r = run.request, c = s.job.check;
  const declined = choices.choose === "decline" || (live && s.job.outcome?.outcome === "declined");
  return (
    <>
      <StationHead id="choose" {...s} />
      <div className="two">
        <section className="panel">
          <h2>What {r.customer === "Your idea" ? "you asked for" : "the customer said"}</h2>
          <blockquote>{r.words}</blockquote>
          <dl className="facts">
            <dt>From</dt><dd>{r.from}{r.customer !== "Your idea" && `, ${r.customer}`}</dd>
            <dt>Work</dt><dd>{r.kind === "new" ? "A new product, from a blank page" : "A change to a product they already use"}</dd>
            {r.value && <><dt>Worth</dt><dd>{dollars(r.value)}, {r.valueNote}</dd></>}
            {r.answerBy && <><dt>Answer by</dt><dd>{longDay(r.answerBy)}</dd></>}
            {!!r.alsoAsked && <><dt>Others asking</dt><dd>{r.alsoAsked} customers</dd></>}
          </dl>
        </section>
        <section className="panel">
          <h2>Request check</h2>
          <Working names={s.busy} />
          {c && (
            <>
              <p className={`verdict ${c.verdict}`}>{VERDICT[c.verdict]}</p>
              <p>{c.verdict === "refuse" ? c.reason : c.need}</p>
              {c.ignoredInstructions.length > 0 && <div className="note"><b>Ignored instructions inside the request</b><ul>{c.ignoredInstructions.map((i) => <li key={i}>{i}</li>)}</ul></div>}
              {c.verdict === "refuse" && <><h3>Safer option</h3><p>{c.saferOption}</p></>}
              {c.verdict === "ask" && <><h3>Question to answer first</h3><p>{c.question}</p></>}
            </>
          )}
        </section>
      </div>
      <Decide station="choose" ready={s.done} next={{ specify: "specify" }}>
        {declined && c && <div className="reply"><h3>Reply to the customer</h3><p>{c.reply}</p></div>}
        {choices.choose === "safer" && !live && <p>This recording stopped at the refusal. Run the factory on your own computer to build the safer option.</p>}
      </Decide>
    </>
  );
}

export function Specify() {
  const s = useStation("specify", 1600);
  const { live } = useJob();
  const spec = s.job.spec;
  const [picked, pick] = useState<Record<number, string>>({});
  useEffect(() => pick({}), [spec?.rules]);
  const changed = spec?.decisions.some((d, i) => picked[i] && picked[i] !== d.recommended);
  return (
    <>
      <StationHead id="specify" {...s} />
      <section className="panel">
        <Working names={s.busy} />
        {spec && (
          <>
            <h2>{spec.product}</h2>
            <p className="lead">{spec.problem}</p>
            <Tabs tabs={[
              { label: `Your decisions (${spec.decisions.length})`, body: (
                <div className="questions">
                  {spec.decisions.map((d, i) => (
                    <fieldset key={i}>
                      <legend>{d.question}</legend>
                      {d.options.map((o) => (
                        <label key={o}><input type="radio" name={`d${i}`} checked={(picked[i] ?? d.recommended) === o} onChange={() => pick({ ...picked, [i]: o })} /><span>{o}{o === d.recommended && <em> {d.chosen ? "your choice" : "suggested"}</em>}</span></label>
                      ))}
                      <p className="why">{d.why}</p>
                    </fieldset>
                  ))}
                </div>) },
              { label: `Rules (${spec.rules.length})`, body: <ol className="rules">{spec.rules.map((r) => <li key={r.id}><b className="tag">{r.id}</b><span>{r.rule}</span></li>)}</ol> },
              { label: "Screens", body: <dl className="facts wide">{spec.screens.map((x) => <div key={x.tab}><dt>{x.tab}</dt><dd>{x.canDo}</dd></div>)}</dl> },
              { label: "Left out", body: <ul className="plain">{spec.leftOut.map((x) => <li key={x}>{x}</li>)}</ul> },
            ]} />
          </>
        )}
      </section>
      <Decide station="specify" ready={s.done} next={{ approve: "lock" }} labels={live && changed ? { approve: "Rewrite it with my answers" } : {}} answers={spec?.decisions.map((d, i) => picked[i] ?? d.recommended)}>
        {changed && <p>{live ? "You'll see the new version before anything is built." : "This recording was built from the suggested answers, so the next stations show that version. A live run rebuilds the specification around yours."}</p>}
      </Decide>
    </>
  );
}

const GIVEN: [string, boolean, boolean, boolean][] = [
  ["The customer's own words", false, true, false],
  ["The product's promises", false, true, false],
  ["The approved rules", true, false, true],
  ["The finished code", false, false, true],
  ["The hidden tests", true, true, false],
];

export function Lock() {
  const s = useStation("lock", 2400);
  const lock = s.job.locked;
  const group = (name: string) => lock?.today.find((g) => g.name === name)?.tests ?? [];
  const list = (name: string, file: string) => (
    <>
      <ul className="tests">{group(name).map((t) => <li key={t.name}><TestName name={t.name} /></li>)}</ul>
      <details><summary>Open the test file</summary><Code text={lock?.files[file] ?? ""} label={file} /></details>
    </>
  );
  const all = lock?.today.flatMap((g) => g.tests) ?? [];
  return (
    <>
      <StationHead id="lock" {...s} />
      <div className="two wide-left">
        <section className="panel">
          <Working names={s.busy} />
          {lock && <Tabs tabs={[
            { label: `Customer scenarios (${group("Customer scenarios").length})`, body: list("Customer scenarios", "customer.test.js") },
            { label: `Rule tests (${group("Rule tests").length})`, body: list("Rule tests", "rules.test.js") },
          ]} />}
        </section>
        <section className="panel">
          <h2>Who sees what</h2>
          <table className="given">
            <thead><tr><td /><th>Rule tester</th><th>Customer tester</th><th>Builder</th></tr></thead>
            <tbody>{GIVEN.map(([what, ...who]) => <tr key={what}><th>{what}</th>{who.map((y, i) => <td key={i}>{y ? <Mark ok /> : <span className="no">No</span>}</td>)}</tr>)}</tbody>
          </table>
          <p>Tests written from the rules can't notice that a rule is wrong. The customer tester never sees the rules, so it can.</p>
          {lock && <p>{all.filter((t) => !t.ok).length} of {all.length} fail on the starting point, because the work isn't done yet.</p>}
        </section>
      </div>
      {s.done && <NextStation to="build">Start building</NextStation>}
    </>
  );
}
