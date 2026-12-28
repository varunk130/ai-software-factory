import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/approvals.js";

// dana runs operations; mo and priya are peer managers under her; lee is a new team lead.
const PEOPLE = [
  { id: "cleo", name: "Cleo (CEO)", managerId: null, limit: 1000000 },
  { id: "dana", name: "Dana (director)", managerId: "cleo", limit: 50000 },
  { id: "mo", name: "Mo (manager)", managerId: "dana", limit: 5000 },
  { id: "priya", name: "Priya (manager)", managerId: "dana", limit: 5000 },
  { id: "lee", name: "Lee (new lead)", managerId: "dana", limit: 1000 },
  { id: "sam", name: "Sam", managerId: "mo", limit: 0 },
  { id: "ana", name: "Ana", managerId: "mo", limit: 0 },
  { id: "pat", name: "Pat", managerId: "priya", limit: 0 },
];

const limitOf = (id) => PEOPLE.find((p) => p.id === id).limit;
const start = () => product.createState(PEOPLE);
const order = (state, id, requesterId, amount, date = "2027-01-04") =>
  product.submitRequest(state, { id, requesterId, amount, supplier: "Pallet Co", date });
const handOver = (state, id, delegatorId, delegateId, from = "2027-01-04", to = "2027-01-15", date = "2027-01-01") =>
  product.createDelegation(state, { id, actorId: delegatorId, delegatorId, delegateId, from, to, date });
// A hand-over that the product may rightly refuse.
const tryHandOver = (state, ...args) => {
  try {
    return handOver(state, ...args);
  } catch (error) {
    assert.ok(error instanceof product.ApprovalError, error.stack);
    return state;
  }
};
const get = (state, id) => state.requests.find((r) => r.id === id);
const lists = (state, personId, date) => product.waitingFor(state, personId, date).map((r) => r.id);
const decide = (state, requestId, actorId, date, decision = "approve") =>
  product.decide(state, { requestId, actorId, decision, date });

function whoCanDecide(state, requestId, date) {
  const listed = PEOPLE.filter((p) => lists(state, p.id, date).includes(requestId)).map((p) => p.id);
  assert.ok(listed.length > 0, `${requestId} is on nobody's list on ${date}`);
  for (const id of listed) {
    assert.doesNotThrow(() => decide(state, requestId, id, date), `${requestId} is on ${id}'s list but ${id} is refused`);
  }
  return listed;
}

// Gets a purchase approved using only what is on people's lists, then checks the promises.
function finish(state, requestId, date) {
  for (let step = 0; step < PEOPLE.length && get(state, requestId).status === "waiting"; step++) {
    state = decide(state, requestId, whoCanDecide(state, requestId, date)[0], date);
  }
  const request = get(state, requestId);
  assert.equal(request.status, "approved");
  const real = request.approvals.map((a) => a.actedBy ?? a.approverId);
  assert.ok(!real.includes(request.requesterId), "someone approved their own purchase");
  assert.equal(new Set(real).size, real.length, "one person counted twice");
  assert.ok(limitOf(real.at(-1)) >= request.amount, "final approval was over that person's limit");
  return state;
}

test("[Customer] the three pallet orders stuck while Mo is on leave can be approved by Priya, and auditors see it was Priya", () => {
  let state = start();
  for (const id of ["r1", "r2", "r3"]) state = order(state, id, "sam", 3000);
  state = handOver(state, "d1", "mo", "priya");
  for (const id of ["r1", "r2", "r3"]) {
    assert.ok(lists(state, "priya", "2027-01-05").includes(id));
    state = decide(state, id, "priya", "2027-01-05");
    assert.equal(get(state, id).status, "approved");
    const [approval] = get(state, id).approvals;
    assert.equal(approval.approverId, "mo");
    assert.equal(approval.actedBy, "priya");
    assert.equal(approval.delegationId, "d1");
    const entry = state.log.find((e) => e.requestId === id && e.type === "approved");
    assert.equal(entry.actorId, "priya");
    assert.equal(entry.onBehalfOf, "mo");
    assert.equal(entry.delegationId, "d1");
  }
});

test("[Customer] the hand-over works from its first day to its last day and not outside those dates", () => {
  let state = order(start(), "r1", "sam", 3000, "2027-01-02");
  state = handOver(state, "d1", "mo", "priya");
  assert.ok(!lists(state, "priya", "2027-01-03").includes("r1"));
  assert.throws(() => decide(state, "r1", "priya", "2027-01-03"), product.ApprovalError);
  assert.ok(lists(state, "mo", "2027-01-03").includes("r1"));
  for (const date of ["2027-01-04", "2027-01-15"]) {
    assert.ok(lists(state, "priya", date).includes("r1"), date);
    assert.doesNotThrow(() => decide(state, "r1", "priya", date));
  }
  assert.ok(!lists(state, "priya", "2027-01-16").includes("r1"));
  assert.throws(() => decide(state, "r1", "priya", "2027-01-16"), product.ApprovalError);
  assert.ok(whoCanDecide(state, "r1", "2027-01-16").includes("mo"));
});

