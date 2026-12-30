import { useEffect, useState } from "react";
import { type System, cents, clock, partCount, testTotal } from "../data";
import { STATIONS, asOf, line } from "../line";
import { Icon } from "../Icon";
import { Band, team } from "../parts/look";

const SPEED = 45;
/** The floor: every order, and how it went at each station. */
export function Factory({ orders: all, canBuild, onNew }: { orders: System[]; canBuild: boolean; onNew: (id: string) => void }) {
  const [asking, ask] = useState(false);
  const [t, setT] = useState<number | null>(null); // the moment being replayed
  const past = all.filter((s) => s.outcome !== "building"), length = Math.max(...past.map((s) => s.events.at(-1)!.t));
  useEffect(() => {
    if (t === null) return;
    if (t > length + 60_000) return setT(null);
    const timer = setTimeout(() => setT(t + 100 * SPEED), 100);
    return () => clearTimeout(timer);
  }, [t, length]);
  const orders = t === null ? all : past.map((s) => asOf(s, t));
  const done = orders.filter((s) => s.outcome === "released");
  const sentBack = orders.reduce((n, s) => n + s.events.filter((e) => e.type === "sent-back" || e.type === "repair").length, 0);
  const longest = Math.max(...past.flatMap((s) => { const x = line(s); return STATIONS.map(({ id }) => x[id].to - x[id].from); }));
  const facts: [string, string][] = [
    ["Teams shipped", String(done.length)],
    ["Parts made", String(done.reduce((n, s) => n + partCount(s.blueprint!), 0))],
    ["Tests passed", String(done.reduce((n, s) => n + testTotal(s), 0))],
    ["Sent back or repaired", `${sentBack} times`],
    ["Average time", done.length ? clock(done.reduce((n, s) => n + s.seconds, 0) / done.length) : "0:00"],
    ["Average model cost", done.length ? cents(done.reduce((n, s) => n + s.usd, 0) / done.length) : "$0.00"],
  ];
  return (
    <>
      <Band title="Factory floor" lead="Every order goes through the same six stations. It only moves on when its check passes." side={<div className="buttons"><button className="button quiet" onClick={() => setT(t === null ? 0 : null)}><Icon name={t === null ? "play" : "cross"} size={16} />{t === null ? "Replay the orders" : "Stop"}</button><button className="button" onClick={() => ask(!asking)} aria-expanded={asking}><Icon name="plus" size={16} />New order</button></div>}>
        <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </Band>
      <div className="wrap">
      {asking && <NewOrder canBuild={canBuild} onBuilt={onNew} />}
      <div className="floor" role="table" aria-label="Orders on the factory floor">
        <div className="floor-row head" role="row">{STATIONS.map((x, i) => <span key={x.id} role="columnheader"><b>{i + 1}</b>{x.name}</span>)}</div>
        {orders.map((s) => {
          const end = all.find((x) => x.id === s.id)!.events.at(-1)!.t, at = line(s, t === null ? undefined : Math.min(t, end));
          return (
            <div className="floor-row" role="row" key={s.id} style={team(s.id)}>
              {STATIONS.map(({ id, name }, i) => {
                const x = at[id];
                return (
                  <a key={id} role="cell" href={`#/factory/${s.id}/${id}`} className={`cell ${x.state} ${x.fixed ? "fixed" : ""}`}>
                    <span className="cell-name">{name}</span>
                    <b>{i === 0 ? all.find((x) => x.id === s.id)!.blueprint?.name ?? "New order" : x.state === "waiting" ? "Waiting" : x.value || "Working"}</b>
                    <small>{x.fixed ? <Icon name="again" size={14} /> : i > 0 && x.state === "done" && <Icon name="check" size={14} />}{i === 0 ? x.value : x.note}</small>
                    {i > 0 && x.state !== "waiting" && <time><i><u style={{ width: `${Math.min(100, (100 * (x.to - x.from)) / longest)}%` }} /></i>{clock(x.to - x.from)}</time>}
                  </a>
                );
              })}
            </div>
          );
        })}
      </div>
      {t !== null && <p className="replaying" role="status"><b>{clock(Math.min(t, length) / 1000)}</b> Replaying all {past.length} orders side by side, {SPEED} times faster than they ran.</p>}
      {t === null && <p className="key"><span><i />Time at the station</span><span className="ok"><Icon name="check" size={15} />Passed first time</span><span className="fix"><Icon name="again" size={15} />Sent back or repaired, then passed</span><span>Select any cell to open it</span></p>}
      <Lessons orders={past} />
      </div>
    </>
  );
}

function Lessons({ orders }: { orders: System[] }) {
  const rows = orders.flatMap((s) => s.lessons.map((l) => ({ l, s, to: orders.filter((o) => o.knew.lessons.some((k) => k.lesson === l)) })));
  return (
    <section className="block">
      <h2>What the factory learned</h2>
      <p className="soft">A repair leaves a lesson. Later orders start with it.</p>
      <ul className="lessons">{rows.map(({ l, s, to }) => <li key={l} style={team(s.id)}><p>{l}</p><small>From {s.blueprint!.name}{to.length ? `. Given to ${to.map((o) => o.blueprint?.name).join(" and ")}` : ""}</small></li>)}</ul>
    </section>
  );
}

function NewOrder({ canBuild, onBuilt }: { canBuild: boolean; onBuilt: (id: string) => void }) {
  const [words, set] = useState(""), [problem, setProblem] = useState("");
  const begin = async () => {
    const r = await fetch("/api/builds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ words }) }).catch(() => null);
    const got = await r?.json().catch(() => null);
    if (r?.ok) onBuilt(got.id);
    else setProblem(got?.error ?? "The factory didn't answer. Check that it's still running.");
  };
  if (!canBuild) return <div className="new card"><h2>Place an order on your own Mac</h2><p className="soft">New orders need Claude Code, signed in. This page shows recorded ones.</p><pre className="code">git clone https://github.com/varunk130/ai-software-factory{"\n"}cd ai-software-factory{"\n"}python3 -m factory start</pre></div>;
  return (
    <form className="new card" onSubmit={(e) => { e.preventDefault(); void begin(); }}>
      <h2><label htmlFor="words">What work should the team do?</label></h2>
      <textarea id="words" rows={3} autoFocus value={words} onChange={(e) => set(e.target.value)} placeholder="Every morning, sort new support tickets by urgency and draft a reply to each. Nothing is sent without me." />
      <div className="buttons"><button className="button" disabled={words.trim().length < 30}>Place order</button><span className="soft">Allow up to 20 minutes. Uses your Claude plan.</span></div>
      {problem && <p role="alert" className="bad-text">{problem}</p>}
    </form>
  );
}
