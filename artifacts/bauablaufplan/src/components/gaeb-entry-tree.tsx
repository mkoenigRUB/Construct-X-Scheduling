import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { GaebEntry, GaebQuantitySplit, ScheduleTask } from "@workspace/api-client-react";
import { Check, ChevronDown, ChevronRight, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  buildGaebTree,
  getDisplayGaebEntries,
  getExpandableGaebEntryIds,
  type GaebTreeNode,
} from "@/lib/gaeb-tree";

const positionLabels: Record<string, string> = {
  standard: "Standard",
  text: "Text",
  alternative: "Alternative",
  provisional: "Bedarf",
  lump_sum: "Pauschal",
  hourly: "Stundenlohn",
  markup: "Zuschlag",
};

type EntryFormValues = {
  kind: "heading" | "position";
  ordinalNumber: string;
  label: string;
  shortText: string;
  quantity: string;
  unit: string;
  positionType: NonNullable<GaebEntry["positionType"]>;
};

type EntryDialogState =
  | { mode: "edit"; entry: GaebEntry }
  | { mode: "add"; parentId: string | null };

const emptyEntryForm = (kind: EntryFormValues["kind"] = "heading"): EntryFormValues => ({
  kind,
  ordinalNumber: "",
  label: "",
  shortText: "",
  quantity: "",
  unit: "",
  positionType: "standard",
});

function normalizeEntryOrder(entries: GaebEntry[]) {
  return [...entries]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((entry, sortOrder) => ({ ...entry, sortOrder }));
}

