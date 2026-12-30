import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/rules.js";

const DAY = "2026-10-15";
const OCT = "2026-10";
const NOV = "2026-11";

// Team "a" is led by a non-finance person; team "f" is led by a finance person.
function setup(budget = 1000) {
  const people = [
    { id: "fin", name: "Fin", title: "Analyst", finance: true },
    { id: "fin2", name: "Fay", title: "Controller", finance: true },
    { id: "lead", name: "Lee", title: "Lead", finance: false },
    { id: "lead2", name: "Lou", title: "Lead", finance: false },
    { id: "dev", name: "Dee", title: "Engineer", finance: false },
  ];
  const teams = [
    { id: "a", name: "Alpha", leadId: "lead", budget },
    { id: "b", name: "Beta", leadId: "lead2", budget: 500 },
    { id: "f", name: "Finance", leadId: "fin", budget: 700 },
  ];
  return product.createState(people, teams);
}

const status = (s, month = OCT, teamId = "a") => product.teamStatus(s, teamId, month);
const spend = (s, amount, extra = {}) =>
  product.logSpend(s, { teamId: "a", month: OCT, amount, tool: "Copilot", note: "", actorId: "lead", date: DAY, ...extra });
const budgetSet = (s, amount, extra = {}) =>
  product.setBudget(s, { teamId: "a", month: OCT, amount, actorId: "fin", date: DAY, ...extra });
const ask = (s, amount, extra = {}) =>
  product.requestMoney(s, { teamId: "a", amount, reason: "launch", actorId: "lead", date: DAY, ...extra });
const decide = (s, approve, extra = {}) =>
  product.decideRequest(s, { requestId: "r1", approve, answer: approve ? "" : "not now", actorId: "fin", date: DAY, ...extra });
const fails = (fn, code) => assert.throws(fn, { code });

test("[R1] the budget repeats monthly and unspent money and extra do not carry over", () => {
  let s = spend(setup(), 100);
  s = decide(ask(s, 300), true);
  const nov = status(s, NOV);
  assert.equal(nov.budget, 1000);
  assert.equal(nov.extra, 0);
  assert.equal(nov.approved, 1000);
  assert.equal(nov.spent, 0);
  assert.equal(nov.left, 1000);
});

test("[R1] a budget that is negative or not whole dollars is refused at setup", () => {
  fails(() => setup(10.5), "bad_amount");
  fails(() => setup(-1), "bad_amount");
});

test("[R2] setup is refused when a team lead is the only finance person", () => {
  const people = [{ id: "x", name: "X", title: "CFO", finance: true }];
  fails(() => product.createState(people, [{ id: "t", name: "T", leadId: "x", budget: 10 }]), "bad_setup");
});

test("[R2] setup is refused with no finance person and accepted with one who is not the lead", () => {
  const teams = [{ id: "t", name: "T", leadId: "x", budget: 10 }];
  const x = { id: "x", name: "X", title: "Lead", finance: false };
  fails(() => product.createState([x], teams), "bad_setup");
  const s = product.createState([x, { id: "y", name: "Y", title: "CFO", finance: true }], teams);
  assert.equal(product.teamStatus(s, "t", OCT).budget, 10);
});

test("[R3] a budget set for the current month continues into later months but not earlier ones", () => {
  const s = budgetSet(setup(), 2000);
  assert.equal(status(s, "2026-09").budget, 1000);
  assert.equal(status(s, OCT).budget, 2000);
  assert.equal(status(s, "2027-02").budget, 2000);
});

test("[R3] a later month can be set to zero and the last entry for a month wins", () => {
  let s = budgetSet(setup(), 0, { month: NOV });
  assert.equal(status(s, OCT).budget, 1000);
  assert.equal(status(s, NOV).budget, 0);
  s = budgetSet(s, 300, { month: NOV, actorId: "fin2" });
  assert.equal(status(s, NOV).budget, 300);
});

test("[R3] an earlier month, a negative amount and a fraction are refused", () => {
  fails(() => budgetSet(setup(), 100, { month: "2026-09" }), "bad_month");
  fails(() => budgetSet(setup(), -1), "bad_amount");
  fails(() => budgetSet(setup(), 1.5), "bad_amount");
});

