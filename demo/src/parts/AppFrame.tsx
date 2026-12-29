import { useEffect, useState } from "react";
import { type Result, load } from "../data";
import { bundleProduct } from "./bundle";

const POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
const LOOK = {
  dark: "--page:#151920;--card:#1c222b;--ink:#eceff4;--soft:#a0a9b6;--line:#2b323d;--accent:#8fabff;--accent-ink:#0e1116;--good:#5ccf9b;--warn:#e9b45a;--bad:#ff8e84",
  light: "--page:#ffffff;--card:#f7f8fa;--ink:#14181f;--soft:#56606e;--line:#e2e5ea;--accent:#2347c5;--accent-ink:#ffffff;--good:#0c7148;--warn:#8a5300;--bad:#b3261e",
};
const safe = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
const RUN = `
const code = CODE, result = RESULT;
const quiet = ["RTCPeerConnection", "webkitRTCPeerConnection", "WebTransport"];
for (const n of quiet) Object.defineProperty(window, n, { value: undefined });
const tag = document.createElement("script");
tag.textContent = code.replace(/^\\s*export\\s+(?=(function|const|let|class)\\b)/gm, "") + ";window.app={start,act,render}";
document.head.append(tag);
const root = document.getElementById("root");
let state = app.start(result);
const draw = () => { const y = scrollY; root.innerHTML = app.render(result, state); scrollTo(0, y); };
draw();
root.addEventListener("click", (e) => { const t = e.target.closest("[data-act]"); if (!t) return; const act = t.dataset.act; state = app.act(result, state, act); draw(); [...root.querySelectorAll("[data-act]")].find((x) => x.dataset.act === act)?.focus({ preventScroll: true }); });
root.addEventListener("keydown", (e) => { const t = e.target.closest("[data-act]"); if (t && t.tagName !== "BUTTON" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); t.click(); } });`;

/** An app the factory wrote. It runs in a closed frame: no network, and no way to read this page. */
export function AppFrame({ base, result, title }: { base: string; result: Result; title: string }) {
  const [html, set] = useState<string>();
  const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  useEffect(() => {
    let on = true;
    load<Record<string, string>>(`${base}/files.json`).then((files) => {
      const script = RUN.replace("CODE", () => safe(files["app/app.mjs"])).replace("RESULT", () => safe(result));
      const style = files["app/style.css"].replaceAll("</", "<\\/");
      if (on) set(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="viewport" content="width=device-width"><style>:root{color-scheme:${theme};${LOOK[theme]}}*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);font:15px/1.5 "Geist Variable",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}button{font:inherit}</style><style>${style}</style></head><body><div id="root"></div><script>${script}</script></body></html>`);
    }, () => {});
    return () => { on = false; };
  }, [base, result, theme]);
  return <iframe className="app-frame" srcDoc={html} title={title} sandbox="allow-scripts" />;
}

/** The older kind of product: a full app built from one request, with its own rules and tests. */
export function BuiltApp({ folder, title }: { folder: string; title: string }) {
  const [html, set] = useState<string>();
  useEffect(() => { let on = true; bundleProduct(folder).then((h) => on && set(h), () => {}); return () => { on = false; }; }, [folder]);
  return <iframe className="app-frame" srcDoc={html} title={title} sandbox="allow-scripts allow-forms" />;
}
