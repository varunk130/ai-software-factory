import test from "node:test";
import assert from "node:assert/strict";
import { createLine } from "../line.mjs";

const spec = { rules: [{ id: "R1", rule: "one" }] };
const checks = { a: "tests" };
const stopped = (rule) => ({ name: "LineStopped", rule });
function upTo(step, options) {
  const line = createLine(options);
  const steps = {
    accepted: () => line.accept("build", "specify"),
    approved: () => line.approveSpec(spec),
    locked: () => line.lockChecks(spec, checks),
    built: () => line.startAttempt(spec),
    checked: () => line.recordChecks(checks, "build-1", 0),
    signed: () => line.approveRelease("build-1"),
    released: () => line.release("build-1"),
  };
  for (const [name, go] of Object.entries(steps)) {
    go();
    if (name === step) break;
  }
  return line;
}

test("the whole line runs in order", () => {
  assert.doesNotThrow(() => upTo("released").tell());
});
test("nothing is specified before a person accepts the request", () => {
  assert.throws(() => createLine().approveSpec(spec), stopped("order"));
});
test("a refused request can't be specified as it was asked", () => {
  assert.throws(() => createLine().accept("refuse", "specify"), stopped("refused"));
  assert.doesNotThrow(() => createLine().accept("refuse", "safer"));
});
test("nothing is built before the checks are locked", () => {
  assert.throws(() => upTo("approved").startAttempt(spec), stopped("order"));
});
test("changing the specification after approval stops the line", () => {
  const changed = { rules: [{ id: "R1", rule: "two" }] };
  assert.throws(() => upTo("approved").lockChecks(changed, checks), stopped("stale approval"));
  assert.throws(() => upTo("locked").startAttempt(changed), stopped("stale approval"));
});
test("swapping the hidden checks stops the line", () => {
  assert.throws(() => upTo("built").recordChecks({ a: "easier tests" }, "build-1", 0), stopped("checks changed"));
});
test("the builder gets three attempts", () => {
  const line = upTo("locked");
  for (let i = 0; i < 3; i++) line.startAttempt(spec);
  assert.throws(() => line.startAttempt(spec), stopped("attempts"));
});
test("a build that wasn't checked can't be approved", () => {
  assert.throws(() => upTo("built").approveRelease("build-1"), stopped("order"));
  assert.throws(() => upTo("checked").approveRelease("build-2"), stopped("stale approval"));
});
test("open problems need a person to accept them", () => {
  const line = upTo("built");
  line.recordChecks(checks, "build-1", 2);
  assert.throws(() => line.approveRelease("build-1"), stopped("open problems"));
  assert.doesNotThrow(() => line.approveRelease("build-1", { acceptOpenProblems: true }));
});
test("a new attempt cancels the old approval", () => {
  const line = upTo("signed");
  line.startAttempt(spec);
  assert.throws(() => line.release("build-1"), stopped("stale approval"));
});
test("the customer hears nothing before a release", () => {
  assert.throws(() => upTo("signed").tell(), stopped("order"));
});
test("the line stops at the spending limit", () => {
  const line = createLine({ maxSpend: 1 });
  line.spend(0.9);
  assert.throws(() => line.spend(0.2), stopped("spending"));
});
test("a new rule needs new checks", () => {
  const line = upTo("built");
  const changed = { rules: [{ id: "R1", rule: "two" }] };
  line.approveSpec(changed);
  assert.throws(() => line.startAttempt(changed), stopped("order"));
  line.lockChecks(changed, checks);
  assert.equal(line.startAttempt(changed), 2);
});
test("a check can't be set aside without a named person", () => {
  assert.throws(() => upTo("built").setAside(["one"]), stopped("set aside"));
  const line = upTo("built");
  line.setAside(["one"], "person");
  assert.deepEqual(line.state.aside, ["one"]);
});

test("a claim needs a passing rule or an approved entry in what was left out", async () => {
  const { checkClaims } = await import("../run.mjs");
  const record = { rulesProven: ["R1"], leftOut: ["Email alerts"] };
  const ok = (rules, leftOut) => checkClaims([{ claim: "x", rules, leftOut }], record)[0].ok;
  assert.deepEqual([ok(["R1"], []), ok([], ["Email alerts"]), ok([], []), ok(["R2"], []), ok(["R1", "R2"], []), ok([], ["Text alerts"])], [true, true, false, false, false, false]);
});
