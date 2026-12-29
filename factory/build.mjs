// The factory: one request in, a tested team of agents out.
// Fixed steps run as code. Agents only do the thinking inside each step.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { blueprintProblems, partCases, scoreResult, worldProblems } from "./checks.mjs";
import { drawBlueprint, findCause, makeAgent, makeApp, makeConnector, makeGuardrail, makeSkill, writeWorld } from "./makers.mjs";
import { writePlugin } from "./plugin.mjs";
import { runTeam, tryParts } from "./team.mjs";

export const LIMITS = { usd: 12, partTries: 3, repairs: 2 };
const systems = join(import.meta.dirname, "..", "systems");
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 1) + "\n");

/** Skills from earlier systems that the architect may reuse, and lessons every maker reads. */
export function memory(dir = systems, except) {
  const library = [], lessons = [];
  for (const id of existsSync(dir) ? readdirSync(dir) : []) {
    const file = join(dir, id, "record.json");
    if (id === except || !existsSync(file)) continue;
    const record = JSON.parse(readFileSync(file, "utf8"));
    if (record.outcome !== "released") continue;
    for (const s of record.blueprint.skills) if (!s.reuse) library.push({ ref: `${id}/${s.id}`, name: s.name, does: s.does, body: readFileSync(join(dir, id, "plugin/skills", s.id, "SKILL.md"), "utf8").replace(/^---[\s\S]*?---\s*/, "") });
    lessons.push(...record.lessons.map((lesson) => ({ from: id, lesson })));
  }
  return { library, lessons };
}

