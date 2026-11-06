export type StructureKind = "wbs" | "lbs";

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
  kind: StructureKind;
  nodeId: string;
  label: string;
  matchTaskUids: Set<string>;
  includedTaskUids: Set<string>;
  contextTaskUids: Set<string>;
};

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
    kind,
    nodeId,
    label: getStructureNodeLabel(nodes, nodeId),
    matchTaskUids,
    includedTaskUids: new Set([...matchTaskUids, ...contextTaskUids]),
    contextTaskUids,
  };
}
