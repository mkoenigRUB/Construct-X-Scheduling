import type { ScheduleTask } from "@workspace/api-client-react";

export type TaskEditorValues = {
  name: string;
  description: string;
  activityStatus: ScheduleTask["activityStatus"];
  startDate: string;
  finishDate: string;
  earliestStart: string;
  earliestFinish: string;
  latestStart: string;
  latestFinish: string;
  durationDays: string;
  percentComplete: string;
  isMilestone: boolean;
  isSummary: boolean;
  predecessorUids: string[];
  predecessorRelationships: ScheduleTask["predecessorRelationships"];
  wbsNodeId: string;
  lbsNodeId: string;
};

export type TaskEditorPayloadResult =
  | {
      ok: true;
      data: Pick<
        ScheduleTask,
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
      >
    }
  | { ok: false; error: string };

const ISO_DURATION_PATTERN =
  /^-?P(?=.*\d)(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?:\d+H)?(?:\d+M)?(?:\d+(?:\.\d+)?S)?)?$/;

function parseDateTimeLocal(value: string): string | null | undefined {
  if (!value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function buildTaskEditorPayload(values: TaskEditorValues): TaskEditorPayloadResult {
  const durationDays = values.durationDays.trim() ? Number(values.durationDays) : null;
  const percentComplete = Number(values.percentComplete);
  const earliestStart = parseDateTimeLocal(values.earliestStart);
  const earliestFinish = parseDateTimeLocal(values.earliestFinish);
  const latestStart = parseDateTimeLocal(values.latestStart);
  const latestFinish = parseDateTimeLocal(values.latestFinish);
  const selectedPredecessors = new Set(values.predecessorUids);
  const relationshipUids = values.predecessorRelationships.map(
    (relationship) => relationship.predecessorUid,
  );
  if (
    (durationDays !== null && (!Number.isFinite(durationDays) || durationDays < 0)) ||
    !Number.isInteger(percentComplete) ||
    percentComplete < 0 ||
    percentComplete > 100 ||
    earliestStart === undefined ||
    earliestFinish === undefined ||
    latestStart === undefined ||
    latestFinish === undefined ||
    new Set(relationshipUids).size !== relationshipUids.length ||
    relationshipUids.length !== selectedPredecessors.size ||
    relationshipUids.some((uid) => !selectedPredecessors.has(uid)) ||
    values.predecessorRelationships.some(
      (relationship) =>
        relationship.lag !== null &&
        !ISO_DURATION_PATTERN.test(relationship.lag.trim()),
    )
  ) {
    return {
      ok: false,
      error: "Bitte prüfen Sie Dauer, Fortschritt, Zeitangaben und Anordnungsbeziehungen.",
    };
  }
  if (
    (earliestStart && earliestFinish && earliestFinish < earliestStart) ||
    (latestStart && latestFinish && latestFinish < latestStart)
  ) {
    return {
      ok: false,
      error: "Ein berechneter Endtermin darf nicht vor dem zugehörigen Anfangstermin liegen.",
    };
  }

  return {
    ok: true,
    data: {
      name: values.name.trim(),
      description: values.description.trim() || null,
      activityStatus: values.activityStatus,
      startDate: values.startDate || null,
      finishDate:
        values.isMilestone && values.startDate
          ? values.startDate
          : values.finishDate || null,
      earliestStart,
      earliestFinish,
      latestStart,
      latestFinish,
      durationDays: values.isMilestone ? 0 : durationDays,
      percentComplete,
      isMilestone: values.isSummary ? false : values.isMilestone,
      predecessorUids: [...values.predecessorUids],
      predecessorRelationships: values.predecessorRelationships.map(
        (relationship) => ({
          ...relationship,
          lag: relationship.lag?.trim() || null,
        }),
      ),
      wbsNodeId: values.wbsNodeId || null,
      lbsNodeId: values.lbsNodeId || null,
    },
  };
}
