import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/approvals.js";

// Ann and Ben are managers under Dana. Cara is a junior supervisor. Sam and Tom work for Ann.
const PEOPLE = [
  { id: "eve", name: "Eve", managerId: null, limit: 1000000 },
  { id: "dana", name: "Dana", managerId: "eve", limit: 50000 },
  { id: "ann", name: "Ann", managerId: "dana", limit: 5000 },
  { id: "ben", name: "Ben", managerId: "dana", limit: 5000 },
  { id: "cara", name: "Cara", managerId: "dana", limit: 1000 },
  { id: "sam", name: "Sam", managerId: "ann", limit: 0 },
  { id: "tom", name: "Tom", managerId: "ann", limit: 0 },
];
const FROM = "2026-12-28";
const TO = "2027-01-08";
const DURING = "2026-12-30";
const AFTER = "2027-01-11";

const start = () => product.createState(PEOPLE);
const buy = (state, id, requesterId, amount, date = FROM) =>
  product.submitRequest(state, { id, requesterId, amount, supplier: "Pallet Co", date });
const hand = (state, id, delegatorId, delegateId, from = FROM, to = TO) =>
  product.createDelegation(state, { id, actorId: delegatorId, delegatorId, delegateId, from, to, date: FROM });
const decide = (state, requestId, actorId, date = DURING, decision = "approve") =>
  product.decide(state, { requestId, actorId, decision, date });
const get = (state, id) => state.requests.find((r) => r.id === id);
const listed = (state, personId, id, date = DURING) =>
  product.waitingFor(state, personId, date).some((r) => r.id === id);

// The product may refuse an unsuitable handover when it is made; the manager then knows straight away.
function tryHand(state, ...args) {
  try {
    return { state: hand(state, ...args), accepted: true };
  } catch (error) {
    assert.ok(error instanceof product.ApprovalError, error.message);
    return { state, accepted: false };
  }
}

// Completes a purchase using only people who are at work, and checks the promises on the way.
function finishWithout(state, id, away, date = DURING) {
  for (let step = 0; step < 10 && get(state, id).status === "waiting"; step++) {
    let next = null;
    for (const p of PEOPLE) {
      if (!listed(state, p.id, id, date)) continue;
      assert.doesNotThrow(() => decide(state, id, p.id, date, "reject"), `${p.id} has ${id} listed but cannot decide it`);
      if (next || away.includes(p.id)) continue;
      try {
        next = decide(state, id, p.id, date);
      } catch (error) {
        assert.ok(error instanceof product.ApprovalError, error.message);
      }
    }
    assert.ok(next, `${id} is stuck: nobody at work can move it forward`);
    state = next;
  }
  const request = get(state, id);
  assert.equal(request.status, "approved");
  const real = request.approvals.map((a) => a.actedBy ?? a.approverId);
  assert.ok(!real.includes(request.requesterId), "requester approved their own purchase");
  assert.equal(new Set(real).size, real.length, "one person counted twice");
  const last = PEOPLE.find((p) => p.id === real.at(-1));
  assert.ok(last.limit >= request.amount, "final approval is above that person's limit");
  return state;
}

test("[Customer] Pallet orders already waiting when Ann goes on leave are approved by Ben, and the auditors can see that", () => {
  let state = start();
  for (const id of ["p1", "p2", "p3"]) state = buy(state, id, "sam", 3000, "2026-12-21");
  const before = state.log;
  state = hand(state, "d1", "ann", "ben");
  for (const id of ["p1", "p2", "p3"]) {
    assert.ok(listed(state, "ben", id));
    state = decide(state, id, "ben");
    assert.equal(get(state, id).status, "approved");
    const [approval] = get(state, id).approvals;
    assert.equal(approval.approverId, "ann");
    assert.equal(approval.actedBy, "ben");
    assert.equal(approval.delegationId, "d1");
    const entry = state.log.find((e) => e.type === "approved" && e.requestId === id);
    assert.equal(entry.actorId, "ben");
    assert.equal(entry.onBehalfOf, "ann");
    assert.equal(entry.delegationId, "d1");
  }
  assert.deepEqual(state.log.slice(0, before.length), before);
});

test("[Customer] The stand-in can act from the first day of the leave to the last day, and not before or after", () => {
  let state = hand(buy(start(), "p1", "sam", 3000, "2026-12-20"), "d1", "ann", "ben");
  assert.throws(() => decide(state, "p1", "ben", "2026-12-27"));
  assert.ok(listed(state, "ann", "p1", "2026-12-27"));
  assert.equal(get(decide(state, "p1", "ben", FROM), "p1").status, "approved");
  assert.equal(get(decide(state, "p1", "ben", TO), "p1").status, "approved");
  assert.throws(() => decide(state, "p1", "ben", AFTER));
  assert.ok(!listed(state, "ben", "p1", AFTER));
  assert.ok(listed(state, "ann", "p1", AFTER));
  assert.equal(get(decide(state, "p1", "ann", AFTER), "p1").status, "approved");
});

