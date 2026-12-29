import { motion } from "motion/react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Blueprint, Kind } from "./data";
import { Icon } from "./Icon";

export type Status = "hidden" | "drawn" | "making" | "ready" | "busy" | "done" | "passed" | "failed";
export interface Flow { from: string; to: string; key: string; tone?: Kind }
const guards = (b: Blueprint, connector: string) => b.guardrails.filter((g) => g.tools.some((t) => t.startsWith(connector + ".")));
interface Box { id: string; x: number; y: number; w: number; h: number }

/** How many lines a name takes, given the room for it. */
const lines = (text: string, letter: number, room: number) => text.split(" ").reduce(([n, used], word) => { const w = word.length * letter; return used && used + letter / 2 + w > room ? [n + 1, w] : [n, used + (used ? letter / 2 : 0) + w]; }, [1, 0])[0];

/** Works out where everything goes for the space there is. Wide screens read left to right, phones top to bottom. */
export function arrange(b: Blueprint, W: number, H: number) {
  const depth = new Map<string, number>();
  const deep = (id: string): number => {
    if (!depth.has(id)) depth.set(id, Math.max(0, ...b.agents.find((a) => a.id === id)!.after.map((x) => deep(x) + 1)));
    return depth.get(id)!;
  };
  b.agents.forEach((a) => deep(a.id));
  const steps = Math.max(...depth.values()) + 1;
  const columns = [["lead"], ...Array.from({ length: steps }, (_, i) => b.agents.filter((a) => depth.get(a.id) === i).map((a) => a.id)), ["app"]];
  const skillName = (id: string) => b.skills.find((k) => k.id === id)!.name;
  let small = false;
  const tall = (id: string, w: number) => {
    const agent = b.agents.find((a) => a.id === id), name = id === "app" ? b.app.name : id === "lead" ? "Lead" : agent!.name;
    const skills = small && agent?.skills.length ? [26] : agent?.skills.map((k) => 7 + 15 * lines(skillName(k), 6.8, w - 64) + 4) ?? [];
    return Math.max(54, 21 + 18 * lines(name, 7.8, w - 54) + (id === "app" ? 0 : 17) + (skills.length ? 3 + skills.reduce((x, y) => x + y, 0) : 0));
  };
  const boxes = new Map<string, Box>();
  const wide = W >= 720;
  if (wide) {
    // A long chain of teammates gets the room that the two end cards can spare.
    const long = steps > 3, gap = long ? 30 : Math.min(54, W * 0.04), first = long ? 88 : Math.min(150, W * 0.15), last = long ? 112 : first;
    const mid = Math.min(212, (W - first - last - gap * (columns.length - 1)) / steps);
    const used = first + last + mid * steps + gap * (columns.length - 1);
    const spread = columns.length > 1 ? (W - used) / (columns.length - 1) : 0;
    const n = b.connectors.length, cw = Math.min(290, (W - 20 * (n - 1)) / n);
    // Guardrails sit on the connector they protect. Two rows are needed when their names don't fit in one.
    const rowsFor = (c: { id: string }) => guards(b, c.id).reduce(([row, used], g) => { const w = g.name.length * 6.3 + 35; return used + w > cw - 24 ? [row + 1, w] : [row, used + w]; }, [1, 0])[0];
    const deepFor = (c: { id: string }) => 44 + (guards(b, c.id).length ? 3 + 25 * rowsFor(c) : 0);
    const floor = Math.max(...b.connectors.map(deepFor)), width = (c: string[]) => (c[0] === "lead" ? first : c[0] === "app" ? last : mid);
    const tallest = () => Math.max(...columns.map((c) => c.reduce((n, id) => n + tall(id, width(c)) + 8, -8)));
    // Short on height: skills shrink to icons. Still short: the picture grows.
    small = tallest() > H - floor - 34;
    H = Math.max(H, tallest() + floor + 34);
    const top = H - floor - 34;
    let x = 0;
    for (const c of columns) {
      const w = width(c);
      const total = c.reduce((n, id) => n + tall(id, w), 0), space = Math.max(8, Math.min(34, (top - total) / (c.length + 1)));
      let y = (top - total - space * (c.length - 1)) / 2;
      for (const id of c) { boxes.set(id, { id, x, y, w, h: tall(id, w) }); y += tall(id, w) + space; }
      x += w + gap + spread;
    }
    const left = (W - n * cw - 20 * (n - 1)) / 2;
    b.connectors.forEach((c, i) => boxes.set(c.id, { id: c.id, x: left + i * (cw + 20), y: H - floor, w: cw, h: deepFor(c) }));
    return { boxes, height: H, wide, small };
  }
  small = columns.some((c) => c.length > 1 && (W - 10 * (c.length - 1)) / c.length < 140);
  let y = 0;
  for (const c of columns) {
    const single = c.length === 1, w = single ? Math.min(210, W) : (W - 10 * (c.length - 1)) / c.length;
    const h = Math.max(...c.map((id) => tall(id, w)));
    c.forEach((id, i) => boxes.set(id, { id, x: single ? (W - w) / 2 : i * (w + 10), y, w, h }));
    y += h + 30;
  }
  for (const c of b.connectors) {
    const h = guards(b, c.id).length ? 72 : 44;
    boxes.set(c.id, { id: c.id, x: 0, y, w: W, h });
    y += h + 10;
  }
  return { boxes, height: y - 10, wide, small };
}

