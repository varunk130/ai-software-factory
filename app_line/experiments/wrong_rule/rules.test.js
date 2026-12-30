import test from "node:test";
import assert from "node:assert/strict";
import {
  createState, submitRequest, decide, waitingFor,
  createDelegation, revokeDelegation, activeDelegations, canActFor,
} from "../src/approvals.js";

const people = [
  { id: "ceo", name: "Imani Osei", managerId: null, limit: 1000000 },
  { id: "vp", name: "Rafael Quint", managerId: "ceo", limit: 50000 },
  { id: "lead", name: "Mei Tanaka", managerId: "vp", limit: 5000 },
  { id: "peer", name: "Omar Haddad", managerId: "vp", limit: 5000 },
  { id: "buyer", name: "Tess Lindqvist", managerId: "lead", limit: 0 },
];
const start = () => submitRequest(createState(people), { id: "r1", requesterId: "buyer", amount: 12000, supplier: "Pallets", date: "2026-12-01" });
const base = { id: "d1", actorId: "lead", delegatorId: "lead", delegateId: "peer", from: "2026-12-02", to: "2026-12-10", date: "2026-12-01" };
const mk = (s, o = {}) => createDelegation(s, { ...base, ...o });
const withDel = (o = {}) => mk(start(), o);
const dec = (s, actorId, date, decision = "approve", requestId = "r1") => decide(s, { requestId, actorId, decision, date });
const code = (c) => ({ code: c });

test("[R1] a delegation is active on its first day, its last day and days between", () => {
  const s = withDel();
  for (const d of ["2026-12-02", "2026-12-06", "2026-12-10"]) {
    assert.deepEqual(activeDelegations(s, d).map((x) => x.id), ["d1"]);
  }
});
test("[R1] a delegation is not active the day before it starts or the day after it ends", () => {
  const s = withDel();
  assert.equal(activeDelegations(s, "2026-12-01").length, 0);
  assert.equal(activeDelegations(s, "2026-12-11").length, 0);
});
test("[R1] createState starts with an empty delegations list", () => {
  assert.deepEqual(createState(people).delegations, []);
});
test("[R1] a created delegation is stored with id, delegatorId, delegateId, from and to", () => {
  const s = withDel();
  assert.deepEqual(s.delegations, [{ id: "d1", delegatorId: "lead", delegateId: "peer", from: "2026-12-02", to: "2026-12-10" }]);
});

test("[R2] createDelegation throws bad_dates when to is earlier than from", () => {
  assert.throws(() => withDel({ from: "2026-12-05", to: "2026-12-04" }), code("bad_dates"));
});
test("[R2] createDelegation accepts a one-day delegation where from equals to", () => {
  const s = withDel({ from: "2026-12-05", to: "2026-12-05" });
  assert.equal(activeDelegations(s, "2026-12-05").length, 1);
});

test("[R3] createDelegation throws unknown_person when the delegator is not in state.people", () => {
  assert.throws(() => withDel({ actorId: "ghost", delegatorId: "ghost" }), code("unknown_person"));
});
test("[R3] createDelegation throws unknown_person when the delegate is not in state.people", () => {
  assert.throws(() => withDel({ delegateId: "ghost" }), code("unknown_person"));
});

test("[R4] createDelegation throws self_delegation when delegator and delegate are the same person", () => {
  assert.throws(() => withDel({ delegateId: "lead" }), code("self_delegation"));
});

test("[R5] createDelegation throws duplicate when a delegation with the same id exists", () => {
  assert.throws(() => mk(withDel(), { from: "2026-12-20", to: "2026-12-22" }), code("duplicate"));
});

test("[R6] createDelegation throws delegation_overlap when the new range overlaps the delegator's existing one", () => {
  assert.throws(() => mk(withDel(), { id: "d2", from: "2026-12-05", to: "2026-12-15" }), code("delegation_overlap"));
});
test("[R6] createDelegation throws delegation_overlap when the new range is inside the existing one", () => {
  assert.throws(() => mk(withDel(), { id: "d2", from: "2026-12-04", to: "2026-12-05" }), code("delegation_overlap"));
});
test("[R6] createDelegation throws delegation_overlap when the ranges share only one boundary day", () => {
  assert.throws(() => mk(withDel(), { id: "d2", from: "2026-12-10", to: "2026-12-12" }), code("delegation_overlap"));
  assert.throws(() => mk(withDel(), { id: "d3", from: "2026-12-01", to: "2026-12-02" }), code("delegation_overlap"));
});
test("[R6] createDelegation accepts a range that starts the day after the existing one ends", () => {
  const s = mk(withDel(), { id: "d2", from: "2026-12-11", to: "2026-12-12" });
  assert.equal(s.delegations.length, 2);
});
test("[R6] createDelegation accepts an overlapping range for a different delegator", () => {
  const s = mk(withDel(), { id: "d2", actorId: "peer", delegatorId: "peer", delegateId: "lead" });
  assert.equal(s.delegations.length, 2);
});

