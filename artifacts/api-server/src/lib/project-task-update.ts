import type { BreakdownNode, StoredScheduleTask } from "@workspace/db";

export type TaskUpdateInput = Pick<
  StoredScheduleTask,
  | "name"
  | "description"
  | "activityStatus"
  | "startDate"
  | "finishDate"
  | "earliestStart"
  | "earliestFinish"
  | "latestStart"
  | "latestFinish"
  | "durationDays"
  | "percentComplete"
  | "isMilestone"
  | "predecessorUids"
  | "predecessorRelationships"
  | "wbsNodeId"
  | "lbsNodeId"
  | "gaebAllocations"
> &
  Required<
    Pick<
      StoredScheduleTask,
      | "description"
      | "activityStatus"
      | "earliestStart"
      | "earliestFinish"
      | "latestStart"
      | "latestFinish"
      | "predecessorRelationships"
    >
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
  const predecessorRelationUids = input.predecessorRelationships.map(
    (relationship) => relationship.predecessorUid,
  );
  const selectedPredecessorUids = new Set(input.predecessorUids);
  if (
    new Set(predecessorRelationUids).size !== predecessorRelationUids.length ||
    predecessorRelationUids.length !== selectedPredecessorUids.size ||
    predecessorRelationUids.some((uid) => !selectedPredecessorUids.has(uid))
  ) {
    return {
      ok: false,
      error: "Für jeden Vorgänger muss genau eine Beziehungseigenschaft vorliegen.",
    };
  }
  const xsdDurationPattern =
    /^-?P(?=.*\d)(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?)?$/;
  if (
    input.predecessorRelationships.some(
      (relationship) =>
        relationship.lag !== null && !xsdDurationPattern.test(relationship.lag),
    )
  ) {
    return {
      ok: false,
      error: "Der Zeitabstand muss eine gültige ISO-8601-Dauer sein, zum Beispiel P2D oder PT8H.",
    };
  }
  const invalidDateRange = (start: string | null, finish: string | null) =>
    start !== null &&
    finish !== null &&
    new Date(finish).getTime() < new Date(start).getTime();
  if (
    invalidDateRange(input.earliestStart, input.earliestFinish) ||
    invalidDateRange(input.latestStart, input.latestFinish)
  ) {
    return {
      ok: false,
      error: "Ein berechneter Endtermin darf nicht vor dem zugehörigen Anfangstermin liegen.",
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
    description: input.description?.trim() || null,
    activityStatus: input.activityStatus,
    startDate: input.startDate,
    finishDate:
      input.isMilestone && input.startDate ? input.startDate : input.finishDate,
    earliestStart: input.earliestStart,
    earliestFinish: input.earliestFinish,
    latestStart: input.latestStart,
    latestFinish: input.latestFinish,
    durationDays: input.isMilestone ? 0 : input.durationDays,
    percentComplete: input.percentComplete,
    isMilestone: input.isMilestone,
    predecessorUids: [...input.predecessorUids],
    predecessorRelationships: input.predecessorRelationships.map(
      (relationship) => ({
        ...relationship,
        lag: relationship.lag?.trim() || null,
      }),
    ),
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
