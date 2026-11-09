import { useMemo, useState } from "react";
import type {
  BreakdownNode,
  GaebDocument,
  Project,
  ScheduleTask,
} from "@workspace/api-client-react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConstructXJsonPreview } from "@/components/construct-x-json-preview";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  buildConstructXPlanningContext,
  constructXExportFileName,
  defaultConstructXBaseUri,
  getConstructXTaskSelection,
} from "@/lib/construct-x-export";

export function ConstructXExportDialog({
  project,
  tasks,
  wbsNodes,
  lbsNodes,
  gaebDocument,
  selectedTaskUids,
}: {
  project: Project;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  gaebDocument: GaebDocument | null;
  selectedTaskUids: Set<string>;
}) {
  const [open, setOpen] = useState(false);
  const [baseUri, setBaseUri] = useState(() => defaultConstructXBaseUri(project.id));
  const [error, setError] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  const selection = useMemo(
    () => getConstructXTaskSelection(
      tasks,
      selectedTaskUids.size === 0 ? tasks.map((task) => task.uid) : selectedTaskUids,
    ),
    [tasks, selectedTaskUids],
  );
  const preview = useMemo(() => {
    try {
      const data = buildConstructXPlanningContext({
        project,
        tasks,
        wbsNodes,
        lbsNodes,
        gaebDocument,
        selectedTaskUids,
        baseUri,
      });
      return { data, source: `${JSON.stringify(data, null, 2)}\n`, error: "" };
    } catch (cause) {
      return {
        data: null,
        source: "",
        error: cause instanceof Error ? cause.message : "Die JSON-Vorschau konnte nicht erstellt werden.",
      };
    }
  }, [project, tasks, wbsNodes, lbsNodes, gaebDocument, selectedTaskUids, baseUri]);

  const download = async () => {
    if (!preview.data) {
      setError(preview.error || "Die JSON-Vorschau konnte nicht erstellt werden.");
      return;
    }
    setIsValidating(true);
    setError("");
    try {
      const [{ validateConstructXPlanningContext }, { constructXShapeSources }] = await Promise.all([
        import("@/lib/construct-x-validation"),
        import("@/lib/construct-x-shape-sources"),
      ]);
      const validation = await validateConstructXPlanningContext(preview.data, constructXShapeSources);
      if (!validation.conforms) {
        const visibleIssues = validation.issues.map((issue) => `• ${issue}`).join("\n");
        const hiddenIssueCount = validation.totalIssues - validation.issues.length;
        setError(
          `Der Export erfüllt die offiziellen Construct-X-SHACL-Profile nicht (${validation.totalIssues} ${validation.totalIssues === 1 ? "SHACL-Verstoß" : "SHACL-Verstöße"}). Der Download wurde gestoppt.\n${visibleIssues}${hiddenIssueCount > 0 ? `\n• … und ${hiddenIssueCount} weitere` : ""}`,
        );
        return;
      }
      const blob = new Blob([preview.source], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = constructXExportFileName(project.name);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setError("");
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Der Construct-X-Export konnte nicht erstellt werden.");
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={tasks.length === 0}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        data-testid="button-open-construct-x-export"
      >
        <Download size={15} /> JSON exportieren
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="construct-x-export-dialog" data-testid="dialog-construct-x-export">
          <DialogHeader>
            <div className="eyebrow">CONSTRUCT-X · DATENAUSTAUSCH</div>
            <DialogTitle>Vorgänge als JSON exportieren</DialogTitle>
            <DialogDescription>
              Markieren Sie Vorgänge direkt im Gantt oder Netzplan. Wenn nichts markiert ist, wird
              der gesamte Plan exportiert. Vorgänger und übergeordnete Sammelvorgänge werden bei
              Bedarf als Kontext ergänzt.
            </DialogDescription>
          </DialogHeader>

          <div className="construct-x-uri-field">
            <label htmlFor="construct-x-base-uri">Basis-URI der Projektdaten</label>
            <input
              id="construct-x-base-uri"
              type="url"
              value={baseUri}
              onChange={(event) => {
                setBaseUri(event.target.value);
                setError("");
              }}
              data-testid="input-construct-x-base-uri"
            />
            <p>
              Die voreingestellte .example-Adresse ist ein Platzhalter. Für den Austausch bitte
              durch eine URI aus Ihrem Datenraum ersetzen.
            </p>
          </div>

          <div className="construct-x-export-summary" role="status" data-testid="construct-x-export-summary">
            <b>
              {selectedTaskUids.size === 0
                ? `Keine Vorgänge markiert – der gesamte Plan mit ${tasks.length} Vorgängen wird exportiert.`
                : `${selectedTaskUids.size} ${selectedTaskUids.size === 1 ? "Vorgang" : "Vorgänge"} für den Export markiert.`}
            </b>
            {selectedTaskUids.size > 0 && selection.primaryTaskUids.size > selectedTaskUids.size && (
              <span>{selection.primaryTaskUids.size - selectedTaskUids.size} Untervorgänge ausgewählter Sammelvorgänge werden mit exportiert.</span>
            )}
            <span>
              {selection.contextTaskUids.size
                ? `Zusätzlich ${selection.contextTaskUids.size} Kontextvorgänge (Vorgänger und Sammelvorgänge).`
                : "Zusätzliche Vorgänger oder Sammelvorgänge werden automatisch ergänzt."}
            </span>
            <span>Vor dem Download werden die offiziellen Construct-X-Core- und Verknüpfungsprofile per SHACL geprüft.</span>
            <span>PSP-/LBS-Pfade, Fortschrittsstand und zugeordnete LV-Mengensplits werden übernommen.</span>
            <span>Der Ausführungsstand wird aus dem Fortschritt abgeleitet: 0 % = geplant, 1–99 % = angefangen, 100 % = beendet.</span>
            <span>Dauer in Arbeitstagen ist in den verwendeten Ontologien nicht definiert und wird nicht ergänzt.</span>
            {!gaebDocument && <span>Für dieses Projekt ist kein Leistungsverzeichnis hinterlegt.</span>}
          </div>

          {preview.source
            ? <ConstructXJsonPreview source={preview.source}/>
            : <div className="construct-x-export-error" role="alert" data-testid="construct-x-preview-error">{preview.error}</div>}
          {error && <div className="construct-x-export-error" role="alert" data-testid="construct-x-export-error" style={{ whiteSpace: "pre-line" }}>{error}</div>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} data-testid="button-cancel-construct-x-export">
              Abbrechen
            </Button>
            <Button
              type="button"
              onClick={download}
              disabled={tasks.length === 0 || isValidating || !preview.data}
              data-testid="button-download-construct-x-json"
            >
              {isValidating ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              {isValidating ? "Profile werden geprüft …" : "JSON herunterladen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
