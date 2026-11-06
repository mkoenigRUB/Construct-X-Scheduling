import assert from "node:assert/strict";
import test from "node:test";
import type { GaebQuantitySplit, StoredGaebDocument, StoredScheduleTask } from "@workspace/db";
import { validateQuantitySplits, validateTaskGaebAllocations } from "./gaeb-quantity-links.ts";

const split: GaebQuantitySplit = { id: "split-1", label: "Erdgeschoss", quantity: 60 };
const document: StoredGaebDocument = {
  version: "3.3",
  schemaDate: null,
  phase: "83",
  projectName: "Test",
  projectNumber: null,
  currency: "EUR",
  openingDate: null,
  constructionStartDate: null,
  constructionFinishDate: null,
  entries: [{
    id: "position-1",
    parentId: null,
    depth: 0,
    sortOrder: 0,
    kind: "position",
    ordinalNumber: "01.0010",
    label: "Estrich",
    shortText: "Estrich",
    longText: null,
    quantity: 100,
    quantitySplits: [split],
    unit: "m²",
    positionType: "standard",
  }],
};
const task = (uid: string, allocations: StoredScheduleTask["gaebAllocations"] = []): StoredScheduleTask => ({
  uid,
  id: uid,
  outlineNumber: uid,
  outlineLevel: 1,
  name: uid,
  startDate: null,
  finishDate: null,
  durationDays: null,
  percentComplete: 0,
  isMilestone: false,
  isSummary: false,
  predecessorUids: [],
  wbsNodeId: null,
  lbsNodeId: null,
  gaebAllocations: allocations,
});

test("quantity splits cannot exceed their GAEB position or reduce allocated quantities", () => {
  assert.match(validateQuantitySplits(100, [
    split,
    { id: "split-2", label: "Obergeschoss", quantity: 50 },
  ], [] ) ?? "", /Positionsmenge/);
  assert.match(validateQuantitySplits(100, [split, { ...split }], []) ?? "", /doppelte ID/);
  assert.match(validateQuantitySplits(100, [{ ...split, quantity: 40 }], [
    task("task-a", [{ splitId: split.id, quantity: 50 }]),
  ]) ?? "", /bereits mit einer größeren Menge/);
  assert.equal(validateQuantitySplits(100, [split], []), null);
});

test("task split allocations are valid, unique, and capped across all tasks", () => {
  assert.equal(validateTaskGaebAllocations([
    task("task-a"),
    task("task-b", [{ splitId: split.id, quantity: 20 }]),
  ], "task-a", [{ splitId: split.id, quantity: 40 }], document), null);
  assert.match(validateTaskGaebAllocations([
    task("task-a"),
    task("task-b", [{ splitId: split.id, quantity: 20 }]),
  ], "task-a", [{ splitId: split.id, quantity: 41 }], document) ?? "", /überschreiten/);
  assert.match(validateTaskGaebAllocations([task("task-a")], "task-a", [
    { splitId: "missing", quantity: 1 },
  ], document) ?? "", /nicht vorhandenen Mengensplit/);
  assert.match(validateTaskGaebAllocations([task("task-a")], "task-a", [
    { splitId: split.id, quantity: 1 },
    { splitId: split.id, quantity: 1 },
  ], document) ?? "", /nur einmal/);
});

test("summary tasks and milestones cannot receive quantity splits", () => {
  assert.match(validateTaskGaebAllocations([
    { ...task("summary"), isSummary: true },
  ], "summary", [{ splitId: split.id, quantity: 10 }], document) ?? "", /normalen Vorgängen/);
  assert.match(validateTaskGaebAllocations([
    { ...task("milestone"), isMilestone: true },
  ], "milestone", [{ splitId: split.id, quantity: 10 }], document) ?? "", /normalen Vorgängen/);
});
