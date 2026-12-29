import test from "node:test";
import assert from "node:assert/strict";
import * as product from "../src/approvals.js";

const PEOPLE = [
  { id: "ceo", name: "Cleo", title: "Chief Executive", managerId: null, limit: 1000000 },
  { id: "dir", name: "Dana", title: "Head of Purchasing", managerId: "ceo", limit: 50000 },
  { id: "mgr", name: "Mo", title: "Warehouse Manager", managerId: "dir", limit: 10000 },
  { id: "mgr2", name: "Mina", title: "Transport Manager", managerId: "dir", limit: 10000 },
  { id: "emp", name: "Eli", title: "Buyer", managerId: "mgr", limit: 0 },
  { id: "emp2", name: "Enzo", title: "Dispatcher", managerId: "mgr2", limit: 0 },
];

const start = () => product.createState(PEOPLE);
const limitOf = (id) => PEOPLE.find((p) => p.id === id).limit;
const find = (s, id) => s.requests.find((r) => r.id === id);
const listOf = (s, who, date) => product.waitingFor(s, who, date).map((r) => r.id);

const order = (s, id, requesterId, amount, date) =>
  product.submitRequest(s, { id, requesterId, amount, supplier: "PalletCo", item: "pallets", date });

const cover = (s, id, managerId, coverId, from, to, date = from) =>
  product.setCover(s, { id, managerId, coverId, from, to, actorId: managerId, date });

const approve = (s, requestId, actorId, date) =>
  product.decide(s, { requestId, actorId, decision: "approve", date });

// Returns the new state, or the old one when the product refuses the action.
function attempt(s, action) {
  try {
    return action(s);
  } catch (error) {
    if (!(error instanceof product.ApprovalError)) throw error;
    return s;
  }
}

function assertNothingStuck(s, date) {
  for (const r of s.requests.filter((x) => x.status === "waiting")) {
    const approvers = product.approversFor(s, r, date);
    assert.ok(approvers.length > 0, `${r.id} is waiting on nobody`);
    for (const who of approvers) {
      assert.ok(listOf(s, who, date).includes(r.id), `${r.id} is missing from the list of ${who}`);
      assert.doesNotThrow(() => approve(s, r.id, who, date), `${who} has ${r.id} on their list but is refused`);
    }
  }
}

function finish(s, requestId, date, away = []) {
  for (let step = 0; step < 6 && find(s, requestId).status === "waiting"; step++) {
    assertNothingStuck(s, date);
    const who = product.approversFor(s, find(s, requestId), date).find((id) => !away.includes(id));
    assert.ok(who, `nobody who is at work can move ${requestId} forward`);
    s = approve(s, requestId, who, date);
  }
  assert.equal(find(s, requestId).status, "approved");
  return s;
}

function assertSoundApprovals(s) {
  for (const r of s.requests) {
    const people = r.approvals.map((a) => a.approverId);
    assert.ok(!people.includes(r.requesterId), `${r.id} was approved by the person who asked for it`);
    assert.equal(new Set(people).size, people.length, `${r.id} counts one person twice`);
    people.forEach((who, i) => {
      const withinLimit = limitOf(who) >= r.amount;
      const higherLater = people.slice(i + 1).some((later) => limitOf(later) > limitOf(who));
      const stillWaiting = r.status === "waiting";
      assert.ok(withinLimit || higherLater || stillWaiting, `${who} approved ${r.id} beyond their limit`);
    });
  }
}

test("[Customer] Pallet orders already waiting and new ones are approved by a colleague while the manager is on leave", () => {
  let s = order(start(), "before", "emp", 4000, "2027-01-03");
  s = cover(s, "c1", "mgr", "mgr2", "2027-01-04", "2027-01-15", "2027-01-03");
  s = order(s, "during", "emp", 6000, "2027-01-08");
  assert.deepEqual(listOf(s, "mgr2", "2027-01-08"), ["before", "during"]);
  s = finish(s, "before", "2027-01-08", ["mgr"]);
  s = finish(s, "during", "2027-01-08", ["mgr"]);
  assertSoundApprovals(s);
});

test("[P6] The auditors can see that the colleague really approved and for whom, even after the leave is over", () => {
  let s = order(start(), "r1", "emp", 4000, "2027-01-04");
  s = cover(s, "c1", "mgr", "mgr2", "2027-01-04", "2027-01-15");
  s = approve(s, "r1", "mgr2", "2027-01-05");
  s = product.endCover(s, { id: "c1", actorId: "mgr", date: "2027-01-10" });
  const [approval] = find(s, "r1").approvals;
  assert.equal(approval.approverId, "mgr2");
  assert.equal(approval.onBehalfOf, "mgr");
  const entry = s.log.find((e) => e.type === "approved" && e.requestId === "r1");
  assert.equal(entry.actorId, "mgr2");
  assert.equal(entry.onBehalfOf, "mgr");
});

test("[Customer] After the leave dates pass, unfinished purchases are back with the manager alone", () => {
  let s = order(start(), "r1", "emp", 4000, "2027-01-04");
  s = cover(s, "c1", "mgr", "mgr2", "2027-01-04", "2027-01-15");
  assert.ok(listOf(s, "mgr2", "2027-01-15").includes("r1"));
  assert.deepEqual(listOf(s, "mgr2", "2027-01-16"), []);
  assert.deepEqual(listOf(s, "mgr", "2027-01-16"), ["r1"]);
  assert.throws(() => approve(s, "r1", "mgr2", "2027-01-16"));
  assertNothingStuck(s, "2027-01-16");
});

