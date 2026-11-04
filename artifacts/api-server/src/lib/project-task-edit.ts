import type { BreakdownNode, StoredScheduleTask } from "@workspace/db";
import { updateProjectTask, type TaskUpdateInput } from "./project-task-update.ts";

export type BreakdownStructureUpdate = {
  nodes: BreakdownNode[];
  assignments: Record<string, string>;
};

export type ProjectTaskEditInput = TaskUpdateInput & {
  wbsStructure?: BreakdownStructureUpdate;
  lbsStructure?: BreakdownStructureUpdate;
};

export type ProjectTaskEditResult =
  | {
      ok: true;
      tasks: StoredScheduleTask[];
      wbsNodes: BreakdownNode[];
      lbsNodes: BreakdownNode[];
      startDate: string | null;
      finishDate: string | null;
    }
  | { ok: false; error: string };

function validateNodes(nodes: BreakdownNode[]): string | null {
  const byId = new Map<string, BreakdownNode>();
  for (const node of nodes) {
    if (!node.name.trim()) return "Jeder Strukturknoten benötigt einen Namen.";
    if (byId.has(node.id)) return "Die Struktur enthält doppelte Knoten-IDs.";
    byId.set(node.id, node);
  }

  for (const node of nodes) {
    if (node.parentId && !byId.has(node.parentId)) {
      return `Der übergeordnete Knoten für „${node.name}“ wurde nicht gefunden.`;
    }
    const visited = new Set([node.id]);
    let parentId = node.parentId;
    while (parentId) {
      if (visited.has(parentId)) {
        return "Die Struktur enthält einen Kreis und kann nicht gespeichert werden.";
      }
      visited.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
  }
  return null;
}

function applyStructureUpdate(
  tasks: StoredScheduleTask[],
  kind: "wbs" | "lbs",
  update: BreakdownStructureUpdate,
): { tasks: StoredScheduleTask[]; nodes: BreakdownNode[] } | { error: string } {
  const nodes = update.nodes.map((node) => ({ ...node, name: node.name.trim() }));
  const hierarchyError = validateNodes(nodes);
  if (hierarchyError) return { error: hierarchyError };

  const nodeIds = new Set(nodes.map((node) => node.id));
  const taskUids = new Set(tasks.map((task) => task.uid));
  for (const [taskUid, nodeId] of Object.entries(update.assignments)) {
    if (!taskUids.has(taskUid)) {
      return { error: `Der Vorgang „${taskUid}“ gehört nicht zu diesem Projekt.` };
    }
    if (!nodeIds.has(nodeId)) {
      return {
        error: "Eine Vorgangszuordnung verweist auf einen nicht vorhandenen Knoten.",
      };
    }
  }

  return {
    nodes,
    tasks: tasks.map((task) => ({
      ...task,
      ...(kind === "wbs"
        ? { wbsNodeId: update.assignments[task.uid] ?? null }
        : { lbsNodeId: update.assignments[task.uid] ?? null }),
    })),
  };
}

export function updateProjectTaskEdit(
  tasks: StoredScheduleTask[],
  currentWbsNodes: BreakdownNode[],
  currentLbsNodes: BreakdownNode[],
  taskUid: string,
  input: ProjectTaskEditInput,
): ProjectTaskEditResult {
  let nextTasks = tasks;
  let nextWbsNodes = currentWbsNodes;
  let nextLbsNodes = currentLbsNodes;

  if (input.wbsStructure) {
    const updated = applyStructureUpdate(nextTasks, "wbs", input.wbsStructure);
    if ("error" in updated) return { ok: false, error: updated.error };
    nextTasks = updated.tasks;
    nextWbsNodes = updated.nodes;
  }
  if (input.lbsStructure) {
    const updated = applyStructureUpdate(nextTasks, "lbs", input.lbsStructure);
    if ("error" in updated) return { ok: false, error: updated.error };
    nextTasks = updated.tasks;
    nextLbsNodes = updated.nodes;
  }

  const taskUpdate = updateProjectTask(
    nextTasks,
    taskUid,
    input,
    nextWbsNodes,
    nextLbsNodes,
  );
  if (!taskUpdate.ok) return taskUpdate;

  return {
    ...taskUpdate,
    wbsNodes: nextWbsNodes,
    lbsNodes: nextLbsNodes,
  };
}
