import { useEffect, useRef } from "react";
import { Icon } from "../Icon";
/** Play, pause and drag through a recording. */
export function Player({ play, left, right, marks = [] }: { play: { playing: boolean; toggle: () => void; seek: (s: number) => void; share: number; ended: boolean }; left: React.ReactNode; right: React.ReactNode; marks?: { at: number; name: string }[] }) {
  return (
    <div className="player">
      <button className="round" onClick={play.toggle} aria-label={play.playing ? "Pause" : play.ended ? "Play again" : "Play"}><Icon name={play.playing ? "pause" : play.ended ? "again" : "play"} /></button>
      <span className="player-time">{left}</span>
      <div className="track">
        <input type="range" min={0} max={1000} value={Math.round(play.share * 1000)} onChange={(e) => play.seek(Number(e.target.value) / 1000)} aria-label="Move through the recording" style={{ "--at": `${play.share * 100}%` } as React.CSSProperties} />
        {marks.map((m) => <span key={m.name} className={play.share >= m.at ? "mark on" : "mark"} style={{ left: `${m.at * 100}%` }}>{m.name}</span>)}
      </div>
      <span className="player-cost">{right}</span>
    </div>
  );
}
export function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; name: string }[]; value: T; onChange: (id: T) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // On a phone the row scrolls sideways, so bring the chosen one into view.
  useEffect(() => { const row = box.current!, on = row.querySelector<HTMLElement>("[aria-pressed=true]"); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; }, [value]);
  return <div className="switch" role="group" aria-label={label} ref={box}>{options.map((o) => <button key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}</div>;
}
