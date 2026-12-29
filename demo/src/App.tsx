import { useEffect, useState } from "react";
import { type Ev, type System, isReleased, loadSystem, loadSystems } from "./data";
import { Icon } from "./Icon";
import { Build } from "./pages/Build";
import { Library } from "./pages/Library";
import { Overview } from "./pages/Overview";
import { Run } from "./pages/Run";

const TABS = [["", "Overview"], ["build", "Build"], ["run", "Run"], ["library", "Library"]] as const;
const route = () => location.hash.replace(/^#\/?/, "").split("/");
const stored = () => { try { return localStorage.getItem("theme"); } catch { return null; } };

export function App() {
  const [[page, id], go] = useState(route);
  const [systems, setSystems] = useState<System[]>();
  const [problem, setProblem] = useState(false);
  const [theme, setTheme] = useState(() => (stored() === "dark" ? "dark" : "light"));
  const [canBuild, setCanBuild] = useState(false);
  const [live, setLive] = useState<System>();
  document.documentElement.dataset.theme = theme;
  useEffect(() => {
    const change = () => { go(route()); scrollTo(0, 0); };
    addEventListener("hashchange", change);
    loadSystems().then((all) => setSystems(all.filter(isReleased)), () => setProblem(true));
    fetch("api/health").then((r) => (r.headers.get("content-type")?.includes("json") ? r.json() : null)).then((h) => {
      setCanBuild(!!h?.factory);
      if (h?.build) follow(h.build);
    }, () => {});
    return () => removeEventListener("hashchange", change);
  }, []);
  const follow = (build: string) => {
    const source = new EventSource(`/api/builds/${build}/events`);
    let waiting: Ev[] = [];
    source.onmessage = (m) => {
      const got = JSON.parse(m.data) as { system?: System; event?: Ev };
      if (got.system) setLive({ ...got.system, base: `live/${build}` });
      if (!got.event) return;
      waiting.push(got.event);
      const { type } = got.event;
      queueMicrotask(() => { const now = waiting; waiting = []; if (now.length) setLive((s) => s && { ...s, blueprint: now.flatMap((e) => (e.type === "blueprint" ? [e.blueprint] : []))[0] ?? s.blueprint, events: [...s.events, ...now] }); });
      if (type === "finished") { source.close(); void loadSystem(build, "live").then(setLive, () => {}); }
    };
  };
  const flip = () => { const next = theme === "dark" ? "light" : "dark"; setTheme(next); try { localStorage.setItem("theme", next); } catch { /* the choice just isn't kept */ } };
  const tab = TABS.some(([t]) => t === page) ? page : "";
  return (
    <>
      <header>
        <a className="brand" href="#/"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden><circle cx="6" cy="6" r="4" fill="var(--agent)" /><circle cx="20" cy="6" r="4" fill="var(--skill)" /><circle cx="6" cy="20" r="4" fill="var(--connector)" /><circle cx="20" cy="20" r="4" fill="var(--guardrail)" /><path d="M10 6h6M6 10v6M20 10v6M10 20h6" stroke="currentColor" strokeWidth="2" /></svg><span>AI Software Factory</span></a>
        <nav aria-label="Main">{TABS.map(([t, name]) => <a key={t} href={`#/${t}`} aria-current={tab === t ? "page" : undefined}>{name}</a>)}</nav>
        <button className="round" onClick={flip} aria-label={theme === "dark" ? "Use light colors" : "Use dark colors"}><Icon name={theme === "dark" ? "sun" : "moon"} /></button>
      </header>
      <main>
        {problem && <p role="alert" className="empty">The systems couldn't be loaded. Reload the page.</p>}
        {systems?.length === 0 && <p className="empty">Nothing has been built yet.</p>}
        {systems && systems.length > 0 && (tab === "build" ? <Build systems={systems} id={id} canBuild={canBuild} live={live} onLive={(b) => { follow(b); location.hash = `#/build/${b}`; }} /> : tab === "run" ? <Run systems={systems} id={id} live={live} /> : tab === "library" ? <Library systems={systems} tab={id} /> : <Overview systems={systems} />)}
      </main>
      <footer>Real builds, recorded. Companies and data are made up.</footer>
    </>
  );
}
