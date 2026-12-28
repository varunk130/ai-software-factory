import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "vitest";
import { derive, reached, type Run } from "../src/data";
import { reviewCost } from "../src/parts/Payoff";

const pub = join(import.meta.dirname, "../public");
const runs = readdirSync(join(import.meta.dirname, "../../runs")).filter((d) => existsSync(join(import.meta.dirname, "../../runs", d, "record.json")));
const read = (id: string) => JSON.parse(readFileSync(join(pub, "runs", id + ".json"), "utf8")) as Run;

describe("the browser runs the same checks with the same results", () => {
  for (const id of runs) {
    const job = derive(read(id).events);
    const last = job.attempts.at(-1);
    test.skipIf(!last)(id, async () => {
      const dir = join(pub, "builds", id, String(last!.n), "checks");
      const load = (u: string) => import(/* @vite-ignore */ u);
      const { runAll } = await load(pathToFileURL(join(pub, "shim/test.js")).href);
      const recorded = new Map(last!.results!.flatMap((g) => g.tests.map((t) => [t.name, t.ok] as const)));
      const files = readdirSync(dir).filter((f) => f.endsWith(".js"));
      expect(files.length).toBeGreaterThan(3);
      let compared = 0;
      for (const f of files) {
        await load(pathToFileURL(join(dir, f)).href);
        for (const r of await runAll()) {
          if (!recorded.has(r.name)) continue;
          compared++;
          expect([r.name, r.ok]).toEqual([r.name, recorded.get(r.name)]);
        }
      }
      expect(compared).toBeGreaterThan(40);
    });
  }
});

describe("the recordings", () => {
  test("no private paths, email addresses or keys are inside", () => {
    for (const f of readdirSync(join(pub, "runs"))) expect(readFileSync(join(pub, "runs", f), "utf8")).not.toMatch(/\/Users\/|\/home\/|\/private\/|[\w.]+@[\w-]+\.\w+|sk-ant/i);
  });
  test("a refused request never reaches a builder", () => {
    const job = derive(read("everwend-history").events);
    expect(job.check!.verdict).toBe("refuse");
    expect(job.attempts).toHaveLength(0);
    expect(reached(read("everwend-history").events).map((s) => s.id)).toEqual(["choose"]);
  });
  test("released builds passed every check that wasn't set aside by name", () => {
    for (const id of runs) {
      const run = read(id);
      if (run.outcome !== "released") continue;
      const last = derive(run.events).attempts.at(-1)!;
      const failed = last.results!.flatMap((g) => g.tests).filter((t) => !t.ok && !derive(run.events).release!.checksSetAside!.includes(t.name));
      expect(failed).toEqual([]);
    }
  });
});

test("the review cost sum", () => {
  const r = reviewCost({ engineers: 100, changes: 10, hours: 1, rate: 100 });
  expect(r.before).toBe(12000);
  expect(Math.round(r.extraHours)).toBe(4284);
  expect(Math.round(r.extraCost)).toBe(428400);
});