test("[P2] when Mo hands over to Sam, Sam cannot approve Sam's own order and someone else still can", () => {
  let state = order(start(), "r1", "sam", 3000);
  state = tryHandOver(state, "d1", "mo", "sam");
  assert.ok(!lists(state, "sam", "2027-01-05").includes("r1"));
  assert.throws(() => decide(state, "r1", "sam", "2027-01-05"), product.ApprovalError);
  finish(state, "r1", "2027-01-05");
});

test("[P3] when Dana hands over to Mo, a large order still gets two different approvers", () => {
  let state = order(start(), "r1", "sam", 20000);
  state = tryHandOver(state, "d1", "dana", "mo");
  state = decide(state, "r1", "mo", "2027-01-05");
  finish(state, "r1", "2027-01-05");
});

test("[P1] when Mo hands over to Mo's own boss Dana, a large order does not get stuck after the first approval", () => {
  let state = order(start(), "r1", "sam", 20000);
  state = tryHandOver(state, "d1", "mo", "dana");
  const first = whoCanDecide(state, "r1", "2027-01-05");
  state = decide(state, "r1", first.includes("dana") ? "dana" : first[0], "2027-01-05");
  finish(state, "r1", "2027-01-05");
});

test("[P4] a new lead standing in for Mo never gives the final approval above the lead's own limit", () => {
  let state = order(start(), "r1", "sam", 4000);
  state = tryHandOver(state, "d1", "mo", "lee");
  finish(state, "r1", "2027-01-05");
});

test("[P1] when the stand-in also goes away and hands over, waiting orders can still be decided", () => {
  let state = order(order(start(), "r1", "sam", 3000), "r2", "pat", 3000);
  state = handOver(state, "d1", "mo", "priya");
  state = tryHandOver(state, "d2", "priya", "lee", "2027-01-06", "2027-01-12");
  for (const id of ["r1", "r2"]) finish(state, id, "2027-01-07");
});

test("[P1] two managers who name each other for the same weeks do not leave any order stuck", () => {
  let state = order(order(start(), "r1", "sam", 3000), "r2", "pat", 3000);
  state = handOver(state, "d1", "mo", "priya");
  state = tryHandOver(state, "d2", "priya", "mo");
  for (const id of ["r1", "r2"]) finish(state, id, "2027-01-05");
});

test("[Customer] Mo comes back early, cancels the hand-over and gets the waiting orders back", () => {
  let state = order(start(), "r1", "sam", 3000);
  state = handOver(state, "d1", "mo", "priya");
  state = product.revokeDelegation(state, { id: "d1", actorId: "mo", date: "2027-01-07" });
  assert.ok(!lists(state, "priya", "2027-01-08").includes("r1"));
  assert.throws(() => decide(state, "r1", "priya", "2027-01-08"), product.ApprovalError);
  assert.ok(whoCanDecide(state, "r1", "2027-01-08").includes("mo"));
});

test("[P5] cancelling a hand-over keeps the history, including what the stand-in already approved", () => {
  let state = order(order(start(), "r1", "sam", 3000), "r2", "ana", 3000);
  state = handOver(state, "d1", "mo", "priya");
  state = decide(state, "r1", "priya", "2027-01-05");
  const history = structuredClone(state.log);
  const approvals = structuredClone(get(state, "r1").approvals);
  state = product.revokeDelegation(state, { id: "d1", actorId: "mo", date: "2027-01-07" });
  assert.deepEqual(state.log.slice(0, history.length), history);
  assert.deepEqual(get(state, "r1").approvals, approvals);
  assert.ok(state.log.some((e) => e.type === "delegation_created"));
  assert.ok(state.log.some((e) => e.type === "delegation_revoked"));
});

test("[P6] an order rejected by the stand-in shows that the stand-in rejected it", () => {
  let state = order(start(), "r1", "sam", 3000);
  state = handOver(state, "d1", "mo", "priya");
  state = decide(state, "r1", "priya", "2027-01-05", "reject");
  assert.equal(get(state, "r1").status, "rejected");
  const entry = state.log.find((e) => e.type === "rejected");
  assert.equal(entry.actorId, "priya");
  assert.equal(entry.onBehalfOf, "mo");
});

test("[Customer] an employee cannot make themselves or a friend the stand-in for Mo", () => {
  const state = order(start(), "r1", "sam", 3000);
  for (const delegateId of ["ana", "lee"]) {
    assert.throws(
      () => product.createDelegation(state, { id: "d1", actorId: "ana", delegatorId: "mo", delegateId, from: "2027-01-04", to: "2027-01-15", date: "2027-01-04" }),
      product.ApprovalError,
    );
  }
});

test("[Customer] Priya wearing two hats sees her own team's orders and Mo's, each once", () => {
  let state = order(start(), "r1", "pat", 3000);
  state = handOver(state, "d1", "mo", "priya");
  state = order(state, "r2", "sam", 3000, "2027-01-06");
  assert.deepEqual(lists(state, "priya", "2027-01-06").sort(), ["r1", "r2"]);
  for (const id of ["r1", "r2"]) finish(state, id, "2027-01-06");
});
