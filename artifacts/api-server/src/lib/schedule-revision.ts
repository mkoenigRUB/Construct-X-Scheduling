import { createHash } from "node:crypto";

export type ScheduleSnapshot = {
  tasks: unknown;
  wbsNodes: unknown;
  lbsNodes: unknown;
};

export function getScheduleRevision(snapshot: ScheduleSnapshot): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        tasks: snapshot.tasks,
        wbsNodes: snapshot.wbsNodes,
        lbsNodes: snapshot.lbsNodes,
      }),
    )
    .digest("hex");
}

export function matchesScheduleRevision(
  snapshot: ScheduleSnapshot,
  expectedRevision: string,
): boolean {
  return getScheduleRevision(snapshot) === expectedRevision;
}
