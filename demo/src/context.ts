import { createContext, useContext, useEffect, useState } from "react";
import type { Ev, Role, Run, StationId } from "./data";

export interface JobView { run: Run; live: boolean; builds: string; seen: Set<string>; markSeen(key: string): void; choices: Record<string, string>; choose(station: StationId, choice: string, answers?: string[]): void }
export const JobContext = createContext<JobView>(null!);
export const useJob = () => useContext(JobContext);

export interface AppState { role: Role | null; setRole(r: Role | null): void; canBuildLive: boolean }
export const AppContext = createContext<AppState>(null!);
export const useApp = () => useContext(AppContext);

export const go = (path: string) => { location.hash = "#/" + path; };
export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const [route, set] = useState(read);
  useEffect(() => {
    const on = () => { set(read()); window.scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Reveals a station's recorded events one after another in a few seconds. Live runs show events as they arrive. */
export function useReplay(events: Ev[], key: string, live: boolean, seen: Set<string>, markSeen: (k: string) => void, total = 6000) {
  const skip = live || seen.has(key) || calm();
  const [n, setN] = useState(skip ? events.length : 0);
  useEffect(() => { setN(live || seen.has(key) || calm() ? events.length : 0); }, [key]); // eslint-disable-line
  const playing = !live && n < events.length;
  useEffect(() => {
    if (!playing) { if (!live) markSeen(key); return; }
    const t = setTimeout(() => setN((x) => x + 1), Math.max(60, Math.min(900, total / Math.max(1, events.length))));
    return () => clearTimeout(t);
  }, [n, playing, key]); // eslint-disable-line
  return { shown: live ? events : events.slice(0, n), playing, finish: () => setN(events.length) };
}
