import type { ScheduleTask } from "@workspace/api-client-react";
import {
  createTaskUidFilter,
  type StructureTaskFilter,
} from "./structure-task-filter.ts";

export type CoordinationDisplayStatus =
  | "unassigned"
  | "assigned"
  | "in-coordination"
  | "agreed";

export const coordinationStatusLabels: Record<CoordinationDisplayStatus, string> = {
  unassigned: "Keine Zuordnung",
  assigned: "Zuordnung vorhanden",
  "in-coordination": "In Abstimmung",
  agreed: "Abgestimmt",
};

export const filterableCoordinationStatuses: CoordinationDisplayStatus[] = [
  "unassigned",
  "assigned",
  "in-coordination",
];

type ContractorAssignment = {
  id: string;
  taskUids?: string[] | null;
};

export function getTaskCoordinationStatus(
  task: Pick<ScheduleTask, "uid" | "coordinationStatus" | "coordinationContractorIds">,
  contractors: ContractorAssignment[],
): CoordinationDisplayStatus {
  const assignedContractors = contractors.filter((contractor) =>
    contractor.taskUids?.includes(task.uid),
  );
  if (assignedContractors.length === 0) return "unassigned";
  const requestedContractorIds = task.coordinationContractorIds ?? [];
  const hasActiveRequest = task.coordinationStatus === "InCoordination"
    && (
      requestedContractorIds.length === 0
      || assignedContractors.some((contractor) =>
        requestedContractorIds.includes(contractor.id),
      )
    );
  return hasActiveRequest ? "in-coordination" : "assigned";
}

export function createCoordinationTaskFilter(
  tasks: Array<Pick<ScheduleTask, "uid" | "outlineLevel" | "isSummary" | "coordinationStatus" | "coordinationContractorIds">>,
  contractors: ContractorAssignment[],
  selectedStatuses: ReadonlySet<CoordinationDisplayStatus>,
  baseFilter: StructureTaskFilter | null,
): StructureTaskFilter | null {
  if (selectedStatuses.size === 0) return baseFilter;

  const baseMatches = baseFilter?.matchTaskUids;
  const matchingUids = new Set(
    tasks
      .filter((task) =>
        selectedStatuses.has(getTaskCoordinationStatus(task, contractors))
        && (!baseMatches || baseMatches.has(task.uid)),
      )
      .map((task) => task.uid),
  );
  const label = [
    baseFilter?.label,
    [...selectedStatuses].map((status) => coordinationStatusLabels[status]).join(", "),
  ].filter(Boolean).join(" · ");

  if (matchingUids.size === 0) {
    return {
      kind: "contractor-activities",
      nodeId: null,
      label,
      matchTaskUids: matchingUids,
      includedTaskUids: new Set(),
      contextTaskUids: new Set(),
    };
  }

  return createTaskUidFilter(matchingUids, tasks, label);
}
