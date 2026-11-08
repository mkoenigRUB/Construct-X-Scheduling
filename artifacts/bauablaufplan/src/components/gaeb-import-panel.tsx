import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetProjectPlanQueryKey,
  useImportProjectGaebX83,
  usePreviewGaebX83Import,
  type GaebDocument,
  type GaebImportPreview,
} from "@workspace/api-client-react";
import {
  ArrowRight,
  Check,
  CircleAlert,
  CloudUpload,
  ShieldCheck,
} from "lucide-react";
import { GaebEntryTree } from "@/components/gaeb-entry-tree";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function IssueList({ preview }: { preview: GaebImportPreview }) {
  if (preview.issues.length === 0) return null;
  return (
    <div className="issue-list">
      {preview.issues.map((issue, index) => (
        <div
          key={`${issue.code}-${index}`}
          className={issue.severity === "error" ? "issue-error" : "issue-warning"}
        >
          <CircleAlert size={15} />
          <span>
            <b>{issue.severity === "error" ? "Fehler" : "Hinweis"}</b>
            {issue.message}
          </span>
        </div>
      ))}
    </div>
  );
}

export function GaebImportPanel({
  projectId,
  projectName,
  document,
  sourceFileName,
  open,
  onOpenChange,
}: {
  projectId: string;
  projectName: string;
  document: GaebDocument | null;
  sourceFileName: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [fileName, setFileName] = useState("");
  const [xmlContent, setXmlContent] = useState("");
  const [preview, setPreview] = useState<GaebImportPreview | null>(null);
  const [localError, setLocalError] = useState("");
  const [replaceDialogOpen, setReplaceDialogOpen] = useState(false);
  const [justImported, setJustImported] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const previewMutation = usePreviewGaebX83Import();
  const importMutation = useImportProjectGaebX83();

  const hasBlockingIssues = preview?.issues.some((issue) => issue.severity === "error") ?? false;

  const onFile = async (file?: File) => {
    setLocalError("");
    setPreview(null);
    setJustImported(false);
    previewMutation.reset();
    importMutation.reset();
    if (!file) return;
    if (!/\.(x83|xml)$/i.test(file.name)) {
      setLocalError("Bitte wählen Sie eine GAEB-X83-Datei (.x83 oder .xml).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setLocalError("Die Datei ist größer als 15 MB. Bitte wählen Sie eine kleinere Datei.");
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error("empty");
      setFileName(file.name);
      setXmlContent(text);
    } catch {
      setFileName("");
      setXmlContent("");
      setLocalError("Die GAEB-Datei konnte nicht gelesen werden.");
    }
  };

  const runPreview = () => {
    setLocalError("");
    if (!fileName || !xmlContent) {
      setLocalError("Bitte wählen Sie zuerst eine GAEB-X83-Datei aus.");
      return;
    }
    previewMutation.mutate(
      { projectId, data: { sourceFileName: fileName, xmlContent } },
      {
        onSuccess: (result) => {
          setPreview(result);
        },
        onError: () =>
          setLocalError(
            "Die Datei konnte nicht geprüft werden. Prüfen Sie, ob es sich um GAEB DA XML 3.3 X83 handelt.",
          ),
      },
    );
  };

  const saveImport = () => {
    if (!preview || hasBlockingIssues) return;
    setLocalError("");
    importMutation.mutate(
      { projectId, data: { sourceFileName: fileName, xmlContent } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
          setPreview(null);
          setFileName("");
          setXmlContent("");
          setReplaceDialogOpen(false);
          setJustImported(true);
        },
        onError: () =>
          setLocalError("Das Leistungsverzeichnis konnte nicht gespeichert werden. Bitte versuchen Sie es erneut."),
      },
    );
  };

  const requestImport = () => {
    if (!preview || hasBlockingIssues) return;
    if (document) setReplaceDialogOpen(true);
    else saveImport();
  };

  const isPreviewing = previewMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="import-dialog-content" data-testid="dialog-gaeb-import">
        <DialogHeader className="import-dialog-header">
          <div className="eyebrow">LEISTUNGSVERZEICHNIS IMPORTIEREN</div>
          <DialogTitle>GAEB DA XML 3.3 · X83</DialogTitle>
          <DialogDescription>
            Importiert das Leistungsverzeichnis getrennt vom Bauablauf. Zeitplan,
            Projektstrukturplan und Ortsstrukturplan bleiben unverändert.
          </DialogDescription>
        </DialogHeader>
        <section className="import-panel gaeb-import-dialog">

      <input
        ref={inputRef}
        type="file"
        accept=".x83,.xml,application/xml,text/xml"
        className="hidden"
        onChange={(event) => {
          void onFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
        data-testid="input-gaeb-file"
      />
      <div className="upload-row">
        <button
          className={`upload-drop ${fileName ? "has-file" : ""}`}
          onClick={() => inputRef.current?.click()}
          data-testid="button-select-gaeb"
          type="button"
        >
          <span className="upload-icon">{fileName ? <Check size={19} /> : <CloudUpload size={20} />}</span>
          <span>
            <b>{fileName || "GAEB-Datei auswählen"}</b>
            <small>{fileName ? "Datei ausgewählt · zum Ändern erneut klicken" : "GAEB DA XML X83 · .x83 oder .xml · maximal 15 MB"}</small>
          </span>
          <span className="browse-file">{fileName ? "Ändern" : "Durchsuchen"} <ArrowRight size={14} /></span>
        </button>
        <Button
          onClick={runPreview}
          disabled={!fileName || isPreviewing}
          data-testid="button-preview-gaeb"
        >
          {isPreviewing ? "Wird geprüft …" : "Datei prüfen"} <ArrowRight size={15} />
        </Button>
      </div>

      {localError && <div className="inline-error" role="alert"><CircleAlert size={16} />{localError}</div>}
      {justImported && (
        <div className="import-success" role="status">
          <Check size={16} /> Leistungsverzeichnis erfolgreich übernommen.
        </div>
      )}

      {preview && (
        <div className="preview-box" data-testid="gaeb-preview">
          <div className="preview-title">
            <div>
              <span className="eyebrow">IMPORT-VORSCHAU</span>
              <h3>{preview.document.projectName || projectName}</h3>
              <small>{preview.sourceFileName} · GAEB 3.3 X83</small>
            </div>
            <div className={hasBlockingIssues ? "issue-error gaeb-validation-badge" : "preview-valid"}>
              {hasBlockingIssues ? <CircleAlert size={15} /> : <Check size={15} />}
              {hasBlockingIssues ? "Prüfung mit Fehlern" : "Prüfung abgeschlossen"}
            </div>
          </div>
          <div className="preview-stats">
            <div><small>LV-Einträge</small><b>{preview.entryCount}</b></div>
            <div><small>Titel</small><b>{preview.headingCount}</b></div>
            <div><small>Positionen</small><b>{preview.positionCount}</b></div>
            <div><small>Währung</small><b>{preview.document.currency || "—"}</b></div>
          </div>
          <IssueList preview={preview} />
          <div className="gaeb-preview-tree">
            <GaebEntryTree
              key={`${preview.sourceFileName}-${preview.entryCount}`}
              entries={preview.document.entries}
              title="Strukturvorschau"
              testId="gaeb-preview-tree"
            />
          </div>
          <div className="preview-actions">
            <span><ShieldCheck size={15} /> Erst nach Ihrer Bestätigung wird das LV gespeichert.</span>
            <Button variant="outline" onClick={() => setPreview(null)} data-testid="button-cancel-gaeb">
              Vorschau schließen
            </Button>
            <Button onClick={requestImport} disabled={hasBlockingIssues || importMutation.isPending} data-testid="button-confirm-gaeb">
              {document ? "Leistungsverzeichnis ersetzen" : "Leistungsverzeichnis übernehmen"} <Check size={15} />
            </Button>
          </div>
        </div>
      )}

      <Dialog open={replaceDialogOpen} onOpenChange={setReplaceDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leistungsverzeichnis ersetzen?</DialogTitle>
            <DialogDescription>
              Das aktuell gespeicherte LV{sourceFileName ? ` aus „${sourceFileName}“` : ""} wird durch
              „{fileName}“ ersetzt. Bauablaufplan, Projektstrukturplan und Ortsstrukturplan bleiben unverändert.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReplaceDialogOpen(false)}>Abbrechen</Button>
            <Button onClick={saveImport} disabled={importMutation.isPending}>
              {importMutation.isPending ? "Wird übernommen …" : "Ersetzen bestätigen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
        </section>
      </DialogContent>
    </Dialog>
  );
}
