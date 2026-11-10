import assert from "node:assert/strict";
import test from "node:test";
import type { ScheduleTask } from "@workspace/api-client-react";
import {
  formatDependencyLag,
  getDependencyPresentation,
  getGanttDependencyEdges,
  getVisibleGanttTasks,
} from "./gantt-dependencies.ts";

const makeTask = (
  uid: string,
  outlineLevel: number,
  options: Partial<ScheduleTask> = {},
): ScheduleTask => ({
  uid,
  id: uid,
  outlineNumber: uid,
  outlineLevel,
  name: uid,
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
  predecessorUids: [],
  predecessorRelationships: [],
  wbsNodeId: null,
  lbsNodeId: null,
  ...options,
});

const tasks = [
  makeTask("group", 1, { isSummary: true }),
  makeTask("a", 2),
  makeTask("b", 2, { predecessorUids: ["a"] }),
  makeTask("outside", 1),
];
const positions = new Map([
  ["group", { left: 0, right: 15 }],
  ["a", { left: 20, right: 40 }],
  ["b", { left: 60, right: 80 }],
  ["outside", { left: 10, right: 30 }],
]);

test("Abhängigkeitspfeil läuft vom Vorgängerende zum Nachfolgerbeginn", () => {
  const visible = getVisibleGanttTasks(tasks, new Set());
  const [edge] = getGanttDependencyEdges(tasks, visible, positions, 800, 37);
  assert.deepEqual(edge, {
    key: "a-b",
    predecessorUid: "a",
    successorUid: "b",
    x1: 320,
    y1: 55.5,
    x2: 480,
    y2: 92.5,
    label: "Typ offen",
    description: "Abhängigkeit von a a zu b b: Beziehungstyp nicht festgelegt.",
  });
});

test("Ein- und Ausklappen verwendet sichtbare Zeilen und blendet versteckte Kanten aus", () => {
  const expanded = getVisibleGanttTasks(tasks, new Set());
  const collapsed = getVisibleGanttTasks(tasks, new Set(["group"]));
  assert.deepEqual(expanded.map((task) => task.uid), ["group", "a", "b", "outside"]);
  assert.deepEqual(collapsed.map((task) => task.uid), ["group", "outside"]);
  assert.equal(getGanttDependencyEdges(tasks, collapsed, positions, 800, 37).length, 0);

  const withExternalDependency = tasks.map((task) =>
    task.uid === "outside" ? { ...task, predecessorUids: ["group"] } : task,
  );
  const collapsedWithDependency = getVisibleGanttTasks(
    withExternalDependency,
    new Set(["group"]),
  );
  const [edge] = getGanttDependencyEdges(
    withExternalDependency,
    collapsedWithDependency,
    positions,
    800,
    37,
  );
  assert.equal(edge.key, "group-outside");
  assert.equal(edge.x1, 120);
  assert.equal(edge.x2, 80);
  assert.equal(edge.y1, 18.5);
  assert.equal(edge.y2, 55.5);
});

test("Abhängigkeitspfeile skalieren mit der sichtbaren Zeitachsenbreite", () => {
  const visible = getVisibleGanttTasks(tasks, new Set());
  const wide = getGanttDependencyEdges(tasks, visible, positions, 1000, 37)[0];
  const narrow = getGanttDependencyEdges(tasks, visible, positions, 400, 37)[0];
  assert.equal(wide.x1, 400);
  assert.equal(wide.x2, 600);
  assert.equal(narrow.x1, 160);
  assert.equal(narrow.x2, 240);
  assert.equal(narrow.y1, wide.y1);
  assert.equal(narrow.y2, wide.y2);
});

test("Beziehungsdetails zeigen Typ und lesbaren Zeitabstand", () => {
  const predecessor = makeTask("a", 1, { name: "Rohbau" });
  const successor = makeTask("b", 1, {
    name: "Dach",
    predecessorUids: ["a"],
    predecessorRelationships: [{
      predecessorUid: "a",
      relationshipType: "FinishToStart",
      lag: "P2D",
    }],
  });
  assert.deepEqual(getDependencyPresentation(successor, "a", predecessor), {
    label: "EA · +2 Tage",
    description: "Abhängigkeit von a Rohbau zu b Dach: Ende-Anfang (EA), Zeitabstand +2 Tage.",
  });
  const edge = getGanttDependencyEdges(
    [predecessor, successor],
    [predecessor, successor],
    new Map([
      ["a", { left: 10, right: 30 }],
      ["b", { left: 60, right: 80 }],
    ]),
    800,
    37,
  )[0];
  assert.equal(edge.label, "EA · +2 Tage");
  assert.equal(
    edge.description,
    "Abhängigkeit von a Rohbau zu b Dach: Ende-Anfang (EA), Zeitabstand +2 Tage.",
  );
  assert.equal(formatDependencyLag("-PT8H"), "−8 Std.");
  assert.equal(formatDependencyLag(null), null);
});
