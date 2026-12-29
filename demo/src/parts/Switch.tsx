import { useEffect, useRef } from "react";
/** A row of tabs. On a phone it scrolls sideways, so the chosen one is brought into view. */
export function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; name: string }[]; value: T; onChange: (id: T) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const row = box.current!, on = row.querySelector<HTMLElement>("[aria-pressed=true]"); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; }, [value]);
  return <div className="switch" role="group" aria-label={label} ref={box}>{options.map((o) => <button key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}</div>;
}
