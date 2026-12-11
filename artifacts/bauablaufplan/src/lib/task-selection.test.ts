import assert from "node:assert/strict";
import test from "node:test";
import {
  getLeafTaskUids,
  getTaskSelectionCheckboxStates,
  normalizeTaskSelection,
  toggleTaskSelection,
} from "./task-selection.ts";

const tasks = [
  { uid: "project", outlineLevel: 1, isSummary: true },
  { uid: "floor", outlineLevel: 2, isSummary: true },
  { uid: "room-a", outlineLevel: 3, isSummary: false },
  { uid: "room-b", outlineLevel: 3, isSummary: false },
  { uid: "site", outlineLevel: 1, isSummary: false },
];

test("leaf task selection excludes summary tasks with children", () => {
  assert.deepEqual([...getLeafTaskUids(tasks)], ["room-a", "room-b", "site"]);
});

test("selecting a parent selects every descendant across nested levels", () => {
  const selected = toggleTaskSelection(tasks, new Set(), "project");
  const states = getTaskSelectionCheckboxStates(tasks, selected);

  assert.deepEqual([...selected], ["project", "floor", "room-a", "room-b"]);
  assert.deepEqual(states.get("project"), { checked: true, indeterminate: false });
  assert.deepEqual(states.get("floor"), { checked: true, indeterminate: false });
  assert.deepEqual(states.get("room-a"), { checked: true, indeterminate: false });
  assert.deepEqual(states.get("site"), { checked: false, indeterminate: false });
});

test("deselecting a child marks every affected parent partially selected", () => {
  const allSelected = toggleTaskSelection(tasks, new Set(), "project");
  const selected = toggleTaskSelection(tasks, allSelected, "room-a");
  const states = getTaskSelectionCheckboxStates(tasks, selected);

  assert.equal(selected.has("room-a"), false);
  assert.equal(selected.has("room-b"), true);
  assert.equal(selected.has("floor"), false);
  assert.equal(selected.has("project"), false);
  assert.deepEqual(states.get("floor"), { checked: false, indeterminate: true });
  assert.deepEqual(states.get("project"), { checked: false, indeterminate: true });
});

test("clicking a partially selected parent selects its complete subtree", () => {
  const allSelected = toggleTaskSelection(tasks, new Set(), "project");
  const partial = toggleTaskSelection(tasks, allSelected, "room-a");
  const selected = toggleTaskSelection(tasks, partial, "project");
  const states = getTaskSelectionCheckboxStates(tasks, selected);

  assert.deepEqual(states.get("project"), { checked: true, indeterminate: false });
  assert.deepEqual(states.get("floor"), { checked: true, indeterminate: false });
  assert.equal(selected.has("room-a"), true);
  assert.equal(selected.has("room-b"), true);
});

test("normalization removes stale parent selections when new children appear", () => {
  const changedTasks = [
    ...tasks.slice(0, 4),
    { uid: "room-c", outlineLevel: 3, isSummary: false },
    tasks[4],
  ];
  const staleSelection = new Set(["project", "floor", "room-a", "room-b"]);
  const normalized = normalizeTaskSelection(changedTasks, staleSelection);
  const states = getTaskSelectionCheckboxStates(changedTasks, normalized);

  assert.equal(normalized.has("project"), false);
  assert.equal(normalized.has("floor"), false);
  assert.deepEqual(states.get("project"), { checked: false, indeterminate: true });
});
