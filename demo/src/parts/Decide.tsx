import type { ReactNode } from "react";
import { reached, ROLES, type Role, type StationId } from "../data";
import { go, useApp, useJob } from "../context";

/** Where a person decides. In a recording the visitor makes the choice. In a live run it goes to the factory. */
export function Decide({ station, ready, answers, children, next, labels = {} }: {
  station: StationId; ready: boolean; answers?: string[]; children?: ReactNode; next?: Record<string, StationId | "done" | null>; labels?: Record<string, string>;
}) {
  const { run, live, choices, choose } = useJob();
  const { role } = useApp();
  const question = run.events.findLast((e) => e.type === "waiting" && e.station === station);
  if (!question || !ready) return null;
  const owner = question.owner as Role;
  // A live job can ask the same station twice, so only an answer given after the question counts.
  const made = live ? run.events.slice(run.events.lastIndexOf(question)).find((e) => e.type === "decision")?.choice : choices[station];
  const pick = (id: string) => {
    choose(station, id, answers);
    const to = next?.[id];
    if (to && !live) go(`job/${run.id}/${to}`);
  };
  const options = question.options as { id: string; label: string }[];
  const chosen = options.find((o) => o.id === made);
  return (
    <section className={`decide${role === owner ? " yours" : ""}`} aria-label="Decision">
      <div>
        <p className="who">{ROLES[owner].name} decides</p>
        <h2>{question.question}</h2>
        {children}
        {!live && chosen && chosen.id !== question.recommended && station !== "specify" && <p>The recording went the other way here ({options.find((o) => o.id === question.recommended)?.label.toLowerCase()}), and the next stations show what happened.</p>}
      </div>
      <div className="choices">
        {options.map((o) => (
          <button key={o.id} className={o.id === question.recommended ? "main" : ""} aria-pressed={made === o.id} onClick={() => pick(o.id)} disabled={live && !!made}>{labels[o.id] ?? o.label}</button>
        ))}
        {chosen && <p className="made" role="status">You chose: {(labels[chosen.id] ?? chosen.label).toLowerCase()}</p>}
      </div>
    </section>
  );
}

export function NextStation({ to, children }: { to: StationId; children: ReactNode }) {
  const { run, live } = useJob();
  if (live && !reached(run.events).some((s) => s.id === to)) return null;
  return <p className="onward"><button className="main" onClick={() => go(`job/${run.id}/${to}`)}>{children}</button></p>;
}
