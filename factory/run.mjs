// Takes one request down the line and records everything that happens.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createLine, fingerprint, folderFingerprint, LineStopped } from "./line.mjs";
import { canLockDown, readTests, runChecks } from "./sandbox.mjs";
import { filesIn, scan } from "./scan.mjs";
import * as stations from "./stations.mjs";

const root = join(import.meta.dirname, "..");
const read = (...p) => readFileSync(join(...p), "utf8");
const BLOCKING = new Set(["critical", "major"]);

/**
 * decide: async (question) => ({ choice, answers?, note?, by })
 * emit:   (event) => void, called as things happen
 * agents: the functions that call a model, replaced in tests
 */
export async function runRequest(request, { decide, emit = () => {}, outDir, maxSpend, signal, timeout, agents = stations }) {
  if (!canLockDown) throw new Error("Building new code needs macOS, where the system can lock it down. The recordings work everywhere.");
  const started = Date.now();
  const events = [];
  const record = { id: request.id, request, startedAt: new Date(started).toISOString(), outcome: "running", events };
  const send = (type, station, data = {}) => {
    const event = { t: Date.now() - started, type, station, ...data };
    events.push(event);
    emit(event);
    return event;
  };
  const line = createLine({ maxSpend });
  const base = join(root, request.base);
  const product = JSON.parse(read(base, "factory.json"));
  const rulesFile = product.rules;
  const promises = read(base, "PROMISES.md");
  const rulesCode = read(base, rulesFile);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, "checks"), { recursive: true });
  const save = () => writeFileSync(join(outDir, "record.json"), JSON.stringify({ ...record, spent: line.state.spent, seconds: (Date.now() - started) / 1000 }, null, 1));

  const work = async (station, name, promise) => {
    send("agent-start", station, { agent: name });
    try {
      const { output, usage } = await promise;
      if (request.kind === "change" && output?.product) output.product = product.name;
      send("agent-done", station, { agent: name, ...usage });
      line.spend(usage.usd);
      return output;
    } catch (error) {
      if (error.usage) {
        send("agent-done", station, { agent: name, ...error.usage, failed: true });
        line.spend(error.usage.usd);
      }
      throw error;
    }
  };
  const ask = async (station, owner, question) => {
    send("waiting", station, { owner, ...question });
    save();
    const answer = await decide({ station, owner, ...question });
    send("decision", station, { owner, ...answer });
    return answer;
  };
  const finish = (outcome, reason) => {
    record.outcome = outcome;
    send("finished", null, { outcome, reason });
    save();
    return { ...record, spent: line.state.spent };
  };
  // Every call is told how much of the job's budget is left.
  const box = { cwd: outDir, signal, get left() { return line.left; } };

  try {
    // 1. Choose
    const check = await work("choose", "Request check", agents.checkRequest(request, { ...box, promises, product: product.name }));
    send("request-check", "choose", { check });
    const go = await ask("choose", "product", {
      question: check.verdict === "refuse" ? "Decline this request?" : "Send this to specification?",
      options: check.verdict === "refuse" ? [{ id: "decline", label: "Decline and send the reply" }, { id: "safer", label: "Offer the safer option and build it" }] : [{ id: "specify", label: "Write the specification" }, { id: "decline", label: "Not now" }],
      recommended: check.verdict === "refuse" ? "decline" : "specify",
    });
    if (go.choice === "decline") return finish("declined", check.reason);
    line.accept(check.verdict, go.choice);

    // 2. Specify
    const need = go.choice === "safer" ? check.saferOption : check.need;
    const context = { ...box, need, promises, rulesFile, rulesCode, screenCode: read(base, "src/screen.js") };
    let spec = await work("specify", "Specification writer", agents.writeSpec(request, context));
    send("spec", "specify", { spec });
    // Approval always covers the version the person just saw. New answers mean new rules, so they are shown again.
    const agree = async (rewritten = false) => {
      for (; ; rewritten = true) {
        const answer = await ask("specify", "product", {
          question: rewritten ? "Approve the rewritten specification?" : "Approve this specification?",
          options: [{ id: "approve", label: "Approve the specification" }, { id: "stop", label: "Stop here" }],
          recommended: "approve",
        });
        if (answer.choice === "stop") return false;
        const picked = spec.decisions.map((d, i) => (d.options.includes(answer.answers?.[i]) ? answer.answers[i] : d.recommended));
        if (picked.every((p, i) => p === spec.decisions[i].recommended)) {
          line.approveSpec(spec);
          return true;
        }
        const decisions = spec.decisions.map((d, i) => (picked[i] === d.recommended ? d : { ...d, recommended: picked[i], chosen: true }));
        await rewrite({ answers: decisions.map((d) => ({ question: d.question, answer: d.recommended })) }, decisions);
      }
    };
    const rewrite = async (why, decisions = spec.decisions) => {
      const next = await work("specify", "Specification writer", agents.writeSpec(request, { ...context, previous: spec, ...why }));
      spec = { ...next, decisions };
      send("spec", "specify", { spec, revised: true });
    };
    const STOPPED = "The product manager stopped it at the specification";
    if (!(await agree())) return finish("stopped", STOPPED);

    // 3. Lock the checks. The two writers work apart from each other.
    let checks;
    const lock = async (customerFile) => {
      const [rules, customer] = await Promise.all([
        work("lock", "Rule tester", agents.writeRuleTests(spec, { ...box, rulesFile, rulesCode })),
        customerFile ? { file: customerFile } : work("lock", "Customer tester", agents.writeCustomerTests(request, spec, { ...box, promises, rulesFile, rulesCode })),
      ]);
      checks = { "Rule tests": { "rules.test.js": rules.file }, "Customer scenarios": { "customer.test.js": customer.file } };
      writeFileSync(join(outDir, "checks/rules.test.js"), rules.file);
      writeFileSync(join(outDir, "checks/customer.test.js"), customer.file);
      line.lockChecks(spec, checks);
      send("checks-locked", "lock", { fingerprint: fingerprint(checks), files: { "rules.test.js": rules.file, "customer.test.js": customer.file }, today: await runChecks(base, checks) });
    };
    await lock();

    // 4 and 5. Build, check, and send failures back
    const house = { "House checks": { "house.test.js": read(root, "factory/house/house.test.js") } };
    const existing = readTests(join(base, "tests"));
    const bench = join(root, ".work", request.id);
    rmSync(bench, { recursive: true, force: true });
    mkdirSync(bench, { recursive: true });
    cpSync(base, bench, { recursive: true });
    const proofs = {}; // proven review problems become checks for the next attempt
    const known = [];
    let feedback = "", open = [], small = [], builtAs = "", dir = "", changed = [], ruleChanged = false;

    while (line.state.attempts < line.maxAttempts) {
      const n = line.startAttempt(spec);
      const note = await work("build", `Builder, attempt ${n}`, agents.build(request, spec, { ...box, cwd: bench, rulesFile, feedback, existingTests: Object.keys(existing), onActivity: (a) => send("activity", "build", { attempt: n, ...a }) }));
      dir = join(outDir, `attempt-${n}`);
      cpSync(bench, dir, { recursive: true });
      builtAs = folderFingerprint(dir);
      const looked = scan(base, dir, product.editable);
      changed = looked.changed;
      send("built", "build", { attempt: n, note, changed, patch: patch(base, dir), fingerprint: builtAs });

      const ran = checks;
      const results = [
        { name: "File checks", tests: looked.tests },
        ...(await runChecks(dir, { ...house, "Existing tests": existing, "Builder's own tests": readTests(join(dir, "tests")), ...checks, ...(Object.keys(proofs).length ? { "Earlier review problems": proofs } : {}) }, { timeout })),
      ];
      let failures = results.flatMap((g) => g.tests.filter((t) => !t.ok && !line.state.aside.includes(t.name)).map((t) => ({ group: g.name, ...t })));
      send("checked", "check", { attempt: n, results, aside: line.state.aside });

      // A failed hidden check may mean the build, a rule or the check itself is wrong.
      const hidden = failures.filter((f) => f.group in checks && f.error?.name !== "LoadError");
      const why = {};
      ruleChanged = false;
      small = [];
      if (hidden.length) {
        const { rulings } = await work("check", "Referee", agents.settle(request, spec, { ...box, promises, rulesFile, code: read(dir, rulesFile), failed: hidden.map((f) => ({ name: f.name, result: f.error?.message })), tests: { ...checks["Rule tests"], ...checks["Customer scenarios"] } }));
        const known = rulings.filter((r) => hidden.some((f) => f.name === r.check));
        send("settled", "check", { attempt: n, rulings: known });
        for (const r of known) why[r.check] = r.why;
        const disputed = known.filter((r) => r.fault !== "build");
        if (disputed.length) {
          const answer = await ask("check", "product", {
            question: disputed.some((r) => r.fault === "rule") ? "A check says an approved rule is wrong. What should change?" : "A check asks for something the approved rules don't. What should change?",
            disputed,
            options: [{ id: "follow", label: "Follow the referee" }, { id: "builder", label: "Keep the check and send it to the builder" }],
            recommended: "follow",
          });
          if (answer.choice === "follow") {
            const aside = disputed.filter((r) => r.fault === "check").map((r) => r.check);
            if (aside.length) line.setAside(aside, answer.by);
            failures = failures.filter((f) => !aside.includes(f.name));
            const changes = disputed.filter((r) => r.fault === "rule").map((r) => r.newRule);
            if (changes.length) {
              await rewrite({ changes });
              if (!(await agree(true))) return finish("stopped", STOPPED);
              await lock(checks["Customer scenarios"]["customer.test.js"]);
              ruleChanged = true;
            }
          }
        }
      }
      open = failures.map((f) => ({ from: f.group, title: f.name, detail: why[f.name] ?? f.error?.message }));

      if (!failures.length) {
        const source = (d) => ["src/screen.js", rulesFile].filter((f) => existsSync(join(d, f))).map((f) => `// ${f}\n${read(d, f)}`).join("\n\n");
        const review = await work("check", "Independent reviewer", agents.reviewBuild(request, spec, { ...box, promises, rulesFile, before: source(base), after: source(dir), earlier: known }));
        const problems = await Promise.all(review.problems.map(async (p, i) => {
          const [{ tests }] = await runChecks(dir, { proof: { "proof.test.js": p.proof } });
          const real = tests.filter((t) => !t.ok && !["TypeError", "ReferenceError", "SyntaxError", "LoadError"].includes(t.error?.name));
          return { ...p, proven: real.length > 0, result: tests, file: `review-${n}-${i + 1}.test.js` };
        }));
        send("reviewed", "check", { attempt: n, summary: review.summary, problems });
        const holding = problems.filter((p) => p.proven && BLOCKING.has(p.severity));
        for (const p of holding) {
          proofs[p.file] = p.proof;
          writeFileSync(join(outDir, "checks", p.file), p.proof);
          known.push({ title: p.title, whatGoesWrong: p.whatGoesWrong });
        }
        const shown = (p) => ({ from: "Independent review", title: p.title, detail: p.whatGoesWrong });
        open = holding.map(shown);
        small = problems.filter((p) => p.proven && !BLOCKING.has(p.severity)).map(shown);
      }
      if (folderFingerprint(dir) !== builtAs) throw new LineStopped("stale approval", "The files changed while they were being checked");
      // A build tested before a rule changed hasn't been tested with the new checks, so it doesn't count as checked.
      if (!ruleChanged) line.recordChecks(ran, builtAs, open.length);
      if (!open.length) break;
      // The builder hears what went wrong, never how it was tested.
      const explained = (o) => o.from === "Independent review" || why[o.title];
      feedback = (ruleChanged ? "The approved specification above has changed since your last attempt. Read it again.\n" : "") + open.map((o) => `- ${o.title}${explained(o) ? `: ${o.detail}` : ""}`).join("\n");
    }

    if (ruleChanged) return finish("held", "A rule changed after the last attempt, so no build has been tested with the new checks");

    // 6. Approve
    const verdict = await ask("approve", "engineering", {
      question: open.length ? "Problems are still open. What should happen?" : "Release this build?",
      open,
      options: open.length ? [{ id: "hold", label: "Hold the release" }, { id: "accept", label: "Accept the open problems and release" }] : [{ id: "approve", label: "Approve the release" }, { id: "hold", label: "Hold the release" }],
      recommended: open.length ? "hold" : "approve",
    });
    if (verdict.choice === "hold") return finish("held", open.length ? "The build used its attempts and still has open problems" : "The engineering lead held the release");
    // The files are read again here and once more after copying. Any edit since the checks stops the release.
    line.approveRelease(folderFingerprint(dir), { acceptOpenProblems: verdict.choice === "accept" });

    // 7. Release
    // The released product is a starting point for the next change.
    const released = join(outDir, "product");
    cpSync(dir, released, { recursive: true });
    try {
      line.release(folderFingerprint(released));
    } catch (error) {
      rmSync(released, { recursive: true });
      throw error;
    }
    const version = request.kind === "new" ? "1.0.0" : bump(product.version);
    const passed = [...new Set(events.filter((e) => e.type === "checked").at(-1).results.flatMap((g) => g.tests).filter((t) => t.ok).flatMap((t) => [...t.name.matchAll(/\bR\d+\b/g)].map((m) => m[0])))];
    const release = { product: spec.product, version, previous: request.kind === "new" ? null : product.version, build: builtAs, changed, attempts: line.state.attempts, rulesProven: passed, openProblems: [...open, ...small], checksSetAside: line.state.aside, approvedBy: verdict.by, steps: [request.customer, "One in four customers", "Everyone"] };
    writeFileSync(join(released, "factory.json"), JSON.stringify({ ...product, name: spec.product, version }, null, 2) + "\n");
    writeFileSync(join(outDir, "release.json"), JSON.stringify(release, null, 1));
    send("released", "release", { release });

    // 8. Tell the customer
    line.tell();
    return finish("released", await tellCustomer({ request, spec, release, box, work, send, ask, agents }));
  } catch (error) {
    if (error instanceof LineStopped) return finish("stopped", error.message);
    finish("failed", error.message);
    throw error;
  }
}

