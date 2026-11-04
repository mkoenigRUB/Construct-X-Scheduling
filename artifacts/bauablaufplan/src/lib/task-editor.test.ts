import assert from "node:assert/strict";
import test from "node:test";
import { buildTaskEditorPayload } from "./task-editor.ts";

test("Vorgangseditor übergibt alle Änderungen für Speichern und erneutes Laden", () => {
  const built = buildTaskEditorPayload({
    name: "  Ausbau  ",
    startDate: "2026-04-03",
    finishDate: "2026-04-18",
    durationDays: "15.5",
    percentComplete: "40",
    isMilestone: false,
    isSummary: false,
    predecessorUids: ["vorheriger-vorgang"],
    wbsNodeId: "psp-a",
    lbsNodeId: "ort-2",
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;

  // Simulate the server response and a fresh GET after the editor closes.
  const persistedPlan = { tasks: [{ uid: "vorgang-2", ...built.data }] };
  const reloadedTask = persistedPlan.tasks[0];
  assert.equal(reloadedTask.name, "Ausbau");
  assert.equal(reloadedTask.startDate, "2026-04-03");
  assert.equal(reloadedTask.finishDate, "2026-04-18");
  assert.equal(reloadedTask.durationDays, 15.5);
  assert.equal(reloadedTask.percentComplete, 40);
  assert.equal(reloadedTask.isMilestone, false);
  assert.deepEqual(reloadedTask.predecessorUids, ["vorheriger-vorgang"]);
  assert.equal(reloadedTask.wbsNodeId, "psp-a");
  assert.equal(reloadedTask.lbsNodeId, "ort-2");
});

test("Vorgangseditor verhindert ungültige Dauer und Fortschrittswerte", () => {
  const result = buildTaskEditorPayload({
    name: "Vorgang",
    startDate: "",
    finishDate: "",
    durationDays: "-1",
    percentComplete: "101",
    isMilestone: false,
    isSummary: false,
    predecessorUids: [],
    wbsNodeId: "",
    lbsNodeId: "",
  });
  assert.deepEqual(result, {
    ok: false,
    error: "Bitte prüfen Sie Dauer und Fortschritt.",
  });
});