function QuantitySplits({
  node,
  tasks,
  visibleTaskUids,
  editable,
  onSave,
}: {
  node: GaebTreeNode;
  tasks: ScheduleTask[];
  visibleTaskUids: Set<string> | null;
  editable: boolean;
  onSave?: (entryId: string, splits: GaebQuantitySplit[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<GaebQuantitySplit[]>(node.quantitySplits ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const formatter = useMemo(() => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }), []);
  useEffect(() => setDraft(node.quantitySplits ?? []), [node.quantitySplits]);
  const allocations = new Map<string, { taskUid: string; taskName: string; quantity: number }[]>();
  for (const task of tasks) {
    for (const allocation of task.gaebAllocations ?? []) {
      const split = allocations.get(allocation.splitId) ?? [];
      split.push({ taskUid: task.uid, taskName: task.name, quantity: allocation.quantity });
      allocations.set(allocation.splitId, split);
    }
  }
  if (!editable && !(node.quantitySplits?.length)) return null;

  const addSplit = () => setDraft(current => [...current, { id: crypto.randomUUID(), label: "", quantity: 0 }]);
  const updateSplit = (id: string, field: "label" | "quantity", value: string) =>
    setDraft(current => current.map(split => split.id === id
      ? { ...split, [field]: field === "quantity" ? (value === "" ? 0 : Number(value)) : value }
      : split));

  return <div className="gaeb-splits" data-testid={`gaeb-splits-${node.id}`}>
    {node.quantitySplits?.length ? node.quantitySplits.map(split => {
      const allLinked = allocations.get(split.id) ?? [];
      const linked = allLinked.filter(item => !visibleTaskUids || visibleTaskUids.has(item.taskUid));
      return <div className="gaeb-split-row" key={split.id}>
        <span><b>{split.label}</b><small>{formatter.format(split.quantity)} {node.unit || ""}</small></span>
        {linked.length ? <small className="gaeb-split-links">{linked.map(link => `${link.taskName} (${formatter.format(link.quantity)} ${node.unit || ""})`).join(" · ")}</small> : <small className="gaeb-split-unassigned">{allLinked.length ? "Kein ausgewählter Vorgang zugeordnet" : "Noch keinem Vorgang zugeordnet"}</small>}
      </div>;
    }) : <small className="gaeb-split-unassigned">Noch keine Mengensplits angelegt</small>}
    {editable && !editing && <button type="button" className="gaeb-split-edit" onClick={() => { setDraft(node.quantitySplits ?? []); setError(""); setEditing(true); }} data-testid={`button-edit-splits-${node.id}`}>
      <Pencil size={12}/> {node.quantitySplits?.length ? "Mengensplits bearbeiten" : "Mengensplits anlegen"}
    </button>}
    {editing && <div className="gaeb-split-editor">
      <div className="gaeb-split-editor-head"><b>Mengensplits</b><span>Positionsmenge: {node.quantity === null ? "—" : `${formatter.format(node.quantity)} ${node.unit || ""}`}</span></div>
      {draft.map((split, index) => {
        const assigned = (allocations.get(split.id) ?? []).reduce((sum, item) => sum + item.quantity, 0);
        return <div className="gaeb-split-input-row" key={split.id}>
          <Input aria-label={`Bezeichnung Mengensplit ${index + 1}`} placeholder="Bereich, Raum oder Abschnitt" maxLength={120} value={split.label} disabled={!editable || saving} onChange={event => updateSplit(split.id, "label", event.target.value)} data-testid={`input-split-label-${node.id}-${index}`}/>
          <Input aria-label={`Menge Mengensplit ${index + 1}`} type="number" min={assigned || 0.001} max={node.quantity ?? undefined} step="any" value={split.quantity || ""} disabled={!editable || saving} onChange={event => updateSplit(split.id, "quantity", event.target.value)} data-testid={`input-split-quantity-${node.id}-${index}`}/>
          <small>{node.unit || ""}{assigned > 0 ? ` · ${formatter.format(assigned)} zugeordnet` : ""}</small>
          <button type="button" className="icon-action danger-action" aria-label={`Mengensplit ${split.label || index + 1} entfernen`} title="Split entfernen" disabled={!editable || saving || assigned > 0} onClick={() => setDraft(current => current.filter(item => item.id !== split.id))}><Trash2 size={13}/></button>
        </div>;
      })}
      <div className="gaeb-split-editor-actions">
        <button type="button" className="gaeb-split-edit" disabled={!editable || saving} onClick={addSplit}><Plus size={12}/> Split hinzufügen</button>
        <span>{formatter.format(draft.reduce((sum, split) => sum + (Number.isFinite(split.quantity) ? split.quantity : 0), 0))} / {node.quantity === null ? "—" : formatter.format(node.quantity)} {node.unit || ""}</span>
      </div>
      {error && <p className="gaeb-split-error" role="alert">{error}</p>}
      <div className="gaeb-split-editor-actions">
        <Button size="sm" variant="outline" type="button" onClick={() => setEditing(false)}><X size={13}/> Abbrechen</Button>
        <Button size="sm" type="button" disabled={!editable || saving || draft.some(split => !split.label.trim() || !Number.isFinite(split.quantity) || split.quantity <= 0)} onClick={async () => {
          setSaving(true);
          setError("");
          try {
            await onSave?.(node.id, draft);
            setEditing(false);
          } catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : "Mengensplits konnten nicht gespeichert werden.");
          } finally {
            setSaving(false);
          }
        }} data-testid={`button-save-splits-${node.id}`}><Save size={13}/> {saving ? "Speichert …" : "Speichern"} <Check size={13}/></Button>
      </div>
    </div>}
  </div>;
}

