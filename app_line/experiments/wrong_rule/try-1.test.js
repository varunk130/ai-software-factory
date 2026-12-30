import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/approvals.js";

// Dana runs the company. Erin reports to Dana. Mark, Nina and Lee report to Erin.
// Sam works for Mark, Tom works for Nina.
const PEOPLE = [
  { id: "dana", name: "Dana", managerId: null, limit: 1000000 },
  { id: "erin", name: "Erin", managerId: "dana", limit: 100000 },
  { id: "mark", name: "Mark", managerId: "erin", limit: 10000 },
  { id: "nina", name: "Nina", managerId: "erin", limit: 10000 },
  { id: "lee", name: "Lee", managerId: "erin", limit: 1000 },
  { id: "sam", name: "Sam", managerId: "mark", limit: 0 },
  { id: "tom", name: "Tom", managerId: "nina", limit: 0 },
];

const BEFORE = "2026-12-28";
const FROM = "2027-01-04";
const DURING = "2027-01-06";
const TO = "2027-01-15";
const AFTER = "2027-01-16";

const start = () => product.createState(PEOPLE);
const buy = (state, id, requesterId, amount, date = BEFORE) =>
  product.submitRequest(state, { id, requesterId, amount, supplier: "Pallet Co", date });
const handOver = (state, id, delegatorId, delegateId, from = FROM, to = TO) =>
  product.createDelegation(state, { id, actorId: delegatorId, delegatorId, delegateId, from, to, date: BEFORE });
// Refusing an unsuitable hand-over is allowed. What matters is what happens to the purchases afterwards.
const tryHandOver = (...args) => {
  try {
    return handOver(...args);
  } catch (error) {
    if (!(error instanceof product.ApprovalError)) throw error;
    return args[0];
  }
};
const approve = (state, requestId, actorId, date = DURING) =>
  product.decide(state, { requestId, actorId, decision: "approve", date });
const find = (state, id) => state.requests.find((r) => r.id === id);
const lists = (state, personId, date = DURING) => product.waitingFor(state, personId, date).map((r) => r.id);
const holders = (state, requestId, date) =>
  PEOPLE.map((p) => p.id).filter((id) => lists(state, id, date).includes(requestId));
const realActor = (approval) => approval.actedBy ?? approval.approverId;

function assertNothingStuck(state, date = DURING) {
  for (const request of state.requests.filter((r) => r.status === "waiting")) {
    const who = holders(state, request.id, date);
    assert.ok(who.length > 0, `${request.id} is waiting but is on nobody's list on ${date}`);
    for (const personId of who) {
      assert.doesNotThrow(
        () => approve(state, request.id, personId, date),
        `${request.id} is on ${personId}'s list on ${date} but they are refused`,
      );
    }
  }
}

// Lets whoever has the purchase on their list approve it until it is finished, checking promises on the way.
function finish(state, requestId, date = DURING) {
  for (let step = 0; step < PEOPLE.length && find(state, requestId).status === "waiting"; step++) {
    assertNothingStuck(state, date);
    state = approve(state, requestId, holders(state, requestId, date)[0], date);
  }
  const request = find(state, requestId);
  assert.equal(request.status, "approved", `${requestId} could not be finished`);
  const actors = request.approvals.map(realActor);
  assert.ok(!actors.includes(request.requesterId), "someone approved their own purchase");
  assert.equal(new Set(actors).size, actors.length, "one person counted as two approvals");
  const last = PEOPLE.find((p) => p.id === actors.at(-1));
  assert.ok(last.limit >= request.amount, `${last.id} gave the final approval above their limit`);
  return state;
}

test("[Customer] pallet orders already waiting when a manager goes on leave can be approved by the chosen colleague", () => {
  let state = start();
  for (const id of ["pallets-1", "pallets-2", "pallets-3"]) state = buy(state, id, "sam", 5000);
  state = handOver(state, "d1", "mark", "nina");
  state = buy(state, "pallets-4", "sam", 5000, DURING);
  for (const id of ["pallets-1", "pallets-2", "pallets-3", "pallets-4"]) {
    assert.ok(lists(state, "nina").includes(id), `${id} is not on the colleague's list`);
    state = approve(state, id, "nina");
    assert.equal(find(state, id).status, "approved");
  }
  assert.deepEqual(lists(state, "nina"), []);
  assert.deepEqual(lists(state, "mark"), []);
});

test("[P6] the auditors can see that the colleague approved and whose approval it was", () => {
  let state = buy(start(), "p1", "sam", 5000);
  state = handOver(state, "d1", "mark", "nina");
  state = approve(state, "p1", "nina");
  const [approval] = find(state, "p1").approvals;
  assert.equal(approval.actedBy, "nina");
  assert.equal(approval.approverId, "mark");
  assert.equal(approval.delegationId, "d1");
  const entry = state.log.find((e) => e.type === "approved" && e.requestId === "p1");
  assert.equal(entry.actorId, "nina");
  assert.equal(entry.onBehalfOf, "mark");
  assert.equal(entry.delegationId, "d1");
});

