import type { ScheduleTask } from "@workspace/api-client-react";

export type TaskEditorValues = {
  name: string;
  startDate: string;
  finishDate: string;
  durationDays: string;
  percentComplete: string;
  isMilestone: boolean;
  isSummary: boolean;
  predecessorUids: string[];
  wbsNodeId: string;
  lbsNodeId: string;
};

export type TaskEditorPayloadResult =
  | { ok: true; data: Pick<ScheduleTask, "name" | "startDate" | "finishDate" | "durationDays" | "percentComplete" | "isMilestone" | "predecessorUids" | "wbsNodeId" | "lbsNodeId"> }
  | { ok: false; error: string };

export function buildTaskEditorPayload(values: TaskEditorValues): TaskEditorPayloadResult {
  const durationDays = values.durationDays.trim() ? Number(values.durationDays) : null;
  const percentComplete = Number(values.percentComplete);
  if (
    (durationDays !== null && (!Number.isFinite(durationDays) || durationDays < 0)) ||
    !Number.isInteger(percentComplete) ||
    percentComplete < 0 ||
    percentComplete > 100
  ) {
    return { ok: false, error: "Bitte prüfen Sie Dauer und Fortschritt." };
  }

  return {
    ok: true,
    data: {
      name: values.name.trim(),
      startDate: values.startDate || null,
      finishDate:
        values.isMilestone && values.startDate
          ? values.startDate
          : values.finishDate || null,
      durationDays: values.isMilestone ? 0 : durationDays,
      percentComplete,
      isMilestone: values.isSummary ? false : values.isMilestone,
      predecessorUids: [...values.predecessorUids],
      wbsNodeId: values.wbsNodeId || null,
      lbsNodeId: values.lbsNodeId || null,
    },
  };
}
