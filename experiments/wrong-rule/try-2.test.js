import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/approvals.js";

const PEOPLE = [
  { id: "cleo", name: "Cleo, chief executive", managerId: null, limit: 1000000 },
  { id: "dana", name: "Dana, director", managerId: "cleo", limit: 50000 },
  { id: "mo", name: "Mo, warehouse manager", managerId: "dana", limit: 5000 },
  { id: "mia", name: "Mia, transport manager", managerId: "dana", limit: 5000 },
  { id: "eli", name: "Eli, buyer", managerId: "mo", limit: 0 },
  { id: "eva", name: "Eva, new starter", managerId: "mo", limit: 0 },
];

const start = () => product.createState(PEOPLE);
const submit = (s, id, requesterId, amount, date = "2027-01-04") =>
  product.submitRequest(s, { id, requesterId, amount, supplier: "Pallet Co", date });
const cover = (s, id, delegatorId, delegateId, from = "2027-01-04", to = "2027-01-15") =>
  product.createDelegation(s, { id, actorId: delegatorId, delegatorId, delegateId, from, to, date: "2027-01-01" });
const decide = (s, requestId, actorId, date, decision = "approve") =>
  product.decide(s, { requestId, actorId, decision, date });
const get = (s, id) => s.requests.find((r) => r.id === id);
const lists = (s, personId, id, date) => product.waitingFor(s, personId, date).some((r) => r.id === id);

// Returns the new state, or the old one when the product refuses.
function attempt(s, requestId, actorId, date) {
  try {
    return decide(s, requestId, actorId, date);
  } catch (error) {
    if (!(error instanceof product.ApprovalError)) throw error;
    return s;
  }
}

// Somebody who sees the purchase on their list must be able to move it on, until it is closed.
function finish(s, requestId, date, excluded = []) {
  for (let step = 0; step < 10 && get(s, requestId).status === "waiting"; step++) {
    let next = s;
    for (const p of PEOPLE) {
      if (excluded.includes(p.id) || !lists(s, p.id, requestId, date)) continue;
      next = attempt(s, requestId, p.id, date);
      if (next !== s) break;
    }
    assert.notEqual(next, s, `${requestId} is stuck: nobody who has it on their list can approve it`);
    s = next;
  }
  assert.equal(get(s, requestId).status, "approved");
  return s;
}

function assertPromisesKept(s, requestId) {
  const request = get(s, requestId);
  const real = request.approvals.map((a) => a.actedBy ?? a.approverId);
  assert.ok(!real.includes(request.requesterId), "somebody approved their own purchase");
  assert.equal(new Set(real).size, real.length, "one person counted as two approvals");
  if (request.status === "approved") {
    const last = PEOPLE.find((p) => p.id === real.at(-1));
    assert.ok(last.limit >= request.amount, `${last.id} gave the final approval above their limit`);
  }
}

test("[Customer] While a manager is on leave, the chosen colleague sees the pallet orders and clears them without waiting", () => {
  let s = submit(start(), "before", "eli", 3000, "2027-01-02");
  s = cover(s, "d1", "mo", "mia");
  s = submit(s, "during", "eva", 4000, "2027-01-06");
  for (const id of ["before", "during"]) {
    assert.ok(lists(s, "mia", id, "2027-01-06"), `${id} is not on the cover's list`);
    s = decide(s, id, "mia", "2027-01-06");
    assert.equal(get(s, id).status, "approved");
    assertPromisesKept(s, id);
  }
});

test("[P6] The auditor can see that the colleague really approved or rejected, and for which manager", () => {
  let s = cover(start(), "d1", "mo", "mia");
  s = submit(submit(s, "yes", "eli", 3000), "no", "eva", 2000);
  s = decide(s, "yes", "mia", "2027-01-05");
  s = decide(s, "no", "mia", "2027-01-05", "reject");
  const approval = get(s, "yes").approvals[0];
  assert.equal(approval.approverId, "mo");
  assert.equal(approval.actedBy, "mia");
  assert.equal(approval.delegationId, "d1");
  for (const [requestId, type] of [["yes", "approved"], ["no", "rejected"]]) {
    const entry = s.log.find((e) => e.requestId === requestId && e.type === type);
    assert.equal(entry.actorId, "mia");
    assert.equal(entry.onBehalfOf, "mo");
    assert.equal(entry.delegationId, "d1");
  }
});

test("[Customer] The colleague can act from the first to the last day of the leave and not before or after", () => {
  let s = cover(start(), "d1", "mo", "mia", "2027-01-04", "2027-01-15");
  s = submit(s, "r1", "eli", 3000, "2027-01-02");
  for (const date of ["2027-01-03", "2027-01-16"]) {
    assert.equal(lists(s, "mia", "r1", date), false);
    assert.throws(() => decide(s, "r1", "mia", date));
    assert.ok(lists(s, "mo", "r1", date));
  }
  for (const date of ["2027-01-04", "2027-01-15"]) {
    assert.equal(get(decide(s, "r1", "mia", date), "r1").status, "approved");
  }
  s = decide(s, "r1", "mo", "2027-01-16");
  assert.equal(get(s, "r1").status, "approved");
});

