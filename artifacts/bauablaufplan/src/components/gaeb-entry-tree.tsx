import { useEffect, useMemo, useState } from "react";
import type { GaebEntry } from "@workspace/api-client-react";
import { ChevronDown, ChevronRight } from "lucide-react";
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

function GaebEntryRows({
  nodes,
  expanded,
  onToggle,
}: {
  nodes: GaebTreeNode[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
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
                style={{ paddingLeft: `${Math.min(node.depth, 8) * 17}px` }}
              >
                <span className="gaeb-ordinal">{node.ordinalNumber ?? "—"}</span>
                <div className="gaeb-entry-copy">
                  <div className="gaeb-entry-label">
                    {canExpand ? (
                      <button
                        type="button"
                        className="gaeb-toggle"
                        aria-label={isExpanded ? `${node.label} zuklappen` : `${node.label} aufklappen`}
                        aria-expanded={isExpanded}
                        onClick={() => onToggle(node.id)}
                        data-testid={`gaeb-toggle-${node.id}`}
                      >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                    ) : (
                      <span className="gaeb-toggle-spacer" />
                    )}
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
                <GaebEntryRows nodes={node.children} expanded={expanded} onToggle={onToggle} />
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
}: {
  entries: GaebEntry[];
  title?: string;
  testId?: string;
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
        <GaebEntryRows nodes={tree} expanded={expanded} onToggle={toggleEntry} />
      ) : (
        <p className="gaeb-empty">Keine Titel oder Positionen in dieser GAEB-Datei enthalten.</p>
      )}
    </div>
  );
}
