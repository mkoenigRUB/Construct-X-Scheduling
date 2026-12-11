import type { ConstructXPlanningContext } from "./construct-x-export.ts";

export const projectScheduleConfirmationPolicy = {
  id: "project-schedule-confirmation",
  label: "Projektinterne Terminabstimmung",
  rightsStatement:
    "Die Informationen dürfen ausschließlich für die Bauablaufplanung und Terminabstimmung dieses Projekts genutzt werden. Eine Nutzung außerhalb des Projekts oder Weitergabe ist nicht gestattet. Die Informationen sind vertraulich zu behandeln.",
  description:
    "Nutzung nur für Bauablaufplanung und Terminabstimmung in diesem Projekt. Keine Weitergabe. Vertraulich zu behandeln.",
} as const;

export type ScheduleConfirmationFields = {
  includeEarliestStart: boolean;
  includeEarliestFinish: boolean;
  includeLatestStart: boolean;
  includeLatestFinish: boolean;
  includePredecessors: boolean;
  includeSuccessors: boolean;
  includeComment: boolean;
  comment: string;
};

const OPTIONAL_DATE_PROPERTIES = {
  includeEarliestStart: "conx-cs:earliestStart",
  includeEarliestFinish: "conx-cs:earliestFinish",
  includeLatestStart: "conx-cs:latestStart",
  includeLatestFinish: "conx-cs:latestFinish",
} as const;

export function buildScheduleConfirmationContext(
  context: ConstructXPlanningContext,
  fields: ScheduleConfirmationFields,
): ConstructXPlanningContext {
  const entities = context.content.entities.map((entity) => {
    if (entity.type === "dcat:Dataset") {
      const descriptions = Array.isArray(entity["dcterms:description"])
        ? entity["dcterms:description"]
        : entity["dcterms:description"]
          ? [entity["dcterms:description"]]
          : [];
      const comment = fields.includeComment ? fields.comment.trim() : "";
      return {
        ...entity,
        "dcterms:rights": {
          value: projectScheduleConfirmationPolicy.rightsStatement,
          language: "de",
        },
        ...(comment
          ? {
              "dcterms:description": [
                ...descriptions,
                {
                  value: `Kommentar zur Terminabstimmung: ${comment}`,
                  language: "de",
                },
              ],
            }
          : {}),
      };
    }

    const isActivity = entity.type === "conx-cs:Activity"
      || (Array.isArray(entity.type) && entity.type.includes("conx-cs:Activity"));
    if (!isActivity) return entity;

    const activity = { ...entity };
    for (const [option, property] of Object.entries(OPTIONAL_DATE_PROPERTIES)) {
      if (!fields[option as keyof typeof OPTIONAL_DATE_PROPERTIES]) {
        delete activity[property];
      }
    }
    return activity;
  });

  return {
    ...context,
    content: {
      ...context.content,
      entities,
    },
  };
}
