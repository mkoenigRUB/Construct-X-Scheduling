import assert from "node:assert/strict";
import test from "node:test";
import type { StoredGaebEntry, StoredScheduleTask } from "@workspace/db";
import { validateGaebEntries } from "./gaeb-entry-edit.ts";

const entry = (
  id: string,
  parentId: string | null,
  depth: number,
  sortOrder: number,
  kind: StoredGaebEntry["kind"] = "heading",
): StoredGaebEntry => ({
  id,
  parentId,
  depth,
  sortOrder,
  kind,
  ordinalNumber: null,
  label: id,
  shortText: null,
  longText: null,
  quantity: kind === "position" ? 2 : null,
  quantitySplits: [],
  unit: kind === "position" ? "m²" : null,
  positionType: kind === "position" ? "standard" : null,
});

const tasks: StoredScheduleTask[] = [];

test("accepts valid nested titles and positions", () => {
  assert.equal(
    validateGaebEntries([
      entry("title", null, 0, 0),
      entry("position", "title", 1, 1, "position"),
    ], tasks),
    null,
  );
});

test("rejects missing parents, incorrect indentation, and cycles", () => {
  assert.match(
    validateGaebEntries([entry("child", "missing", 1, 0)], tasks) ?? "",
    /nicht vorhandenen/,
  );
  assert.match(
    validateGaebEntries([entry("title", null, 1, 0)], tasks) ?? "",
    /Oberpunkt/,
  );
  assert.match(
    validateGaebEntries([
      entry("parent", "child", 1, 0),
      entry("child", "parent", 2, 1),
    ], tasks) ?? "",
    /Kreis/,
  );
});

test("rejects duplicate identifiers and sort positions", () => {
  assert.match(
    validateGaebEntries([entry("same", null, 0, 0), entry("same", null, 0, 1)], tasks) ?? "",
    /doppelte Eintrags-ID/,
  );
  assert.match(
    validateGaebEntries([entry("first", null, 0, 0), entry("second", null, 0, 0)], tasks) ?? "",
    /Reihenfolge/,
  );
});