const curve = (a: Box, b: Box, wide: boolean, tool: boolean) => {
  if (tool && wide) {
    // Runs down the gap between columns, so it never crosses a teammate.
    const [x1, y1, x2, y2] = [a.x + a.w, a.y + a.h - 14, b.x + b.w / 2, b.y], gap = x1 + 17, turn = Math.max(y1 + 18, y2 - 64);
    return `M${x1} ${y1}Q${gap} ${y1} ${gap} ${y1 + 17}L${gap} ${turn}C${gap} ${turn + 46} ${x2} ${turn + 14} ${x2} ${y2}`;
  }
  if (tool) {
    const [x1, y1, x2, y2] = [a.x + a.w / 2, a.y + a.h, b.x + b.w / 2, b.y], m = (y1 + y2) / 2;
    return `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
  }
  if (wide) {
    const [x1, y1, x2, y2] = [a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2], m = (x1 + x2) / 2;
    return `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
  }
  const [x1, y1, x2, y2] = [a.x + a.w / 2, a.y + a.h, b.x + b.w / 2, b.y], m = (y1 + y2) / 2;
  return `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
};
const MODEL = { haiku: "Haiku", sonnet: "Sonnet", opus: "Opus" };

export function Graph({ blueprint: b, status, flows = [], picked, onPick, label }: { blueprint: Blueprint; status: Record<string, Status>; flows?: Flow[]; picked?: string; onPick?: (id: string) => void; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const watch = new ResizeObserver(read);
    watch.observe(el);
    read();
    return () => watch.disconnect();
  }, []);
  const { boxes, height, wide, small } = useMemo(() => arrange(b, size.w || 1000, size.h || 480), [b, size]);
  const edges = useMemo(() => {
    const waited = new Set(b.agents.flatMap((a) => a.after));
    const before = (id: string): string[] => b.agents.find((a) => a.id === id)!.after.flatMap((x) => [x, ...before(x)]);
    // Leaves out a line when a longer path through another teammate already shows it.
    const direct = (a: Blueprint["agents"][number]) => a.after.filter((x) => !a.after.some((y) => y !== x && before(y).includes(x)));
    return [
      ...b.agents.flatMap((a) => (a.after.length ? direct(a) : ["lead"]).map((x) => ({ from: x, to: a.id, tool: false }))),
      ...b.agents.filter((a) => !waited.has(a.id)).map((a) => ({ from: a.id, to: "app", tool: false })),
      ...b.agents.flatMap((a) => [...new Set(a.tools.map((t) => t.split(".")[0]))].map((c) => ({ from: a.id, to: c, tool: true }))),
    ];
  }, [b]);
  const seen = (id: string) => (status[id] ?? "drawn") !== "hidden";
  const node = (id: string, kind: Kind, name: string, extra: React.ReactNode, icon: Kind | "lead" = kind) => {
    const p = boxes.get(id)!, s = status[id] ?? "drawn";
    if (s === "hidden") return null;
    const inside = <><span className="node-top"><Icon name={icon} size={17} /><b>{name}</b></span>{extra}{s === "passed" || s === "done" ? <span className="tick"><Icon name="check" size={11} /></span> : null}</>;
    return (
      <motion.div key={id} className={`node ${kind} ${s} ${picked === id ? "picked" : ""}`} style={{ left: p.x, top: p.y, width: p.w, height: p.h }} initial={{ opacity: 0, scale: 0.82 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 320, damping: 26 }}>
        {onPick ? <button className="node-hit" onClick={() => onPick(id)} aria-label={`${name}, ${kind}`} aria-pressed={picked === id} /> : null}
        {inside}
      </motion.div>
    );
  };
  const chip = (kind: Kind, id: string, name: string) => {
    const s = status[id] ?? "drawn";
    if (s === "hidden") return null;
    const inner = <><Icon name={kind} size={13} /><span>{name}</span></>;
    return onPick ? <button key={id} className={`chip ${kind} ${s} ${picked === id ? "picked" : ""}`} onClick={() => onPick(id)} title={name}>{inner}</button> : <span key={id} className={`chip ${kind} ${s}`} title={name}>{inner}</span>;
  };
  return (
    <div className={`graph ${small ? "small" : ""}`} ref={box} role="group" aria-label={label} style={wide ? { minHeight: height > size.h + 1 ? height : undefined } : { height }}>
      {size.w > 0 && (
        <>
          <svg className="edges" width={size.w} height={height} aria-hidden>
            {edges.filter((e) => seen(e.from) && seen(e.to) && (wide || !e.tool)).map((e) => <path key={e.from + e.to} d={curve(boxes.get(e.from)!, boxes.get(e.to)!, wide, e.tool)} className={e.tool ? "tool" : ""} />)}
            {flows.map((f) => {
              const back = !edges.some((e) => e.from === f.from && e.to === f.to);
              const [from, to] = back ? [f.to, f.from] : [f.from, f.to];
              const edge = edges.find((e) => e.from === from && e.to === to);
              if (!edge || !seen(from) || !seen(to) || (edge.tool && !wide)) return null;
              const d = curve(boxes.get(from)!, boxes.get(to)!, wide, edge.tool);
              return <g key={f.key} className={`flow ${f.tone ?? "agent"}`}><path d={d} /><circle r="5"><animateMotion dur="0.9s" path={d} repeatCount="indefinite" keyPoints={back ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear" /></circle></g>;
            })}
          </svg>
          {node("lead", "agent", "Lead", <small>Sonnet</small>, "lead")}
          {b.agents.map((a) => node(a.id, "agent", a.name, <><small>{MODEL[a.model]}</small>{a.skills.length > 0 && <span className="chips">{a.skills.map((s) => chip("skill", s, b.skills.find((x) => x.id === s)!.name))}</span>}</>))}
          {b.connectors.map((c) => node(c.id, "connector", c.name, <span className="chips">{guards(b, c.id).map((g) => chip("guardrail", g.id, g.name))}</span>))}
          {node("app", "app", b.app.name, null)}
        </>
      )}
    </div>
  );
}
