import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/approvals.js";

// Sam (CEO) > Dana (director) > Maria and Omar (managers).
// Maria > Lee (team lead) > Chris (clerk). Omar > Nina (clerk).
const PEOPLE = [
  { id: "sam", name: "Sam", managerId: null, limit: 1000000 },
  { id: "dana", name: "Dana", managerId: "sam", limit: 50000 },
  { id: "maria", name: "Maria", managerId: "dana", limit: 5000 },
  { id: "omar", name: "Omar", managerId: "dana", limit: 5000 },
  { id: "lee", name: "Lee", managerId: "maria", limit: 1000 },
  { id: "chris", name: "Chris", managerId: "lee", limit: 0 },
  { id: "nina", name: "Nina", managerId: "omar", limit: 0 },
];

const start = () => product.createState(PEOPLE);

const submit = (state, id, requesterId, amount, date = "2027-01-04") =>
  product.submitRequest(state, { id, requesterId, amount, supplier: "Pallet Co", date });

const handOver = (state, id, delegatorId, delegateId, from = "2027-01-04", to = "2027-01-15") =>
  product.createDelegation(state, { id, actorId: delegatorId, delegatorId, delegateId, from, to, date: from });

// A hand-over the product may rightly refuse. The promises must hold either way.
function tryHandOver(state, ...args) {
  try {
    return handOver(state, ...args);
  } catch (error) {
    if (!(error instanceof product.ApprovalError)) throw error;
    return state;
  }
}

const decide = (state, requestId, actorId, date, decision = "approve") =>
  product.decide(state, { requestId, actorId, decision, date });

const get = (state, id) => state.requests.find((r) => r.id === id);

const listedFor = (state, personId, date) => product.waitingFor(state, personId, date).map((r) => r.id);

const holders = (state, id, date) => state.people.map((p) => p.id).filter((p) => listedFor(state, p, date).includes(id));

function assertNotStuck(state, id, date) {
  const who = holders(state, id, date);
  assert.ok(who.length > 0, `${id} is waiting but is on nobody's list on ${date}`);
  for (const actorId of who) {
    assert.doesNotThrow(() => decide(state, id, actorId, date), `${id} is on ${actorId}'s list on ${date} but they cannot approve it`);
  }
}

// Approve until closed, using only what appears on the lists of people who are around.
function finish(state, id, date, away = []) {
  let current = state;
  for (let step = 0; step < 10 && get(current, id).status === "waiting"; step++) {
    const actorId = holders(current, id, date).find((p) => !away.includes(p));
    assert.ok(actorId, `${id} is stuck on ${date}: nobody available has it on their list`);
    current = decide(current, id, actorId, date);
  }
  assert.equal(get(current, id).status, "approved");
  return current;
}

function assertProperlyApproved(state, id) {
  const request = get(state, id);
  const real = request.approvals.map((a) => a.actedBy ?? a.approverId);
  assert.ok(!real.includes(request.requesterId), "somebody approved their own purchase");
  assert.equal(new Set(real).size, real.length, "one person counted as two approvals");
  const last = state.people.find((p) => p.id === real.at(-1));
  assert.ok(last.limit >= request.amount, `${last.id} gave the final approval above their limit`);
}

test("[Customer] While Maria is on leave, Omar clears her pallet orders, including ones raised before she left.", () => {
  let s = submit(start(), "before", "chris", 3000, "2027-01-02");
  s = decide(s, "before", "lee", "2027-01-02");
  s = handOver(s, "d1", "maria", "omar");
  s = submit(s, "during", "chris", 4000, "2027-01-06");
  s = decide(s, "during", "lee", "2027-01-06");
  for (const id of ["before", "during"]) {
    assert.ok(listedFor(s, "omar", "2027-01-06").includes(id));
    s = decide(s, id, "omar", "2027-01-06");
    assert.equal(get(s, id).status, "approved");
    assertProperlyApproved(s, id);
  }
});

test("[P6] The auditors can see that Omar, not Maria, made each approval and rejection, and that it was for her.", () => {
  let s = handOver(start(), "d1", "maria", "omar");
  for (const id of ["yes", "no"]) s = decide(submit(s, id, "lee", 3000), id, id === "yes" ? "omar" : "omar", "2027-01-05", id === "yes" ? "approve" : "reject");
  const approval = get(s, "yes").approvals[0];
  assert.equal(approval.approverId, "maria");
  assert.equal(approval.actedBy, "omar");
  assert.equal(approval.delegationId, "d1");
  assert.equal(get(s, "no").status, "rejected");
  for (const [requestId, type] of [["yes", "approved"], ["no", "rejected"]]) {
    const entry = s.log.find((e) => e.requestId === requestId && e.type === type);
    assert.equal(entry.actorId, "omar");
    assert.equal(entry.onBehalfOf, "maria");
    assert.equal(entry.delegationId, "d1");
  }
});

test("[P2] When Maria hands her approvals to Lee, Lee cannot approve Lee's own purchase, and it still is not stuck.", () => {
  let s = submit(start(), "own", "lee", 3000);
  s = tryHandOver(s, "d1", "maria", "lee");
  assert.throws(() => decide(s, "own", "lee", "2027-01-06"));
  assert.ok(!listedFor(s, "lee", "2027-01-06").includes("own"));
  assertNotStuck(s, "own", "2027-01-06");
  assertProperlyApproved(finish(s, "own", "2027-01-06"), "own");
});

