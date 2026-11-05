import type { GaebEntry } from "@workspace/api-client-react";

export type GaebTreeNode = GaebEntry & { children: GaebTreeNode[] };

export function getDisplayGaebEntries(entries: GaebEntry[]): GaebEntry[] {
  return entries.filter((entry) => entry.kind === "heading" || entry.kind === "position");
}

export function buildGaebTree(entries: GaebEntry[]): GaebTreeNode[] {
  const nodes = new Map<string, GaebTreeNode>();
  const orderedEntries = [...entries].sort((a, b) => a.sortOrder - b.sortOrder);

  for (const entry of orderedEntries) {
    nodes.set(entry.id, { ...entry, children: [] });
  }

  const roots: GaebTreeNode[] = [];
  for (const entry of orderedEntries) {
    const node = nodes.get(entry.id);
    if (!node) continue;
    const parent = entry.parentId ? nodes.get(entry.parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  return roots;
}

export function getExpandableGaebEntryIds(entries: GaebEntry[]): string[] {
  const parentIds = new Set(
    entries.flatMap((entry) => entry.parentId ? [entry.parentId] : []),
  );
  return entries
    .filter((entry) => parentIds.has(entry.id))
    .map((entry) => entry.id);
}

export function getVisibleGaebEntryIds(
  entries: GaebEntry[],
  expandedIds: Set<string>,
): string[] {
  const visibleIds: string[] = [];
  const visit = (nodes: GaebTreeNode[]) => {
    for (const node of nodes) {
      visibleIds.push(node.id);
      if (expandedIds.has(node.id)) visit(node.children);
    }
  };
  visit(buildGaebTree(entries));
  return visibleIds;
}
