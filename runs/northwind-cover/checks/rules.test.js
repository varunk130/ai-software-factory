import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/approvals.js";

const BEFORE = "2027-03-09";
const FIRST = "2027-03-10";
const MID = "2027-03-12";
const LAST = "2027-03-15";
const AFTER = "2027-03-16";

// ceo > dana > ana > eve. ben, cal and gil also report to dana.
function world(limits = {}) {
  const rows = [
    ["ceo", null, 100000],
    ["dana", "ceo", 50000],
    ["ana", "dana", 10000],
    ["ben", "dana", 10000],
    ["cal", "dana", 0],
    ["gil", "dana", 10000],
    ["eve", "ana", 0],
  ];
  return product.createState(
    rows.map(([id, managerId, limit]) => ({ id, name: id, title: "Staff", managerId, limit: limits[id] ?? limit })),
  );
}

function request(id, chain = ["ana"], amount = 5000, requesterId = "eve") {
  return { id, requesterId, amount, supplier: "Acme", item: "Pallets", date: BEFORE, chain, approvals: [], status: "waiting" };
}

function withRequests(state, ...requests) {
  return { ...state, requests: [...state.requests, ...requests] };
}

function cover(state, over = {}) {
  const managerId = over.managerId ?? "ana";
  return product.setCover(state, {
    id: `c-${managerId}`, managerId, coverId: "ben", from: FIRST, to: LAST, actorId: managerId, date: BEFORE, ...over,
  });
}

function who(state, date, id = "r1") {
  return product.approversFor(state, state.requests.find((r) => r.id === id), date);
}

function approve(state, actorId, date = MID, requestId = "r1") {
  return product.decide(state, { requestId, actorId, decision: "approve", date });
}

test("[R1] a cover starting today and lasting one day is recorded", () => {
  const state = cover(world(), { from: FIRST, to: FIRST, date: FIRST });
  assert.deepEqual(state.covers, [{ id: "c-ana", managerId: "ana", coverId: "ben", from: FIRST, to: FIRST, endedOn: null }]);
});

test("[R1] a first day before today or a last day before the first is refused", () => {
  assert.throws(() => cover(world(), { date: MID, from: "2027-03-11" }), { code: "bad_dates" });
  assert.throws(() => cover(world(), { from: MID, to: "2027-03-11" }), { code: "bad_dates" });
});

test("[R1] a manager cannot cover themselves and both people must exist", () => {
  assert.throws(() => cover(world(), { coverId: "ana" }), { code: "self_cover" });
  assert.throws(() => cover(world(), { coverId: "nobody" }), { code: "unknown_person" });
});

test("[R2] the manager's direct manager can set and end the cover", () => {
  let state = cover(world(), { actorId: "dana" });
  state = product.endCover(state, { id: "c-ana", actorId: "dana", date: MID });
  assert.equal(state.covers[0].endedOn, MID);
});

test("[R2] the cover, a report and a manager two levels up cannot set a cover", () => {
  for (const actorId of ["ben", "eve", "ceo"]) {
    assert.throws(() => cover(world(), { actorId }), { code: "not_allowed" });
  }
});

test("[R2] the cover and a manager two levels up cannot end a cover", () => {
  const state = cover(world());
  for (const actorId of ["ben", "ceo"]) {
    assert.throws(() => product.endCover(state, { id: "c-ana", actorId, date: MID }), { code: "not_allowed" });
  }
  assert.throws(() => product.endCover(state, { id: "none", actorId: "ana", date: MID }), { code: "unknown_cover" });
});

test("[R3] a second cover sharing the first or last day is refused", () => {
  const state = cover(world());
  assert.throws(() => cover(state, { id: "c2", from: LAST, to: AFTER }), { code: "overlap" });
  assert.throws(() => cover(state, { id: "c2", from: BEFORE, to: FIRST }), { code: "overlap" });
});

test("[R3] covers on neighbouring days are both allowed and a reused id is refused", () => {
  let state = cover(world());
  state = cover(state, { id: "c2", from: AFTER, to: AFTER });
  state = cover(state, { id: "c3", from: BEFORE, to: BEFORE });
  assert.equal(state.covers.length, 3);
  assert.throws(() => cover(state, { id: "c2", from: "2027-04-01", to: "2027-04-02" }), { code: "duplicate" });
});

