import assert from "node:assert/strict";
import test from "node:test";
import type { BreakdownNode, StoredScheduleTask } from "@workspace/db";
import { updateProjectTaskEdit } from "./project-task-edit.ts";

const tasks: StoredScheduleTask[] = [
  {
    uid: "task-a",
    id: "a",
    outlineNumber: "1",
    outlineLevel: 1,
    name: "Vorgang A",
    startDate: "2026-01-01",
    finishDate: "2026-01-02",
    durationDays: 1,
    percentComplete: 0,
    isMilestone: false,
    isSummary: false,
    predecessorUids: [],
    wbsNodeId: "wbs-old",
    lbsNodeId: null,
    gaebAllocations: [],
  },
];
const wbsNodes: BreakdownNode[] = [{ id: "wbs-old", name: "Alt", parentId: null }];
const lbsNodes: BreakdownNode[] = [];
const edit = {
  name: "Neuer Vorgang",
  description: "Zusätzliche Termininformationen",
  activityStatus: "InProgress" as const,
  startDate: "2026-02-01",
  finishDate: "2026-02-03",
  earliestStart: null,
  earliestFinish: null,
  latestStart: null,
  latestFinish: null,
  durationDays: 2,
  percentComplete: 50,
  isMilestone: false,
  predecessorUids: ["unknown-task"],
  predecessorRelationships: [{
    predecessorUid: "unknown-task",
    relationshipType: "FinishToStart" as const,
    lag: null,
  }],
  wbsNodeId: "wbs-new",
  lbsNodeId: null,
  gaebAllocations: [],
  wbsStructure: {
    nodes: [{ id: "wbs-new", name: "Neu", parentId: null }],
    assignments: { "task-a": "wbs-new" },
  },
};

test("failed task validation leaves combined structure and assignment edit unapplied", () => {
  const beforeTasks = structuredClone(tasks);
  const beforeWbsNodes = structuredClone(wbsNodes);

  const result = updateProjectTaskEdit(
    tasks,
    wbsNodes,
    lbsNodes,
    "task-a",
    edit,
  );

  assert.deepEqual(result, {
    ok: false,
    error: "Eine Vorgängerbeziehung verweist auf einen ungültigen Vorgang.",
  });
  assert.deepEqual(tasks, beforeTasks);
  assert.deepEqual(wbsNodes, beforeWbsNodes);
});

test("valid task edit returns its assignments and structures as one update", () => {
  const result = updateProjectTaskEdit(
    tasks,
    wbsNodes,
    lbsNodes,
    "task-a",
    { ...edit, predecessorUids: [], predecessorRelationships: [] },
  );

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.tasks[0].name, "Neuer Vorgang");
  assert.equal(result.tasks[0].wbsNodeId, "wbs-new");
  assert.deepEqual(result.wbsNodes, [{ id: "wbs-new", name: "Neu", parentId: null }]);
});