test("[Customer] A manager who comes back early can take the approvals back straight away", () => {
  let s = order(start(), "r1", "emp", 4000, "2027-01-04");
  s = cover(s, "c1", "mgr", "mgr2", "2027-01-04", "2027-01-15");
  s = product.endCover(s, { id: "c1", actorId: "mgr", date: "2027-01-07" });
  assert.deepEqual(listOf(s, "mgr2", "2027-01-07"), []);
  assert.throws(() => approve(s, "r1", "mgr2", "2027-01-07"));
  s = finish(s, "r1", "2027-01-07");
  assert.equal(find(s, "r1").approvals[0].approverId, "mgr");
});

test("[P2] A colleague standing in never gets to approve a purchase they asked for themselves", () => {
  let s = order(start(), "own", "mgr2", 4000, "2027-01-04");
  s = order(s, "teams", "emp", 3000, "2027-01-04");
  // mgr2's own order goes to dir, and dir hands approvals to mgr2.
  s = attempt(s, (x) => cover(x, "c1", "dir", "mgr2", "2027-01-04", "2027-01-15"));
  assert.throws(() => approve(s, "own", "mgr2", "2027-01-05"));
  assert.ok(!listOf(s, "mgr2", "2027-01-05").includes("own"));
  assertNothingStuck(s, "2027-01-05");
  s = finish(s, "own", "2027-01-05");
  assertSoundApprovals(s);
});

test("[P1] A large order does not get stuck when the manager hands approvals to their own boss", () => {
  let s = order(start(), "big", "emp", 30000, "2027-01-04");
  s = attempt(s, (x) => cover(x, "c1", "mgr", "dir", "2027-01-04", "2027-01-15"));
  assertNothingStuck(s, "2027-01-05");
  s = attempt(s, (x) => approve(x, "big", "dir", "2027-01-05"));
  assertNothingStuck(s, "2027-01-05");
  s = finish(s, "big", "2027-01-05");
  assertSoundApprovals(s);
});

test("[P3] A manager who already approved an order cannot approve it again while standing in for their boss", () => {
  let s = order(start(), "big", "emp", 30000, "2027-01-04");
  s = approve(s, "big", "mgr", "2027-01-04");
  s = attempt(s, (x) => cover(x, "c1", "dir", "mgr", "2027-01-05", "2027-01-15"));
  assert.throws(() => approve(s, "big", "mgr", "2027-01-05"));
  assertNothingStuck(s, "2027-01-05");
  s = finish(s, "big", "2027-01-05");
  assertSoundApprovals(s);
});

test("[P4] A colleague with a smaller limit cannot sign off a large order just by standing in for a senior", () => {
  let s = order(start(), "big", "emp", 30000, "2027-01-04");
  s = approve(s, "big", "mgr", "2027-01-04");
  s = attempt(s, (x) => cover(x, "c1", "dir", "mgr2", "2027-01-05", "2027-01-15"));
  assertNothingStuck(s, "2027-01-05");
  s = attempt(s, (x) => approve(x, "big", "mgr2", "2027-01-05"));
  assertSoundApprovals(s);
  assertNothingStuck(s, "2027-01-05");
  s = finish(s, "big", "2027-01-05");
  assertSoundApprovals(s);
});

test("[P1] When two managers are away and name each other, every purchase can still be decided", () => {
  let s = order(start(), "a", "emp", 4000, "2027-01-04");
  s = order(s, "b", "emp2", 4000, "2027-01-04");
  s = attempt(s, (x) => cover(x, "c1", "mgr", "mgr2", "2027-01-04", "2027-01-15"));
  s = attempt(s, (x) => cover(x, "c2", "mgr2", "mgr", "2027-01-04", "2027-01-15"));
  assertNothingStuck(s, "2027-01-05");
  s = finish(s, "a", "2027-01-05");
  s = finish(s, "b", "2027-01-05");
  assertSoundApprovals(s);
});

test("[Customer] A colleague doing two jobs sees both sets of purchases and only the borrowed ones are marked as on behalf", () => {
  let s = order(start(), "theirs", "emp", 4000, "2027-01-04");
  s = order(s, "mine", "emp2", 4000, "2027-01-04");
  s = cover(s, "c1", "mgr", "mgr2", "2027-01-04", "2027-01-15");
  assert.deepEqual(listOf(s, "mgr2", "2027-01-05"), ["theirs", "mine"]);
  s = approve(s, "theirs", "mgr2", "2027-01-05");
  s = approve(s, "mine", "mgr2", "2027-01-05");
  assert.equal(find(s, "theirs").approvals[0].onBehalfOf, "mgr");
  assert.ok(!("onBehalfOf" in find(s, "mine").approvals[0]));
});

test("[Customer] A buyer cannot name a friend to approve in place of their manager", () => {
  const s = order(start(), "r1", "emp", 4000, "2027-01-04");
  assert.throws(() =>
    product.setCover(s, { id: "c1", managerId: "mgr", coverId: "emp2", from: "2027-01-04", to: "2027-01-15", actorId: "emp", date: "2027-01-04" })
  );
});

test("[P5] Handing over, approving and ending the cover only ever adds to the history", () => {
  let s = order(start(), "r1", "emp", 4000, "2027-01-04");
  const steps = [
    (x) => cover(x, "c1", "mgr", "mgr2", "2027-01-04", "2027-01-15"),
    (x) => approve(x, "r1", "mgr2", "2027-01-05"),
    (x) => product.endCover(x, { id: "c1", actorId: "mgr", date: "2027-01-07" }),
  ];
  for (const step of steps) {
    const before = structuredClone(s.log);
    s = step(s);
    assert.deepEqual(s.log.slice(0, before.length), before);
    assert.equal(s.log.length, before.length + 1);
  }
});
