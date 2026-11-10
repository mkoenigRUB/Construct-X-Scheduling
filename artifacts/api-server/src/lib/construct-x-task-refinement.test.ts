import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { StoredScheduleTask } from "@workspace/db";
import {
  createTaskRefinementImport,
  mergeExistingTaskRefinements,
  parseTaskRefinement,
  removeExampleTaskRefinements,
} from "./construct-x-task-refinement.ts";

const jsonContent = readFileSync(
  new URL("../../../bauablaufplan/public/doppelboden-feinterminplanung-beispiel.json", import.meta.url),
  "utf8",
);
const sourceFileName = "doppelboden-feinterminplanung-beispiel.json";
const parentUid = "existing-a100";
const parentTask = (): StoredScheduleTask => ({
  uid: parentUid,
  id: "A100",
  outlineNumber: "2.4",
  outlineLevel: 2,
  name: "Einbau eines Doppelbodens",
  description: null,
  activityStatus: "Planned",
  startDate: "2027-03-08",
  finishDate: "2027-03-19",
  earliestStart: null,
  earliestFinish: null,
  latestStart: null,
  latestFinish: null,
  durationDays: 11,
  percentComplete: 0,
  isMilestone: false,
  isSummary: false,
  predecessorUids: [],
  predecessorRelationships: [],
  wbsNodeId: "wbs-local",
  lbsNodeId: "lbs-local",
  gaebAllocations: [],
});

test("Construct-X preview imports only child activities and maps their parent", () => {
  const { parsed, response } = parseTaskRefinement(jsonContent, sourceFileName, "doppelboden-example", [parentTask()]);
  assert.equal(response.activities.length, 3);
  assert.equal(response.parentMappings.length, 1);
  assert.equal(response.parentMappings[0].candidates[0].uid, parentUid);
  assert.equal(parsed.relationships.length, 2);
  assert.equal(parsed.issues.some((issue) => issue.severity === "error"), false);
});

test("confirmed import adds locked child activities and preserves dependency links", () => {
  const result = createTaskRefinementImport({
    projectId: "project-id",
    existingTasks: [parentTask()],
    wbsNodes: [{ id: "wbs-local", name: "Doppelboden" }],
    lbsNodes: [{ id: "lbs-local", name: "5. OG" }],
    jsonContent,
    sourceFileName,
    sourceKind: "doppelboden-example",
    parentAssignments: {},
  });
  const parent = result.tasks.find((task) => task.uid === parentUid);
  const children = result.tasks.filter((task) => task.refinement);
  assert.equal(parent?.isSummary, true);
  assert.equal(children.length, 3);
  assert.ok(children.every((task) => task.outlineLevel === 3));
  assert.ok(children.every((task) => task.refinement?.parentUid === parentUid));
  assert.ok(children.every((task) => task.refinement?.sourceKind === "doppelboden-example"));
  assert.equal(children.filter((task) => (task.predecessorRelationships ?? []).length > 0).length, 2);
  assert.ok(children.every((task) => task.wbsNodeId === "wbs-local" && task.lbsNodeId === "lbs-local"));
  const duplicate = parseTaskRefinement(jsonContent, sourceFileName, "doppelboden-example", result.tasks);
  assert.ok(duplicate.parsed.issues.some((issue) => issue.code === "duplicate_activity"));
});

test("removing the example deletes only example activities and restores its parent", () => {
  const sample = createTaskRefinementImport({
    projectId: "project-id",
    existingTasks: [parentTask()],
    wbsNodes: [],
    lbsNodes: [],
    jsonContent,
    sourceFileName,
    sourceKind: "doppelboden-example",
    parentAssignments: {},
  }).tasks;
  const fileTask = {
    ...sample.find((task) => task.refinement)!,
    uid: "file-import",
    refinement: { ...sample.find((task) => task.refinement)!.refinement!, sourceActivityIri: "file-iri", sourceKind: "file" as const, batchId: "file-batch" },
  };
  const result = removeExampleTaskRefinements([...sample, fileTask]);
  assert.equal(result.filter((task) => task.refinement?.sourceKind === "doppelboden-example").length, 0);
  assert.equal(result.some((task) => task.uid === "file-import"), true);
  assert.equal(result.find((task) => task.uid === parentUid)?.isSummary, true);

  const withoutOtherDetails = removeExampleTaskRefinements(sample);
  assert.equal(withoutOtherDetails.find((task) => task.uid === parentUid)?.isSummary, false);
  const parentWithMsChildren = {
    ...parentTask(),
    isSummary: true,
  };
  const merged = mergeExistingTaskRefinements([parentWithMsChildren, {
    ...parentTask(),
    uid: "native-child",
    outlineLevel: 3,
    name: "MS Project Untervorgang",
  }], sample);
  assert.equal(merged.ok, true);
  if (merged.ok) {
    const cleaned = removeExampleTaskRefinements(merged.tasks);
    assert.equal(cleaned.find((task) => task.uid === parentUid)?.isSummary, true);
  }
});

test("MS Project reimport retains details when parent UIDs remain and rejects orphaning", () => {
  const imported = createTaskRefinementImport({
    projectId: "project-id",
    existingTasks: [parentTask()],
    wbsNodes: [],
    lbsNodes: [],
    jsonContent,
    sourceFileName,
    sourceKind: "doppelboden-example",
    parentAssignments: {},
  }).tasks;
  const baseTask = { ...parentTask(), name: "Aktualisierter Rahmentermin" };
  const retained = mergeExistingTaskRefinements([baseTask], imported);
  assert.equal(retained.ok, true);
  if (retained.ok) {
    assert.equal(retained.tasks.filter((task) => task.refinement).length, 3);
    assert.equal(retained.tasks[0].isSummary, true);
  }
  const orphaned = mergeExistingTaskRefinements([{ ...baseTask, uid: "new-parent-uid" }], imported);
  assert.equal(orphaned.ok, false);
  if (!orphaned.ok) assert.match(orphaned.error, /nicht mehr vorhanden/);
});
