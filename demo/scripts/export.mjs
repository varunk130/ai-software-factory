// Turns a run folder into files the website can load: the record, every build, and its checks.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../..");

/** The same test files, pointed at small browser versions of node:test and node:assert. */
export const forBrowser = (source, up) =>
  source.replace(/(["'])node:test\1/g, `"${up}shim/test.js"`).replace(/(["'])node:assert(?:\/strict)?\1/g, `"${up}shim/assert.js"`);

export function exportRun(runDir, outDir, id) {
  const record = JSON.parse(readFileSync(join(runDir, "record.json"), "utf8"));
  const builds = join(outDir, "builds", id);
  rmSync(builds, { recursive: true, force: true });
  const testsIn = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".test.js")).sort() : []);
  for (const attempt of existsSync(runDir) ? readdirSync(runDir).filter((f) => /^attempt-\d+$/.test(f)) : []) {
    const n = attempt.split("-")[1];
    const to = join(builds, n);
    cpSync(join(runDir, attempt), to, { recursive: true, filter: (f) => !f.endsWith("/tests") });
    mkdirSync(join(to, "checks"), { recursive: true });
    const add = (name, source) => writeFileSync(join(to, "checks", name), forBrowser(source, "../../../../"));
    add("house.test.js", readFileSync(join(root, "factory/house/house.test.js"), "utf8"));
    for (const f of testsIn(join(runDir, "checks"))) {
      const review = f.match(/^review-(\d+)-/);
      if (!review || Number(review[1]) <= Number(n)) add(f, readFileSync(join(runDir, "checks", f), "utf8"));
    }
    const base = join(root, record.request.base, "tests");
    for (const f of testsIn(base)) add("existing-" + f, readFileSync(join(base, f), "utf8"));
    writeFileSync(join(to, "checks/index.json"), JSON.stringify(testsIn(join(to, "checks"))));
  }
  mkdirSync(join(outDir, "runs"), { recursive: true });
  writeFileSync(join(outDir, "runs", id + ".json"), JSON.stringify(record));
  return record;
}
