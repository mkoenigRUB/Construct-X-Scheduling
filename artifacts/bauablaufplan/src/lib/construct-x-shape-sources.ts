import breakdownStructure from "./construct-x-shapes/breakdown-structure-core-0.7.0.ttl?raw";
import constructionProgressReport from "./construct-x-shapes/construction-progress-report-core-0.1.0.ttl?raw";
import constructionSchedule from "./construct-x-shapes/construction-schedule-core-0.5.0.ttl?raw";
import gaebBoq from "./construct-x-shapes/gaeb-boq-core-0.5.0.ttl?raw";
import scheduleBoqLink from "./construct-x-shapes/schedule-boq-link-core-0.2.1.ttl?raw";
import scheduleBreakdownLink from "./construct-x-shapes/schedule-breakdown-link-core-0.6.0.ttl?raw";
import scheduleProgressReportLink from "./construct-x-shapes/schedule-progress-report-link-core-0.1.0.ttl?raw";

export const constructXShapeSources = {
  constructionSchedule,
  breakdownStructure,
  gaebBoq,
  constructionProgressReport,
  scheduleBreakdownLink,
  scheduleBoqLink,
  scheduleProgressReportLink,
};

export type ConstructXShapeSources = typeof constructXShapeSources;