export async function buildSystem(request, { outDir = join(systems, request.id), emit = () => {}, limits = LIMITS, from = systems, makers = { drawBlueprint, findCause, makeAgent, makeApp, makeConnector, makeGuardrail, makeSkill, writeWorld }, run = runTeam, attempt = tryParts } = {}) {
  const began = Date.now();
  const { library, lessons } = memory(from, request.id);
  const record = { id: request.id, request, startedAt: new Date(began).toISOString(), outcome: "building", usd: 0, seconds: 0, blueprint: null, knew: { skills: library.length, lessons }, lessons: [], events: [] };
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const pluginDir = join(outDir, "plugin");

  const note = (event) => {
    record.seconds = Math.round((Date.now() - began) / 100) / 10;
    const full = { t: Date.now() - began, ...event };
    record.events.push(full);
    // Saved first, because whoever is listening may read the file straight away.
    save(join(outDir, "record.json"), record);
    emit(full);
  };
  const left = () => {
    const usd = limits.usd - record.usd;
    if (usd <= 0) throw new Error(`Stopped at the $${limits.usd} limit`);
    return usd;
  };
  /** One maker doing one job. */
  const work = async (maker, part, job) => {
    note({ type: "making", maker, part });
    try {
      const { output, usage } = await job();
      record.usd += usage.usd;
      note({ type: "made", maker, part, usd: usage.usd, seconds: usage.seconds, model: usage.model });
      return output;
    } catch (error) {
      record.usd += error.usage?.usd ?? 0;
      throw error;
    }
  };
  const finish = (outcome, reason = "") => {
    record.outcome = outcome;
    note({ type: "finished", outcome, reason });
    return record;
  };

  try {
    note({ type: "request", request });

    // Plan
    let blueprint, problems;
    for (let i = 1; ; i++) {
      blueprint = await work("architect", "blueprint", () => makers.drawBlueprint(request, { library: library.map(({ ref, name, does }) => ({ ref, name, does })), lessons, problems, left: left() }));
      problems = blueprintProblems(blueprint, library);
      if (!problems.length) break;
      note({ type: "sent-back", part: "blueprint", problems });
      if (i === limits.partTries) return finish("stopped", "The blueprint never held together");
    }
    record.blueprint = blueprint;
    note({ type: "blueprint", blueprint });

    let world;
    problems = undefined;
    for (let i = 1; ; i++) {
      world = await work("tester", "tests", () => makers.writeWorld(request, blueprint, { lessons, problems, left: left() }));
      problems = worldProblems(world, blueprint);
      if (!problems.length) break;
      note({ type: "sent-back", part: "tests", problems });
      if (i === limits.partTries) return finish("stopped", "The tests never held together");
    }
    save(join(outDir, "tests.json"), world);
    note({ type: "tests", count: world.toolCases.length + world.guardCases.length + world.scenarios.reduce((n, s) => n + s.checks.length, 0), scenarios: world.scenarios.map(({ id, name, ask }) => ({ id, name, ask })) });

    // Build. Every part has its own maker, and they all work at the same time.
    const made = { connectors: {}, skills: {}, agents: {}, guardrails: {}, app: null, lead: null };
    const dataFor = (id) => JSON.parse(world.data.find((d) => d.connector === id).json);
    const ready = (kind, id, content) => note({ type: "part", kind, id, content });
    await Promise.all([
      ...blueprint.connectors.map(async (c) => {
        const { code } = await work("connector-maker", c.id, () => makers.makeConnector(c, dataFor(c.id), { left: left() }));
        made.connectors[c.id] = { data: dataFor(c.id), code };
        ready("connector", c.id, code);
      }),
      ...blueprint.skills.map(async (s) => {
        const known = library.find((l) => l.ref === s.reuse);
        if (known) {
          made.skills[s.id] = { description: `${s.does}.`, body: known.body };
          note({ type: "reused", id: s.id, from: s.reuse });
        } else made.skills[s.id] = await work("skill-maker", s.id, () => makers.makeSkill(request, blueprint, s, { lessons, left: left() }));
        ready("skill", s.id, made.skills[s.id].body);
      }),
      ...blueprint.agents.map(async (a) => {
        made.agents[a.id] = await work("agent-maker", a.id, () => makers.makeAgent(request, blueprint, a, { lessons, left: left() }));
        ready("agent", a.id, made.agents[a.id].body);
      }),
      ...blueprint.guardrails.map(async (g) => {
        made.guardrails[g.id] = await work("guardrail-maker", g.id, () => makers.makeGuardrail(request, blueprint, g, { left: left() }));
        ready("guardrail", g.id, made.guardrails[g.id].code);
      }),
      (async () => {
        made.lead = await work("agent-maker", "lead", () => makers.makeAgent(request, blueprint, "lead", { lessons, left: left() }));
        ready("agent", "lead", made.lead.body);
      })(),
      (async () => {
        made.app = await work("app-maker", "app", () => makers.makeApp(request, blueprint, { left: left() }));
        ready("app", "app", made.app.code);
      })(),
    ]);

    // Test each part by itself. A part that fails goes back to its maker.
    const cases = partCases(world, blueprint);
    for (let i = 1; ; i++) {
      writePlugin(pluginDir, request.id, blueprint, made);
      const answers = await attempt(pluginDir, cases.map((c) => c.job));
      const results = cases.map((c, n) => ({ kind: c.kind, id: c.id, says: c.says, ...c.score(answers[n]) }));
      note({ type: "part-tests", round: i, results });
      const failed = results.filter((r) => !r.ok);
      if (!failed.length) break;
      if (i === limits.partTries) return finish("stopped", "A part kept failing its tests");
      await Promise.all([...new Set(failed.map((f) => `${f.kind}/${f.id}`))].map(async (key) => {
        const [kind, id] = key.split("/");
        const wrong = failed.filter((f) => f.kind === kind && f.id === id).map(({ says, got }) => ({ test: says, whatHappened: got }));
        note({ type: "sent-back", part: id, problems: wrong.map((w) => `${w.test}: ${w.whatHappened}`) });
        if (kind === "connector") made.connectors[id].code = (await work("connector-maker", id, () => makers.makeConnector(blueprint.connectors.find((c) => c.id === id), dataFor(id), { problems: wrong, before: made.connectors[id].code, left: left() }))).code;
        if (kind === "guardrail") made.guardrails[id] = await work("guardrail-maker", id, () => makers.makeGuardrail(request, blueprint, blueprint.guardrails.find((g) => g.id === id), { problems: wrong, before: made.guardrails[id].code, left: left() }));
        if (kind === "app") made.app = await work("app-maker", "app", () => makers.makeApp(request, blueprint, { problems: wrong, before: made.app, left: left() }));
        ready(kind, id, kind === "app" ? made.app.code : kind === "connector" ? made.connectors[id].code : made.guardrails[id].code);
      }));
    }

    // Test the whole team. Two scenarios are practice. The last one is a final exam the fixer never sees.
    const [exam, ...practice] = [world.scenarios[2], world.scenarios[0], world.scenarios[1]];
    const wrong = new Set();
    const trial = async (scenario, version) => {
      note({ type: "run-start", scenario: scenario.id, version });
      let out;
      try {
        out = await run(pluginDir, request.id, blueprint, scenario.ask, { budget: Math.min(2.5, left()), onMove: (m) => emit({ t: Date.now() - began, type: "move", scenario: scenario.id, move: m }) });
      } catch (error) {
        record.usd += error.usage?.usd ?? 0;
        out = { result: { headline: "", items: [], actions: [] }, moves: error.moves ?? [], usd: 0, seconds: error.usage?.seconds ?? 0, error: error.message };
      }
      record.usd += out.usd;
      const checks = scoreResult(blueprint, out.result, scenario.checks.filter((c) => !wrong.has(`${scenario.id}: ${c.says}`)));
      const file = `runs/${scenario.id}-v${version}.json`;
      mkdirSync(join(outDir, "runs"), { recursive: true });
      save(join(outDir, file), { scenario: scenario.id, ask: scenario.ask, version, ...out, checks });
      note({ type: "run", scenario: scenario.id, version, file, passed: checks.filter((c) => c.ok).length, total: checks.length, usd: out.usd, seconds: out.seconds, error: out.error });
      return { scenario, checks, ...out };
    };
    for (let version = 1; ; version++) {
      const runs = await Promise.all(practice.map((s) => trial(s, version)));
      const failed = runs.flatMap((r) => r.checks.filter((c) => !c.ok).map(({ says, item, field, op, value, got }) => ({ scenario: r.scenario.name, says, item, field, op, value, got })));
      if (!failed.length && !runs.some((r) => r.error)) break;
      if (version > limits.repairs) return finish("stopped", "The team still failed after two repairs");
      const files = {
        "agents/lead": made.lead.body,
        ...Object.fromEntries([...Object.entries(made.agents).map(([k, v]) => [`agents/${k}`, v.body]), ...Object.entries(made.skills).map(([k, v]) => [`skills/${k}`, v.body]), ...Object.entries(made.guardrails).map(([k, v]) => [`guardrails/${k}`, v.code])]),
      };
      const fix = await work("fixer", "team", () =>
        makers.findCause(request, blueprint, { parts: files, work: runs.map((r) => ({ scenario: r.scenario.name, ask: r.scenario.ask, error: r.error, moves: r.moves.map(({ t, ...m }) => m), result: r.result })), failed, lessons, left: left() }));
      // A repair that names a record would only be memorizing the test.
      const names = [...new Set(world.scenarios.flatMap((s) => s.checks.map((c) => c.item)).filter((n) => n.length > 3))];
      const repairs = fix.repairs.filter((r) => r.part in files && !names.some((n) => r.content.includes(n) && !files[r.part].includes(n)));
      const before = Object.fromEntries(repairs.map((r) => [r.part, files[r.part]]));
      for (const { part, content } of repairs) {
        const [kind, id] = part.split("/");
        if (part === "agents/lead") made.lead.body = content;
        else if (kind === "guardrails") made.guardrails[id].code = content;
        else made[kind][id].body = content;
      }
      for (const w of fix.wrongTests) {
        const hit = runs.flatMap((r) => r.checks.map((c) => [r.scenario.id, c])).find(([, c]) => c.says === w.says && !c.ok);
        if (hit) wrong.add(`${hit[0]}: ${w.says}`);
      }
      if (fix.lesson && !names.some((n) => fix.lesson.includes(n))) record.lessons.push(fix.lesson);
      note({ type: "repair", version: version + 1, cause: fix.cause, change: fix.change, lesson: fix.lesson, repairs: repairs.map((r) => ({ part: r.part, before: before[r.part], after: r.content })), wrongTests: fix.wrongTests, failed });
      if (!repairs.length && !fix.wrongTests.length) return finish("stopped", "No general repair was found");
      writePlugin(pluginDir, request.id, blueprint, made);
      const guards = await attempt(pluginDir, cases.map((c) => c.job));
      const results = cases.map((c, n) => ({ kind: c.kind, id: c.id, says: c.says, ...c.score(guards[n]) }));
      note({ type: "part-tests", round: `repair ${version}`, results });
      if (results.some((r) => !r.ok)) return finish("stopped", "The repair broke a part");
    }
    const final = await trial(exam, "final");
    if (final.checks.some((c) => !c.ok) || final.error) return finish("failed-exam", "It passed practice and failed the final exam, so it doesn't ship");
    return finish("released");
  } catch (error) {
    return finish("stopped", error.message);
  }
}