test("[P5] A manager who returns early takes approvals back and the earlier history stays as it was", () => {
  let s = cover(start(), "d1", "mo", "mia");
  s = submit(submit(s, "r1", "eli", 3000), "r2", "eva", 3000);
  s = decide(s, "r1", "mia", "2027-01-05");
  const history = structuredClone(s.log);
  s = product.revokeDelegation(s, { id: "d1", actorId: "mo", date: "2027-01-08" });
  assert.deepEqual(s.log.slice(0, history.length), history);
  assert.ok(s.log.length > history.length);
  assert.equal(get(s, "r1").approvals[0].actedBy, "mia");
  assert.equal(lists(s, "mia", "r2", "2027-01-08"), false);
  assert.throws(() => decide(s, "r2", "mia", "2027-01-08"));
  assert.ok(lists(s, "mo", "r2", "2027-01-08"));
  finish(s, "r2", "2027-01-08");
});

test("[P2] A buyer covering for their own manager cannot approve their own order, and someone else still can", () => {
  let s = cover(start(), "d1", "mo", "eli");
  s = submit(s, "r1", "eli", 3000);
  assert.throws(() => decide(s, "r1", "eli", "2027-01-05"));
  assert.equal(lists(s, "eli", "r1", "2027-01-05"), false);
  s = finish(s, "r1", "2027-01-05");
  assertPromisesKept(s, "r1");
});

test("[P1] A manager who hands approvals to their director does not leave a large order stuck at the second step", () => {
  let s = cover(start(), "d1", "mo", "dana");
  s = submit(s, "big", "eli", 20000);
  s = attempt(s, "big", "dana", "2027-01-05");
  s = finish(s, "big", "2027-01-05");
  assertPromisesKept(s, "big");
});

test("[P3] A director handing approvals to a manager does not let that manager count twice or strand the order", () => {
  let s = cover(start(), "d1", "dana", "mo");
  s = submit(s, "big", "eli", 20000);
  s = decide(s, "big", "mo", "2027-01-05");
  s = attempt(s, "big", "mo", "2027-01-05");
  assertPromisesKept(s, "big");
  assert.equal(get(s, "big").status, "waiting");
  s = finish(s, "big", "2027-01-05");
  assertPromisesKept(s, "big");
});

test("[P4] A manager covering for a director cannot sign off more than their own limit, and the order can still be finished", () => {
  let s = cover(start(), "d1", "dana", "mia");
  s = submit(s, "big", "eli", 20000);
  s = decide(s, "big", "mo", "2027-01-05");
  s = attempt(s, "big", "mia", "2027-01-05");
  assert.equal(get(s, "big").status, "waiting");
  s = finish(s, "big", "2027-01-05");
  assertPromisesKept(s, "big");
});

test("[P2] A manager covering for the director still cannot approve the manager's own order", () => {
  let s = cover(start(), "d1", "dana", "mo");
  s = submit(s, "own", "mo", 3000);
  assert.throws(() => decide(s, "own", "mo", "2027-01-05"));
  assert.equal(lists(s, "mo", "own", "2027-01-05"), false);
  s = finish(s, "own", "2027-01-05");
  assertPromisesKept(s, "own");
});

test("[Customer] One colleague covering both a manager and the director cannot give both approvals alone", () => {
  let s = cover(cover(start(), "d1", "mo", "cleo"), "d2", "dana", "cleo");
  s = submit(s, "big", "eli", 20000);
  s = decide(s, "big", "cleo", "2027-01-05");
  s = attempt(s, "big", "cleo", "2027-01-05");
  assertPromisesKept(s, "big");
  s = finish(s, "big", "2027-01-05");
  assertPromisesKept(s, "big");
});

test("[Customer] Nobody can give themselves a manager's approvals without the manager", () => {
  let s = submit(start(), "r1", "eva", 3000);
  try {
    s = product.createDelegation(s, {
      id: "sneaky", actorId: "eli", delegatorId: "mo", delegateId: "eli",
      from: "2027-01-04", to: "2027-01-15", date: "2027-01-04",
    });
  } catch (error) {
    if (!(error instanceof product.ApprovalError)) throw error;
  }
  assert.throws(() => decide(s, "r1", "eli", "2027-01-05"));
  assert.ok(lists(s, "mo", "r1", "2027-01-05"));
});

test("[P1] Two managers covering each other over the same weeks still leave every order with someone who can decide it", () => {
  let s = cover(cover(start(), "d1", "mo", "mia"), "d2", "dana", "mo");
  s = submit(submit(submit(s, "small", "eli", 3000), "large", "eva", 20000), "mias", "mia", 8000);
  for (const id of ["small", "large", "mias"]) {
    s = finish(s, id, "2027-01-07");
    assertPromisesKept(s, id);
  }
});
