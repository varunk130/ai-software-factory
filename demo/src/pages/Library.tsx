import { type CSSProperties, useState } from "react";
import { type Kind, type System, useLoad } from "../data";
import { Icon } from "../Icon";
import { AppFrame, BuiltApp } from "../parts/AppFrame";
import { Band, team } from "../parts/look";
import { Part } from "../parts/Part";
import { Switch } from "../parts/Switch";
import { finalRuns, type Run } from "../data";

type Tab = Kind | "plugin";
const TABS: { id: Tab; name: string }[] = [{ id: "agent", name: "Agents" }, { id: "skill", name: "Skills" }, { id: "connector", name: "Connectors" }, { id: "guardrail", name: "Guardrails" }, { id: "app", name: "Apps" }, { id: "plugin", name: "Plugins" }];

function SystemApp({ s }: { s: System }) {
  const first = finalRuns(s)[0], run = useLoad<Run>(`${s.base}/${first.file}`);
  return run ? <AppFrame base={s.base} result={run.result} title={s.blueprint!.app.name} /> : null;
}

export function Library({ systems, tab = "agent" }: { systems: System[]; tab?: string }) {
  const kind = (TABS.some((t) => t.id === tab) ? tab : "agent") as Tab;
  const [chosen, choose] = useState<Partial<Record<Tab, string>>>({});
  const items = systems.flatMap((s) => {
    const b = s.blueprint!;
    if (kind === "agent") return [{ s, id: "lead", name: `${b.name} Lead`, does: "Runs the team" }, ...b.agents.map((x) => ({ s, ...x }))];
    if (kind === "skill") return b.skills.filter((x) => !x.reuse).map((x) => ({ s, ...x, uses: 1 + systems.filter((o) => o.blueprint!.skills.some((k) => k.reuse === `${s.id}/${x.id}`)).length }));
    if (kind === "connector") return b.connectors.map((x) => ({ s, ...x }));
    if (kind === "guardrail") return b.guardrails.map((x) => ({ s, ...x }));
    return [{ s, id: "app", ...(kind === "app" ? b.app : { name: b.name, does: b.does }) }];
  }) as { s: System; id: string; name: string; does: string; uses?: number }[];
  const key = (x: { s: System; id: string }) => `${x.s.id}/${x.id}`;
  const picked = items.find((x) => key(x) === chosen[kind]) ?? (chosen[kind] === "tool-budget" ? undefined : items[0]);
  return (
    <>
      <Band style={{ "--pastel": "var(--p4)" } as CSSProperties} title="Library" lead="Every part the factory has made. Later orders can reuse the skills.">
        <Switch label="Kind of part" options={TABS} value={kind} onChange={(t) => (location.hash = `#/library/${t}`)} />
      </Band>
      <div className="wrap">
        <div className={`shelf ${kind === "app" ? "apps" : ""}`}>
          <ul className="tiles">
            {items.map((x) => <li key={key(x)} style={team(x.s.id)}><button className={`tile ${kind}`} aria-pressed={picked === x} onClick={() => choose({ ...chosen, [kind]: key(x) })}><Icon name={kind === "plugin" ? "down" : x.id === "lead" ? "lead" : kind as Kind} /><span><b>{x.name}</b><small>{x.does}</small></span>{(x.uses ?? 1) > 1 && <em>Used in {x.uses}</em>}</button></li>)}
            {kind === "app" && <li><button className="tile app" aria-pressed={!picked} onClick={() => choose({ ...chosen, app: "tool-budget" })}><Icon name="app" /><span><b>Tool Budget</b><small>Tracks what teams spend on AI</small></span></button></li>}
          </ul>
          <div className="shown card" style={picked && team(picked.s.id)}>{kind === "app" ? (picked ? <SystemApp key={picked.s.id} s={picked.s} /> : <BuiltApp folder="apps/tool-budget" title="Tool Budget" />) : picked && (kind === "plugin" ? <Plugin s={picked.s} /> : <Part s={picked.s} id={picked.id} kind={kind} blueprint={picked.s.blueprint!} />)}</div>
        </div>
      </div>
    </>
  );
}

function Plugin({ s }: { s: System }) {
  const files = useLoad<Record<string, string>>(`${s.base}/files.json`);
  return (
    <>
      <h2>{s.blueprint!.name}</h2>
      <p className="big-line">One folder, ready for Claude Code</p>
      <div className="buttons"><a className="button" href={`${s.base}/${s.id}.zip`} download><Icon name="down" size={16} />Download plugin</a></div>
      <pre className="code short">unzip {s.id}.zip{"\n"}claude --plugin-dir ./{s.id}</pre>
      {s.lessons.map((l) => <p className="lesson" key={l}><b>Lesson for the next build:</b> {l}</p>)}
      <ul className="files">{Object.keys(files ?? {}).filter((f) => !f.startsWith("kit/")).map((f) => <li key={f}>{f}</li>)}</ul>
    </>
  );
}
