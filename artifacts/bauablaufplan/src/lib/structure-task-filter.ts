export type StructureKind = "wbs" | "lbs";
export type StructureSelectionKind = StructureKind | "gaeb";

export type StructureNodeRef = {
  id: string;
  name: string;
  parentId: string | null;
};

export type StructureTaskRef = {
  uid: string;
  outlineLevel: number;
  isSummary: boolean;
  wbsNodeId?: string | null;
  lbsNodeId?: string | null;
};

export type StructureTaskFilter = {
  label: string;
  matchTaskUids: Set<string>;
  includedTaskUids: Set<string>;
  contextTaskUids: Set<string>;
} & (
  | { kind: StructureSelectionKind; nodeId: string }
  | { kind: "contractor-activities"; nodeId: null }
);

export type GaebFilterEntryRef = {
  id: string;
  parentId: string | null;
  kind: string;
  label: string;
  quantitySplits?: { id: string }[] | null;
};

type GaebTaskRef = StructureTaskRef & {
  gaebAllocations?: { splitId: string }[];
};

export function getAssignedNodeIds(
  nodes: StructureNodeRef[],
  assignmentsByTaskUid: Record<string, string>,
  taskUids: Set<string>,
): Set<string> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visibleIds = new Set<string>();
  for (const uid of taskUids) {
    let nodeId: string | null | undefined = assignmentsByTaskUid[uid];
    const seen = new Set<string>();
    while (nodeId && !seen.has(nodeId)) {
      seen.add(nodeId);
      const node = byId.get(nodeId);
      if (!node) break;
      visibleIds.add(node.id);
      nodeId = node.parentId;
    }
  }
  return visibleIds;
}

export function getGaebEntryIdsForTasks<T extends GaebFilterEntryRef, U extends GaebTaskRef>(
  entries: T[],
  tasks: U[],
  taskUids: Set<string>,
): Set<string> {
  const splitIds = new Set(tasks
    .filter((task) => taskUids.has(task.uid))
    .flatMap((task) => task.gaebAllocations ?? [])
    .map((allocation) => allocation.splitId));
  const visibleIds = new Set(entries
    .filter((entry) => entry.kind === "position" && (entry.quantitySplits ?? []).some((split) => splitIds.has(split.id)))
    .map((entry) => entry.id));
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  for (const id of [...visibleIds]) {
    let entry = byId.get(id);
    const seen = new Set<string>();
    while (entry?.parentId && !seen.has(entry.id)) {
      seen.add(entry.id);
      const parent = byId.get(entry.parentId);
      if (!parent) break;
      visibleIds.add(parent.id);
      entry = parent;
    }
  }
  return visibleIds;
}

export function getStructureDescendantIds(
  nodes: StructureNodeRef[],
  nodeId: string,
): Set<string> {
  const descendants = new Set([nodeId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.parentId && descendants.has(node.parentId) && !descendants.has(node.id)) {
        descendants.add(node.id);
        changed = true;
      }
    }
  }
  return descendants;
}

export function getStructureNodeLabel(
  nodes: StructureNodeRef[],
  nodeId: string,
): string {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parts: string[] = [];
  const seen = new Set<string>();
  let current = byId.get(nodeId);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    parts.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return parts.join(" / ");
}

function taskContext<T extends StructureTaskRef>(
  tasks: T[],
  matchTaskUids: Set<string>,
) {
  const parentByTaskUid = new Map<string, string>();
  const summaryStack: Array<{ uid: string; level: number }> = [];
  for (const task of tasks) {
    const level = Math.max(1, task.outlineLevel);
    while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) {
      summaryStack.pop();
    }
    const parent = summaryStack[summaryStack.length - 1];
    if (parent) parentByTaskUid.set(task.uid, parent.uid);
    if (task.isSummary) summaryStack.push({ uid: task.uid, level });
  }

  const contextTaskUids = new Set<string>();
  for (const matchUid of matchTaskUids) {
    let parentUid = parentByTaskUid.get(matchUid);
    const seen = new Set<string>([matchUid]);
    while (parentUid && !seen.has(parentUid)) {
      seen.add(parentUid);
      if (!matchTaskUids.has(parentUid)) contextTaskUids.add(parentUid);
      parentUid = parentByTaskUid.get(parentUid);
    }
  }
  return {
    includedTaskUids: new Set([...matchTaskUids, ...contextTaskUids]),
    contextTaskUids,
  };
}

export function createStructureTaskFilter<T extends StructureTaskRef>(
  kind: StructureKind,
  nodeId: string,
  nodes: StructureNodeRef[],
  tasks: T[],
): StructureTaskFilter | null {
  if (!nodes.some((node) => node.id === nodeId)) return null;
  const structureIds = getStructureDescendantIds(nodes, nodeId);
  const assignmentField = kind === "wbs" ? "wbsNodeId" : "lbsNodeId";
  const matchTaskUids = new Set(
    tasks
      .filter((task) => {
        const assignedId = task[assignmentField];
        return !!assignedId && structureIds.has(assignedId);
      })
      .map((task) => task.uid),
  );

  const taskContextResult = taskContext(tasks, matchTaskUids);

  return {
    kind,
    nodeId,
    label: getStructureNodeLabel(nodes, nodeId),
    matchTaskUids,
    ...taskContextResult,
  };
}

export function createGaebTaskFilter<T extends GaebTaskRef>(
  entryId: string,
  entries: GaebFilterEntryRef[],
  tasks: T[],
): StructureTaskFilter | null {
  const entry = entries.find((candidate) => candidate.id === entryId);
  if (!entry) return null;

  const descendantIds = new Set([entryId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of entries) {
      if (candidate.parentId && descendantIds.has(candidate.parentId) && !descendantIds.has(candidate.id)) {
        descendantIds.add(candidate.id);
        changed = true;
      }
    }
  }

  const splitIds = new Set(entries
    .filter((candidate) => candidate.kind === "position" && descendantIds.has(candidate.id))
    .flatMap((candidate) => candidate.quantitySplits ?? [])
    .map((split) => split.id));
  const matchTaskUids = new Set(tasks
    .filter((task) => (task.gaebAllocations ?? []).some((allocation) => splitIds.has(allocation.splitId)))
    .map((task) => task.uid));

  const byId = new Map(entries.map((candidate) => [candidate.id, candidate]));
  const labelParts: string[] = [];
  const seen = new Set<string>();
  let current: GaebFilterEntryRef | undefined = entry;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    labelParts.unshift(current.label);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }

  return {
    kind: "gaeb",
    nodeId: entryId,
    label: labelParts.join(" / "),
    matchTaskUids,
    ...taskContext(tasks, matchTaskUids),
  };
}

export function createTaskUidFilter<T extends StructureTaskRef>(
  taskUids: Set<string>,
  tasks: T[],
  label = "Auftragnehmer-Aktivitäten",
): StructureTaskFilter | null {
  const validTaskUids = new Set(tasks.map((task) => task.uid));
  const matchTaskUids = new Set([...taskUids].filter((uid) => validTaskUids.has(uid)));
  if (!matchTaskUids.size) return null;
  return {
    kind: "contractor-activities",
    nodeId: null,
    label,
    matchTaskUids,
    ...taskContext(tasks, matchTaskUids),
  };
}
