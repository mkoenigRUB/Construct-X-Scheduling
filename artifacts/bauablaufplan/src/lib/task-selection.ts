import type { ScheduleTask } from "@workspace/api-client-react";

type HierarchicalTask = Pick<ScheduleTask, "uid" | "outlineLevel" | "isSummary">;

export type TaskSelectionCheckboxState = {
  checked: boolean;
  indeterminate: boolean;
};

type TaskHierarchy = {
  roots: string[];
  childUidsByParent: Map<string, string[]>;
};

function buildTaskHierarchy(tasks: HierarchicalTask[]): TaskHierarchy {
  const roots: string[] = [];
  const childUidsByParent = new Map(tasks.map((task) => [task.uid, [] as string[]]));
  const summaryStack: Array<{ uid: string; level: number }> = [];

  for (const task of tasks) {
    const level = Math.max(1, task.outlineLevel);
    while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) {
      summaryStack.pop();
    }

    const parent = summaryStack[summaryStack.length - 1];
    if (parent) childUidsByParent.get(parent.uid)?.push(task.uid);
    else roots.push(task.uid);

    if (task.isSummary) summaryStack.push({ uid: task.uid, level });
  }

  return { roots, childUidsByParent };
}

function getDescendantUids(uid: string, childUidsByParent: Map<string, string[]>): string[] {
  const descendants: string[] = [];
  const visit = (parentUid: string) => {
    for (const childUid of childUidsByParent.get(parentUid) ?? []) {
      descendants.push(childUid);
      visit(childUid);
    }
  };
  visit(uid);
  return descendants;
}

function getCheckboxStates(
  hierarchy: TaskHierarchy,
  selectedUids: Set<string>,
): Map<string, TaskSelectionCheckboxState> {
  const states = new Map<string, TaskSelectionCheckboxState>();
  const visit = (uid: string): { leafCount: number; selectedLeafCount: number } => {
    const children = hierarchy.childUidsByParent.get(uid) ?? [];
    if (!children.length) {
      const checked = selectedUids.has(uid);
      states.set(uid, { checked, indeterminate: false });
      return { leafCount: 1, selectedLeafCount: checked ? 1 : 0 };
    }

    let leafCount = 0;
    let selectedLeafCount = 0;
    for (const childUid of children) {
      const child = visit(childUid);
      leafCount += child.leafCount;
      selectedLeafCount += child.selectedLeafCount;
    }

    const checked = leafCount > 0 && selectedLeafCount === leafCount;
    states.set(uid, {
      checked,
      indeterminate: selectedLeafCount > 0 && !checked,
    });
    return { leafCount, selectedLeafCount };
  };

  for (const rootUid of hierarchy.roots) visit(rootUid);
  return states;
}

export function getTaskSelectionCheckboxStates(
  tasks: HierarchicalTask[],
  selectedUids: Set<string>,
): Map<string, TaskSelectionCheckboxState> {
  return getCheckboxStates(buildTaskHierarchy(tasks), selectedUids);
}

export function normalizeTaskSelection(
  tasks: HierarchicalTask[],
  selectedUids: Set<string>,
): Set<string> {
  const validUids = new Set(tasks.map((task) => task.uid));
  const next = new Set([...selectedUids].filter((uid) => validUids.has(uid)));
  const hierarchy = buildTaskHierarchy(tasks);
  const states = getCheckboxStates(hierarchy, next);

  for (const task of tasks) {
    if (!(hierarchy.childUidsByParent.get(task.uid)?.length)) continue;
    if (states.get(task.uid)?.checked) next.add(task.uid);
    else next.delete(task.uid);
  }

  return next;
}

export function getLeafTaskUids(tasks: HierarchicalTask[]): Set<string> {
  const hierarchy = buildTaskHierarchy(tasks);
  return new Set(
    tasks
      .filter((task) => !(hierarchy.childUidsByParent.get(task.uid)?.length))
      .map((task) => task.uid),
  );
}

export function toggleTaskSelection(
  tasks: HierarchicalTask[],
  selectedUids: Set<string>,
  uid: string,
): Set<string> {
  const hierarchy = buildTaskHierarchy(tasks);
  if (!hierarchy.childUidsByParent.has(uid)) return new Set(selectedUids);

  const next = normalizeTaskSelection(tasks, selectedUids);
  const state = getCheckboxStates(hierarchy, next).get(uid);
  const subtreeUids = [uid, ...getDescendantUids(uid, hierarchy.childUidsByParent)];

  if (state?.checked) {
    subtreeUids.forEach((subtreeUid) => next.delete(subtreeUid));
  } else {
    subtreeUids.forEach((subtreeUid) => next.add(subtreeUid));
  }

  return normalizeTaskSelection(tasks, next);
}
