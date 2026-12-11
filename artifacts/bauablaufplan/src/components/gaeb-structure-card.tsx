import { useEffect, useMemo, useState } from "react";
import { getGetProjectPlanQueryKey, type GaebDocument, type GaebEntry, type GaebQuantitySplit, type ProjectPlan, type ScheduleTask, useUpdateGaebEntries, useUpdateGaebQuantitySplits } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Pencil, Save } from "lucide-react";
import { GaebEntryTree } from "@/components/gaeb-entry-tree";
import { Button } from "@/components/ui/button";
import { getGaebEntryIdsForTasks } from "@/lib/structure-task-filter";

export function GaebStructureCard({
  projectId,
  scheduleRevision,
  document,
  tasks,
  taskFilterUids,
  selectedEntryId,
  onSelectEntry,
}: {
  projectId: string;
  scheduleRevision: string;
  document: GaebDocument | null;
  tasks: ScheduleTask[];
  taskFilterUids: Set<string> | null;
  selectedEntryId: string | null;
  onSelectEntry: (entryId: string) => void;
}) {
  const updateSplits = useUpdateGaebQuantitySplits();
  const updateEntries = useUpdateGaebEntries();
  const queryClient = useQueryClient();
  const entries = document?.entries ?? [];
  const [draftEntries, setDraftEntries] = useState<GaebEntry[]>(entries);
  const [dirty, setDirty] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [revision, setRevision] = useState(scheduleRevision);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const positionCount = draftEntries.filter((entry) => entry.kind === "position").length;
  const visibleEntryIds = useMemo(
    () => taskFilterUids ? getGaebEntryIdsForTasks(draftEntries, tasks, taskFilterUids) : null,
    [draftEntries, tasks, taskFilterUids],
  );
  useEffect(() => {
    if (!dirty) {
      setDraftEntries(entries);
      setRevision(scheduleRevision);
    }
  }, [entries, scheduleRevision, dirty]);

  const saveEntries = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const updated = await updateEntries.mutateAsync({
        projectId,
        data: { expectedRevision: revision, entries: draftEntries },
      });
      queryClient.setQueryData<ProjectPlan>(getGetProjectPlanQueryKey(projectId), updated);
      setDraftEntries(updated.gaebDocument?.entries ?? []);
      setRevision(updated.project.scheduleRevision);
      setDirty(false);
      await queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
    } catch (error) {
      const status = typeof error === "object" && error !== null && "status" in error
        ? (error as { status?: number }).status
        : undefined;
      const responseData = typeof error === "object" && error !== null && "data" in error
        ? (error as { data?: unknown }).data
        : null;
      const responseMessage = typeof responseData === "object" && responseData !== null && "error" in responseData
        ? (responseData as { error?: unknown }).error
        : null;
      setSaveError(status === 409
        ? "Eine andere Person hat den Plan geändert. Laden Sie den aktuellen Stand neu, bevor Sie weiterbearbeiten."
        : typeof responseMessage === "string"
          ? responseMessage
          : "Das Leistungsverzeichnis konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="structure-card structure-gaeb" aria-label="Leistungsverzeichnis">
      <div className="structure-card-head">
        <div className="structure-icon"><ClipboardList size={18} /></div>
        <div className="structure-card-head-copy">
          <h3>Leistungsverzeichnis (LV)</h3>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={`structure-edit-toggle${editMode ? " is-active" : ""}`}
          aria-pressed={editMode}
          disabled={!document}
          title={document ? (editMode ? "Bearbeitung beenden" : "Bearbeitung aktivieren") : "Importieren Sie zuerst ein Leistungsverzeichnis."}
          onClick={() => setEditMode(current => !current)}
          data-testid="button-toggle-edit-gaeb"
        >
          <Pencil size={13}/>{editMode ? "Bearbeitung beenden" : "Bearbeiten"}
        </Button>
      </div>
      {document ? (
        <>
          <GaebEntryTree
            entries={draftEntries}
            title={`Positionen (${positionCount} ${positionCount === 1 ? "Eintrag" : "Einträge"})`}
            testId="saved-gaeb-tree"
            tasks={tasks}
            visibleEntryIds={visibleEntryIds}
            visibleTaskUids={taskFilterUids}
            editableSplits={editMode}
            editableEntries={editMode}
            selectedEntryId={selectedEntryId}
            onSelectEntry={onSelectEntry}
            onEntriesChange={(nextEntries) => {
              setDraftEntries(nextEntries);
              setDirty(true);
              setSaveError("");
            }}
            onSaveSplits={async (entryId, splits: GaebQuantitySplit[]) => {
              const updated = await updateSplits.mutateAsync({
                projectId,
                entryId,
                data: { expectedRevision: revision, splits },
              });
              queryClient.setQueryData<ProjectPlan>(getGetProjectPlanQueryKey(projectId), updated);
              setDraftEntries(current => current.map(entry =>
                entry.id === entryId ? { ...entry, quantitySplits: splits } : entry,
              ));
              setRevision(updated.project.scheduleRevision);
              await queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
            }}
          />
          {(editMode || dirty) && <>
            {dirty && <p className="structure-unsaved-note" role="status">Ungespeicherte Änderungen</p>}
            <Button className="structure-save" onClick={() => void saveEntries()} disabled={!dirty || saving} data-testid="button-save-gaeb">
              <Save size={15}/>{saving ? "Wird gespeichert …" : "Leistungsverzeichnis speichern"}
            </Button>
          </>}
          {saveError && <div className="structure-error" role="alert">
            <span>{saveError}</span>
            {saveError.startsWith("Eine andere Person") && <Button variant="outline" size="sm" onClick={() => {
              setDirty(false);
              setSaveError("");
              void queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
            }}>Plan neu laden</Button>}
          </div>}
        </>
      ) : (
        <div className="structure-empty gaeb-structure-empty" data-testid="saved-gaeb-empty">
          <ClipboardList size={17} />
          <span>Noch kein Leistungsverzeichnis importiert.</span>
        </div>
      )}
    </section>
  );
}