test("[R3] a new cover can start on the day an earlier one was ended", () => {
  let state = product.endCover(cover(world()), { id: "c-ana", actorId: "ana", date: MID });
  state = cover(state, { id: "c2", coverId: "gil", from: MID, date: MID });
  assert.equal(product.activeCover(state, "ana", MID).id, "c2");
});

test("[R4] an ended cover stops on the ending day itself", () => {
  let state = withRequests(cover(world()), request("r1"));
  state = product.endCover(state, { id: "c-ana", actorId: "ana", date: MID });
  assert.equal(product.activeCover(state, "ana", "2027-03-11").id, "c-ana");
  assert.equal(product.activeCover(state, "ana", MID), null);
  assert.deepEqual(who(state, MID), ["ana"]);
  assert.throws(() => approve(state, "ben", MID), { code: "not_your_turn" });
});

test("[R4] approvals made under a cover stand after it is ended", () => {
  let state = withRequests(cover(world()), request("r1"));
  state = approve(state, "ben", FIRST);
  state = product.endCover(state, { id: "c-ana", actorId: "ana", date: MID });
  assert.equal(state.requests[0].status, "approved");
  assert.deepEqual(state.requests[0].approvals, [{ approverId: "ben", date: FIRST, onBehalfOf: "ana" }]);
});

test("[R4] a cover can be ended on its last day but not after it or twice", () => {
  const state = cover(world());
  assert.throws(() => product.endCover(state, { id: "c-ana", actorId: "ana", date: AFTER }), { code: "cover_over" });
  const ended = product.endCover(state, { id: "c-ana", actorId: "ana", date: LAST });
  assert.throws(() => product.endCover(ended, { id: "c-ana", actorId: "ana", date: LAST }), { code: "cover_over" });
});

test("[R5] the cover applies from the first day through the last and not outside them", () => {
  const state = withRequests(cover(world()), request("r1"));
  assert.deepEqual(who(state, BEFORE), ["ana"]);
  assert.deepEqual(who(state, FIRST), ["ana", "ben"]);
  assert.deepEqual(who(state, LAST), ["ana", "ben"]);
  assert.deepEqual(who(state, AFTER), ["ana"]);
  assert.equal(product.activeCover(state, "ana", BEFORE), null);
  assert.equal(product.activeCover(state, "ana", AFTER), null);
});

test("[R5] the stand-in sees purchases already waiting and new ones in submission order", () => {
  let state = withRequests(world(), request("r1"));
  state = cover(state);
  state = withRequests(state, request("r2"));
  assert.deepEqual(product.waitingFor(state, "ben", MID).map((r) => r.id), ["r1", "r2"]);
  assert.deepEqual(product.waitingFor(state, "ben", BEFORE), []);
  assert.throws(() => product.waitingFor(state, "nobody", MID), { code: "unknown_person" });
});

test("[R6] an away approver can still decide their own step under their own name", () => {
  let state = withRequests(cover(world()), request("r1"));
  assert.equal(product.currentApprover(state.requests[0]), "ana");
  state = approve(state, "ana");
  assert.deepEqual(state.requests[0].approvals, [{ approverId: "ana", date: MID }]);
  assert.equal("onBehalfOf" in state.log.at(-1), false);
});

test("[R7] the requester cannot stand in for their own purchase", () => {
  let state = cover(world({ eve: 10000 }), { coverId: "eve" });
  state = withRequests(state, request("r1"));
  assert.deepEqual(who(state, MID), ["ana", "dana"]);
  assert.throws(() => approve(state, "eve"), { code: "not_your_turn" });
});

test("[R7] someone who already approved as a stand-in cannot stand in for a later step", () => {
  let state = cover(world(), { id: "c-a", to: FIRST });
  state = cover(state, { managerId: "dana", from: MID, actorId: "dana" });
  state = withRequests(state, request("r1", ["ana", "dana"], 20000));
  state = approve(state, "ben", FIRST);
  assert.deepEqual(who(state, MID), ["dana", "ceo"]);
});

test("[R7] the approver of a later step cannot stand in for an earlier one", () => {
  let state = cover(world(), { coverId: "dana" });
  state = withRequests(state, request("r1", ["ana", "dana"], 20000));
  assert.deepEqual(who(state, MID), ["ana", "ceo"]);
});

test("[R8] on the last step a limit exactly equal to the amount is enough", () => {
  const state = withRequests(cover(world({ ben: 5000 })), request("r1"));
  assert.deepEqual(who(state, MID), ["ana", "ben"]);
});

