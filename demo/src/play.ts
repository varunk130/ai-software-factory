import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { calm } from "./data";

/** Plays recorded events back. Long waits are shortened, and the order never changes. */
export function usePlay<T extends { t: number }>(events: T[], { speed = 10, least = 220, most = 1600, live = false, start = true, id }: { speed?: number; least?: number; most?: number; live?: boolean; start?: boolean; id: string }) {
  const at = useMemo(() => {
    let sum = 0;
    return events.map((e, i) => (sum += i ? Math.min(most, Math.max(least, (e.t - events[i - 1].t) / speed)) : 0));
  }, [events, speed, least, most]);
  const total = (at.at(-1) ?? 0) + 600;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(start);
  const last = useRef(0);
  useEffect(() => {
    const still = calm();
    setTime(still ? Infinity : 0);
    setPlaying(start && !still);
  }, [id, start]);
  // A live build stays at its latest moment, also once it has finished.
  useEffect(() => { if (live) { setTime(Infinity); setPlaying(false); } }, [id, live]);
  useEffect(() => {
    if (!playing || live || !events.length) return;
    let frame = 0;
    last.current = performance.now();
    const tick = (now: number) => {
      const step = Math.min(100, now - last.current);
      last.current = now;
      setTime((t) => Math.min(total, t + step));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, live, total, events.length]);
  useEffect(() => { if (playing && !live && time >= total && events.length) setPlaying(false); }, [playing, live, time, total, events.length]);
  let shown = live ? events.length : at.findIndex((x) => x > time);
  if (shown === -1) shown = events.length;
  const toggle = useCallback(() => { setPlaying((p) => { if (!p) setTime((t) => (t >= total ? 0 : t)); return !p; }); }, [total]);
  const seek = useCallback((share: number) => { setTime(share * total); }, [total]);
  return { shown, playing, toggle, seek, pause: () => setPlaying(false), share: Math.min(1, time / total), ended: !live && time >= total, marks: at.map((x) => x / total) };
}
