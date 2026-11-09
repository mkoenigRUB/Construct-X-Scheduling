import assert from "node:assert/strict";
import test from "node:test";
import type { BreakdownNode, StoredScheduleTask } from "@workspace/db";
import { updateProjectTask, type TaskUpdateInput } from "./project-task-update.ts";

const task = (uid: string, predecessorUids: string[] = []): StoredScheduleTask => ({
  uid,
  id: uid,
  outlineNumber: uid,
  outlineLevel: 1,
  name: `Vorgang ${uid}`,
  description: null,
  activityStatus: "Planned",
  startDate: "2026-01-01",
  finishDate: "2026-01-02",
  earliestStart: null,
  earliestFinish: null,
  latestStart: null,
  latestFinish: null,
  durationDays: 1,
  percentComplete: 0,
  isMilestone: false,
  isSummary: false,
  predecessorUids,
  predecessorRelationships: predecessorUids.map((predecessorUid) => ({
    predecessorUid,
    relationshipType: null,
    lag: null,
  })),
  wbsNodeId: null,
  lbsNodeId: null,
  gaebAllocations: [],
});

const input: TaskUpdateInput = {
  name: "  Geänderte Ausführung  ",
  description: "  Geänderte Leistungsbeschreibung  ",
  activityStatus: "InProgress",
  startDate: "2026-02-10",
  finishDate: "2026-02-16",
  earliestStart: "2026-02-10T06:00:00.000Z",
  earliestFinish: "2026-02-16T07:00:00.000Z",
  latestStart: null,
  latestFinish: null,
  durationDays: 6.5,
  percentComplete: 65,
  isMilestone: false,
  predecessorUids: ["a"],
  predecessorRelationships: [{
    predecessorUid: "a",
    relationshipType: "FinishToStart",
    lag: "P2D",
  }],
  wbsNodeId: "psp-1",
  lbsNodeId: "lbs-1",
  gaebAllocations: [],
};

const wbsNodes: BreakdownNode[] = [{ id: "psp-1", name: "Rohbau", parentId: null }];
const lbsNodes: BreakdownNode[] = [{ id: "lbs-1", name: "Gebäude A", parentId: null }];

test("API task update preserves all editable fields in the saved schedule", () => {
  const result = updateProjectTask([task("a"), task("b")], "b", input, wbsNodes, lbsNodes);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const saved = result.tasks.find((item) => item.uid === "b");
  assert.ok(saved);
  assert.equal(saved.name, "Geänderte Ausführung");
  assert.equal(saved.description, "Geänderte Leistungsbeschreibung");
  assert.equal(saved.activityStatus, "InProgress");
  assert.equal(saved.startDate, "2026-02-10");
  assert.equal(saved.finishDate, "2026-02-16");
  assert.equal(saved.earliestStart, "2026-02-10T06:00:00.000Z");
  assert.equal(saved.earliestFinish, "2026-02-16T07:00:00.000Z");
  assert.equal(saved.durationDays, 6.5);
  assert.equal(saved.percentComplete, 65);
  assert.equal(saved.isMilestone, false);
  assert.deepEqual(saved.predecessorUids, ["a"]);
  assert.deepEqual(saved.predecessorRelationships, [{
    predecessorUid: "a",
    relationshipType: "FinishToStart",
    lag: "P2D",
  }]);
  assert.equal(saved.wbsNodeId, "psp-1");
  assert.equal(saved.lbsNodeId, "lbs-1");
  assert.equal(result.startDate, "2026-01-01");
  assert.equal(result.finishDate, "2026-02-16");
});

test("API rejects incomplete predecessor metadata and invalid lag durations", () => {
  const missingRelationship = updateProjectTask([task("a"), task("b")], "b", {
    ...input,
    predecessorRelationships: [],
  }, wbsNodes, lbsNodes);
  assert.equal(missingRelationship.ok, false);

  const invalidLag = updateProjectTask([task("a"), task("b")], "b", {
    ...input,
    predecessorRelationships: [{
      predecessorUid: "a",
      relationshipType: "FinishToStart",
      lag: "two days",
    }],
  }, wbsNodes, lbsNodes);
  assert.equal(invalidLag.ok, false);
  if (!invalidLag.ok) assert.match(invalidLag.error, /ISO-8601/);
});

test("API rejects unknown, self-referential, and cyclic predecessors", () => {
  const unknown = updateProjectTask([task("a"), task("b")], "b", {
    ...input,
    predecessorUids: ["missing"],
  }, wbsNodes, lbsNodes);
  assert.equal(unknown.ok, false);

  const self = updateProjectTask([task("a"), task("b")], "b", {
    ...input,
    predecessorUids: ["b"],
  }, wbsNodes, lbsNodes);
  assert.equal(self.ok, false);

  const cycle = updateProjectTask([task("a", ["b"]), task("b")], "b", {
    ...input,
    predecessorUids: ["a"],
  }, wbsNodes, lbsNodes);
  assert.equal(cycle.ok, false);
  if (!cycle.ok) assert.match(cycle.error, /Abhängigkeitskreis/);
});

test("API rejects PSP and LBS assignments outside the project", () => {
  const invalidWbs = updateProjectTask([task("a"), task("b")], "b", {
    ...input,
    wbsNodeId: "other-project-node",
  }, wbsNodes, lbsNodes);
  assert.equal(invalidWbs.ok, false);

  const invalidLbs = updateProjectTask([task("a"), task("b")], "b", {
    ...input,
    lbsNodeId: "other-project-place",
  }, wbsNodes, lbsNodes);
  assert.equal(invalidLbs.ok, false);
});

test("API normalizes milestone duration and finish date before saving", () => {
  const result = updateProjectTask([task("a"), task("b")], "b", {
    ...input,
    isMilestone: true,
    durationDays: 3,
    startDate: "2026-03-12",
    finishDate: "2026-03-20",
  }, wbsNodes, lbsNodes);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const saved = result.tasks.find((item) => item.uid === "b");
  assert.equal(saved?.isMilestone, true);
  assert.equal(saved?.durationDays, 0);
  assert.equal(saved?.finishDate, "2026-03-12");
});