test("[R3] only finance who do not lead the team can set its budget", () => {
  fails(() => budgetSet(setup(), 100, { actorId: "lead" }), "not_finance");
  fails(() => budgetSet(setup(), 100, { teamId: "f", actorId: "fin" }), "own_team");
  assert.equal(status(budgetSet(setup(), 100, { teamId: "f", actorId: "fin2" }), OCT, "f").budget, 100);
});

test("[R4] the lead or any finance person can log spend over budget for this or an earlier month", () => {
  let s = spend(setup(), 5000);
  s = spend(s, 20, { actorId: "fin2", month: "2026-09" });
  assert.equal(status(s).spent, 5000);
  assert.equal(status(s).left, -4000);
  assert.equal(status(s, "2026-09").spent, 20);
});

test("[R4] someone who is neither this team's lead nor finance cannot log spend", () => {
  fails(() => spend(setup(), 10, { actorId: "lead2" }), "not_allowed");
  fails(() => spend(setup(), 10, { actorId: "dev" }), "not_allowed");
});

test("[R4] a future month, a missing tool, zero and fractions are refused", () => {
  fails(() => spend(setup(), 10, { month: NOV, date: "2026-10-31" }), "bad_month");
  fails(() => spend(setup(), 10, { tool: "" }), "missing_tool");
  fails(() => spend(setup(), 0), "bad_amount");
  fails(() => spend(setup(), 2.5), "bad_amount");
});

test("[R5] a correction can take the month to exactly zero and keeps the original entry", () => {
  const before = spend(setup(), 50);
  const s = spend(before, -50, { note: "typo" });
  assert.equal(status(s).spent, 0);
  assert.deepEqual(s.spends.map((e) => e.amount), [50, -50]);
  assert.deepEqual(s.spends[0], before.spends[0]);
  assert.equal(before.spends.length, 1);
});

test("[R5] a correction without a note is refused", () => {
  fails(() => spend(spend(setup(), 50), -10), "missing_note");
});

test("[R5] a correction cannot take that month below zero even if other months have spend", () => {
  let s = spend(setup(), 50);
  s = spend(s, 500, { month: "2026-09" });
  fails(() => spend(s, -51, { note: "typo" }), "below_zero");
});

test("[R6] the approved amount is the month's budget plus all extra approved for that month", () => {
  let s = decide(ask(setup(), 200), true);
  s = decide(ask(s, 50), true, { requestId: "r2" });
  s = budgetSet(s, 1500);
  assert.equal(status(s).extra, 250);
  assert.equal(status(s).approved, 1750);
});

test("[R7] the level turns low at exactly 80 percent", () => {
  const s = spend(setup(), 799);
  assert.equal(status(s).level, "ok");
  assert.equal(status(spend(s, 1)).level, "low");
});

test("[R7] the level turns out at exactly 100 percent", () => {
  const s = spend(setup(), 999);
  assert.equal(status(s).level, "low");
  assert.equal(status(spend(s, 1)).level, "out");
});

test("[R7] leads are told to ask only for their low or out teams with no pending request", () => {
  let s = spend(setup(), 799);
  assert.deepEqual(product.todo(s, "lead", OCT).ask, []);
  s = spend(s, 1);
  assert.deepEqual(product.todo(s, "lead", OCT).ask, ["a"]);
  assert.deepEqual(product.todo(s, "lead2", OCT).ask, []);
  assert.deepEqual(product.todo(ask(s, 100), "lead", OCT).ask, []);
});

test("[R8] a request is pending for the month of the day it is asked", () => {
  const s = ask(setup(), 100, { date: "2026-10-31" });
  assert.equal(s.requests[0].month, OCT);
  assert.equal(s.requests[0].status, "pending");
  assert.equal(status(s).pendingRequestId, "r1");
  assert.equal(status(s, NOV).pendingRequestId, null);
});

test("[R8] only the team's own lead can ask for money", () => {
  fails(() => ask(setup(), 100, { actorId: "fin" }), "not_lead");
  fails(() => ask(setup(), 100, { actorId: "lead2" }), "not_lead");
});

