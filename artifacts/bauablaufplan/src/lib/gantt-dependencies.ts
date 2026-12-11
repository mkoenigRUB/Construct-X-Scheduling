import type { ScheduleTask } from "@workspace/api-client-react";

export type GanttTaskPosition = { left: number; right: number };
export type GanttDependencyEdge = {
  key: string;
  predecessorUid: string;
  successorUid: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
  description: string;
};

const RELATIONSHIP_LABELS = {
  FinishToStart: { code: "EA", name: "Ende-Anfang" },
  StartToStart: { code: "AA", name: "Anfangsfolge" },
  FinishToFinish: { code: "EE", name: "Endfolge" },
  StartToFinish: { code: "AE", name: "Sprungfolge" },
} as const;

export function formatDependencyLag(lag: string | null | undefined): string | null {
  if (!lag) return null;
  const match = lag.match(
    /^(-)?P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/,
  );
  if (!match) return lag;

  const [, negative, years, months, days, hours, minutes, seconds] = match;
  const parts = [
    years && `${years} ${Number(years) === 1 ? "Jahr" : "Jahre"}`,
    months && `${months} ${Number(months) === 1 ? "Monat" : "Monate"}`,
    days && `${days} ${Number(days) === 1 ? "Tag" : "Tage"}`,
    hours && `${hours} Std.`,
    minutes && `${minutes} Min.`,
    seconds && `${seconds} Sek.`,
  ].filter(Boolean);
  const duration = parts.join(" ");
  if (!duration) return lag;
  return `${negative ? "−" : "+"}${duration}`;
}

export function getDependencyPresentation(
  successor: ScheduleTask,
  predecessorUid: string,
  predecessor?: ScheduleTask,
): { label: string; description: string } {
  const relationship = successor.predecessorRelationships?.find(
    (item) => item.predecessorUid === predecessorUid,
  );
  const type = relationship?.relationshipType
    ? RELATIONSHIP_LABELS[relationship.relationshipType]
    : null;
  const lag = formatDependencyLag(relationship?.lag);
  const label = [type?.code ?? "Typ offen", lag].filter(Boolean).join(" · ");
  const predecessorName = predecessor
    ? `${predecessor.outlineNumber || predecessor.id} ${predecessor.name}`
    : predecessorUid;
  const successorName = `${successor.outlineNumber || successor.id} ${successor.name}`;
  const relationDescription = type
    ? `${type.name} (${type.code})`
    : "Beziehungstyp nicht festgelegt";
  return {
    label,
    description: `Abhängigkeit von ${predecessorName} zu ${successorName}: ${relationDescription}${lag ? `, Zeitabstand ${lag}` : ""}.`,
  };
}

function getGanttDependencyPresentation(
  successor: ScheduleTask,
  predecessorUid: string,
  predecessor: ScheduleTask,
): { label: string; description: string } {
  const relationship = successor.predecessorRelationships?.find(
    (item) => item.predecessorUid === predecessorUid,
  );
  const lag = formatDependencyLag(relationship?.lag);
  const predecessorName = `${predecessor.outlineNumber || predecessor.id} ${predecessor.name}`;
  const successorName = `${successor.outlineNumber || successor.id} ${successor.name}`;
  return {
    label: lag ?? "",
    description: `Abhängigkeit von ${predecessorName} zu ${successorName}${lag ? `, Zeitabstand ${lag}` : ""}.`,
  };
}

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
        predecessorUid,
        successorUid: successor.uid,
        x1: (predecessor.isMilestone ? predecessorPosition.left : predecessorPosition.right) * axisWidth / 100,
        y1: predecessorIndex * rowHeight + rowHeight / 2,
        x2: successorPosition.left * axisWidth / 100,
        y2: successorIndex * rowHeight + rowHeight / 2,
        ...getGanttDependencyPresentation(successor, predecessorUid, predecessor),
      }];
    }),
  );
}