function GaebEntryRows({
  nodes,
  expanded,
  onToggle,
  tasks,
  visibleTaskUids,
  visibleEntryIds,
  editableSplits,
  editableEntries,
  selectedEntryId,
  onSelectEntry,
  onSaveSplits,
  onEditEntry,
  onDeleteEntry,
  onAddChild,
  level = 0,
}: {
  nodes: GaebTreeNode[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
  tasks: ScheduleTask[];
  visibleTaskUids: Set<string> | null;
  visibleEntryIds: Set<string> | null;
  editableSplits: boolean;
  editableEntries: boolean;
  selectedEntryId: string | null;
  onSelectEntry?: (entryId: string) => void;
  onSaveSplits?: (entryId: string, splits: GaebQuantitySplit[]) => Promise<void>;
  onEditEntry: (entry: GaebEntry) => void;
  onDeleteEntry: (entry: GaebEntry) => void;
  onAddChild: (entry: GaebEntry) => void;
  level?: number;
}) {
  const quantityFormatter = useMemo(
    () => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }),
    [],
  );

  return (
    <div className="gaeb-entry-list">
      {nodes.filter((node) => !visibleEntryIds || visibleEntryIds.has(node.id)).map((node) => {
        const canExpand = node.children.length > 0;
        const isExpanded = expanded.has(node.id);
        const showLongText = node.longText && node.longText !== node.shortText;
        const typeLabel =
          node.positionType && node.positionType !== "standard"
            ? positionLabels[node.positionType]
            : null;

        return (
          <div
            className={`gaeb-entry gaeb-entry-${node.kind}`}
            key={node.id}
            data-testid={`gaeb-entry-${node.id}`}
          >
            <div className="gaeb-entry-line">
              <div
                className="gaeb-entry-primary"
                style={{ paddingLeft: `${level * 17}px` }}
              >
                {canExpand ? (
                  <button
                    type="button"
                    className="structure-collapse-toggle"
                    aria-label={isExpanded ? `${node.label} zuklappen` : `${node.label} aufklappen`}
                    aria-expanded={isExpanded}
                    onClick={() => onToggle(node.id)}
                    data-testid={`gaeb-toggle-${node.id}`}
                  >
                    {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                ) : (
                  <span className="gaeb-toggle-spacer" aria-hidden="true" />
                )}
                <span className="gaeb-ordinal">{node.ordinalNumber ?? "—"}</span>
                <div className="gaeb-entry-copy">
                  {onSelectEntry ? (
                    <button
                      type="button"
                      className={`gaeb-entry-label gaeb-entry-select${selectedEntryId === node.id ? " is-selected" : ""}`}
                      aria-pressed={selectedEntryId === node.id}
                      title="Vorgänge im Bauablauf filtern"
                      onClick={() => onSelectEntry(node.id)}
                      data-testid={`button-select-gaeb-entry-${node.id}`}
                    >
                      <strong>{node.label}</strong>
                      {typeLabel && <span className="gaeb-type-tag">{typeLabel}</span>}
                    </button>
                  ) : (
                    <div className="gaeb-entry-label">
                      <strong>{node.label}</strong>
                      {typeLabel && <span className="gaeb-type-tag">{typeLabel}</span>}
                    </div>
                  )}
                  {node.shortText && node.shortText !== node.label && (
                    <p className="gaeb-short-text">{node.shortText}</p>
                  )}
                  {showLongText && (
                    <details className="gaeb-long-text">
                      <summary>Langtext anzeigen</summary>
                      <p>{node.longText}</p>
                    </details>
                  )}
                  {node.kind === "position" && <QuantitySplits node={node} tasks={tasks} visibleTaskUids={visibleTaskUids} editable={editableSplits} onSave={onSaveSplits}/>}
                </div>
              </div>
              {node.kind === "position" ? (
                <div className="gaeb-quantity" data-testid={`gaeb-quantity-${node.id}`}>
                  {node.quantity === null ? "—" : quantityFormatter.format(node.quantity)}
                  {node.unit && <small>{node.unit}</small>}
                </div>
              ) : null}
              {editableEntries ? (
                <span className="structure-node-actions gaeb-entry-actions">
                  {node.kind === "heading" && <button type="button" className="icon-action" aria-label={`${node.label}: Unterpunkt hinzufügen`} title="Unterpunkt hinzufügen" onClick={() => onAddChild(node)} data-testid={`button-add-gaeb-child-${node.id}`}><Plus size={14}/></button>}
                  <button type="button" className="icon-action" aria-label={`${node.label}: bearbeiten`} title="Bearbeiten" onClick={() => onEditEntry(node)} data-testid={`button-edit-gaeb-entry-${node.id}`}><Pencil size={13}/></button>
                  <button type="button" className="icon-action danger-action" aria-label={`${node.label}: löschen`} title="Löschen" onClick={() => onDeleteEntry(node)} data-testid={`button-delete-gaeb-entry-${node.id}`}><Trash2 size={13}/></button>
                </span>
              ) : null}
            </div>
            {canExpand && isExpanded && (
              <div className="gaeb-entry-children">
                <GaebEntryRows nodes={node.children} expanded={expanded} onToggle={onToggle} tasks={tasks} visibleTaskUids={visibleTaskUids} visibleEntryIds={visibleEntryIds} editableSplits={editableSplits} editableEntries={editableEntries} selectedEntryId={selectedEntryId} onSelectEntry={onSelectEntry} onSaveSplits={onSaveSplits} onEditEntry={onEditEntry} onDeleteEntry={onDeleteEntry} onAddChild={onAddChild} level={level + 1} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function GaebEntryTree({
  entries,
  title = "Leistungsverzeichnis-Struktur",
  testId = "gaeb-entry-tree",
  tasks = [],
  visibleEntryIds = null,
  visibleTaskUids = null,
  editableSplits = false,
  editableEntries = false,
  selectedEntryId = null,
  onSelectEntry,
  onEntriesChange,
  onSaveSplits,
}: {
  entries: GaebEntry[];
  title?: string;
  testId?: string;
  tasks?: ScheduleTask[];
  visibleEntryIds?: Set<string> | null;
  visibleTaskUids?: Set<string> | null;
  editableSplits?: boolean;
  editableEntries?: boolean;
  selectedEntryId?: string | null;
  onSelectEntry?: (entryId: string) => void;
  onEntriesChange?: (entries: GaebEntry[]) => void;
  onSaveSplits?: (entryId: string, splits: GaebQuantitySplit[]) => Promise<void>;
}) {
  const displayEntries = useMemo(() => {
    const all = getDisplayGaebEntries(entries);
    return visibleEntryIds ? all.filter(entry => visibleEntryIds.has(entry.id)) : all;
  }, [entries, visibleEntryIds]);
  const tree = useMemo(() => buildGaebTree(displayEntries), [displayEntries]);
  const expandableIds = useMemo(
    () => getExpandableGaebEntryIds(displayEntries),
    [displayEntries],
  );
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const expandedBeforeFilter = useRef<Set<string> | null>(null);
  const [dialog, setDialog] = useState<EntryDialogState | null>(null);
  const [form, setForm] = useState<EntryFormValues>(() => emptyEntryForm());
  useEffect(() => {
    if (!visibleEntryIds) {
      if (expandedBeforeFilter.current) {
        setExpanded(new Set(expandedBeforeFilter.current));
        expandedBeforeFilter.current = null;
      }
      return;
    }
    const visibleExpandableIds = getExpandableGaebEntryIds(displayEntries);
    setExpanded(current => {
      if (!expandedBeforeFilter.current) expandedBeforeFilter.current = new Set(current);
      return new Set([...current, ...visibleExpandableIds]);
    });
  }, [visibleEntryIds, displayEntries]);

  const toggleEntry = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    if (!dialog) return;
    if (dialog.mode === "edit") {
      const entry = dialog.entry;
      setForm({
        kind: entry.kind === "position" ? "position" : "heading",
        ordinalNumber: entry.ordinalNumber ?? "",
        label: entry.label,
        shortText: entry.shortText ?? "",
        quantity: entry.quantity === null ? "" : String(entry.quantity),
        unit: entry.unit ?? "",
        positionType: entry.positionType ?? "standard",
      });
      return;
    }
    setForm(emptyEntryForm());
  }, [dialog]);

  const saveEntryDialog = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dialog || !onEntriesChange || !form.label.trim()) return;
    const quantity = form.quantity.trim() === "" ? null : Number(form.quantity);
    if (quantity !== null && (!Number.isFinite(quantity) || quantity < 0)) return;

    if (dialog.mode === "edit") {
      onEntriesChange(normalizeEntryOrder(entries.map((entry) =>
        entry.id === dialog.entry.id
          ? {
              ...entry,
              ordinalNumber: form.ordinalNumber.trim() || null,
              label: form.label.trim(),
              shortText: form.shortText.trim() || null,
              ...(entry.kind === "position"
                ? {
                    quantity,
                    unit: form.unit.trim() || null,
                    positionType: form.positionType,
                  }
                : {}),
            }
          : entry,
      )));
      setDialog(null);
      return;
    }

    const parent = dialog.parentId
      ? entries.find((entry) => entry.id === dialog.parentId)
      : undefined;
    if (dialog.parentId && !parent) return;
    const kind = dialog.parentId ? form.kind : "heading";
    const newEntry: GaebEntry = {
      id: crypto.randomUUID(),
      parentId: dialog.parentId,
      depth: parent ? parent.depth + 1 : 0,
      sortOrder: 0,
      kind,
      ordinalNumber: form.ordinalNumber.trim() || null,
      label: form.label.trim(),
      shortText: form.shortText.trim() || null,
      longText: null,
      quantity: kind === "position" ? quantity : null,
      quantitySplits: [],
      unit: kind === "position" ? form.unit.trim() || null : null,
      positionType: kind === "position" ? form.positionType : null,
    };
    const ordered = normalizeEntryOrder(entries);
    let insertAt = ordered.length;
    if (dialog.parentId) {
      const descendants = new Set([dialog.parentId]);
      for (let index = 0; index < ordered.length; index += 1) {
        if (ordered[index].parentId && descendants.has(ordered[index].parentId!)) {
          descendants.add(ordered[index].id);
          insertAt = index + 1;
        } else if (ordered[index].id === dialog.parentId) {
          insertAt = index + 1;
        }
      }
    }
    ordered.splice(insertAt, 0, newEntry);
    onEntriesChange(normalizeEntryOrder(ordered));
    if (dialog.parentId) {
      setExpanded(current => new Set([...current, dialog.parentId!]));
    }
    setDialog(null);
  };

  const deleteEntry = (entry: GaebEntry) => {
    if (!onEntriesChange) return;
    const descendants = new Set([entry.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const candidate of entries) {
        if (candidate.parentId && descendants.has(candidate.parentId) && !descendants.has(candidate.id)) {
          descendants.add(candidate.id);
          changed = true;
        }
      }
    }
    const deletedSplitIds = new Set(entries
      .filter((candidate) => descendants.has(candidate.id) && candidate.kind === "position")
      .flatMap((candidate) => (candidate.quantitySplits ?? []).map((split) => split.id)));
    const linkedAssignments = tasks.flatMap((task) =>
      (task.gaebAllocations ?? [])
        .filter((allocation) => deletedSplitIds.has(allocation.splitId))
        .map(() => task.name),
    );
    const details = [
      descendants.size > 1 ? ` ${descendants.size - 1} Untereinträge werden ebenfalls entfernt.` : "",
      linkedAssignments.length
        ? ` ${linkedAssignments.length} Mengensplit-Zuordnung${linkedAssignments.length === 1 ? " wird" : "en werden"} beim Speichern ebenfalls entfernt.`
        : "",
    ].join("");
    if (!window.confirm(`„${entry.label}“ wirklich löschen?${details} Die Änderung wird erst nach dem Speichern übernommen.`)) return;
    onEntriesChange(normalizeEntryOrder(entries.filter((candidate) => !descendants.has(candidate.id))));
    setExpanded(current => new Set([...current].filter(id => !descendants.has(id))));
  };

  const addEntry = (parentId: string | null) => {
    setForm(emptyEntryForm("heading"));
    setDialog({ mode: "add", parentId });
  };

  const allExpanded = expandableIds.length > 0 && expandableIds.every(id => expanded.has(id));

  return (
    <div className={`gaeb-tree-shell ${editableEntries ? "gaeb-editable" : ""}`} data-testid={testId}>
      <div className="gaeb-tree-toolbar">
        <b>{title}</b>
        <div className="gaeb-tree-toolbar-actions">
          {editableEntries && <Button variant="outline" size="sm" onClick={() => addEntry(null)} data-testid={`${testId}-add-root`}><Plus size={13}/> Oberpunkt</Button>}
          <button
            type="button"
            onClick={() => setExpanded(allExpanded ? new Set() : new Set(expandableIds))}
            disabled={expandableIds.length === 0}
            data-testid={`${testId}-toggle-all`}
          >
            {allExpanded ? "Alle zuklappen" : "Alle aufklappen"}
          </button>
        </div>
      </div>
      {tree.length ? (
        <GaebEntryRows
          nodes={tree}
          expanded={expanded}
          onToggle={toggleEntry}
          tasks={tasks}
          visibleTaskUids={visibleTaskUids}
          visibleEntryIds={visibleEntryIds}
          editableSplits={editableSplits}
          editableEntries={editableEntries}
          selectedEntryId={selectedEntryId}
          onSelectEntry={onSelectEntry}
          onSaveSplits={onSaveSplits}
          onEditEntry={entry => setDialog({ mode: "edit", entry })}
          onDeleteEntry={deleteEntry}
          onAddChild={entry => addEntry(entry.id)}
        />
      ) : (
        <p className="gaeb-empty">{visibleEntryIds ? "Keine LV-Positionen den ausgewählten Vorgängen zugeordnet." : "Keine Titel oder Positionen in dieser GAEB-Datei enthalten."}</p>
      )}
      <Dialog open={!!dialog} onOpenChange={open => { if (!open) setDialog(null); }}>
        <DialogContent className="dialog-card gaeb-entry-dialog" data-testid="dialog-gaeb-entry">
          <DialogHeader>
            <span className="dialog-kicker">LEISTUNGSVERZEICHNIS</span>
            <DialogTitle>{dialog?.mode === "edit" ? "LV-Eintrag bearbeiten" : "LV-Eintrag hinzufügen"}</DialogTitle>
            <DialogDescription>
              {dialog?.mode === "edit"
                ? "Ordnungszahl, Kurztext und Positionsangaben bearbeiten."
                : "Der neue Eintrag wird in dieser Hierarchie vorgemerkt und erst mit „Leistungsverzeichnis speichern“ übernommen."}
            </DialogDescription>
          </DialogHeader>
          <form className="gaeb-entry-form" onSubmit={saveEntryDialog}>
            {dialog?.mode === "add" && dialog.parentId && (
              <label className="task-editor-field"><span>Eintragstyp</span>
                <select value={form.kind} onChange={event => setForm(current => ({ ...current, kind: event.target.value as EntryFormValues["kind"] }))} data-testid="select-gaeb-entry-kind">
                  <option value="heading">Titel</option>
                  <option value="position">Position</option>
                </select>
              </label>
            )}
            <label className="task-editor-field"><span>Ordnungszahl</span>
              <Input value={form.ordinalNumber} maxLength={100} onChange={event => setForm(current => ({ ...current, ordinalNumber: event.target.value }))} data-testid="input-gaeb-entry-ordinal"/>
            </label>
            <label className="task-editor-field"><span>Bezeichnung</span>
              <Input required autoFocus value={form.label} maxLength={500} onChange={event => setForm(current => ({ ...current, label: event.target.value }))} data-testid="input-gaeb-entry-label"/>
            </label>
            <label className="task-editor-field"><span>Kurztext</span>
              <Input value={form.shortText} onChange={event => setForm(current => ({ ...current, shortText: event.target.value }))} data-testid="input-gaeb-entry-short-text"/>
            </label>
            {form.kind === "position" && <>
              <div className="gaeb-entry-form-row">
                <label className="task-editor-field"><span>Menge</span>
                  <Input type="number" min="0" step="any" value={form.quantity} onChange={event => setForm(current => ({ ...current, quantity: event.target.value }))} data-testid="input-gaeb-entry-quantity"/>
                </label>
                <label className="task-editor-field"><span>Einheit</span>
                  <Input value={form.unit} maxLength={50} onChange={event => setForm(current => ({ ...current, unit: event.target.value }))} data-testid="input-gaeb-entry-unit"/>
                </label>
              </div>
              <label className="task-editor-field"><span>Positionstyp</span>
                <select value={form.positionType} onChange={event => setForm(current => ({ ...current, positionType: event.target.value as EntryFormValues["positionType"] }))} data-testid="select-gaeb-position-type">
                  {Object.entries(positionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </>}
            <DialogFooter className="dialog-actions">
              <Button type="button" variant="outline" onClick={() => setDialog(null)}><X size={14}/> Abbrechen</Button>
              <Button type="submit" disabled={!form.label.trim()} data-testid="button-apply-gaeb-entry"><Check size={14}/> {dialog?.mode === "edit" ? "Übernehmen" : "Eintrag vormerken"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
