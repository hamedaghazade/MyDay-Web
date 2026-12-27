import test from "node:test";
import assert from "node:assert/strict";
import { createTaskCompletionId } from "../src/taskCompletionId.mjs";

test("uses the supplied occurrence date, not the task's base date", () => {
  assert.equal(createTaskCompletionId("task_abc", "2026-12-27"), "task_abc_2026-12-27");
  assert.equal(createTaskCompletionId("task_abc", "2026-12-28"), "task_abc_2026-12-28");
});

test("rejects malformed or impossible occurrence dates", () => {
  assert.throws(() => createTaskCompletionId("task_abc", "2026-2-7"));
  assert.throws(() => createTaskCompletionId("task_abc", "2026-02-30"));
  assert.throws(() => createTaskCompletionId("task_abc", ""));
});

test("rejects invalid Firestore task identifiers", () => {
  assert.throws(() => createTaskCompletionId("", "2026-12-27"));
  assert.throws(() => createTaskCompletionId("tasks/other", "2026-12-27"));
});
