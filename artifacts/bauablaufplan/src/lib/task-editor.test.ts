import assert from "node:assert/strict";
import test from "node:test";
import { buildTaskEditorPayload } from "./task-editor.ts";

test("Vorgangseditor übergibt alle Änderungen für Speichern und erneutes Laden", () => {
  const built = buildTaskEditorPayload({
    name: "  Ausbau  ",
    description: "  Beschreibung der Ausbauleistung  ",
    activityStatus: "InProgress",
    startDate: "2026-04-03",
    finishDate: "2026-04-18",
    earliestStart: "2026-04-03T07:00",
    earliestFinish: "2026-04-18T16:00",
    latestStart: "2026-04-05T07:00",
    latestFinish: "2026-04-20T16:00",
    durationDays: "15.5",
    percentComplete: "40",
    isMilestone: false,
    isSummary: false,
    predecessorUids: ["vorheriger-vorgang"],
    predecessorRelationships: [{
      predecessorUid: "vorheriger-vorgang",
      relationshipType: "FinishToStart",
      lag: "P2D",
    }],
    wbsNodeId: "psp-a",
    lbsNodeId: "ort-2",
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  // Simulate the server response and a fresh GET after the editor closes.
  const persistedPlan = { tasks: [{ uid: "vorgang-2", ...built.data }] };
  const reloadedTask = persistedPlan.tasks[0];
  assert.equal(reloadedTask.name, "Ausbau");
  assert.equal(reloadedTask.description, "Beschreibung der Ausbauleistung");
  assert.equal(reloadedTask.activityStatus, "InProgress");
  assert.equal(reloadedTask.startDate, "2026-04-03");
  assert.equal(reloadedTask.finishDate, "2026-04-18");
  assert.ok(reloadedTask.earliestStart);
  assert.equal(new Date(reloadedTask.earliestStart).getHours(), 7);
  assert.ok(reloadedTask.earliestFinish);
  assert.ok(reloadedTask.latestStart);
  assert.ok(reloadedTask.latestFinish);
  assert.equal(reloadedTask.durationDays, 15.5);
  assert.equal(reloadedTask.percentComplete, 40);
  assert.equal(reloadedTask.isMilestone, false);
  assert.deepEqual(reloadedTask.predecessorUids, ["vorheriger-vorgang"]);
  assert.deepEqual(reloadedTask.predecessorRelationships, [{
    predecessorUid: "vorheriger-vorgang",
    relationshipType: "FinishToStart",
    lag: "P2D",
  }]);
  assert.equal(reloadedTask.wbsNodeId, "psp-a");
  assert.equal(reloadedTask.lbsNodeId, "ort-2");
});

test("Vorgangseditor verhindert ungültige Dauer und Fortschrittswerte", () => {
  const result = buildTaskEditorPayload({
    name: "Vorgang",
    description: "",
    activityStatus: "Planned",
    startDate: "",
    finishDate: "",
    earliestStart: "",
    earliestFinish: "",
    latestStart: "",
    latestFinish: "",
    durationDays: "-1",
    percentComplete: "101",
    isMilestone: false,
    isSummary: false,
    predecessorUids: [],
    predecessorRelationships: [],
    wbsNodeId: "",
    lbsNodeId: "",
  });
  assert.deepEqual(result, {
    ok: false,
    error: "Bitte prüfen Sie Dauer, Fortschritt, Zeitangaben und Anordnungsbeziehungen.",
  });
});

test("Vorgangseditor lehnt unvollständige oder ungültige Beziehungsangaben ab", () => {
  const result = buildTaskEditorPayload({
    name: "Vorgang",
    description: "",
    activityStatus: "Planned",
    startDate: "",
    finishDate: "",
    earliestStart: "",
    earliestFinish: "",
    latestStart: "",
    latestFinish: "",
    durationDays: "",
    percentComplete: "0",
    isMilestone: false,
    isSummary: false,
    predecessorUids: ["a"],
    predecessorRelationships: [{
      predecessorUid: "a",
      relationshipType: "FinishToStart",
      lag: "zwei Tage",
    }],
    wbsNodeId: "",
    lbsNodeId: "",
  });
  assert.equal(result.ok, false);
});