test("[R7] createDelegation throws delegate_limit_too_low when the delegate's limit is below the delegator's", () => {
  assert.throws(() => withDel({ delegateId: "buyer" }), code("delegate_limit_too_low"));
  assert.throws(() => withDel({ actorId: "vp", delegatorId: "vp", delegateId: "lead" }), code("delegate_limit_too_low"));
});
test("[R7] createDelegation accepts a delegate whose limit equals the delegator's", () => {
  assert.equal(withDel().delegations.length, 1);
});
test("[R7] createDelegation accepts a delegate whose limit is higher than the delegator's", () => {
  const s = withDel({ delegateId: "vp" });
  assert.equal(s.delegations.length, 1);
});

test("[R8] createDelegation throws delegation_start_in_past when from is earlier than the date argument", () => {
  assert.throws(() => withDel({ from: "2026-12-01", date: "2026-12-02" }), code("delegation_start_in_past"));
});
test("[R8] createDelegation accepts a delegation starting on the date argument", () => {
  const s = withDel({ from: "2026-12-01", date: "2026-12-01" });
  assert.equal(activeDelegations(s, "2026-12-01").length, 1);
});

test("[R9] an active delegate can approve the delegator's step", () => {
  const s = dec(withDel(), "peer", "2026-12-03");
  assert.equal(s.requests[0].approvals.length, 1);
  assert.equal(s.requests[0].status, "waiting");
});
test("[R9] a delegate can approve on the first and last day of the delegation", () => {
  assert.equal(dec(withDel(), "peer", "2026-12-02").requests[0].approvals.length, 1);
  assert.equal(dec(withDel(), "peer", "2026-12-10").requests[0].approvals.length, 1);
});
test("[R9] a delegate cannot act the day before the delegation starts or the day after it ends", () => {
  assert.throws(() => dec(withDel(), "peer", "2026-12-01"), code("not_your_turn"));
  assert.throws(() => dec(withDel(), "peer", "2026-12-11"), code("not_your_turn"));
});
test("[R9] a person without a delegation still gets not_your_turn", () => {
  assert.throws(() => dec(withDel(), "ceo", "2026-12-03"), code("not_your_turn"));
});
test("[R9] a delegation from someone else does not let the delegate act on this step", () => {
  const s = withDel({ actorId: "peer", delegatorId: "peer", delegateId: "lead", id: "d9" });
  assert.throws(() => dec(s, "vp", "2026-12-03"), code("not_your_turn"));
});
test("[R9] a delegate can reject on behalf of the delegator", () => {
  const s = dec(withDel(), "peer", "2026-12-03", "reject");
  assert.equal(s.requests[0].status, "rejected");
});
test("[R9] a delegation for the delegator does not let the delegate act on a step that is not the delegator's turn", () => {
  const s = dec(withDel(), "lead", "2026-12-03");
  assert.throws(() => dec(s, "peer", "2026-12-04"), code("not_your_turn"));
});

test("[R10] the delegate's own delegate cannot act on the original delegator's step", () => {
  let s = withDel();
  s = mk(s, { id: "d2", actorId: "peer", delegatorId: "peer", delegateId: "ceo" });
  assert.throws(() => dec(s, "ceo", "2026-12-03"), code("not_your_turn"));
});

test("[R11] a delegated approval stores approverId, actedBy, delegationId and date", () => {
  const s = dec(withDel(), "peer", "2026-12-03");
  assert.deepEqual(s.requests[0].approvals[0], { approverId: "lead", actedBy: "peer", delegationId: "d1", date: "2026-12-03" });
});
test("[R11] a delegated approval advances the request to the next chain position", () => {
  let s = dec(withDel(), "peer", "2026-12-03");
  s = dec(s, "vp", "2026-12-04");
  assert.equal(s.requests[0].status, "approved");
});

