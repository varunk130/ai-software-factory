import test from "node:test";
import assert from "node:assert/strict";
import { activeCover, approversFor, createState, decide, endCover, setCover, submitRequest } from "../src/approvals.js";
import * as screen from "../src/screen.js";
import { people, sampleState, TODAY } from "../src/sample.js";

const date = "2026-12-01";
const cover = { id: "c1", managerId: "mei", coverId: "omar", from: "2026-12-02", to: "2026-12-05", actorId: "mei", date };
const start = (amount = 12000) =>
  submitRequest(createState(people), { id: "r1", requesterId: "tess", amount, supplier: "Oakline", item: "Pallets", date });

test("a stand-in can decide, and both names are recorded", () => {
  const s = decide(setCover(start(), cover), { requestId: "r1", actorId: "omar", decision: "approve", date: "2026-12-02" });
  assert.deepEqual(s.requests[0].approvals, [{ approverId: "omar", date: "2026-12-02", onBehalfOf: "mei" }]);
  assert.equal(s.log.at(-1).onBehalfOf, "mei");
});

test("on the last step a cover with too low a limit is passed over for the manager line", () => {
  const s = setCover(start(5000), { ...cover, coverId: "jonah" });
  assert.deepEqual(approversFor(s, s.requests[0], "2026-12-02"), ["mei", "rafael"]);
});

test("ending a cover stops it that same day", () => {
  const s = endCover(setCover(start(), cover), { id: "c1", actorId: "rafael", date: "2026-12-03" });
  assert.equal(activeCover(s, "mei", "2026-12-02").id, "c1");
  assert.equal(activeCover(s, "mei", "2026-12-03"), null);
});

test("covers for one manager cannot share a day", () => {
  assert.throws(() => setCover(setCover(start(), cover), { ...cover, id: "c2", from: "2026-12-05", to: "2026-12-09" }), { code: "overlap" });
});

test("the sample shows a purchase to decide for a colleague", () => {
  const view = screen.openScreen(sampleState(), { personId: "mei", date: TODAY });
  assert.match(screen.render(view), /For Omar Haddad/);
  const after = screen.act(view, "approve", { id: "PO-1044" });
  assert.match(screen.render({ ...after, tab: "history" }), /Mei Tanaka approved PO-1044 for Omar Haddad/);
});

test("cover can be set and cancelled from the screen", () => {
  let view = screen.openScreen(sampleState(), { personId: "rafael", date: TODAY });
  view = screen.act(view, "setCover", { managerId: "rafael", coverId: "imani", from: "2027-02-01", to: "2027-02-01" });
  assert.equal(view.message.kind, "done");
  view = screen.act(view, "endCover", { id: view.state.covers.at(-1).id });
  assert.equal(view.state.covers.at(-1).endedOn, TODAY);
});