test("[R8] the amount must be a positive whole number and a reason is required", () => {
  fails(() => ask(setup(), 0), "bad_amount");
  fails(() => ask(setup(), -5), "bad_amount");
  fails(() => ask(setup(), 1.5), "bad_amount");
  fails(() => ask(setup(), 10, { reason: "" }), "missing_reason");
});

test("[R8] a second pending request is refused for the same month but allowed for the next", () => {
  const s = ask(setup(), 100);
  fails(() => ask(s, 100), "already_pending");
  assert.equal(ask(s, 100, { date: "2026-11-01" }).requests.length, 2);
});

test("[R9] finance who do not lead the team can approve the whole amount", () => {
  const s = decide(ask(setup(), 250), true, { actorId: "fin2" });
  assert.equal(s.requests[0].status, "approved");
  assert.equal(s.requests[0].decidedById, "fin2");
  assert.equal(status(s).extra, 250);
});

test("[R9] declining needs a reason and adds no money", () => {
  const s = ask(setup(), 250);
  fails(() => decide(s, false, { answer: "" }), "missing_reason");
  const d = decide(s, false);
  assert.equal(d.requests[0].status, "declined");
  assert.equal(d.requests[0].answer, "not now");
  assert.equal(status(d).extra, 0);
});

test("[R9] non-finance people and the team's own finance lead cannot decide", () => {
  fails(() => decide(ask(setup(), 10), true, { actorId: "lead" }), "not_finance");
  const s = ask(setup(), 10, { teamId: "f", actorId: "fin" });
  fails(() => decide(s, true, { actorId: "fin" }), "own_team");
  assert.deepEqual(product.todo(s, "fin", OCT).decide, []);
  assert.deepEqual(product.todo(s, "fin2", OCT).decide, ["r1"]);
});

test("[R9] a decided request cannot be decided again", () => {
  const s = decide(ask(setup(), 10), true);
  fails(() => decide(s, false, { actorId: "fin2" }), "not_pending");
});

test("[R10] pending requests from past months stay on finance's list oldest first", () => {
  let s = ask(setup(), 100);
  s = ask(s, 50, { teamId: "b", actorId: "lead2", date: "2026-11-02" });
  assert.deepEqual(product.todo(s, "fin", "2026-12").decide, ["r1", "r2"]);
  assert.deepEqual(product.todo(s, "lead", "2026-12").decide, []);
  assert.deepEqual(product.todo(decide(s, false), "fin", "2026-12").decide, ["r2"]);
});

test("[R10] a late approval counts toward the month it was asked for", () => {
  const s = decide(ask(setup(), 100), true, { date: "2026-12-03" });
  assert.equal(status(s, OCT).approved, 1100);
  assert.equal(status(s, "2026-12").approved, 1000);
});

test("[R11] the holding amount is 10 percent of budget rounded down and can be spent", () => {
  const s = ask(spend(setup(1009), 1200), 500);
  const st = status(s);
  assert.equal(st.holding, 100);
  assert.equal(st.approved, 1009);
  assert.equal(st.left, -191);
  assert.equal(st.canSpend, -91);
});

test("[R11] the holding amount is the requested amount when that is smaller", () => {
  const st = status(ask(setup(), 40));
  assert.equal(st.holding, 40);
  assert.equal(st.canSpend, 1040);
});

test("[R11] the holding amount is based on the budget without approved extra", () => {
  let s = decide(ask(setup(), 1000), true);
  s = ask(s, 500);
  assert.equal(status(s).holding, 100);
});

test("[R12] the holding amount is zero once a request is approved or declined", () => {
  for (const approve of [true, false]) {
    const st = status(decide(ask(setup(), 500), approve));
    assert.equal(st.holding, 0);
    assert.equal(st.pendingRequestId, null);
  }
});

test("[R12] after a decline a later request that month gets no holding amount", () => {
  let s = decide(ask(setup(), 500), false);
  s = ask(s, 500);
  assert.equal(status(s).holding, 0);
  assert.equal(status(s).pendingRequestId, "r2");
});

test("[R12] a decline does not remove the holding amount for another month or team", () => {
  const s = decide(ask(setup(), 500), false);
  assert.equal(status(ask(s, 500, { date: "2026-11-01" }), NOV).holding, 100);
  assert.equal(status(ask(s, 500, { teamId: "b", actorId: "lead2" }), OCT, "b").holding, 50);
});
