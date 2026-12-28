// Loaded before anything else in the test process. It takes away what built code has no use for.
// The operating system sandbox in sandbox.mjs is the real barrier. This makes it harder to fake a
// result from inside, because the product and its tests share one process.
import assert from "node:assert";
import strict from "node:assert/strict";
import { registerHooks } from "node:module";

export const key = process.env.FACTORY_KEY;
delete process.env.FACTORY_KEY;

const box = new URL("./", import.meta.url).href;
const source = box + "src/";
const FOR_TESTS = new Set(["node:test", "node:assert", "node:assert/strict"]);
const no = (what) => {
  throw Object.assign(new Error(`${what} can't be imported here`), { name: "LoadError", code: "ERR_FACTORY_IMPORT" });
};

registerHooks({
  resolve(name, context, next) {
    const parent = context.parentURL ?? "";
    const inSource = parent.startsWith(source), inTests = parent.startsWith(box + "checks-");
    if (!inSource && !inTests) return next(name, context);
    if (inTests && FOR_TESTS.has(name)) return next(name, context);
    if (!/^\.{1,2}\//.test(name) || !new URL(name, parent).href.startsWith(source)) no(name);
    return next(name, context);
  },
  load(url, context, next) {
    return next(url, url.startsWith(source) || url.startsWith(box + "checks-") ? { ...context, format: "module" } : context);
  },
});

const quiet = Object.freeze(Object.fromEntries(["log", "info", "warn", "error", "debug", "table", "trace", "dir"].map((k) => [k, () => {}])));
Object.defineProperty(globalThis, "console", { value: quiet, writable: false, configurable: false });
for (const name of ["process", "fetch", "WebSocket", "EventSource", "XMLHttpRequest", "navigator", "localStorage", "sessionStorage"]) {
  Object.defineProperty(globalThis, name, { value: undefined, writable: false, configurable: false });
}
for (const a of [assert, strict]) {
  for (const v of Object.values(a)) if (typeof v === "function" && v !== a) Object.freeze(v);
  Object.freeze(a);
}
