import test from "node:test";
import assert from "node:assert/strict";
import * as rules from "../src/rules.js";

test("an unknown person is refused", () => {
  assert.throws(() => rules.person(rules.createState([]), "nobody"), { code: "unknown_person" });
});
