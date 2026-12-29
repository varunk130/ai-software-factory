import type { Kind } from "./data";
const PATHS: Record<Kind | "play" | "pause" | "again" | "sun" | "moon" | "down" | "check" | "cross" | "lead" | "plus", string> = {
  agent: "M5 9.5a4.5 4.5 0 0 1 4.5-4.5h5A4.5 4.5 0 0 1 19 9.5v4a4.5 4.5 0 0 1-4.5 4.5H12l-4 3v-3.3A4.5 4.5 0 0 1 5 13.500zM9.700 10.500v1.600M14.300 10.500v1.600",
  lead: "M12 3v3M12 18v3M3 12h3M18 12h3M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z",
  skill: "M12 6.500C10 5 7.500 4.500 4 4.500v13c3.500 0 6 .5 8 2 2-1.500 4.500-2 8-2v-13c-3.500 0-6 .5-8 2zM12 6.500v13",
  connector: "M9 3v5M15 3v5M6.500 8h11v3.500a5.500 5.500 0 0 1-11 0zM12 17v4",
  guardrail: "M12 3.500 19 6v5.500c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6zM9 12l2.200 2.200L15.200 10",
  app: "M4 6.500A1.500 1.500 0 0 1 5.500 5h13A1.500 1.500 0 0 1 20 6.500v11a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500zM4 9.500h16M7.500 13h5M7.500 16h3",
  play: "M8 5.500v13l10.500-6.500z", pause: "M8.500 6v12M15.500 6v12", again: "M5 12a7 7 0 1 0 2.300-5.200M5 4v4.500h4.500",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400",
  moon: "M20 14.500A8 8 0 0 1 9.500 4a8 8 0 1 0 10.500 10.500z", down: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14", check: "M5.500 12.500l4.500 4.500 9-10", cross: "M6.500 6.500l11 11M17.500 6.500l-11 11", plus: "M12 5v14M5 12h14",
};
export function Icon({ name, size = 18 }: { name: keyof typeof PATHS; size?: number }) {
  return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={name === "play" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.900} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={PATHS[name]} /></svg>;
}