test("[R8] on the last step a limit one below the amount is not enough", () => {
  const state = withRequests(cover(world({ ben: 4999 })), request("r1"));
  assert.deepEqual(who(state, MID), ["ana", "dana"]);
});

test("[R8] on an earlier step a stand-in with any limit is enough", () => {
  let state = cover(world(), { coverId: "cal" });
  state = withRequests(state, request("r1", ["ana", "dana"], 20000));
  assert.deepEqual(who(state, MID), ["ana", "cal"]);
});

test("[R9] an eligible named cover comes before the manager line", () => {
  const state = withRequests(cover(world()), request("r1"));
  assert.deepEqual(who(state, MID), ["ana", "ben"]);
  assert.throws(() => approve(state, "dana"), { code: "not_your_turn" });
});

test("[R10] the search goes further up when the next manager's limit is too small", () => {
  let state = cover(world({ dana: 4000 }), { coverId: "cal" });
  state = withRequests(state, request("r1"));
  assert.deepEqual(who(state, MID), ["ana", "ceo"]);
});

test("[R10] the search skips a manager who is also away and does not use their cover", () => {
  let state = cover(world(), { coverId: "cal" });
  state = cover(state, { managerId: "dana", coverId: "gil" });
  state = withRequests(state, request("r1"));
  assert.deepEqual(who(state, MID), ["ana", "ceo"]);
});

test("[R11] with no eligible stand-in the purchase waits with its approver only", () => {
  let state = cover(world(), { coverId: "cal" });
  state = cover(state, { managerId: "dana" });
  state = cover(state, { managerId: "ceo", coverId: "gil" });
  state = withRequests(state, request("r1"));
  assert.deepEqual(who(state, MID), ["ana"]);
  assert.equal(state.requests[0].status, "waiting");
});

test("[R12] an away cover cannot stand in and their cover receives nothing through them", () => {
  let state = cover(world());
  state = cover(state, { managerId: "ben", coverId: "gil", from: MID, to: MID });
  state = withRequests(state, request("r1"));
  assert.deepEqual(who(state, MID), ["ana", "dana"]);
  assert.deepEqual(who(state, "2027-03-13"), ["ana", "ben"]);
  assert.throws(() => approve(state, "gil"), { code: "not_your_turn" });
});

test("[R13] a stand-in approval fills the step and records who decided and for whom", () => {
  let state = withRequests(cover(world()), request("r1", ["ana", "dana"], 20000));
  state = approve(state, "ben");
  assert.deepEqual(state.requests[0].approvals, [{ approverId: "ben", date: MID, onBehalfOf: "ana" }]);
  assert.deepEqual(state.log.at(-1), { date: MID, type: "approved", requestId: "r1", actorId: "ben", onBehalfOf: "ana" });
  assert.equal(state.requests[0].status, "waiting");
  assert.equal(product.currentApprover(state.requests[0]), "dana");
});

test("[R13] a stand-in rejection records both people and closes the purchase", () => {
  let state = withRequests(cover(world()), request("r1"));
  state = product.decide(state, { requestId: "r1", actorId: "ben", decision: "reject", date: MID });
  assert.equal(state.requests[0].status, "rejected");
  assert.deepEqual(state.log.at(-1), { date: MID, type: "rejected", requestId: "r1", actorId: "ben", onBehalfOf: "ana" });
  assert.deepEqual(who(state, MID), []);
  assert.throws(() => approve(state, "ana"), { code: "closed" });
});

test("[R14] setting and ending a cover each log who did it", () => {
  let state = cover(world(), { actorId: "dana" });
  state = product.endCover(state, { id: "c-ana", actorId: "ana", date: MID });
  const base = { managerId: "ana", coverId: "ben", from: FIRST, to: LAST };
  assert.deepEqual(state.log, [
    { date: BEFORE, type: "cover_set", actorId: "dana", ...base },
    { date: MID, type: "cover_ended", actorId: "ana", ...base },
  ]);
});

test("[R14] covers and passing time never decide a purchase", () => {
  let state = withRequests(world(), request("r1"));
  state = cover(state);
  state = product.endCover(state, { id: "c-ana", actorId: "ana", date: MID });
  assert.deepEqual(who(state, "2028-03-12"), ["ana"]);
  assert.equal(state.requests[0].status, "waiting");
  assert.deepEqual(state.requests[0].approvals, []);
  assert.deepEqual(state.log.map((e) => e.type), ["cover_set", "cover_ended"]);
});
