import type { ScheduleTask } from "@workspace/api-client-react";

export type GanttTaskPosition = { left: number; right: number };
export type GanttDependencyEdge = {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export function getVisibleGanttTasks(
  tasks: ScheduleTask[],
  collapsedSummaryUids: Set<string>,
): ScheduleTask[] {
  const summaryStack: Array<{ uid: string; level: number }> = [];
  const visibleTasks: ScheduleTask[] = [];
  for (const task of tasks) {
    const level = Math.max(1, task.outlineLevel);
    while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) {
      summaryStack.pop();
    }
    const hiddenByCollapsedParent = summaryStack.some((summary) =>
      collapsedSummaryUids.has(summary.uid),
    );
    if (!hiddenByCollapsedParent) visibleTasks.push(task);
    if (task.isSummary) summaryStack.push({ uid: task.uid, level });
  }
  return visibleTasks;
}

export function getGanttDependencyEdges(
  allTasks: ScheduleTask[],
  visibleTasks: ScheduleTask[],
  taskPositions: Map<string, GanttTaskPosition>,
  axisWidth: number,
  rowHeight: number,
): GanttDependencyEdge[] {
  const visibleTaskIndexes = new Map(
    visibleTasks.map((task, index) => [task.uid, index]),
  );
  return visibleTasks.flatMap((successor, successorIndex) =>
    successor.predecessorUids.flatMap((predecessorUid) => {
      const predecessorIndex = visibleTaskIndexes.get(predecessorUid);
      const predecessor = allTasks.find((task) => task.uid === predecessorUid);
      const predecessorPosition = taskPositions.get(predecessorUid);
      const successorPosition = taskPositions.get(successor.uid);
      if (
        predecessorIndex === undefined ||
        !predecessor ||
        !predecessorPosition ||
        !successorPosition
      ) {
        return [];
      }
      return [{
        key: `${predecessorUid}-${successor.uid}`,
        x1: (predecessor.isMilestone ? predecessorPosition.left : predecessorPosition.right) * axisWidth / 100,
        y1: predecessorIndex * rowHeight + rowHeight / 2,
        x2: successorPosition.left * axisWidth / 100,
        y2: successorIndex * rowHeight + rowHeight / 2,
      }];
    }),
  );
}
