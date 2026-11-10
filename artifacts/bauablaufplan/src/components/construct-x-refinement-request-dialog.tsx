import { useMemo, useState } from "react";
import type {
  BreakdownNode,
  GaebDocument,
  Project,
  ScheduleTask,
} from "@workspace/api-client-react";
import { Download, Loader2, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConstructXJsonPreview } from "@/components/construct-x-json-preview";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  buildConstructXPlanningContext,
  constructXRefinementRequestFileName,
  defaultConstructXBaseUri,
} from "@/lib/construct-x-export";

const DEFAULT_REQUEST_MESSAGE =
  "Bitte erstellen Sie eine Feinterminierung der ausgewählten Vorgänge als ausführbare Untervorgänge. Verweisen Sie jeden neuen Vorgang mit conx-cs:isSubActivityOf auf die IRI des jeweiligen Ausgangsvorgangs.";

export function ConstructXRefinementRequestDialog({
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
  const [message, setMessage] = useState(DEFAULT_REQUEST_MESSAGE);
  const [error, setError] = useState("");
  const [isValidating, setIsValidating] = useState(false);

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
        purpose: "refinement-request",
        refinementRequestMessage: message,
      });
      return { data, source: `${JSON.stringify(data, null, 2)}\n`, error: "" };
    } catch (cause) {
      return {
        data: null,
        source: "",
        error: cause instanceof Error
          ? cause.message
          : "Die Anfragevorschau konnte nicht erstellt werden.",
      };
    }
  }, [project, tasks, wbsNodes, lbsNodes, gaebDocument, selectedTaskUids, baseUri, message]);

  const download = async () => {
    if (!preview.data) {
      setError(preview.error || "Die Anfragevorschau konnte nicht erstellt werden.");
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
          `Die Anfrage erfüllt die offiziellen Construct-X-SHACL-Profile nicht (${validation.totalIssues} ${validation.totalIssues === 1 ? "SHACL-Verstoß" : "SHACL-Verstöße"}). Der Download wurde gestoppt.\n${visibleIssues}${hiddenIssueCount > 0 ? `\n• … und ${hiddenIssueCount} weitere` : ""}`,
        );
        return;
      }

      const blob = new Blob([preview.source], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = constructXRefinementRequestFileName(project.name);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setError("");
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Die Anfrage konnte nicht erstellt werden.");
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={selectedTaskUids.size === 0}
        title={selectedTaskUids.size === 0 ? "Markieren Sie zuerst Vorgänge im Gantt oder Netzplan." : undefined}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
        data-testid="button-open-refinement-request-export"
      >
        <MessageSquareText size={14} /> Feinterminierung anfragen
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="construct-x-export-dialog" data-testid="dialog-refinement-request-export">
          <DialogHeader>
            <div className="eyebrow">CONSTRUCT-X · ANFRAGE</div>
            <DialogTitle>Feinterminierung anfragen</DialogTitle>
          </DialogHeader>

          <div className="construct-x-uri-field">
            <label htmlFor="refinement-request-base-uri">Basis-URI des Anfragepakets</label>
            <input
              id="refinement-request-base-uri"
              type="url"
              value={baseUri}
              onChange={(event) => {
                setBaseUri(event.target.value);
                setError("");
              }}
              data-testid="input-refinement-request-base-uri"
            />
          </div>

          <div className="construct-x-uri-field">
            <label htmlFor="refinement-request-message">Nachricht</label>
            <textarea
              id="refinement-request-message"
              className="construct-x-refinement-request-message"
              value={message}
              onChange={(event) => {
                setMessage(event.target.value);
                setError("");
              }}
              data-testid="input-refinement-request-message"
            />
          </div>

          {preview.source
            ? <ConstructXJsonPreview source={preview.source}/>
            : <div className="construct-x-export-error" role="alert" data-testid="refinement-request-preview-error">{preview.error}</div>}
          {error && <div className="construct-x-export-error" role="alert" data-testid="refinement-request-export-error" style={{ whiteSpace: "pre-line" }}>{error}</div>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              data-testid="button-cancel-refinement-request-export"
            >
              Abbrechen
            </Button>
            <Button
              type="button"
              onClick={download}
              disabled={selectedTaskUids.size === 0 || isValidating || !preview.data}
              data-testid="button-download-refinement-request-json"
            >
              {isValidating ? <Loader2 size={15} className="animate-spin"/> : <Download size={15}/>}
              {isValidating ? "Profile werden geprüft …" : "Anfrage herunterladen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
