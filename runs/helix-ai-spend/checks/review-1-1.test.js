import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/rules.js";
import * as screen from "../src/screen.js";

const people = [
  { id: "lead", name: "Lea", title: "Team lead", finance: false },
  { id: "fin", name: "Finn", title: "Finance", finance: true },
];
const teams = [{ id: "t1", name: "Research", leadId: "lead", budget: 5000 }];
const date = "2026-12-10";
const open = (personId) => screen.openScreen(product.createState(people, teams), { personId, date });

test("a properly grouped amount such as 1,200 is accepted", () => {
  const view = screen.act(open("lead"), "spend", { id: "t1", month: "2026-12", amount: "1,200", tool: "Chat tool", note: "" });
  assert.equal(product.teamStatus(view.state, "t1", "2026-12").spent, 1200);
});

test("spend typed as 12,50 is refused, not logged as 1250", () => {
  const view = screen.act(open("lead"), "spend", { id: "t1", month: "2026-12", amount: "12,50", tool: "Chat tool", note: "" });
  assert.deepEqual(view.state.spends.map((s) => s.amount), []);
  assert.equal(view.message.kind, "problem");
});

test("a request typed as 99,50 is refused, not sent as 9950", () => {
  const view = screen.act(open("lead"), "ask", { id: "t1", amount: "99,50", reason: "More seats" });
  assert.deepEqual(view.state.requests.map((r) => r.amount), []);
  assert.equal(view.message.kind, "problem");
});

test("a budget typed as 500,00 is refused, not set to 50000", () => {
  const view = screen.act(open("fin"), "budget", { id: "t1", month: "2026-12", amount: "500,00" });
  assert.deepEqual(view.state.budgets.map((b) => b.amount), []);
  assert.equal(view.message.kind, "problem");
});
