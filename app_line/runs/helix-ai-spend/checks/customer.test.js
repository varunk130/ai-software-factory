import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/rules.js";

const people = [
  { id: "priit", name: "Priit", title: "Finance director", finance: true },
  { id: "fiona", name: "Fiona", title: "Controller", finance: true },
  { id: "lena", name: "Lena", title: "Research lead", finance: false },
  { id: "marko", name: "Marko", title: "Data lead", finance: false },
  { id: "nils", name: "Nils", title: "Scientist", finance: false },
];
const teams = [
  { id: "research", name: "Research", leadId: "lena", budget: 1000 },
  { id: "data", name: "Data", leadId: "marko", budget: 2000 },
  { id: "labops", name: "Lab operations", leadId: "marko", budget: 500 },
  { id: "finance", name: "Finance", leadId: "priit", budget: 800 },
];

const DEC = "2026-12";
const JAN = "2027-01";
const start = () => product.createState(people, teams);
const status = (s, teamId, month = DEC) => product.teamStatus(s, teamId, month);
const list = (s, personId, month = DEC) => product.todo(s, personId, month);
const spend = (s, teamId, amount, actorId, date = "2026-12-20", note = "") =>
  product.logSpend(s, { teamId, month: date.slice(0, 7), amount, tool: "Claude", note, actorId, date });
const ask = (s, teamId, amount, actorId, date = "2026-12-28") =>
  product.requestMoney(s, { teamId, amount, reason: "Experiments still running", actorId, date });
const decide = (s, requestId, approve, actorId, date = "2026-12-29", answer = approve ? "" : "Not this month") =>
  product.decideRequest(s, { requestId, approve, answer, actorId, date });
const lastId = (s) => s.requests.at(-1).id;

test("[Customer] A lead is warned before the money runs out, asks, gets a yes, and the team can carry on", () => {
  let s = spend(start(), "research", 100, "lena", "2026-12-02");
  assert.equal(status(s, "research").level, "ok");
  assert.ok(!list(s, "lena").ask.includes("research"));
  s = spend(s, "research", 850, "lena");
  assert.equal(status(s, "research").level, "low");
  assert.ok(list(s, "lena").ask.includes("research"));
  s = ask(s, "research", 500, "lena");
  const id = lastId(s);
  assert.ok(!list(s, "lena").ask.includes("research"));
  assert.ok(list(s, "priit").decide.includes(id));
  assert.ok(list(s, "fiona").decide.includes(id));
  s = decide(s, id, true, "fiona");
  assert.equal(status(s, "research").left, 550);
  assert.equal(status(s, "research").level, "ok");
  assert.equal(status(s, "research").pendingRequestId, null);
  assert.ok(!list(s, "priit").decide.includes(id));
  assert.equal(s.requests.at(-1).decidedById, "fiona");
  assert.equal(s.log.at(-1).actorId, "fiona");
});

test("[Customer] Work does not stop on the 28th just because finance has not answered yet", () => {
  let s = spend(start(), "research", 1000, "lena");
  s = ask(s, "research", 200, "lena");
  assert.ok(status(s, "research").canSpend > 0, "the team has nothing to work with while it waits");
  assert.equal(status(s, "research").approved, 1000);
  assert.ok(list(s, "fiona").decide.includes(lastId(s)));
});

test("[P4] Asking for a huge sum does not let a team spend it before finance says yes", () => {
  let s = spend(start(), "research", 1000, "lena");
  s = ask(s, "research", 1000000, "lena");
  assert.ok(status(s, "research").canSpend < 1000000);
  assert.equal(status(s, "research").approved, 1000);
});

test("[Customer] After finance says no, the lead sees why, and asking again does not reopen the money by itself", () => {
  let s = spend(start(), "research", 1000, "lena");
  s = ask(s, "research", 200, "lena");
  s = decide(s, lastId(s), false, "priit");
  assert.equal(s.requests.at(-1).answer, "Not this month");
  assert.ok(status(s, "research").canSpend <= 0);
  assert.ok(list(s, "lena").ask.includes("research"));
  s = ask(s, "research", 200, "lena", "2026-12-29");
  assert.ok(list(s, "priit").decide.includes(lastId(s)));
  assert.ok(status(s, "research").canSpend <= 0, "a second request undid finance's no");
});

