import test from "node:test";
import assert from "node:assert/strict";
import * as rules from "../src/rules.js";
import { act, openScreen, render } from "../src/screen.js";
import { sampleState, START_PERSON, TODAY } from "../src/sample.js";

const people = [
  { id: "f", name: "Fay", title: "Finance", finance: true },
  { id: "l", name: "Lee", title: "Lead", finance: false },
];
const teams = [{ id: "t", name: "Team", leadId: "l", budget: 1005 }];
const date = "2026-12-28";
const fresh = () => rules.createState(people, teams);
const spend = (state, amount, note = "") =>
  rules.logSpend(state, { teamId: "t", month: "2026-12", amount, tool: "Tool", note, actorId: "l", date });
const ask = (state, amount) => rules.requestMoney(state, { teamId: "t", amount, reason: "Why", actorId: "l", date });
const status = (state, month = "2026-12") => rules.teamStatus(state, "t", month);

test("setup needs a finance person other than the lead", () => {
  assert.throws(() => rules.createState([{ ...people[0] }], [{ ...teams[0], leadId: "f" }]), { code: "bad_setup" });
});

test("levels change at exactly 80% and 100%", () => {
  const state = rules.createState(people, [{ ...teams[0], budget: 1000 }]);
  assert.equal(status(spend(state, 799)).level, "ok");
  assert.equal(status(spend(state, 800)).level, "low");
  assert.equal(status(spend(state, 1000)).level, "out");
});

test("holding is capped, and gone after a decline", () => {
  let state = ask(fresh(), 500);
  assert.equal(status(state).holding, 100);
  state = rules.decideRequest(state, { requestId: "r1", approve: false, answer: "No", actorId: "f", date });
  assert.equal(status(state).holding, 0);
  assert.equal(status(ask(state, 500)).holding, 0);
});

test("a correction cannot take the month below zero", () => {
  assert.throws(() => spend(spend(fresh(), 10), -11, "oops"), { code: "below_zero" });
});

test("an old request stays on the list and counts toward its month", () => {
  let state = ask(fresh(), 200);
  assert.deepEqual(rules.todo(state, "f", "2027-02").decide, ["r1"]);
  state = rules.decideRequest(state, { requestId: "r1", approve: true, answer: "", actorId: "f", date: "2027-02-01" });
  assert.equal(status(state).extra, 200);
  assert.equal(status(state, "2027-01").extra, 0);
});

test("the sample opens with requests waiting and every tab draws for everyone", () => {
  const view = openScreen(sampleState(), { personId: START_PERSON, date: TODAY });
  assert.match(render(view), /Waiting for you to answer/);
  for (const p of view.state.people) {
    for (const tab of ["todo", "teams", "history"]) {
      assert.match(render({ ...view, personId: p.id, tab }), /<main>/);
    }
  }
});

test("a lead can ask by form, and a refusal keeps what was typed", () => {
  let view = openScreen(fresh(), { personId: "l", date });
  view = act(view, "open", { form: "ask", id: "t" });
  view = act(view, "ask", { id: "t", amount: "1,200", reason: "" });
  assert.equal(view.message.kind, "problem");
  assert.match(render(view), /value="1,200"/);
  view = act(view, "ask", { id: "t", amount: "1,200", reason: "Launch" });
  assert.equal(view.state.requests[0].amount, 1200);
  assert.match(render(view), /Waiting for Fay/);
});

test("a comma is only read as a thousands separator", () => {
  const lead = openScreen(fresh(), { personId: "l", date });
  const finance = openScreen(fresh(), { personId: "f", date });
  for (const amount of ["12,50", "12.50", "1,2", "12 50", "1,20,000", "0,500"]) {
    for (const view of [
      act(lead, "spend", { id: "t", month: "2026-12", amount, tool: "Tool", note: "" }),
      act(lead, "ask", { id: "t", amount, reason: "Why" }),
      act(finance, "budget", { id: "t", month: "2026-12", amount }),
    ]) {
      assert.equal(view.message.kind, "problem", amount);
      assert.match(view.message.text, /whole dollars/);
      assert.equal(view.state.log.length, 0);
    }
  }
  for (const [amount, expected] of [["1,200", 1200], [" $1,200 ", 1200], ["$1200", 1200], ["1,234,567", 1234567]]) {
    assert.equal(act(lead, "ask", { id: "t", amount, reason: "Why" }).state.requests[0].amount, expected);
  }
});
