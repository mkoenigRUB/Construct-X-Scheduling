import assert from "node:assert/strict";
import test from "node:test";
import {
  getScheduleRevision,
  matchesScheduleRevision,
} from "./schedule-revision.ts";

test("a stale schedule edit cannot replace a newer saved schedule", () => {
  const stored = {
    tasks: [{ uid: "task-a", name: "Original" }],
    wbsNodes: [],
    lbsNodes: [],
  };
  const firstEditorRevision = getScheduleRevision(stored);

  const newerSavedSchedule = {
    ...stored,
    tasks: [{ uid: "task-a", name: "Neuere Änderung" }],
  };
  assert.equal(matchesScheduleRevision(stored, firstEditorRevision), true);

  const staleEditorCanSave = matchesScheduleRevision(
    newerSavedSchedule,
    firstEditorRevision,
  );

  assert.equal(staleEditorCanSave, false);
  assert.deepEqual(newerSavedSchedule.tasks, [
    { uid: "task-a", name: "Neuere Änderung" },
  ]);
});

test("GAEB quantity changes invalidate editors holding an earlier project revision", () => {
  const initial = {
    tasks: [{ uid: "task-a", name: "Montage" }],
    wbsNodes: [],
    lbsNodes: [],
    gaebDocument: { entries: [{ id: "position-1", quantity: 100 }] },
  };
  const revision = getScheduleRevision(initial);
  const changedQuantities = {
    ...initial,
    gaebDocument: { entries: [{ id: "position-1", quantity: 80 }] },
  };

  assert.equal(matchesScheduleRevision(changedQuantities, revision), false);
});
