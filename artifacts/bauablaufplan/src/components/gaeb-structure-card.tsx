import { useEffect, useState } from "react";
import { getGetProjectPlanQueryKey, type GaebDocument, type GaebEntry, type GaebQuantitySplit, type ProjectPlan, type ScheduleTask, useUpdateGaebEntries, useUpdateGaebQuantitySplits } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Pencil, Save } from "lucide-react";
import { GaebEntryTree } from "@/components/gaeb-entry-tree";
import { Button } from "@/components/ui/button";

export function GaebStructureCard({
  projectId,
  scheduleRevision,
  projectName,
  document,
  sourceFileName,
  importedAt,
  tasks,
  selectedEntryId,
  onSelectEntry,
}: {
  projectId: string;
  scheduleRevision: string;
  projectName: string;
  document: GaebDocument | null;
  sourceFileName: string | null;
  importedAt: string | null;
  tasks: ScheduleTask[];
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
  const titleCount = entries.filter((entry) => entry.kind === "heading").length;
  const positionCount = entries.filter((entry) => entry.kind === "position").length;
  const importedDate = importedAt
    ? new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(importedAt))
    : null;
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
          <span className="eyebrow">GAEB-LEISTUNGSVERZEICHNIS</span>
          <h3>{document?.projectName || projectName}</h3>
          <p>
            {document
              ? [
                  `GAEB DA XML ${document.version} · X${document.phase}`,
                  sourceFileName,
                  importedDate ? `Importiert ${importedDate}` : null,
                ].filter(Boolean).join(" · ")
              : "Importieren Sie oben eine GAEB-X83-Datei."}
          </p>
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
          <div className="structure-toolbar gaeb-structure-meta">
            <span><b>{positionCount}</b> {positionCount === 1 ? "Position" : "Positionen"}</span>
            <span><b>{titleCount}</b> LV-Titel</span>
          </div>
          <GaebEntryTree
            entries={draftEntries}
            title="Titel und Positionen"
            testId="saved-gaeb-tree"
            tasks={tasks}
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
