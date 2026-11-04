import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetProjectPlanQueryKey,
  useImportProjectGaebX83,
  usePreviewGaebX83Import,
  type GaebDocument,
  type GaebEntry,
  type GaebImportPreview,
} from "@workspace/api-client-react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CloudUpload,
  FileCode2,
  Layers3,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type GaebNode = GaebEntry & { children: GaebNode[] };

const positionLabels: Record<string, string> = {
  standard: "Standard",
  text: "Text",
  alternative: "Alternative",
  provisional: "Bedarf",
  lump_sum: "Pauschal",
  hourly: "Stundenlohn",
  markup: "Zuschlag",
};

const entryKindLabels = {
  remark: "Hinweis",
  performanceDescription: "Ausführungsbeschreibung",
};

function buildTree(entries: GaebEntry[]): GaebNode[] {
  const nodes = new Map<string, GaebNode>();
  for (const entry of [...entries].sort((a, b) => a.sortOrder - b.sortOrder)) {
    nodes.set(entry.id, { ...entry, children: [] });
  }
  const roots: GaebNode[] = [];
  for (const entry of [...entries].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const node = nodes.get(entry.id);
    if (!node) continue;
    const parent = entry.parentId ? nodes.get(entry.parentId) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

function GaebEntryRows({
  entries,
  expanded,
  onToggle,
}: {
  entries: GaebEntry[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
}) {
  const tree = useMemo(() => buildTree(entries), [entries]);
  const quantityFormatter = useMemo(
    () => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }),
    [],
  );

  const renderNodes = (nodes: GaebNode[]) =>
    nodes.map((node) => {
      const canExpand = node.children.length > 0;
      const isExpanded = expanded.has(node.id);
      const label =
        node.kind === "remark" || node.kind === "performanceDescription"
          ? entryKindLabels[node.kind]
          : node.label;
      const typeLabel = node.positionType ? positionLabels[node.positionType] : null;
      const showLongText = node.longText && node.longText !== node.shortText;

      return (
        <div className={`gaeb-entry gaeb-entry-${node.kind}`} key={node.id}>
          <div className="gaeb-entry-line">
            <div
              className="gaeb-entry-primary"
              style={{ paddingLeft: `${Math.min(node.depth, 8) * 17}px` }}
            >
              <span className="gaeb-ordinal">{node.ordinalNumber ?? "—"}</span>
              <div className="gaeb-entry-copy">
                <div className="gaeb-entry-label">
                  {canExpand ? (
                    <button
                      type="button"
                      className="gaeb-toggle"
                      aria-label={isExpanded ? `${label} zuklappen` : `${label} aufklappen`}
                      aria-expanded={isExpanded}
                      onClick={() => onToggle(node.id)}
                    >
                      {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                  ) : (
                    <span className="gaeb-toggle-spacer" />
                  )}
                  <strong>{label}</strong>
                  {typeLabel && <span className="gaeb-type-tag">{typeLabel}</span>}
                </div>
                {node.kind !== "heading" && node.shortText && node.shortText !== label && (
                  <p className="gaeb-short-text">{node.shortText}</p>
                )}
                {showLongText && (
                  <details className="gaeb-long-text">
                    <summary>Langtext anzeigen</summary>
                    <p>{node.longText}</p>
                  </details>
                )}
              </div>
            </div>
            <div className="gaeb-quantity">
              {node.quantity === null ? "—" : quantityFormatter.format(node.quantity)}
              {node.unit && <small>{node.unit}</small>}
            </div>
          </div>
          {canExpand && isExpanded && <div className="gaeb-entry-children">{renderNodes(node.children)}</div>}
        </div>
      );
    });

  return <div className="gaeb-entry-list">{renderNodes(tree)}</div>;
}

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
  importedAt,
}: {
  projectId: string;
  projectName: string;
  document: GaebDocument | null;
  sourceFileName: string | null;
  importedAt: string | null;
}) {
  const [fileName, setFileName] = useState("");
  const [xmlContent, setXmlContent] = useState("");
  const [preview, setPreview] = useState<GaebImportPreview | null>(null);
  const [localError, setLocalError] = useState("");
  const [replaceDialogOpen, setReplaceDialogOpen] = useState(false);
  const [justImported, setJustImported] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const previewMutation = usePreviewGaebX83Import();
  const importMutation = useImportProjectGaebX83();

  const activeDocument = preview?.document ?? document;
  const activeEntries = activeDocument?.entries ?? [];
  const expandableIds = useMemo(
    () =>
      activeEntries
        .filter((entry) => entry.kind === "heading" && activeEntries.some((child) => child.parentId === entry.id))
        .map((entry) => entry.id),
    [activeEntries],
  );
  const hasBlockingIssues = preview?.issues.some((issue) => issue.severity === "error") ?? false;

  const onFile = async (file?: File) => {
    setLocalError("");
    setPreview(null);
    setJustImported(false);
    setExpanded(new Set());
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
          setExpanded(new Set());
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
          setExpanded(new Set());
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

  const toggleEntry = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setExpanded((current) =>
      current.size === expandableIds.length ? new Set() : new Set(expandableIds),
    );
  };

  const savedHeadingCount = document?.entries.filter((entry) => entry.kind === "heading").length ?? 0;
  const savedPositionCount = document?.entries.filter((entry) => entry.kind === "position").length ?? 0;
  const isPreviewing = previewMutation.isPending;

  return (
    <section className="gaeb-panel content-panel">
      <div className="import-head">
        <div>
          <div className="eyebrow">LEISTUNGSVERZEICHNIS</div>
          <h2>GAEB DA XML 3.3 · X83</h2>
          <p>
            Importiert das Leistungsverzeichnis getrennt vom Bauablauf. Zeitplan,
            Projektstrukturplan und Ortsstrukturplan bleiben unverändert.
          </p>
        </div>
        <div className="xml-badge"><FileCode2 size={17} /> .X83</div>
      </div>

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
            <div className="gaeb-tree-toolbar">
              <b>Strukturvorschau</b>
              <button type="button" onClick={toggleAll}>
                {expanded.size === expandableIds.length && expandableIds.length > 0 ? "Alle zuklappen" : "Alle Titel einblenden"}
              </button>
            </div>
            <GaebEntryRows entries={preview.document.entries} expanded={expanded} onToggle={toggleEntry} />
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

      {document && (
        <div className="gaeb-current" data-testid="saved-gaeb">
          <div className="gaeb-current-heading">
            <div>
              <div className="eyebrow">GESPEICHERTES LEISTUNGSVERZEICHNIS</div>
              <h3>{document.projectName || projectName}</h3>
              <p>{sourceFileName || "GAEB-Import"}{importedAt ? ` · importiert am ${new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(importedAt))}` : ""}</p>
            </div>
            <div className="gaeb-current-count"><Layers3 size={16} /> {savedPositionCount} Positionen</div>
          </div>
          <div className="gaeb-tree-toolbar">
            <b>Leistungsverzeichnis-Struktur</b>
            <button type="button" onClick={toggleAll}>
              {expanded.size === expandableIds.length && expandableIds.length > 0 ? "Alle zuklappen" : "Alle Titel einblenden"}
            </button>
          </div>
          <GaebEntryRows entries={document.entries} expanded={expanded} onToggle={toggleEntry} />
          {savedHeadingCount === 0 && savedPositionCount === 0 && (
            <p className="gaeb-empty">Das gespeicherte Leistungsverzeichnis enthält keine Titel oder Positionen.</p>
          )}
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
  );
}
