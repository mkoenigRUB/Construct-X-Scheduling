import assert from "node:assert/strict";
import test from "node:test";
import type { GaebEntry } from "@workspace/api-client-react";
import {
  getDisplayGaebEntries,
  getExpandableGaebEntryIds,
  getVisibleGaebEntryIds,
} from "./gaeb-tree.ts";

const entry = (
  id: string,
  kind: GaebEntry["kind"],
  parentId: string | null,
  sortOrder: number,
): GaebEntry => ({
  id,
  parentId,
  depth: parentId ? 1 : 0,
  sortOrder,
  kind,
  ordinalNumber: id,
  label: id,
  shortText: id,
  longText: null,
  quantity: null,
  unit: null,
  positionType: null,
});

const sampleEntries = [
  entry("root", "heading", null, 0),
  entry("subheading", "heading", "root", 1),
  entry("position", "position", "subheading", 2),
  entry("remark", "remark", "root", 3),
  entry("next-root", "heading", null, 4),
];

test("initially collapsed GAEB hierarchy shows only top-level entries", () => {
  const displayEntries = getDisplayGaebEntries(sampleEntries);
  assert.deepEqual(
    getVisibleGaebEntryIds(displayEntries, new Set()),
    ["root", "next-root"],
  );
});

test("expanding a title reveals its children one level at a time", () => {
  const displayEntries = getDisplayGaebEntries(sampleEntries);
  assert.deepEqual(getExpandableGaebEntryIds(displayEntries), ["root", "subheading"]);
  assert.deepEqual(
    getVisibleGaebEntryIds(displayEntries, new Set(["root"])),
    ["root", "subheading", "next-root"],
  );
  assert.deepEqual(
    getVisibleGaebEntryIds(displayEntries, new Set(["root", "subheading"])),
    ["root", "subheading", "position", "next-root"],
  );
});

test("the compact hierarchy omits remarks and execution descriptions", () => {
  assert.deepEqual(
    getDisplayGaebEntries(sampleEntries).map((item) => item.kind),
    ["heading", "heading", "position", "heading"],
  );
});
