import test from "node:test";
import assert from "node:assert/strict";
import * as screen from "../src/screen.js";
import { sampleState, TODAY } from "../src/sample.js";

const open = (personId = "mei") => screen.openScreen(sampleState(), { personId, date: TODAY });

test("approving from the screen moves the purchase on", () => {
  const view = screen.act(open(), "approve", { id: "PO-1041" });
  assert.equal(view.message.kind, "done");
  assert.deepEqual(view.state.requests[0].approvals.map((a) => a.approverId), ["mei"]);
});
test("a refused action shows a message and changes nothing", () => {
  const view = open("omar");
  const after = screen.act(view, "approve", { id: "PO-1041" });
  assert.equal(after.message.kind, "problem");
  assert.equal(after.state, view.state);
});