test("[P2] The finance director cannot approve money for his own team, and a colleague can", () => {
  let s = spend(start(), "finance", 800, "priit");
  s = ask(s, "finance", 300, "priit");
  const id = lastId(s);
  assert.ok(!list(s, "priit").decide.includes(id));
  assert.throws(() => decide(s, id, true, "priit"), { code: "own_team" });
  assert.ok(list(s, "fiona").decide.includes(id));
  s = decide(s, id, true, "fiona");
  assert.equal(status(s, "finance").approved, 1100);
});

test("[P1] A company with only one finance person is never left with a request nobody can answer", () => {
  let s;
  try {
    s = product.createState(people.filter((p) => p.id !== "fiona"), teams);
  } catch (e) {
    assert.equal(e.code, "bad_setup");
    return;
  }
  s = spend(s, "finance", 800, "priit");
  s = ask(s, "finance", 300, "priit");
  const id = lastId(s);
  const deciders = people.filter((p) => p.id !== "fiona" && list(s, p.id).decide.includes(id));
  assert.ok(deciders.length > 0, "the request is on nobody's list");
  s = decide(s, id, true, deciders[0].id);
  assert.equal(status(s, "finance").approved, 1100);
});

test("[Customer] A December request nobody answered does not stop the lead asking for January money", () => {
  let s = spend(start(), "research", 1000, "lena");
  s = ask(s, "research", 200, "lena", "2026-12-31");
  const oldId = lastId(s);
  assert.ok(list(s, "fiona", JAN).decide.includes(oldId));
  s = spend(s, "research", 1000, "lena", "2027-01-25");
  s = ask(s, "research", 300, "lena", "2027-01-28");
  const newId = lastId(s);
  assert.ok(list(s, "fiona", JAN).decide.includes(newId));
  s = decide(s, newId, true, "fiona", "2027-01-28");
  assert.equal(status(s, "research", JAN).approved, 1300);
});

test("[Customer] When a lead is away and the team has run out, finance can still get the team going", () => {
  let s = spend(start(), "research", 1000, "lena");
  s = product.setBudget(s, { teamId: "research", month: DEC, amount: 1500, actorId: "fiona", date: "2026-12-28" });
  assert.equal(status(s, "research").canSpend, 500);
  assert.equal(status(s, "research").level, "ok");
});

test("[Customer] Extra money approved for December does not quietly become January's budget", () => {
  let s = spend(start(), "research", 1000, "lena");
  s = ask(s, "research", 400, "lena");
  s = decide(s, lastId(s), true, "priit");
  assert.equal(status(s, "research", DEC).approved, 1400);
  assert.equal(status(s, "research", JAN).approved, 1000);
  assert.equal(status(s, "research", JAN).spent, 0);
});

test("[P3] Two finance people answering the same request only add the money once", () => {
  let s = ask(spend(start(), "research", 950, "lena"), "research", 400, "lena");
  const id = lastId(s);
  s = decide(s, id, true, "priit");
  assert.throws(() => decide(s, id, true, "fiona"), { code: "not_pending" });
  assert.equal(status(s, "research").approved, 1400);
});

test("[P5] A mistyped spend is corrected with a new entry and the original stays in the history", () => {
  let s = spend(start(), "research", 900, "lena");
  const before = structuredClone(s.log);
  s = spend(s, "research", -810, "lena", "2026-12-21", "Typed 900 instead of 90");
  assert.equal(status(s, "research").spent, 90);
  assert.equal(status(s, "research").level, "ok");
  assert.equal(s.spends.length, 2);
  assert.deepEqual(s.log.slice(0, before.length), before);
  assert.equal(s.log.length, before.length + 1);
});

test("[Customer] A lead who runs two teams is warned about each one that is running out", () => {
  let s = spend(start(), "data", 1950, "marko");
  s = spend(s, "labops", 500, "marko");
  assert.ok(list(s, "marko").ask.includes("data"));
  assert.ok(list(s, "marko").ask.includes("labops"));
  s = ask(s, "data", 300, "marko");
  assert.ok(!list(s, "marko").ask.includes("data"));
  assert.ok(list(s, "marko").ask.includes("labops"));
  s = ask(s, "labops", 100, "marko");
  assert.equal(list(s, "priit").decide.length, 2);
});
