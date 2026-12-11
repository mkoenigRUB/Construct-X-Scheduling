import assert from "node:assert/strict";
import test from "node:test";
import {
  createCoordinationTaskFilter,
  getTaskCoordinationStatus,
  type CoordinationDisplayStatus,
} from "./task-coordination-status.ts";

const tasks = [
  { uid: "group", outlineLevel: 1, isSummary: true, coordinationStatus: null, coordinationContractorIds: [] },
  { uid: "a", outlineLevel: 2, isSummary: false, coordinationStatus: null, coordinationContractorIds: [] },
  { uid: "b", outlineLevel: 2, isSummary: false, coordinationStatus: "InCoordination" as const, coordinationContractorIds: ["company-a"] },
  { uid: "c", outlineLevel: 2, isSummary: false, coordinationStatus: null, coordinationContractorIds: [] },
];
const contractors = [
  { id: "company-a", taskUids: ["b", "c"] },
];

test("coordination display status distinguishes assignment from an active request", () => {
  assert.equal(getTaskCoordinationStatus(tasks[0]!, contractors), "unassigned");
  assert.equal(getTaskCoordinationStatus(tasks[1]!, contractors), "unassigned");
  assert.equal(getTaskCoordinationStatus(tasks[2]!, contractors), "in-coordination");
  assert.equal(
    getTaskCoordinationStatus(tasks[2]!, [{ id: "company-b", taskUids: ["b"] }]),
    "assigned",
    "a request to a different company should not color this company's assignment as in coordination",
  );
  assert.equal(getTaskCoordinationStatus(tasks[3]!, contractors), "assigned");
});

test("coordination filter includes matching activities and their summary context", () => {
  const filter = createCoordinationTaskFilter(
    tasks,
    contractors,
    new Set<CoordinationDisplayStatus>(["in-coordination"]),
    null,
  );

  assert.deepEqual([...filter!.matchTaskUids], ["b"]);
  assert.deepEqual([...filter!.includedTaskUids], ["b", "group"]);
  assert.deepEqual([...filter!.contextTaskUids], ["group"]);
});

test("coordination filter intersects an existing structure filter", () => {
  const structureFilter = {
    kind: "wbs" as const,
    nodeId: "wbs-a",
    label: "Innenausbau",
    matchTaskUids: new Set(["a", "b"]),
    includedTaskUids: new Set(["group", "a", "b"]),
    contextTaskUids: new Set(["group"]),
  };
  const filter = createCoordinationTaskFilter(
    tasks,
    contractors,
    new Set<CoordinationDisplayStatus>(["assigned"]),
    structureFilter,
  );

  assert.deepEqual([...filter!.matchTaskUids], []);
  assert.deepEqual([...filter!.includedTaskUids], []);
});

test("no selected coordination filters preserves the existing filter", () => {
  const filter = createCoordinationTaskFilter(tasks, contractors, new Set(), null);
  assert.equal(filter, null);
});
