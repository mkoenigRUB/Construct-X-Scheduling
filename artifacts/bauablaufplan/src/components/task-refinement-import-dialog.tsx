import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetDashboardSummaryQueryKey,
  getGetProjectPlanQueryKey,
  getListProjectsQueryKey,
  useImportProjectTaskRefinements,
  usePreviewProjectTaskRefinementImport,
  useRemoveProjectTaskRefinementExample,
  type ScheduleTask,
  type TaskRefinementInputSourceKind,
  type TaskRefinementPreview,
} from "@workspace/api-client-react";
import { Check, CircleAlert, CloudUpload, FileCode2, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const EXAMPLE_FILE = "doppelboden-feinterminplanung-beispiel.json";

function errorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "data" in error) {
    const data = (error as { data?: { error?: string } }).data;
    if (data?.error) return data.error;
  }
  return error instanceof Error ? error.message : fallback;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`));
}

export function TaskRefinementImportDialog({
  projectId,
  scheduleRevision,
  tasks,
  open,
  onOpenChange,
}: {
  projectId: string;
  scheduleRevision: string;
  tasks: ScheduleTask[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [sourceFileName, setSourceFileName] = useState("");
  const [jsonContent, setJsonContent] = useState("");
  const [sourceKind, setSourceKind] = useState<TaskRefinementInputSourceKind>("file");
  const [preview, setPreview] = useState<TaskRefinementPreview | null>(null);
  const [parentAssignments, setParentAssignments] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const previewMutation = usePreviewProjectTaskRefinementImport();
  const importMutation = useImportProjectTaskRefinements();
  const removeExampleMutation = useRemoveProjectTaskRefinementExample();
  const hasExampleImport = tasks.some((task) => task.refinement?.sourceKind === "doppelboden-example");
  const hasErrors = preview?.issues.some((issue) => issue.severity === "error") ?? true;
  const mappingsComplete = !!preview && preview.parentMappings.every((mapping) => {
    const uid = parentAssignments[mapping.sourceActivityIri]
      || (mapping.candidates.length === 1 ? mapping.candidates[0].uid : "");
    return tasks.some((task) => task.uid === uid && !task.isMilestone && !task.refinement);
  });

  const loadFile = async (file: File, kind: TaskRefinementInputSourceKind = "file") => {
    setError("");
    setPreview(null);
    previewMutation.reset();
    if (file.size > 15 * 1024 * 1024) {
      setError("Die JSON-Datei ist größer als 15 MB.");
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error("Die Datei ist leer.");
      setSourceFileName(file.name);
      setJsonContent(text);
      setSourceKind(kind);
      setParentAssignments({});
    } catch {
      setError("Die JSON-Datei konnte nicht gelesen werden.");
    }
  };

  const loadExample = async () => {
    setError("");
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}${EXAMPLE_FILE}`);
      if (!response.ok) throw new Error("Beispieldatei nicht verfügbar.");
      const text = await response.text();
      setSourceFileName(EXAMPLE_FILE);
      setJsonContent(text);
      setSourceKind("doppelboden-example");
      setParentAssignments({});
      previewMutation.mutate(
        { projectId, data: { sourceFileName: EXAMPLE_FILE, jsonContent: text, sourceKind: "doppelboden-example" } },
        { onSuccess: result => setPreview(result), onError: cause => setError(errorMessage(cause, "Das Beispiel konnte nicht geprüft werden.")) },
      );
    } catch (cause) {
      setError(errorMessage(cause, "Das Beispiel konnte nicht geladen werden."));
    }
  };

  const runPreview = () => {
    setError("");
    if (!sourceFileName || !jsonContent) {
      setError("Bitte wählen Sie eine JSON-Datei aus.");
      return;
    }
    previewMutation.mutate(
      { projectId, data: { sourceFileName, jsonContent, sourceKind } },
      {
        onSuccess: result => {
          setPreview(result);
          setParentAssignments(Object.fromEntries(
            result.parentMappings
              .filter(mapping => mapping.candidates.length === 1)
              .map(mapping => [mapping.sourceActivityIri, mapping.candidates[0].uid]),
          ));
        },
        onError: cause => setError(errorMessage(cause, "Die Datei konnte nicht geprüft werden.")),
      },
    );
  };

  const importDetails = () => {
    if (!preview || hasErrors || !mappingsComplete) return;
    setError("");
    importMutation.mutate(
      {
        projectId,
        data: {
          sourceFileName,
          jsonContent,
          sourceKind,
          expectedRevision: scheduleRevision,
          parentAssignments,
        },
      },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
          void queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
          void queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
          toast.success("Feinterminierung wurde übernommen.");
          setPreview(null);
          setJsonContent("");
          setSourceFileName("");
          setError("");
        },
        onError: cause => setError(errorMessage(cause, "Die Detaillierungen konnten nicht übernommen werden.")),
      },
    );
  };

  const removeExample = () => {
    setError("");
    removeExampleMutation.mutate(
      { projectId, data: { expectedRevision: scheduleRevision } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
          void queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
          toast.success("Doppelboden-Beispielvorgänge wurden entfernt.");
          setPreview(null);
          setError("");
        },
        onError: cause => setError(errorMessage(cause, "Die Beispielvorgänge konnten nicht entfernt werden.")),
      },
    );
  };

  const close = () => {
    if (importMutation.isPending || removeExampleMutation.isPending) return;
    setPreview(null);
    setError("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={value => value ? onOpenChange(true) : close()}>
      <DialogContent className="import-dialog-content refinement-import-dialog" data-testid="dialog-task-refinement-import">
        <DialogHeader className="import-dialog-header">
          <div className="eyebrow">FEINTERMINIERUNG IMPORTIEREN</div>
          <DialogTitle>Construct-X JSON</DialogTitle>
          <DialogDescription>
            Untervorgänge werden nach Vorschau und Bestätigung gesperrt in den Terminplan übernommen.
          </DialogDescription>
        </DialogHeader>

        <div className="refinement-upload-actions">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              if (file) void loadFile(file);
              event.currentTarget.value = "";
            }}
            data-testid="input-task-refinement-json"
          />
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} data-testid="button-select-refinement-json">
            <CloudUpload size={15}/>{sourceFileName || "JSON-Datei auswählen"}
          </Button>
          <Button type="button" variant="outline" onClick={loadExample} disabled={previewMutation.isPending} data-testid="button-load-doppelboden-example">
            <FileCode2 size={15}/> Doppelboden-Beispiel laden
          </Button>
          {hasExampleImport && (
            <Button type="button" variant="outline" onClick={removeExample} disabled={removeExampleMutation.isPending} data-testid="button-remove-doppelboden-example">
              {removeExampleMutation.isPending ? <Loader2 size={15} className="animate-spin"/> : <Trash2 size={15}/>}
              Beispiel-Import entfernen
            </Button>
          )}
          <Button type="button" onClick={runPreview} disabled={!jsonContent || previewMutation.isPending} data-testid="button-preview-refinement-import">
            {previewMutation.isPending ? "Wird geprüft …" : "Vorschau anzeigen"}
          </Button>
        </div>

        {error && <div className="inline-error" role="alert"><CircleAlert size={15}/><span>{error}</span></div>}
        {preview && (
          <section className="refinement-preview" data-testid="task-refinement-preview">
            <div className="refinement-preview-heading">
              <div><span className="eyebrow">IMPORTÜBERSICHT</span><h3>{preview.sourceFileName}</h3></div>
              <span className={hasErrors ? "issue-error gaeb-validation-badge" : "preview-valid"}>
                {hasErrors ? <CircleAlert size={14}/> : <Check size={14}/>}
                {hasErrors ? "Import nicht möglich" : `${preview.activities.length} Untervorgänge`}
              </span>
            </div>
            <p className="refinement-scope-note">Es werden nur Vorgänge, Termindaten und Vorgängerbeziehungen übernommen. LV-, PSP-/LBS- und Baustellenobjekte aus dem Paket bleiben unverändert.</p>
            {preview.issues.length > 0 && (
              <div className="issue-list">
                {preview.issues.map((issue, index) => (
                  <div key={`${issue.code}-${index}`} className={issue.severity === "error" ? "issue-error" : "issue-warning"}>
                    <CircleAlert size={14}/><span><b>{issue.severity === "error" ? "Fehler" : "Hinweis"}</b>{issue.message}</span>
                  </div>
                ))}
              </div>
            )}
            {!hasErrors && preview.parentMappings.map(mapping => (
              <label className="refinement-parent-map" key={mapping.sourceActivityIri}>
                <span><b>Zuordnung zu vorhandenem Vorgang</b><small>{mapping.sourceIdentifier || mapping.sourceName} · {mapping.sourceName}</small></span>
                <select
                  value={parentAssignments[mapping.sourceActivityIri] || (mapping.candidates.length === 1 ? mapping.candidates[0].uid : "")}
                  onChange={event => setParentAssignments(current => ({ ...current, [mapping.sourceActivityIri]: event.target.value }))}
                  data-testid={`select-refinement-parent-${mapping.sourceActivityIri}`}
                >
                  <option value="">Vorgang auswählen …</option>
                  {tasks.filter(task => !task.isMilestone && !task.refinement).map(task => (
                    <option value={task.uid} key={task.uid}>{task.outlineNumber || task.id} · {task.name}</option>
                  ))}
                </select>
              </label>
            ))}
            <div className="refinement-activity-list">
              {preview.activities.map(activity => {
                const parent = preview.parentMappings.find(item => item.sourceActivityIri === activity.parentSourceActivityIri);
                const selectedUid = parentAssignments[activity.parentSourceActivityIri]
                  || (parent?.candidates.length === 1 ? parent.candidates[0].uid : "");
                const parentTask = tasks.find(task => task.uid === selectedUid);
                return (
                  <article className="refinement-activity-card" key={activity.sourceActivityIri}>
                    <div><small>{activity.identifier}</small><b>{activity.name}</b><span>Untervorgang von {parentTask?.name || parent?.sourceName || "—"}</span></div>
                    <div className="refinement-activity-meta"><span>{formatDate(activity.startDate)} – {formatDate(activity.finishDate)}</span><span>{activity.activityStatus}{activity.isMilestone ? " · Meilenstein" : ""}</span></div>
                    {activity.description && <p>{activity.description}</p>}
                    {activity.predecessorNames.length > 0 && <small>Vorgänger: {activity.predecessorNames.join(", ")}</small>}
                  </article>
                );
              })}
            </div>
            <div className="refinement-confirmation">
              <span><Check size={14}/> Erst mit „Untervorgänge übernehmen“ wird der Terminplan geändert.</span>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setPreview(null)} data-testid="button-close-refinement-preview">Zurück</Button>
                <Button type="button" onClick={importDetails} disabled={hasErrors || !mappingsComplete || importMutation.isPending} data-testid="button-confirm-refinement-import">
                  {importMutation.isPending ? <Loader2 size={15} className="animate-spin"/> : <Check size={15}/>}
                  {importMutation.isPending ? "Wird übernommen …" : "Untervorgänge übernehmen"}
                </Button>
              </DialogFooter>
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
