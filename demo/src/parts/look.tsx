import type { CSSProperties, ReactNode } from "react";
import { type Blueprint, type Kind } from "../data";
import { Icon } from "../Icon";

/** A team keeps its color on every page: a strong one for marks and a pastel for blocks. */
const SLOT: Record<string, number> = { "renewal-desk": 1, "launch-crew": 2, "partner-desk": 3, "invoice-check": 4 };
export const team = (id: string) => { const n = SLOT[id] ?? 5; return { "--team": `var(--t${n})`, "--pastel": `var(--p${n})`, "--on": n === 1 ? "#fff" : "var(--ink)" } as CSSProperties; };

/** The pastel block at the top of a page. */
export function Band({ title, lead, side, children, back, style }: { title: ReactNode; lead?: ReactNode; side?: ReactNode; children?: ReactNode; back?: ReactNode; style?: CSSProperties }) {
  return <section className="band" style={style}><div className="wrap">{back}<div className="title-row"><div><h1>{title}</h1>{lead && <p className="lead">{lead}</p>}</div>{side}</div>{children}</div></section>;
}

/** A hundred squares, so a percentage can be seen and counted. */
export function Hundred({ now, before = 0, says }: { now: number; before?: number; says: string }) {
  return <div className="hundred" role="img" aria-label={says}>{Array.from({ length: 100 }, (_, i) => <i key={i} className={i < before ? "before" : i < now ? "now" : ""} />)}</div>;
}

/** One square per check: filled when it passed, crossed when it didn't. */
export function Marks({ passed, total }: { passed: number; total: number }) {
  return <span className="marks"><span aria-hidden>{Array.from({ length: total }, (_, i) => <i key={i} className={i < passed ? "ok" : "bad"}>{i < passed ? null : <Icon name="cross" size={11} />}</i>)}</span><b>{passed} of {total}</b></span>;
}

/** Every part of a team as a tile, grouped by kind. */
export function Mosaic({ b }: { b: Blueprint }) {
  const kinds: [Kind, number, string][] = [["agent", b.agents.length + 1, "agents"], ["skill", b.skills.length, "skills"], ["connector", b.connectors.length, "connectors"], ["guardrail", b.guardrails.length, "guardrails"], ["app", 1, "app"]];
  return <div className="mosaic" role="img" aria-label={kinds.map(([, n, name]) => `${n} ${name}`).join(", ")}>{kinds.flatMap(([kind, n]) => Array.from({ length: n }, (_, i) => <i key={kind + i} className={kind}><Icon name={kind} size={17} /></i>))}</div>;
}
