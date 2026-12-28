import test from "node:test";
import assert from "node:assert/strict";
import * as approvals from "../src/approvals.js";
import { people } from "../src/sample.js";

const { createState, submitRequest, decide, waitingFor, approvalChain } = approvals;
const pallets = { id: "r1", requesterId: "tess", amount: 12000, supplier: "Oakline Pallets", item: "Pallets", date: "2026-12-01" };
const start = () => submitRequest(createState(people), pallets);

test("a purchase goes up to the first manager whose limit covers it", () => {
  assert.deepEqual(approvalChain(createState(people), "tess", 12000), ["mei", "rafael"]);
  assert.deepEqual(approvalChain(createState(people), "tess", 5000), ["mei"]);
});
test("a purchase is approved once everyone in the chain approves", () => {
  let s = decide(start(), { requestId: "r1", actorId: "mei", decision: "approve", date: "2026-12-02" });
  assert.equal(s.requests[0].status, "waiting");
  s = decide(s, { requestId: "r1", actorId: "rafael", decision: "approve", date: "2026-12-03" });
  assert.equal(s.requests[0].status, "approved");
});
test("someone whose turn it is not is refused", () => {
  assert.throws(() => decide(start(), { requestId: "r1", actorId: "rafael", decision: "approve", date: "2026-12-02" }), { code: "not_your_turn" });
});
test("a rejected purchase is closed", () => {
  const s = decide(start(), { requestId: "r1", actorId: "mei", decision: "reject", date: "2026-12-02" });
  assert.equal(s.requests[0].status, "rejected");
  assert.throws(() => decide(s, { requestId: "r1", actorId: "mei", decision: "approve", date: "2026-12-02" }), { code: "closed" });
});
test("each person sees only what is waiting for them", () => {
  assert.equal(waitingFor(start(), "mei", "2026-12-02").length, 1);
  assert.equal(waitingFor(start(), "rafael", "2026-12-02").length, 0);
});
test("a purchase nobody can approve is refused when it is sent", () => {
  assert.throws(() => submitRequest(createState(people), { ...pallets, amount: 2000000 }), { code: "no_approver" });
});
test("every step adds to the history and keeps what was there", () => {
  const before = start();
  const after = decide(before, { requestId: "r1", actorId: "mei", decision: "approve", date: "2026-12-02" });
  assert.equal(before.log.length, 1);
  assert.equal(after.log.length, 2);
  assert.equal(after.log[0], before.log[0]);
  assert.equal(after.log[1].actorId, "mei");
});
