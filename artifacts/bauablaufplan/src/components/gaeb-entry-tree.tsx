import { useEffect, useMemo, useState } from "react";
import type { GaebEntry, GaebQuantitySplit, ScheduleTask } from "@workspace/api-client-react";
import { Check, ChevronDown, ChevronRight, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

function QuantitySplits({
  node,
  tasks,
  editable,
  onSave,
}: {
  node: GaebTreeNode;
  tasks: ScheduleTask[];
  editable: boolean;
  onSave?: (entryId: string, splits: GaebQuantitySplit[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<GaebQuantitySplit[]>(node.quantitySplits ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const formatter = useMemo(() => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }), []);
  useEffect(() => setDraft(node.quantitySplits ?? []), [node.quantitySplits]);
  const allocations = new Map<string, { taskName: string; quantity: number }[]>();
  for (const task of tasks) {
    for (const allocation of task.gaebAllocations ?? []) {
      const split = allocations.get(allocation.splitId) ?? [];
      split.push({ taskName: task.name, quantity: allocation.quantity });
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
      const linked = allocations.get(split.id) ?? [];
      return <div className="gaeb-split-row" key={split.id}>
        <span><b>{split.label}</b><small>{formatter.format(split.quantity)} {node.unit || ""}</small></span>
        {linked.length ? <small className="gaeb-split-links">{linked.map(link => `${link.taskName} (${formatter.format(link.quantity)} ${node.unit || ""})`).join(" · ")}</small> : <small className="gaeb-split-unassigned">Noch keinem Vorgang zugeordnet</small>}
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
          <Input aria-label={`Bezeichnung Mengensplit ${index + 1}`} placeholder="Bereich, Raum oder Abschnitt" maxLength={120} value={split.label} onChange={event => updateSplit(split.id, "label", event.target.value)} data-testid={`input-split-label-${node.id}-${index}`}/>
          <Input aria-label={`Menge Mengensplit ${index + 1}`} type="number" min={assigned || 0.001} max={node.quantity ?? undefined} step="any" value={split.quantity || ""} onChange={event => updateSplit(split.id, "quantity", event.target.value)} data-testid={`input-split-quantity-${node.id}-${index}`}/>
          <small>{node.unit || ""}{assigned > 0 ? ` · ${formatter.format(assigned)} zugeordnet` : ""}</small>
          <button type="button" className="icon-action danger-action" aria-label={`Mengensplit ${split.label || index + 1} entfernen`} title="Split entfernen" disabled={assigned > 0} onClick={() => setDraft(current => current.filter(item => item.id !== split.id))}><Trash2 size={13}/></button>
        </div>;
      })}
      <div className="gaeb-split-editor-actions">
        <button type="button" className="gaeb-split-edit" onClick={addSplit}><Plus size={12}/> Split hinzufügen</button>
        <span>{formatter.format(draft.reduce((sum, split) => sum + (Number.isFinite(split.quantity) ? split.quantity : 0), 0))} / {node.quantity === null ? "—" : formatter.format(node.quantity)} {node.unit || ""}</span>
      </div>
      {error && <p className="gaeb-split-error" role="alert">{error}</p>}
      <div className="gaeb-split-editor-actions">
        <Button size="sm" variant="outline" type="button" onClick={() => setEditing(false)}><X size={13}/> Abbrechen</Button>
        <Button size="sm" type="button" disabled={saving || draft.some(split => !split.label.trim() || !Number.isFinite(split.quantity) || split.quantity <= 0)} onClick={async () => {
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
  editableSplits,
  onSaveSplits,
  level = 0,
}: {
  nodes: GaebTreeNode[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
  tasks: ScheduleTask[];
  editableSplits: boolean;
  onSaveSplits?: (entryId: string, splits: GaebQuantitySplit[]) => Promise<void>;
  level?: number;
}) {
  const quantityFormatter = useMemo(
    () => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }),
    [],
  );

  return (
    <div className="gaeb-entry-list">
      {nodes.map((node) => {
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
                  <div className="gaeb-entry-label">
                    <strong>{node.label}</strong>
                    {typeLabel && <span className="gaeb-type-tag">{typeLabel}</span>}
                  </div>
                  {node.kind === "position" && node.shortText && node.shortText !== node.label && (
                    <p className="gaeb-short-text">{node.shortText}</p>
                  )}
                  {showLongText && (
                    <details className="gaeb-long-text">
                      <summary>Langtext anzeigen</summary>
                      <p>{node.longText}</p>
                    </details>
                  )}
                  {node.kind === "position" && <QuantitySplits node={node} tasks={tasks} editable={editableSplits} onSave={onSaveSplits}/>}
                </div>
              </div>
              {node.kind === "position" ? (
                <div className="gaeb-quantity">
                  {node.quantity === null ? "—" : quantityFormatter.format(node.quantity)}
                  {node.unit && <small>{node.unit}</small>}
                </div>
              ) : (
                <span aria-hidden="true" />
              )}
            </div>
            {canExpand && isExpanded && (
              <div className="gaeb-entry-children">
                <GaebEntryRows nodes={node.children} expanded={expanded} onToggle={onToggle} tasks={tasks} editableSplits={editableSplits} onSaveSplits={onSaveSplits} level={level + 1} />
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
  editableSplits = false,
  onSaveSplits,
}: {
  entries: GaebEntry[];
  title?: string;
  testId?: string;
  tasks?: ScheduleTask[];
  editableSplits?: boolean;
  onSaveSplits?: (entryId: string, splits: GaebQuantitySplit[]) => Promise<void>;
}) {
  const displayEntries = useMemo(() => getDisplayGaebEntries(entries), [entries]);
  const tree = useMemo(() => buildGaebTree(displayEntries), [displayEntries]);
  const expandableIds = useMemo(
    () => getExpandableGaebEntryIds(displayEntries),
    [displayEntries],
  );
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setExpanded(new Set());
  }, [displayEntries]);

  const toggleEntry = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allExpanded = expandableIds.length > 0 && expanded.size === expandableIds.length;

  return (
    <div className="gaeb-tree-shell" data-testid={testId}>
      <div className="gaeb-tree-toolbar">
        <b>{title}</b>
        <button
          type="button"
          onClick={() => setExpanded(allExpanded ? new Set() : new Set(expandableIds))}
          disabled={expandableIds.length === 0}
          data-testid={`${testId}-toggle-all`}
        >
          {allExpanded ? "Alle zuklappen" : "Alle aufklappen"}
        </button>
      </div>
      {tree.length ? (
        <GaebEntryRows nodes={tree} expanded={expanded} onToggle={toggleEntry} tasks={tasks} editableSplits={editableSplits} onSaveSplits={onSaveSplits} />
      ) : (
        <p className="gaeb-empty">Keine Titel oder Positionen in dieser GAEB-Datei enthalten.</p>
      )}
    </div>
  );
}