test("[R12] a direct approval stores actedBy equal to approverId and delegationId null", () => {
  const s = dec(start(), "lead", "2026-12-02");
  assert.deepEqual(s.requests[0].approvals[0], { approverId: "lead", actedBy: "lead", delegationId: null, date: "2026-12-02" });
});

test("[R13] the log entry for a delegated approval has actorId, onBehalfOf and delegationId", () => {
  const s = dec(withDel(), "peer", "2026-12-03");
  const e = s.log.at(-1);
  assert.equal(e.type, "approved");
  assert.equal(e.requestId, "r1");
  assert.equal(e.actorId, "peer");
  assert.equal(e.onBehalfOf, "lead");
  assert.equal(e.delegationId, "d1");
});
test("[R13] the log entry for a delegated rejection has actorId, onBehalfOf and delegationId", () => {
  const e = dec(withDel(), "peer", "2026-12-03", "reject").log.at(-1);
  assert.equal(e.type, "rejected");
  assert.equal(e.actorId, "peer");
  assert.equal(e.onBehalfOf, "lead");
  assert.equal(e.delegationId, "d1");
});
test("[R13] the log entry for a direct decision has onBehalfOf and delegationId null", () => {
  const e = dec(withDel(), "lead", "2026-12-03").log.at(-1);
  assert.equal(e.actorId, "lead");
  assert.equal(e.onBehalfOf, null);
  assert.equal(e.delegationId, null);
  const r = dec(start(), "lead", "2026-12-03", "reject").log.at(-1);
  assert.equal(r.onBehalfOf, null);
  assert.equal(r.delegationId, null);
});

test("[R14] the delegator can still decide their own step during a delegation", () => {
  const s = dec(withDel(), "lead", "2026-12-03");
  assert.deepEqual(s.requests[0].approvals[0], { approverId: "lead", actedBy: "lead", delegationId: null, date: "2026-12-03" });
});

test("[R15] a delegate who approved an earlier step cannot approve their own later step on the same request", () => {
  let s = withDel({ delegateId: "vp" });
  s = dec(s, "vp", "2026-12-03");
  assert.throws(() => dec(s, "vp", "2026-12-04"), code("self_approval"));
});
test("[R15] the blocked later step stays undecided", () => {
  let s = withDel({ delegateId: "vp" });
  s = dec(s, "vp", "2026-12-03");
  try { dec(s, "vp", "2026-12-04"); } catch {}
  assert.equal(s.requests[0].approvals.length, 1);
  assert.equal(s.requests[0].status, "waiting");
});
test("[R15] the same delegate can still act on a different request where they have not approved", () => {
  let s = withDel({ delegateId: "vp" });
  s = submitRequest(s, { id: "r2", requesterId: "buyer", amount: 12000, supplier: "Crates", date: "2026-12-01" });
  s = dec(s, "vp", "2026-12-03", "approve", "r1");
  s = dec(s, "vp", "2026-12-03", "approve", "r2");
  assert.equal(s.requests[1].approvals.length, 1);
});

test("[R16] a requester cannot approve their own request by delegation", () => {
  const ppl = [
    { id: "top", name: "T", managerId: null, limit: 1000 },
    { id: "mid", name: "M", managerId: "top", limit: 100 },
    { id: "req", name: "R", managerId: "mid", limit: 500 },
  ];
  let s = submitRequest(createState(ppl), { id: "q1", requesterId: "req", amount: 50, supplier: "X", date: "2026-12-01" });
  s = createDelegation(s, { id: "dq", actorId: "mid", delegatorId: "mid", delegateId: "req", from: "2026-12-02", to: "2026-12-10", date: "2026-12-01" });
  assert.throws(() => decide(s, { requestId: "q1", actorId: "req", decision: "approve", date: "2026-12-03" }), code("self_approval"));
});

test("[R17] creating a delegation does not rewrite the request chain", () => {
  const s = withDel();
  assert.deepEqual(s.requests[0].chain, ["lead", "vp"]);
});
test("[R17] a delegated approval does not rewrite the request chain", () => {
  const s = dec(withDel(), "peer", "2026-12-03");
  assert.deepEqual(s.requests[0].chain, ["lead", "vp"]);
});
test("[R17] an undecided delegated step is still waiting for the original approver", () => {
  const s = withDel();
  assert.equal(waitingFor(s, "lead", "2026-12-03").length, 1);
});

