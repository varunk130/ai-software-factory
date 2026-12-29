// Fixed checks on the files themselves. No model is involved. They catch mistakes early and give clear
// messages. Code written to hide something can get past them, so the limits are in sandbox.mjs and guard.mjs.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const BANNED = [
  [/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b\s*\(?/, "calls the network"],
  [/\beval\s*\(|new\s+Function\s*\(/, "runs text as code"],
  [/\b(?:localStorage|sessionStorage|indexedDB|document\.cookie)\b/, "stores data in the browser"],
  [/\bprocess\.|child_process|node:(?!test|assert)/, "reaches the computer it runs on"],
  [/<script|<iframe|https?:\/\//i, "loads something from outside"],
];

/** Import statements start a line, so the word "from" inside a page's text is not mistaken for one. */
const importsOf = (code) => [
  ...[...code.matchAll(/(?:^|;)\s*(?:import|export)\b(?:[\w\s{},*$]*?\bfrom)?\s*["']([^"']+)["']/gm)].map((m) => m[1]),
  ...[...code.matchAll(/\bimport\s*\(\s*["'`]?([^"'`)]*)/g)].map((m) => m[1]),
];

export function filesIn(dir, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name), base) : [relative(base, join(dir, e.name))])).sort();
}

export function scan(beforeDir, afterDir, editable) {
  const read = (dir, f) => readFileSync(join(dir, f), "utf8");
  const before = new Set(filesIn(beforeDir));
  const after = filesIn(afterDir);
  const allowed = (f) => editable.some((e) => (e.endsWith("/") ? f.startsWith(e) : f === e));
  const changed = [...new Set([...before, ...after])].filter((f) => !before.has(f) || !after.includes(f) || read(beforeDir, f) !== read(afterDir, f));
  const outside = changed.filter((f) => !allowed(f));
  const lostTests = [...before].filter((f) => f.startsWith("tests/") && changed.includes(f));
  const source = changed.filter((f) => f.startsWith("src/") && after.includes(f));
  const banned = source.flatMap((f) => {
    const code = read(afterDir, f).replace(/^\s*\/\/.*$/gm, "");
    return BANNED.filter(([pattern]) => pattern.test(code)).map(([, what]) => `${f} ${what}`);
  });
  const imports = source.flatMap((f) =>
    importsOf(read(afterDir, f)).filter((p) => !/^\.\/[\w-]+\.js$/.test(p)).map((p) => `${f} imports ${p}`),
  );
  const row = (name, problems) => ({ name, ok: !problems.length, error: problems.length ? { name: "Problem", message: problems.join("; ") } : undefined });
  return {
    changed,
    tests: [
      row("Only files the builder is allowed to edit were changed", outside),
      row("Existing tests were left alone", lostTests),
      row("No network, storage or outside code", banned),
      row("No new packages", imports),
    ],
  };
}