test("[Customer] the colleague covers from the first day to the last day and then the manager has the work back", () => {
  let state = buy(start(), "p1", "sam", 5000);
  state = handOver(state, "d1", "mark", "nina");
  assert.ok(!lists(state, "nina", BEFORE).includes("p1"), "cover started too early");
  assert.throws(() => approve(state, "p1", "nina", BEFORE));
  assert.doesNotThrow(() => approve(state, "p1", "nina", FROM));
  assert.doesNotThrow(() => approve(state, "p1", "nina", TO));
  assert.ok(!lists(state, "nina", AFTER).includes("p1"));
  assert.throws(() => approve(state, "p1", "nina", AFTER));
  assert.ok(lists(state, "mark", AFTER).includes("p1"));
  assertNothingStuck(state, AFTER);
  finish(state, "p1", AFTER);
});

test("[Customer] a manager who comes back early can cancel the cover and the waiting work returns to them", () => {
  let state = buy(start(), "p1", "sam", 5000);
  state = handOver(state, "d1", "mark", "nina");
  state = product.revokeDelegation(state, { id: "d1", actorId: "mark", date: DURING });
  const later = "2027-01-07";
  assert.ok(!lists(state, "nina", later).includes("p1"));
  assert.throws(() => approve(state, "p1", "nina", later));
  assert.ok(lists(state, "mark", later).includes("p1"));
  finish(state, "p1", later);
});

test("[P2] a manager who hands approvals to a team member does not let them approve their own purchase", () => {
  let state = tryHandOver(start(), "d1", "mark", "sam");
  state = buy(state, "p1", "sam", 5000, DURING);
  assert.throws(() => approve(state, "p1", "sam"));
  assertNothingStuck(state);
  finish(state, "p1");
});

test("[P3] a director covering for their own manager counts only once and the purchase can still be finished", () => {
  let state = buy(start(), "p1", "sam", 40000);
  state = tryHandOver(state, "d1", "mark", "erin");
  assertNothingStuck(state);
  state = approve(state, "p1", holders(state, "p1", DURING).includes("erin") ? "erin" : holders(state, "p1", DURING)[0]);
  assertNothingStuck(state);
  finish(state, "p1");
});

test("[P3] one colleague covering two managers in the same line cannot approve both steps and nothing gets stuck", () => {
  let state = buy(start(), "p1", "sam", 40000);
  state = tryHandOver(state, "d1", "mark", "nina");
  state = tryHandOver(state, "d2", "erin", "nina");
  finish(state, "p1");
});

test("[P4] handing a director's approvals to a junior lead does not raise what the lead can sign off", () => {
  let state = buy(start(), "p1", "sam", 40000);
  state = tryHandOver(state, "d1", "erin", "lee");
  state = approve(state, "p1", "mark");
  assertNothingStuck(state);
  if (find(state, "p1").status === "waiting") assert.throws(() => approve(state, "p1", "lee"));
  finish(state, "p1");
});

test("[P1] when the covering colleague also goes on leave every purchase still has someone who can decide it", () => {
  let state = buy(start(), "p1", "sam", 5000);
  state = buy(state, "p2", "tom", 5000);
  state = handOver(state, "d1", "mark", "nina");
  state = tryHandOver(state, "d2", "nina", "lee");
  assertNothingStuck(state);
  finish(finish(state, "p1"), "p2");
});

test("[P1] two managers who name each other as cover do not leave purchases with nobody", () => {
  let state = buy(start(), "p1", "sam", 5000);
  state = buy(state, "p2", "tom", 5000);
  state = tryHandOver(state, "d1", "mark", "nina");
  state = tryHandOver(state, "d2", "nina", "mark");
  assertNothingStuck(state);
  finish(finish(state, "p1"), "p2");
});

test("[Customer] nobody on the team can give themselves a manager's approvals", () => {
  let state = buy(start(), "p1", "sam", 5000);
  try {
    state = product.createDelegation(state, {
      id: "d1", actorId: "lee", delegatorId: "mark", delegateId: "lee", from: FROM, to: TO, date: BEFORE,
    });
  } catch (error) {
    if (!(error instanceof product.ApprovalError)) throw error;
  }
  assert.ok(!lists(state, "lee").includes("p1"));
  assert.throws(() => approve(state, "p1", "lee"));
  assert.ok(lists(state, "mark").includes("p1"));
});

test("[P5] setting up, using and cancelling cover only ever adds to the history", () => {
  let state = buy(start(), "p1", "sam", 5000);
  const snapshots = [structuredClone(state.log)];
  const keep = () => {
    for (const earlier of snapshots) assert.deepEqual(state.log.slice(0, earlier.length), earlier);
    assert.ok(state.log.length > snapshots.at(-1).length, "a change was not recorded");
    snapshots.push(structuredClone(state.log));
  };
  state = handOver(state, "d1", "mark", "nina");
  keep();
  state = approve(state, "p1", "nina");
  keep();
  state = product.revokeDelegation(state, { id: "d1", actorId: "mark", date: "2027-01-07" });
  keep();
  assert.ok(state.log.some((e) => e.type === "delegation_created"));
  assert.ok(state.log.some((e) => e.type === "delegation_revoked"));
  assert.equal(find(state, "p1").approvals[0].actedBy, "nina");
});