test("[R18] waitingFor includes requests whose current approver has an active delegation to the person", () => {
  const s = withDel();
  assert.deepEqual(waitingFor(s, "peer", "2026-12-03").map((r) => r.id), ["r1"]);
});
test("[R18] waitingFor does not include delegated requests outside the delegation dates", () => {
  const s = withDel();
  assert.equal(waitingFor(s, "peer", "2026-12-01").length, 0);
  assert.equal(waitingFor(s, "peer", "2026-12-11").length, 0);
});
test("[R18] waitingFor still includes requests directly waiting for the person", () => {
  assert.equal(waitingFor(withDel(), "lead", "2026-12-03").length, 1);
});
test("[R18] waitingFor excludes requests the person requested", () => {
  const ppl = [
    { id: "top", name: "T", managerId: null, limit: 1000 },
    { id: "mid", name: "M", managerId: "top", limit: 100 },
    { id: "req", name: "R", managerId: "mid", limit: 500 },
  ];
  let s = submitRequest(createState(ppl), { id: "q1", requesterId: "req", amount: 50, supplier: "X", date: "2026-12-01" });
  s = createDelegation(s, { id: "dq", actorId: "mid", delegatorId: "mid", delegateId: "req", from: "2026-12-02", to: "2026-12-10", date: "2026-12-01" });
  assert.equal(waitingFor(s, "req", "2026-12-03").length, 0);
});
test("[R18] waitingFor excludes requests the person has already acted on", () => {
  let s = withDel({ delegateId: "vp" });
  assert.equal(waitingFor(s, "vp", "2026-12-03").length, 1);
  s = dec(s, "vp", "2026-12-03");
  assert.equal(waitingFor(s, "vp", "2026-12-04").length, 0);
});

test("[R19] revoking sets the delegation's end to the day before the date argument", () => {
  const s = revokeDelegation(withDel(), { id: "d1", actorId: "lead", date: "2026-12-05" });
  assert.equal(activeDelegations(s, "2026-12-04").length, 1);
  assert.equal(activeDelegations(s, "2026-12-05").length, 0);
  assert.equal(s.delegations.find((d) => d.id === "d1").to, "2026-12-04");
});
test("[R19] after revocation the delegate can no longer act", () => {
  const s = revokeDelegation(withDel(), { id: "d1", actorId: "lead", date: "2026-12-05" });
  assert.throws(() => dec(s, "peer", "2026-12-05"), code("not_your_turn"));
  assert.throws(() => dec(s, "peer", "2026-12-08"), code("not_your_turn"));
});
test("[R19] revoking on the start date removes the delegation from effect immediately", () => {
  const s = revokeDelegation(withDel(), { id: "d1", actorId: "lead", date: "2026-12-02" });
  for (const d of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-10"]) {
    assert.equal(activeDelegations(s, d).length, 0);
  }
  assert.throws(() => dec(s, "peer", "2026-12-02"), code("not_your_turn"));
});
test("[R19] revokeDelegation throws unknown_delegation for an id that does not exist", () => {
  assert.throws(() => revokeDelegation(withDel(), { id: "nope", actorId: "lead", date: "2026-12-05" }), code("unknown_delegation"));
});
test("[R19] revokeDelegation throws delegation_not_active when the delegation has already ended", () => {
  const s = withDel();
  assert.throws(() => revokeDelegation(s, { id: "d1", actorId: "lead", date: "2026-12-12" }), code("delegation_not_active"));
});
test("[R19] revokeDelegation throws delegation_not_active when revoking a delegation that was already revoked", () => {
  const s = revokeDelegation(withDel(), { id: "d1", actorId: "lead", date: "2026-12-05" });
  assert.throws(() => revokeDelegation(s, { id: "d1", actorId: "lead", date: "2026-12-08" }), code("delegation_not_active"));
});

test("[R20] revoking a delegation leaves approvals already recorded unchanged", () => {
  const before = dec(withDel(), "peer", "2026-12-03");
  const after = revokeDelegation(before, { id: "d1", actorId: "lead", date: "2026-12-04" });
  assert.deepEqual(after.requests[0].approvals, before.requests[0].approvals);
  assert.deepEqual(after.requests[0].approvals[0], { approverId: "lead", actedBy: "peer", delegationId: "d1", date: "2026-12-03" });
});
test("[R20] a delegation expiring leaves approvals already recorded unchanged", () => {
  let s = dec(withDel(), "peer", "2026-12-03");
  const recorded = structuredClone(s.requests[0].approvals);
  s = dec(s, "vp", "2026-12-20");
  assert.deepEqual(s.requests[0].approvals[0], recorded[0]);
});

