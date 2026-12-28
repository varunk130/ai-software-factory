import { useId, useState, type ReactNode } from "react";

export function Tabs({ tabs, start = 0 }: { tabs: { label: string; body: ReactNode }[]; start?: number }) {
  const [on, set] = useState(start);
  const id = useId();
  const now = Math.min(on, tabs.length - 1);
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = (now + step + tabs.length) % tabs.length;
    set(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };
  return (
    <div className="tabs">
      <div role="tablist" onKeyDown={move}>
        {tabs.map((t, i) => (
          <button key={t.label} role="tab" id={`${id}-${i}`} aria-selected={i === now} aria-controls={`${id}-panel`} tabIndex={i === now ? 0 : -1} onClick={() => set(i)}>{t.label}</button>
        ))}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${now}`} className="tab-body">{tabs[now]?.body}</div>
    </div>
  );
}

export const Mark = ({ ok }: { ok: boolean }) => <span className={ok ? "mark ok" : "mark bad"} role="img" aria-label={ok ? "Passed" : "Failed"}>{ok ? "✓" : "✕"}</span>;

export function Working({ names }: { names: string[] }) {
  if (!names.length) return null;
  return <p className="working" role="status"><span className="belt" aria-hidden />{names.join(" and ")} working</p>;
}

/** A test name without its tag, with the tag shown beside it. */
export function TestName({ name }: { name: string }) {
  const m = name.match(/^\[([^\]]+)\]\s*(.*)$/);
  return m ? <><b className="tag">{m[1]}</b> {m[2]}</> : <>{name}</>;
}

export const Code = ({ text, label }: { text: string; label?: string }) => <pre className="code" tabIndex={0} aria-label={label}>{text}</pre>;

export function Diff({ patch, file }: { patch: string; file: string }) {
  return (
    <pre className="code diff" tabIndex={0} aria-label={`Changes in ${file}`}>
      {patch.split("\n").map((l, i) => <span key={i} className={l[0] === "+" ? "add" : l[0] === "-" ? "cut" : l.startsWith("@@") ? "jump" : ""}>{l.startsWith("@@") ? "" : l}{"\n"}</span>)}
    </pre>
  );
}
