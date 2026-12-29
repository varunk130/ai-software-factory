import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildState } from "../src/build-state";
import { type Run, type System, finalRuns, gather, plainProblem, testTotal } from "../src/data";
import { arrange } from "../src/Graph";
import { runState } from "../src/run-state";

const pub = join(import.meta.dirname, "../public/systems");
const ids = JSON.parse(readFileSync(join(pub, "index.json"), "utf8")) as string[];
const read = <T,>(...f: string[]) => JSON.parse(readFileSync(join(pub, ...f), "utf8")) as T;

test("there is something to show", () => expect(ids.length).toBeGreaterThan(0));

describe.each(ids)("%s", (id) => {
  const s = read<System>(id, "record.json"), b = s.blueprint!;
  test("ends released, with every part passed", () => {
    const state = buildState(s.events);
    expect(s.outcome).toBe("released");
    expect(state.phase).toBe(3);
    expect(new Set(Object.values(state.status))).toEqual(new Set(["passed"]));
    expect(state.usd).toBeCloseTo(s.usd, 1);
    expect(testTotal(s)).toBeGreaterThan(20);
  });
  test("every final run passed all its checks, and ends with the whole team done", () => {
    const runs = finalRuns(s);
    expect(runs).toHaveLength(3);
    for (const r of runs) {
      const run = read<Run>(id, r.file);
      expect(run.checks.filter((c) => !c.ok)).toEqual([]);
      const { status } = runState(b, gather(run.moves), true);
      expect(status.lead).toBe("done");
      expect(Object.keys(status).every((k) => ["lead", "app"].includes(k) || [...b.agents, ...b.connectors, ...b.guardrails].some((p) => p.id === k))).toBe(true);
    }
  });
  test.each([[1100, 520], [820, 430], [343, 0]])("no cards overlap at %i wide", (w, h) => {
    const { boxes, height } = arrange(b, w, h);
    const all = [...boxes.values()];
    for (const [i, x] of all.entries()) {
      expect(x.x).toBeGreaterThanOrEqual(-0.5);
      expect(x.y).toBeGreaterThanOrEqual(-0.5);
      expect(x.x + x.w).toBeLessThanOrEqual(w + 0.5);
      expect(x.y + x.h).toBeLessThanOrEqual(height + 0.5);
      for (const y of all.slice(i + 1)) expect(`${x.id}/${y.id} ${x.x < y.x + y.w && y.x < x.x + x.w && x.y < y.y + y.h && y.y < x.y + x.h}`).toMatch(/false$/);
    }
  });
  test("problems read as plain words", () => {
    for (const e of s.events) if (e.type === "sent-back") for (const p of e.problems) expect(plainProblem(p)).not.toMatch(/[{}_]/);
  });

  test("the plugin download opens", () => {
    if (!existsSync("/usr/bin/unzip")) return;
    expect(execFileSync("/usr/bin/unzip", ["-t", join(pub, id, `${id}.zip`)]).toString()).toMatch(/No errors detected/);
  });
  test("holds no private paths, real addresses or keys", () => {
    for (const f of ["record.json", "files.json", ...readdirSync(join(pub, id, "runs")).map((r) => `runs/${r}`)]) {
      const text = readFileSync(join(pub, id, f), "utf8");
      expect(text).not.toMatch(/\/Users\/|\/home\/|\/private\/|sk-ant/i);
      expect((text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).filter((a) => !/\.example\b/.test(a))).toEqual([]);
    }
  });
});
