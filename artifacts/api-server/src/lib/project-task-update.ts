import type { BreakdownNode, StoredScheduleTask } from "@workspace/db";

export type TaskUpdateInput = Pick<
  StoredScheduleTask,
  | "name"
  | "startDate"
  | "finishDate"
  | "durationDays"
  | "percentComplete"
  | "isMilestone"
  | "predecessorUids"
  | "wbsNodeId"
  | "lbsNodeId"
  | "gaebAllocations"
>;

export type TaskUpdateResult =
  | { ok: true; tasks: StoredScheduleTask[]; startDate: string | null; finishDate: string | null }
  | { ok: false; error: string };

function wouldCreateDependencyCycle(
  tasks: StoredScheduleTask[],
  taskUid: string,
  predecessorUids: string[],
): boolean {
  const predecessorsByUid = new Map(
    tasks.map((task) => [task.uid, task.predecessorUids]),
  );
  predecessorsByUid.set(taskUid, predecessorUids);

  const reachesTask = (uid: string, visited: Set<string>): boolean => {
    if (uid === taskUid) return true;
    if (visited.has(uid)) return false;
    visited.add(uid);
    return (predecessorsByUid.get(uid) ?? []).some((predecessorUid) =>
      reachesTask(predecessorUid, visited),
    );
  };

  return predecessorUids.some((predecessorUid) =>
    reachesTask(predecessorUid, new Set()),
  );
}

export function updateProjectTask(
  tasks: StoredScheduleTask[],
  taskUid: string,
  input: TaskUpdateInput,
  wbsNodes: BreakdownNode[],
  lbsNodes: BreakdownNode[],
): TaskUpdateResult {
  const currentTask = tasks.find((task) => task.uid === taskUid);
  if (!currentTask) return { ok: false, error: "Vorgang nicht gefunden." };

  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: "Die Vorgangsbezeichnung darf nicht leer sein." };
  }
  if (
    input.startDate &&
    input.finishDate &&
    input.finishDate < input.startDate
  ) {
    return { ok: false, error: "Das Ende darf nicht vor dem Beginn liegen." };
  }
  if (currentTask.isSummary && input.isMilestone) {
    return {
      ok: false,
      error: "Ein Sammelvorgang kann nicht als Meilenstein gespeichert werden.",
    };
  }

  const taskUids = new Set(tasks.map((task) => task.uid));
  if (
    new Set(input.predecessorUids).size !== input.predecessorUids.length ||
    input.predecessorUids.some(
      (uid) => uid === currentTask.uid || !taskUids.has(uid),
    )
  ) {
    return {
      ok: false,
      error: "Eine Vorgängerbeziehung verweist auf einen ungültigen Vorgang.",
    };
  }
  if (wouldCreateDependencyCycle(tasks, currentTask.uid, input.predecessorUids)) {
    return {
      ok: false,
      error: "Diese Vorgängerbeziehung würde einen Abhängigkeitskreis erzeugen.",
    };
  }

  const wbsNodeIds = new Set(wbsNodes.map((node) => node.id));
  const lbsNodeIds = new Set(lbsNodes.map((node) => node.id));
  if (input.wbsNodeId && !wbsNodeIds.has(input.wbsNodeId)) {
    return {
      ok: false,
      error: "Das ausgewählte PSP-Element gehört nicht zu diesem Projekt.",
    };
  }
  if (input.lbsNodeId && !lbsNodeIds.has(input.lbsNodeId)) {
    return {
      ok: false,
      error: "Der ausgewählte Ort gehört nicht zu diesem Projekt.",
    };
  }

  const updatedTask: StoredScheduleTask = {
    ...currentTask,
    name,
    startDate: input.startDate,
    finishDate:
      input.isMilestone && input.startDate ? input.startDate : input.finishDate,
    durationDays: input.isMilestone ? 0 : input.durationDays,
    percentComplete: input.percentComplete,
    isMilestone: input.isMilestone,
    predecessorUids: [...input.predecessorUids],
    wbsNodeId: input.wbsNodeId,
    lbsNodeId: input.lbsNodeId,
    gaebAllocations: [...input.gaebAllocations],
  };
  const nextTasks = tasks.map((task) =>
    task.uid === currentTask.uid ? updatedTask : task,
  );
  const startDates = nextTasks
    .map((task) => task.startDate)
    .filter((date): date is string => date !== null);
  const finishDates = nextTasks
    .map((task) => task.finishDate)
    .filter((date): date is string => date !== null);

  return {
    ok: true,
    tasks: nextTasks,
    startDate: startDates.length ? startDates.sort()[0] : null,
    finishDate: finishDates.length ? finishDates.sort().at(-1)! : null,
  };
}
