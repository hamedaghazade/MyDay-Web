import test from "node:test";
import assert from "node:assert/strict";
import { isIsoDateKey } from "../src/taskCompletionState.mjs";

test("accepts ISO-shaped completion date keys", () => {
  assert.equal(isIsoDateKey("2026-12-28"), true);
  assert.equal(isIsoDateKey("2024-02-29"), true);
});

test("rejects malformed completion date keys", () => {
  assert.equal(isIsoDateKey("2026/12/28"), false);
  assert.equal(isIsoDateKey("26-12-28"), false);
  assert.equal(isIsoDateKey("not-a-date"), false);
  assert.equal(isIsoDateKey(null), false);
  assert.equal(isIsoDateKey(undefined), false);
});
