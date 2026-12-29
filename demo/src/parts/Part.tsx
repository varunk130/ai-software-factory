import { type Blueprint, type Ev, type Kind, type System, describe } from "../data";
import { Icon } from "../Icon";

const WHAT: Record<Kind, string> = { agent: "Agent", skill: "Skill", connector: "Connector", guardrail: "Guardrail", app: "App" };
/** One part up close: what it is, how it's wired, and the real file. */
export function Part({ s, id, kind, blueprint: b, events = s.events, onClose }: { s: System; id: string; kind: Kind; blueprint: Blueprint; events?: Ev[]; onClose?: () => void }) {
  const d = describe(b, id)!;
  let text = "";
  for (const e of events) {
    if (e.type === "part" && e.id === id) text = e.content;
    if (e.type === "repair") for (const r of e.repairs) if (r.part.split("/")[1] === id) text = r.after;
  }
  const agent = b.agents.find((a) => a.id === id), connector = b.connectors.find((c) => c.id === id), guard = b.guardrails.find((g) => g.id === id);
  const tools = agent?.tools ?? guard?.tools ?? connector?.tools.map((t) => t.name) ?? [];
  const results = events.findLast((e) => e.type === "part-tests");
  const mine = results?.type === "part-tests" ? results.results.filter((r) => r.id === id) : [];
  return (
    <>
      <div className="part-head"><h2 className={kind}><Icon name={id === "lead" ? "lead" : kind} />{d.name}</h2>{onClose && <button className="round small" onClick={onClose} aria-label="Close"><Icon name="cross" size={15} /></button>}</div>
      <p className="big-line">{d.does}</p>
      <p className="tags"><span>{WHAT[kind]}</span>{agent && <span>{agent.model[0].toUpperCase() + agent.model.slice(1)}</span>}{tools.map((t) => <span key={t}>{(t.split(".")[1] ?? t).replaceAll("_", " ")}</span>)}{mine.length > 0 && <span>{mine.filter((r) => r.ok).length} of {mine.length} tests</span>}</p>
      {text ? <pre className="code" tabIndex={0}>{text}</pre> : <p className="soft">Not built yet.</p>}
    </>
  );
}