test("[P3] When Maria hands over to her own director, Dana does not count twice and the large order can still be finished.", () => {
  let s = submit(start(), "big", "chris", 20000);
  s = decide(s, "big", "lee", "2027-01-04");
  s = tryHandOver(s, "d1", "maria", "dana");
  assertNotStuck(s, "big", "2027-01-06");
  s = finish(s, "big", "2027-01-06");
  assertProperlyApproved(s, "big");
});

test("[P3] When Lee hands over to Maria, who approves the next step anyway, the order does not get stuck.", () => {
  let s = submit(start(), "both", "chris", 3000);
  s = tryHandOver(s, "d1", "lee", "maria");
  assertNotStuck(s, "both", "2027-01-06");
  s = finish(s, "both", "2027-01-06");
  assertProperlyApproved(s, "both");
});

test("[P4] A manager covering for the director cannot give the final yes above their own limit, and the order can still be finished.", () => {
  let s = submit(start(), "big", "nina", 20000);
  s = decide(s, "big", "omar", "2027-01-04");
  s = tryHandOver(s, "d1", "dana", "maria");
  assert.throws(() => decide(s, "big", "maria", "2027-01-06"));
  assertNotStuck(s, "big", "2027-01-06");
  assertProperlyApproved(finish(s, "big", "2027-01-06"), "big");
});

test("[Customer] An order Omar did not get to before Maria's leave ended is back with Maria, and Omar can no longer approve it.", () => {
  let s = handOver(start(), "d1", "maria", "omar");
  s = submit(s, "late", "lee", 3000, "2027-01-14");
  assert.ok(listedFor(s, "omar", "2027-01-15").includes("late"), "the last day of leave is still covered");
  assert.ok(listedFor(s, "maria", "2027-01-18").includes("late"));
  assert.ok(!listedFor(s, "omar", "2027-01-18").includes("late"));
  assert.throws(() => decide(s, "late", "omar", "2027-01-18"));
  assertProperlyApproved(finish(s, "late", "2027-01-18", ["omar"]), "late");
});

test("[Customer] When Maria comes back early and cancels the hand-over, her orders return to her and past approvals still name Omar.", () => {
  let s = handOver(start(), "d1", "maria", "omar");
  s = submit(submit(s, "done", "lee", 2000), "open", "lee", 3000);
  s = decide(s, "done", "omar", "2027-01-05");
  const earlier = structuredClone(get(s, "done").approvals);
  s = product.revokeDelegation(s, { id: "d1", actorId: "maria", date: "2027-01-07" });
  assert.ok(listedFor(s, "maria", "2027-01-08").includes("open"));
  assert.throws(() => decide(s, "open", "omar", "2027-01-08"));
  assert.deepEqual(get(s, "done").approvals, earlier);
  finish(s, "open", "2027-01-08", ["omar"]);
});

test("[P1] When Omar, who is covering for Maria, goes on leave too, no order disappears from every list.", () => {
  let s = submit(submit(start(), "marias", "lee", 3000), "omars", "nina", 3000);
  s = handOver(s, "d1", "maria", "omar");
  s = tryHandOver(s, "d2", "omar", "dana", "2027-01-06", "2027-01-12");
  for (const id of ["marias", "omars"]) {
    assertNotStuck(s, id, "2027-01-08");
    assertProperlyApproved(finish(s, id, "2027-01-08"), id);
  }
});

test("[P1] When Maria and Omar hand over to each other for overlapping dates, both teams' orders can still be decided.", () => {
  let s = submit(submit(start(), "marias", "lee", 3000), "omars", "nina", 3000);
  s = handOver(s, "d1", "maria", "omar");
  s = tryHandOver(s, "d2", "omar", "maria");
  for (const id of ["marias", "omars"]) {
    assertNotStuck(s, id, "2027-01-06");
    assertProperlyApproved(finish(s, id, "2027-01-06"), id);
  }
});

test("[P1] In a month where several people hand over approvals, every waiting order is always with someone who can approve it.", () => {
  let s = start();
  s = submit(s, "small", "chris", 500);
  s = submit(s, "medium", "chris", 3000);
  s = submit(s, "large", "chris", 20000);
  s = submit(s, "leads", "lee", 3000);
  s = submit(s, "marias", "maria", 20000);
  s = submit(s, "huge", "nina", 200000);
  s = tryHandOver(s, "d1", "lee", "chris", "2027-01-05", "2027-01-08");
  s = tryHandOver(s, "d2", "maria", "lee", "2027-01-11", "2027-01-15");
  s = tryHandOver(s, "d3", "dana", "omar", "2027-01-18", "2027-01-22");
  s = tryHandOver(s, "d4", "sam", "dana", "2027-01-25", "2027-01-29");
  for (const date of ["2027-01-04", "2027-01-06", "2027-01-12", "2027-01-20", "2027-01-27", "2027-02-01"]) {
    for (const { id } of s.requests) {
      assertNotStuck(s, id, date);
      assertProperlyApproved(finish(s, id, date), id);
    }
  }
});

test("[P5] Setting up, using and cancelling a hand-over only ever adds to the history.", () => {
  const histories = [];
  let s = submit(start(), "r1", "lee", 3000);
  histories.push(structuredClone(s.log));
  s = handOver(s, "d1", "maria", "omar");
  assert.equal(s.log.at(-1).type, "delegation_created");
  histories.push(structuredClone(s.log));
  s = decide(s, "r1", "omar", "2027-01-05");
  histories.push(structuredClone(s.log));
  s = product.revokeDelegation(s, { id: "d1", actorId: "maria", date: "2027-01-07" });
  assert.equal(s.log.at(-1).type, "delegation_revoked");
  for (const earlier of histories) {
    assert.deepEqual(s.log.slice(0, earlier.length), earlier);
    assert.ok(s.log.length > earlier.length);
  }
});
