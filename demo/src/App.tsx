import { useEffect, useState } from "react";
import { type Ev, type System, isReleased, loadSystem, loadSystems } from "./data";
import { THEMES } from "./parts/look";
import { Factory } from "./pages/Factory";
import { Library } from "./pages/Library";
import { Overview } from "./pages/Overview";
import { Order } from "./pages/Order";
import { Products } from "./pages/Products";

const TABS = [["", "Overview"], ["factory", "Factory"], ["products", "Products"], ["library", "Library"]] as const;
const route = () => location.hash.replace(/^#\/?/, "").split("/");
const stored = () => { try { return localStorage.getItem("theme"); } catch { return null; } };

export function App() {
  const [[page, id, station], go] = useState(route);
  const [systems, setSystems] = useState<System[]>();
  const [problem, setProblem] = useState(false);
  const [theme, setTheme] = useState<string>(() => THEMES.find(([id]) => id === stored())?.[0] ?? "day");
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
  const building = live?.outcome === "building";
  useEffect(() => {
    if (!building) return;
    const tick = setInterval(() => setLive((s) => (s?.outcome === "building" ? { ...s, clock: Math.max(s.events.at(-1)?.t ?? 0, Date.now() - Date.parse(s.startedAt!)) } : s)), 1000);
    return () => clearInterval(tick);
  }, [building]);
  const pick = (next: string) => { setTheme(next); try { localStorage.setItem("theme", next); } catch { /* the choice just isn't kept */ } };
  const tab = TABS.some(([t]) => t === page) ? page : "";
  const orders = [...(live ? [live] : []), ...(systems ?? [])], order = orders.find((x) => x.id === id);
  return (
    <>
      <header><div className="bar">
        <a className="brand" href="#/"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden><rect width="24" height="24" rx="6" fill="#fff" /><path d="M5 17V9.500l4.500 3V9.500l4.500 3V7h5v10z" fill="var(--field)" /></svg><span>AI Software Factory</span></a>
        <nav aria-label="Main">{TABS.map(([t, name]) => <a key={t} href={`#/${t}`} aria-current={tab === t ? "page" : undefined}>{name}</a>)}</nav>
        <div className="themes" role="group" aria-label="Color theme"><span>{THEMES.find(([id]) => id === theme)![1]}</span>{THEMES.map(([id, name]) => <button key={id} data-theme={id} aria-pressed={theme === id} aria-label={name} title={name} onClick={() => pick(id)}><i /></button>)}</div>
      </div></header>
      <main>
        {problem && <p role="alert" className="empty wrap">The systems couldn't be loaded. Reload the page.</p>}
        {systems?.length === 0 && <p className="empty wrap">Nothing has been built yet.</p>}
        {systems && systems.length > 0 && (tab === "factory" ? (order ? <Order s={order} station={station} /> : <Factory orders={orders} canBuild={canBuild} onNew={(b) => { follow(b); location.hash = `#/factory/${b}`; }} />) : tab === "products" ? <Products systems={orders} id={id} /> : tab === "library" ? <Library systems={systems} tab={id} /> : <Overview systems={systems} />)}
      </main>
      <footer className="wrap">These are recordings of real builds. The companies and their data are made up.</footer>
    </>
  );
}
