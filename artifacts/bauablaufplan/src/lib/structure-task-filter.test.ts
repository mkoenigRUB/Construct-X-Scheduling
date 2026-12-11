import assert from "node:assert/strict";
import test from "node:test";
import {
  createGaebTaskFilter,
  createStructureTaskFilter,
  createTaskUidFilter,
  getAssignedNodeIds,
  getGaebEntryIdsForTasks,
  getStructureDescendantIds,
  getStructureNodeLabel,
} from "./structure-task-filter.ts";

const nodes = [
  { id: "root", name: "Gebäude", parentId: null },
  { id: "floor-1", name: "Erdgeschoss", parentId: "root" },
  { id: "room-a", name: "Raum A", parentId: "floor-1" },
  { id: "room-b", name: "Raum B", parentId: "floor-1" },
  { id: "floor-2", name: "Obergeschoss", parentId: "root" },
];

const tasks = [
  { uid: "summary", outlineLevel: 1, isSummary: true, wbsNodeId: "root", lbsNodeId: null },
  { uid: "room-a-work", outlineLevel: 2, isSummary: false, wbsNodeId: "floor-1", lbsNodeId: "room-a" },
  { uid: "room-b-work", outlineLevel: 2, isSummary: false, wbsNodeId: "floor-1", lbsNodeId: "room-b" },
  { uid: "other-work", outlineLevel: 2, isSummary: false, wbsNodeId: "floor-2", lbsNodeId: "floor-2" },
];

test("structure parent includes assignments on itself and descendant nodes", () => {
  const filter = createStructureTaskFilter("wbs", "root", nodes, tasks);

  assert.ok(filter);
  assert.deepEqual([...filter.matchTaskUids], ["summary", "room-a-work", "room-b-work", "other-work"]);
  assert.ok(filter.matchTaskUids.has("summary"));
  assert.ok(filter.matchTaskUids.has("other-work"));
  assert.deepEqual([...getStructureDescendantIds(nodes, "floor-1")], ["floor-1", "room-a", "room-b"]);
});

test("leaf LBS filter matches only tasks assigned to that place", () => {
  const filter = createStructureTaskFilter("lbs", "room-a", nodes, tasks);

  assert.ok(filter);
  assert.deepEqual([...filter.matchTaskUids], ["room-a-work"]);
  assert.deepEqual([...filter.contextTaskUids], ["summary"]);
  assert.deepEqual([...filter.includedTaskUids], ["room-a-work", "summary"]);
  assert.equal(filter.label, "Gebäude / Erdgeschoss / Raum A");
});

test("selected contractor activities filter schedule tasks and retain their summary context", () => {
  const filter = createTaskUidFilter(new Set(["room-a-work"]), tasks);

  assert.ok(filter);
  assert.equal(filter.kind, "contractor-activities");
  assert.deepEqual([...filter.matchTaskUids], ["room-a-work"]);
  assert.deepEqual([...filter.includedTaskUids], ["room-a-work", "summary"]);
  assert.deepEqual([...filter.contextTaskUids], ["summary"]);
});

test("selected contractor activities keep only their assigned structure path", () => {
  assert.deepEqual(
    [...getAssignedNodeIds(nodes, { "room-a-work": "room-a", "room-b-work": "room-b" }, new Set(["room-a-work"]))],
    ["room-a", "floor-1", "root"],
  );
});

test("selected structure with no tasks returns an empty filter result", () => {
  const filter = createStructureTaskFilter("lbs", "room-b", nodes, [
    { ...tasks[0], wbsNodeId: null, lbsNodeId: null },
  ]);

  assert.ok(filter);
  assert.equal(filter.matchTaskUids.size, 0);
  assert.equal(filter.includedTaskUids.size, 0);
});

test("unknown node has no filter and parent labels are cycle safe", () => {
  assert.equal(createStructureTaskFilter("wbs", "missing", nodes, tasks), null);
  assert.equal(
    getStructureNodeLabel([
      { id: "a", name: "A", parentId: "b" },
      { id: "b", name: "B", parentId: "a" },
    ], "a"),
    "B / A",
  );
});

test("GAEB title and position filters follow split assignments", () => {
  const entries = [
    { id: "heading", parentId: null, kind: "heading", label: "Baustelleneinrichtung", quantitySplits: [] },
    { id: "position-eg", parentId: "heading", kind: "position", label: "Einrichten EG", quantitySplits: [{ id: "split-eg" }] },
    { id: "position-og", parentId: "heading", kind: "position", label: "Einrichten OG", quantitySplits: [{ id: "split-og" }] },
  ];
  const gaebTasks = [
    { ...tasks[0], gaebAllocations: [] },
    { ...tasks[1], gaebAllocations: [{ splitId: "split-eg" }] },
    { ...tasks[2], gaebAllocations: [{ splitId: "split-og" }] },
    { ...tasks[3], gaebAllocations: [] },
  ];

  const positionFilter = createGaebTaskFilter("position-eg", entries, gaebTasks);
  const titleFilter = createGaebTaskFilter("heading", entries, gaebTasks);

  assert.ok(positionFilter);
  assert.deepEqual([...positionFilter.matchTaskUids], ["room-a-work"]);
  assert.deepEqual([...positionFilter.includedTaskUids], ["room-a-work", "summary"]);
  assert.equal(positionFilter.label, "Baustelleneinrichtung / Einrichten EG");
  assert.ok(titleFilter);
  assert.deepEqual([...titleFilter.matchTaskUids], ["room-a-work", "room-b-work"]);
  assert.deepEqual([...titleFilter.contextTaskUids], ["summary"]);
  assert.equal(createGaebTaskFilter("missing", entries, gaebTasks), null);
  assert.deepEqual(
    [...getGaebEntryIdsForTasks(entries, gaebTasks, new Set(["room-a-work"]))],
    ["position-eg", "heading"],
  );
});
