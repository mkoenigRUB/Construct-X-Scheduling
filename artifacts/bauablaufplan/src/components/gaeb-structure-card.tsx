import { getGetProjectPlanQueryKey, type GaebDocument, type GaebQuantitySplit, type ProjectPlan, type ScheduleTask, useUpdateGaebQuantitySplits } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { GaebEntryTree } from "@/components/gaeb-entry-tree";

export function GaebStructureCard({
  projectId,
  scheduleRevision,
  projectName,
  document,
  sourceFileName,
  importedAt,
  tasks,
}: {
  projectId: string;
  scheduleRevision: string;
  projectName: string;
  document: GaebDocument | null;
  sourceFileName: string | null;
  importedAt: string | null;
  tasks: ScheduleTask[];
}) {
  const updateSplits = useUpdateGaebQuantitySplits();
  const queryClient = useQueryClient();
  const entries = document?.entries ?? [];
  const titleCount = entries.filter((entry) => entry.kind === "heading").length;
  const positionCount = entries.filter((entry) => entry.kind === "position").length;
  const importedDate = importedAt
    ? new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(importedAt))
    : null;

  return (
    <section className="structure-card structure-gaeb" aria-label="Leistungsverzeichnis">
      <div className="structure-card-head">
        <div className="structure-icon"><ClipboardList size={18} /></div>
        <div>
          <span className="eyebrow">GAEB-LEISTUNGSVERZEICHNIS</span>
          <h3>{document?.projectName || projectName}</h3>
          <p>
            {document
              ? `GAEB DA XML ${document.version} · X${document.phase}`
              : "Importieren Sie oben eine GAEB-X83-Datei."}
          </p>
        </div>
      </div>
      {document ? (
        <>
          <div className="structure-toolbar gaeb-structure-meta">
            <span><b>{positionCount}</b> {positionCount === 1 ? "Position" : "Positionen"}</span>
            <span><b>{titleCount}</b> LV-Titel</span>
          </div>
          {(sourceFileName || importedDate) && (
            <p className="gaeb-structure-source">
              {[sourceFileName, importedDate ? `Importiert ${importedDate}` : null].filter(Boolean).join(" · ")}
            </p>
          )}
          <GaebEntryTree
            entries={entries}
            title="Titel und Positionen"
            testId="saved-gaeb-tree"
            tasks={tasks}
            editableSplits
            onSaveSplits={async (entryId, splits: GaebQuantitySplit[]) => {
              const updated = await updateSplits.mutateAsync({
                projectId,
                entryId,
                data: { expectedRevision: scheduleRevision, splits },
              });
              queryClient.setQueryData<ProjectPlan>(getGetProjectPlanQueryKey(projectId), updated);
              await queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
            }}
          />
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