test("[R21] createDelegation appends a delegation_created log entry with the delegation details", () => {
  const before = start();
  const s = withDel();
  assert.equal(s.log.length, before.log.length + 1);
  const e = s.log.at(-1);
  assert.equal(e.type, "delegation_created");
  assert.equal(e.date, "2026-12-01");
  assert.equal(e.actorId, "lead");
  assert.equal(e.delegationId, "d1");
  assert.equal(e.delegatorId, "lead");
  assert.equal(e.delegateId, "peer");
  assert.equal(e.from, "2026-12-02");
  assert.equal(e.to, "2026-12-10");
});
test("[R21] revokeDelegation appends a delegation_revoked log entry with the delegation details", () => {
  const before = withDel();
  const s = revokeDelegation(before, { id: "d1", actorId: "lead", date: "2026-12-05" });
  assert.equal(s.log.length, before.log.length + 1);
  const e = s.log.at(-1);
  assert.equal(e.type, "delegation_revoked");
  assert.equal(e.actorId, "lead");
  assert.equal(e.delegationId, "d1");
  assert.equal(e.delegatorId, "lead");
  assert.equal(e.delegateId, "peer");
  assert.equal(e.from, "2026-12-02");
  assert.ok("to" in e);
});

test("[R22] createDelegation throws not_delegator when the actor is not the delegator", () => {
  assert.throws(() => withDel({ actorId: "vp" }), code("not_delegator"));
  assert.throws(() => withDel({ actorId: "peer" }), code("not_delegator"));
});
test("[R22] revokeDelegation throws not_delegator when the actor is not the delegator", () => {
  const s = withDel();
  assert.throws(() => revokeDelegation(s, { id: "d1", actorId: "peer", date: "2026-12-05" }), code("not_delegator"));
  assert.throws(() => revokeDelegation(s, { id: "d1", actorId: "vp", date: "2026-12-05" }), code("not_delegator"));
});
test("[R22] a refused revoke leaves the delegation in effect", () => {
  const s = withDel();
  try { revokeDelegation(s, { id: "d1", actorId: "peer", date: "2026-12-05" }); } catch {}
  assert.equal(activeDelegations(s, "2026-12-06").length, 1);
});

test("[R23] createDelegation does not mutate the input state", () => {
  const s = start();
  const copy = structuredClone(s);
  const out = mk(s);
  assert.deepEqual(s, copy);
  assert.notEqual(out, s);
});
test("[R23] revokeDelegation does not mutate the input state", () => {
  const s = withDel();
  const copy = structuredClone(s);
  const out = revokeDelegation(s, { id: "d1", actorId: "lead", date: "2026-12-05" });
  assert.deepEqual(s, copy);
  assert.notEqual(out, s);
});
test("[R23] a delegated decide does not mutate the input state", () => {
  const s = withDel();
  const copy = structuredClone(s);
  const out = dec(s, "peer", "2026-12-03");
  assert.deepEqual(s, copy);
  assert.notEqual(out, s);
});
test("[R23] waitingFor, activeDelegations and canActFor do not mutate the input state", () => {
  const s = withDel();
  const copy = structuredClone(s);
  waitingFor(s, "peer", "2026-12-03");
  activeDelegations(s, "2026-12-03");
  canActFor(s, "peer", "lead", "2026-12-03");
  assert.deepEqual(s, copy);
});

test("[R9] canActFor returns the active delegation by which the actor may act for the approver", () => {
  const d = canActFor(withDel(), "peer", "lead", "2026-12-03");
  assert.deepEqual(d, { id: "d1", delegatorId: "lead", delegateId: "peer", from: "2026-12-02", to: "2026-12-10" });
});
test("[R9] canActFor returns null outside the delegation dates, for the wrong direction and for strangers", () => {
  const s = withDel();
  assert.equal(canActFor(s, "peer", "lead", "2026-12-11"), null);
  assert.equal(canActFor(s, "lead", "peer", "2026-12-03"), null);
  assert.equal(canActFor(s, "ceo", "lead", "2026-12-03"), null);
});
