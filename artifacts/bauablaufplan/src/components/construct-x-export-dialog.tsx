import { useMemo, useState } from "react";
import type {
  BreakdownNode,
  GaebDocument,
  Project,
  ScheduleTask,
} from "@workspace/api-client-react";
import { Download, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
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

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("de-DE");
}

function dateLabel(value: string | null) {
  if (!value) return "Termin offen";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? "Termin offen"
    : new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

export function ConstructXExportDialog({
  project,
  tasks,
  wbsNodes,
  lbsNodes,
  gaebDocument,
}: {
  project: Project;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  gaebDocument: GaebDocument | null;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [baseUri, setBaseUri] = useState(() => defaultConstructXBaseUri(project.id));
  const [selectedTaskUids, setSelectedTaskUids] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  const matches = useMemo(() => {
    const query = normalize(search.trim());
    if (!query) return tasks;
    return tasks.filter((task) => normalize(`${task.outlineNumber ?? task.id} ${task.name}`).includes(query));
  }, [search, tasks]);
  const selection = useMemo(
    () => getConstructXTaskSelection(tasks, selectedTaskUids),
    [tasks, selectedTaskUids],
  );

  const toggleTask = (uid: string) => {
    setError("");
    setSelectedTaskUids((current) => {
      const next = new Set(current);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const selectVisible = () => {
    setError("");
    setSelectedTaskUids((current) => new Set([...current, ...matches.map((task) => task.uid)]));
  };

  const clearSelection = () => {
    setError("");
    setSelectedTaskUids(new Set());
  };

  const download = async () => {
    setIsValidating(true);
    setError("");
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
      const [{ validateConstructXPlanningContext }, { constructXShapeSources }] = await Promise.all([
        import("@/lib/construct-x-validation"),
        import("@/lib/construct-x-shape-sources"),
      ]);
      const validation = await validateConstructXPlanningContext(data, constructXShapeSources);
      if (!validation.conforms) {
        const visibleIssues = validation.issues.map((issue) => `• ${issue}`).join("\n");
        const hiddenIssueCount = validation.totalIssues - validation.issues.length;
        setError(
          `Der Export erfüllt die offiziellen Construct-X-SHACL-Profile nicht (${validation.totalIssues} ${validation.totalIssues === 1 ? "SHACL-Verstoß" : "SHACL-Verstöße"}). Der Download wurde gestoppt.\n${visibleIssues}${hiddenIssueCount > 0 ? `\n• … und ${hiddenIssueCount} weitere` : ""}`,
        );
        return;
      }
      const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], {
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
              Wählen Sie die Vorgänge für einen Construct-X Planning Context aus. Vorgänger und
              übergeordnete Sammelvorgänge werden bei Bedarf als Kontext ergänzt.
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

          <div className="construct-x-task-picker">
            <div className="construct-x-task-picker-toolbar">
              <label className="construct-x-search">
                <Search size={15} />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Vorgänge suchen …"
                  aria-label="Vorgänge im Export suchen"
                  data-testid="input-search-export-tasks"
                />
              </label>
              <div className="construct-x-selection-actions">
                <button type="button" onClick={selectVisible} data-testid="button-select-visible-export-tasks">
                  Sichtbare auswählen
                </button>
                <button type="button" onClick={clearSelection} data-testid="button-clear-export-selection">
                  Auswahl leeren
                </button>
              </div>
            </div>
            <div className="construct-x-task-list" role="group" aria-label="Vorgänge für den JSON-Export">
              {matches.map((task) => (
                <label className="construct-x-task-choice" key={task.uid} data-testid={`export-task-row-${task.uid}`}>
                  <input
                    type="checkbox"
                    checked={selectedTaskUids.has(task.uid)}
                    onChange={() => toggleTask(task.uid)}
                    data-testid={`checkbox-export-task-${task.uid}`}
                  />
                  <span className="construct-x-task-number">{task.outlineNumber || task.id}</span>
                  <span className="construct-x-task-details">
                    <b>{task.name}</b>
                    <small>{dateLabel(task.startDate)} – {dateLabel(task.finishDate)}{task.isSummary ? " · Sammelvorgang" : task.isMilestone ? " · Meilenstein" : ""}</small>
                  </span>
                </label>
              ))}
              {matches.length === 0 && <p className="construct-x-task-empty">Keine passenden Vorgänge gefunden.</p>}
            </div>
            <div className="construct-x-export-summary" role="status" data-testid="construct-x-export-summary">
              <b>{selectedTaskUids.size} ausgewählt</b>
              {selection.primaryTaskUids.size > selectedTaskUids.size && (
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
          </div>

          {error && <div className="construct-x-export-error" role="alert" data-testid="construct-x-export-error" style={{ whiteSpace: "pre-line" }}>{error}</div>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} data-testid="button-cancel-construct-x-export">
              Abbrechen
            </Button>
            <Button
              type="button"
              onClick={download}
              disabled={selectedTaskUids.size === 0 || isValidating}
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
