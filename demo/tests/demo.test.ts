import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { type Run, type System, finalRuns, partCount, plainProblem, testTotal, words } from "../src/data";
import { STATIONS, asOf, line, makes } from "../src/line";
import { lay } from "../src/parts/Ribbons";
import { shifts } from "../src/pages/Order";
import { shiftReport } from "../src/pages/Products";

const pub = join(import.meta.dirname, "../public/systems");
const ids = JSON.parse(readFileSync(join(pub, "index.json"), "utf8")) as string[];
const read = <T,>(...f: string[]) => JSON.parse(readFileSync(join(pub, ...f), "utf8")) as T;

test("there is something to show", () => expect(ids.length).toBeGreaterThan(0));

describe.each(ids)("%s", (id) => {
  const s = read<System>(id, "record.json"), b = s.blueprint!;
  const at = line(s), parts = [...b.agents, ...b.skills, ...b.connectors, ...b.guardrails].map((p) => p.id);
  test("a released order passed every station, in order, with all time and money counted", () => {
    expect(s.outcome).toBe("released");
    expect(STATIONS.map((x) => at[x.id].state)).toEqual(Array(6).fill("done"));
    for (const [i, x] of STATIONS.slice(1).entries()) expect(at[x.id].from).toBeCloseTo(at[STATIONS[i].id].to);
    expect(STATIONS.reduce((n, x) => n + at[x.id].usd, 0)).toBeCloseTo(s.usd, 1);
    expect(at.ship.to).toBeCloseTo(s.seconds, -1);
    expect(testTotal(s)).toBeGreaterThan(20);
  });
  test("the floor says what the recording says", () => {
    const repairs = s.events.filter((e) => e.type === "repair").length, back = s.events.flatMap((e) => (e.type === "sent-back" ? [e.part] : []));
    expect(at.plan.value).toBe(`${partCount(b)} parts`);
    expect(at.build.value).toBe(`${partCount(b)} parts made`);
    expect([at.plan.fixed, at.build.fixed, at.check.fixed]).toEqual([back.includes("blueprint"), back.some((p) => p !== "blueprint"), repairs > 0]);
    const last = finalRuns(s).at(-1)!;
    expect(at.ship.value).toBe(`${last.passed} of ${last.total}`);
  });
  test("the build chart has every part, inside the station's time", () => {
    const all = makes(s), length = at.build.to - at.build.from;
    expect(new Set(all.map((x) => x.id))).toEqual(new Set([...parts, "lead", "app"]));
    for (const x of all) { expect(x.from).toBeGreaterThanOrEqual(0); expect(x.to).not.toBeNull(); expect(x.to!).toBeLessThanOrEqual(length + 0.5); expect(x.to!).toBeGreaterThanOrEqual(x.from); }
  });
  test("a replay only moves forward, and never shows a result early", () => {
    let before = -1;
    for (let t = 0; t <= s.events.at(-1)!.t; t += 5000) {
      const then = line(asOf(s, t), t), now = STATIONS.findIndex((x) => then[x.id].state === "now");
      if (now >= 0) { expect(now).toBeGreaterThanOrEqual(before); before = now; }
      for (const x of STATIONS.slice(now + 1)) if (now >= 0) expect([then[x.id].state, then[x.id].value]).toEqual(["waiting", ""]);
    }
    expect(line(asOf(s, s.events.at(-1)!.t))).toEqual(at);
  });
  test("each agent waits for the ones it needs", () => {
    const steps = shifts(b);
    expect(steps.flat()).toHaveLength(b.agents.length);
    for (const [i, group] of steps.entries()) for (const a of group) for (const need of a.after) expect(steps.findIndex((g) => g.some((x) => x.id === need))).toBeLessThan(i);
  });
  test("every final run passed all its checks, and reads as plain words", () => {
    const runs = finalRuns(s);
    expect(runs).toHaveLength(3);
    for (const r of runs) {
      const run = read<Run>(id, r.file);
      expect(run.checks.filter((c) => !c.ok)).toEqual([]);
      const report = shiftReport(run.moves, [...b.agents.map((a) => a.id), "lead"]).filter((x) => x.ran);
      expect(report.length).toBeGreaterThan(1);
      for (const x of report) for (const stop of x.stops) expect(words(stop.reason)).not.toMatch(/_/);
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

test.each([[1376, 250, 14, 48], [886, 250, 14, 48], [257, 600, 8, 30]])("ribbons are drawn to scale and never touch, %i by %i", (length, across, gap, first) => {
  const all = ids.map((id) => line(read<System>(id, "record.json"))), times = all.map((x) => STATIONS.map(({ id }) => (id === "order" ? 0 : x[id].to - x[id].from)));
  const { ribbons } = lay(times, length, across, gap, first);
  const thick = (k: number, i: number) => ribbons[k][i].to - ribbons[k][i].from, per = (thick(0, 4) - 5) / times[0][4];
  for (let i = 0; i < 6; i++) for (let k = 0; k < all.length; k++) {
    expect(thick(k, i)).toBeCloseTo(5 + times[k][i] * per, 5);
    expect(ribbons[k][i].from).toBeGreaterThanOrEqual(-0.01);
    expect(ribbons[k][i].to).toBeLessThanOrEqual(across + 0.01);
    if (k) expect(ribbons[k][i].from - ribbons[k - 1][i].to).toBeGreaterThanOrEqual(Math.min(gap, first) - 0.01);
  }
});