test("[Customer] When Ann comes back early and ends the handover, her purchases are hers again and past decisions stay as they were", () => {
  let state = hand(buy(buy(start(), "p1", "sam", 3000), "p2", "sam", 3000), "d1", "ann", "ben");
  state = decide(state, "p1", "ben");
  const history = state.log;
  state = product.revokeDelegation(state, { id: "d1", actorId: "ann", date: "2026-12-31" });
  assert.deepEqual(state.log.slice(0, history.length), history);
  assert.equal(get(state, "p1").approvals[0].actedBy, "ben");
  assert.throws(() => decide(state, "p2", "ben", "2027-01-02"));
  assert.ok(!listed(state, "ben", "p2", "2027-01-02"));
  assert.ok(listed(state, "ann", "p2", "2027-01-02"));
  assert.equal(get(decide(state, "p2", "ann", "2027-01-02"), "p2").status, "approved");
});

test("[Customer] Nobody can give themselves a manager's approvals without that manager's say", () => {
  const state = buy(start(), "p1", "sam", 3000);
  assert.throws(() =>
    product.createDelegation(state, { id: "d1", actorId: "tom", delegatorId: "ann", delegateId: "tom", from: FROM, to: TO, date: FROM }),
  );
});

test("[P1] A purchase asked for by Ann's own stand-in does not sit until Ann is back", () => {
  let state = hand(start(), "d1", "ann", "ben");
  state = buy(state, "p1", "ben", 3000); // goes to Dana
  state = buy(state, "p2", "sam", 3000);
  finishWithout(state, "p1", ["ann"]);
  finishWithout(state, "p2", ["ann"]);
  const own = tryHand(buy(start(), "p3", "sam", 800), "d2", "ann", "sam");
  if (own.accepted) {
    assert.throws(() => decide(own.state, "p3", "sam"));
    finishWithout(own.state, "p3", ["ann"]);
  }
});

test("[P3] When Dana stands in for Ann on a large purchase, it still gets finished without one person counting twice", () => {
  const { state, accepted } = tryHand(buy(start(), "p1", "sam", 20000), "d1", "ann", "dana");
  if (accepted) finishWithout(state, "p1", ["ann"]);
});

test("[P3] When Dana has already approved for Ann and then goes on to her own step, the purchase is not left stuck", () => {
  let state = buy(start(), "p1", "sam", 20000);
  const handover = tryHand(state, "d1", "ann", "dana");
  if (!handover.accepted) return;
  state = handover.state;
  try {
    state = decide(state, "p1", "dana");
  } catch (error) {
    assert.ok(error instanceof product.ApprovalError, error.message);
  }
  finishWithout(state, "p1", ["ann"]);
});

test("[P4] A stand-in with a smaller limit does not push through a big purchase, and the purchase still does not sit", () => {
  const { state, accepted } = tryHand(buy(start(), "p1", "sam", 3000), "d1", "ann", "cara");
  if (!accepted) return;
  assert.throws(() => decide(state, "p1", "cara"));
  finishWithout(state, "p1", ["ann"]);
});

test("[Customer] When the stand-in also goes on leave and hands over, Ann's purchases are still handled", () => {
  let state = hand(buy(start(), "p1", "sam", 3000), "d1", "ann", "ben");
  const second = tryHand(state, "d2", "ben", "dana", "2026-12-29", TO);
  finishWithout(second.state, "p1", second.accepted ? ["ann", "ben"] : ["ann"]);
});

test("[P1] Two managers who name each other for overlapping leave do not leave purchases on nobody's list", () => {
  let state = hand(buy(start(), "p1", "sam", 3000), "d1", "ann", "ben");
  const back = tryHand(state, "d2", "ben", "ann");
  state = back.state;
  assert.ok(PEOPLE.some((p) => listed(state, p.id, "p1")));
  if (!back.accepted) finishWithout(state, "p1", ["ann"]);
  else finishWithout(state, "p1", []);
});

test("[Customer] A stand-in can turn a purchase down and the record shows who really did", () => {
  let state = hand(buy(start(), "p1", "sam", 3000), "d1", "ann", "ben");
  state = decide(state, "p1", "ben", DURING, "reject");
  assert.equal(get(state, "p1").status, "rejected");
  const entry = state.log.find((e) => e.type === "rejected");
  assert.equal(entry.actorId, "ben");
  assert.equal(entry.onBehalfOf, "ann");
  assert.ok(!PEOPLE.some((p) => listed(state, p.id, "p1")));
});
