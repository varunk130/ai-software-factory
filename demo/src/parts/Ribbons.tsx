import { useEffect, useRef, useState } from "react";
import { type System, clock } from "../data";
import { STATIONS, line } from "../line";
import { team } from "./look";

const FLAT = 0.24, STRANDS = 6;
export interface Edge { along: number; from: number; to: number }

/** Where each ribbon's two edges run. Thickness is the time an order spent at a station. */
export function lay(times: number[][], length: number, across: number, gap = 14, first = 40, thin = 5) {
  const n = times[0].length, step = length / n, most = Math.max(...times[0].map((_, i) => times.reduce((s, t) => s + t[i], 0)));
  const scale = (across - gap * (times.length - 1) - thin * times.length) / most;
  const out: Edge[][] = times.map(() => []);
  for (let i = 0; i < n; i++) {
    const thick = times.map((t) => thin + t[i] * scale), space = i ? gap : Math.min(first, (across - thin * times.length) / times.length);
    let y = (across - thick.reduce((a, b) => a + b, 0) - space * (times.length - 1)) / 2;
    thick.forEach((h, k) => { out[k].push({ along: (i + 0.5) * step, from: y, to: y + h }); y += h + space; });
  }
  return { ribbons: out, step };
}

/** A smooth line through one height at every station. */
function curve(points: [number, number][], step: number, length: number, down: boolean, back = false) {
  const at = (a: number, b: number) => (down ? `${b.toFixed(1)} ${a.toFixed(1)}` : `${a.toFixed(1)} ${b.toFixed(1)}`);
  const stops = points.flatMap(([a, b], i): [number, number][] => [[i ? a - step * FLAT : 0, b], [i === points.length - 1 ? length : i || down ? a + step * FLAT : Math.max(a + step * FLAT, Math.min(178, step * 1.08)), b]]);
  if (back) stops.reverse();
  return stops.map(([a, b], i) => { if (!i) return `${back ? "L" : "M"}${at(a, b)}`; const [pa, pb] = stops[i - 1], mid = (a + pa) / 2; return b === pb ? `L${at(a, b)}` : `C${at(mid, pb)} ${at(mid, b)} ${at(a, b)}`; }).join("");
}

export function Ribbons({ systems }: { systems: System[] }) {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 1200, down: false }), [over, setOver] = useState<{ k: number; i: number }>();
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, down: matchMedia("(max-width: 760px)").matches }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const { w, down } = size, length = down ? 600 : w, across = down ? w - 86 : 250;
  const at = systems.map((s) => line(s)), times = at.map((x) => STATIONS.map(({ id }) => (id === "order" ? 0 : x[id].to - x[id].from)));
  const { ribbons, step } = lay(times, length, across, down ? 8 : 14, down ? 30 : 48);
  const place = (a: number, b: number) => (down ? { x: b + 86, y: a } : { x: a, y: b });
  const tip = over && { s: systems[over.k], x: at[over.k][STATIONS[over.i].id], e: ribbons[over.k][over.i], station: STATIONS[over.i] };
  return (
    <div className={`ribbons ${down ? "down" : ""}`} ref={box} onMouseLeave={() => setOver(undefined)}>
      <svg width={w} height={down ? length : across} role="img" aria-label={`Time spent at each station by ${systems.map((s) => s.blueprint!.name).join(", ")}. Checking takes the longest.`}>
        <g className="flowing" transform={down ? "translate(86 0)" : undefined}>
          {ribbons.map((edges, k) => (
            <g key={systems[k].id} style={team(systems[k].id)} className={over && over.k !== k ? "ribbon dim" : "ribbon"}>
              <path className="body" d={curve(edges.map((e) => [e.along, e.from]), step, length, down) + curve(edges.map((e) => [e.along, e.to]), step, length, down, true) + "Z"} />
              {Array.from({ length: STRANDS }, (_, j) => (j + 1) / (STRANDS + 1)).map((t) => <path key={t} className="strand" style={{ opacity: 0.06 + 0.26 * (1 - t) }} d={curve(edges.map((e) => [e.along, e.from + (e.to - e.from) * t]), step, length, down)} />)}
            </g>
          ))}
        </g>
        {ribbons.map((edges, k) => edges.map((e, i) => {
          const { id } = STATIONS[i], x = at[k][id], c = place(e.along, (e.from + e.to) / 2), thick = e.to - e.from, tall = Math.max(24, thick);
          return (
            <g key={systems[k].id + id} className={over && over.k !== k ? "stop dim" : "stop"} onMouseEnter={() => setOver({ k, i })} onClick={() => (location.hash = `#/factory/${systems[k].id}/${id}`)}>
              <rect {...(down ? { x: c.x - tall / 2, y: c.y - step / 2, width: tall, height: step } : { x: c.x - step / 2, y: c.y - tall / 2, width: step, height: tall })} fill="transparent" />
              {i > 0 && thick > (down ? 34 : 21) && <text x={c.x} y={c.y + 5} textAnchor="middle">{clock(x.to - x.from)}</text>}
              {x.fixed && <g transform={down ? `translate(${c.x} ${c.y + 26})` : `translate(${c.x + step * 0.3} ${c.y})`}><rect className="badge" x={-10} y={-10} width={20} height={20} rx={5} /><path className="badge-mark" d="M-4.500 0a4.500 4.500 0 1 0 1.500-3.300M-4.500-4.800v3h3" /></g>}
            </g>
          );
        }))}
        {!down && ribbons.map((edges, k) => <text key={systems[k].id} className="name" x={0} y={edges[0].from - 8}>{systems[k].blueprint!.name}</text>)}
        {down && STATIONS.map((x, i) => <text key={x.id} className="name" x={0} y={(i + 0.5) * step + 5}>{x.name}</text>)}
      </svg>
      {tip && <p className="tip" style={{ ...team(tip.s.id), ...(down ? { left: 8, top: tip.e.along + 44 } : { left: Math.min(Math.max(tip.e.along, 120), length - 120), top: tip.e.to + 12, transform: "translateX(-50%)" }) }}><b>{tip.s.blueprint!.name}</b><span>{tip.station.name}: {tip.station.id === "order" ? "received" : `${clock(tip.x.to - tip.x.from)}, ${tip.x.value}. ${tip.x.note}`}</span></p>}
    </div>
  );
}