/** Drafts the customer message and the sales note, checks every claim, and asks the go-to-market lead. */
export async function tellCustomer({ request, spec, release, box, work, send, ask, agents = stations }) {
  const record = { product: release.product, version: release.version, rules: spec.rules, screens: spec.screens, leftOut: spec.leftOut, rulesProven: release.rulesProven, openProblems: release.openProblems };
  const launch = await work("tell", "Launch writer", agents.writeLaunch(request, record, box));
  const claims = checkClaims(launch.claims, record);
  send("launch", "tell", { launch: { ...launch, claims } });
  const sent = await ask("tell", "gtm", {
    question: "Send this to the customer?",
    options: [{ id: "send", label: "Approve the message" }, { id: "hold", label: "Hold it" }],
    recommended: claims.every((c) => c.ok) ? "send" : "hold",
  });
  return sent.choice === "send" ? "Released, and the customer message was approved" : "Released. The customer message is on hold";
}

/** What the product does needs a passing rule. What it doesn't do needs an entry in the
 *  approved list of things left out, or a known problem from the release record. */
export const checkClaims = (claims, { rulesProven, leftOut, openProblems = [] }) =>
  claims.map((c) => ({ ...c, ok: backed(c, { rules: rulesProven, leftOut, knownProblems: openProblems.map((p) => p.title) }) }));
const backed = (claim, sources) => Object.keys(sources).some((k) => claim[k]?.length) && Object.entries(sources).every(([k, known]) => (claim[k] ?? []).every((x) => known.includes(x)));

const bump = (v) => v.replace(/^(\d+)\.(\d+)\..*$/, (_, a, b) => `${a}.${+b + 1}.0`);

function patch(before, after) {
  const files = [...new Set([...filesIn(before), ...filesIn(after)])];
  return Object.fromEntries(files.flatMap((f) => {
    const [a, b] = [join(before, f), join(after, f)];
    if (existsSync(a) && existsSync(b) && readFileSync(a, "utf8") === readFileSync(b, "utf8")) return [];
    try {
      execFileSync("git", ["diff", "--no-index", "--no-color", "-U3", "--", existsSync(a) ? a : "/dev/null", existsSync(b) ? b : "/dev/null"], { encoding: "utf8" });
      return [];
    } catch (e) {
      return [[f, String(e.stdout).split("\n").filter((l) => !/^(diff|index|---|\+\+\+|new file|deleted file)/.test(l)).join("\n")]];
    }
  }));
}
