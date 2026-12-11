import { createInsertSchema } from "drizzle-zod";
import { date, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export type StoredScheduleTask = {
  uid: string;
  iri?: string;
  id: string;
  outlineNumber: string | null;
  outlineLevel: number;
  name: string;
  description?: string | null;
  activityStatus?: ActivityStatus | null;
  coordinationStatus?: TaskCoordinationStatus | null;
  coordinationContractorIds?: string[];
  startDate: string | null;
  finishDate: string | null;
  earliestStart?: string | null;
  earliestFinish?: string | null;
  latestStart?: string | null;
  latestFinish?: string | null;
  durationDays: number | null;
  percentComplete: number;
  isMilestone: boolean;
  isSummary: boolean;
  predecessorUids: string[];
  predecessorRelationships?: StoredPrecedenceRelationship[];
  wbsNodeId: string | null;
  lbsNodeId: string | null;
  gaebAllocations: GaebTaskAllocation[];
  refinement?: StoredTaskRefinement | null;
};

export type StoredTaskRefinement = {
  sourceActivityIri: string;
  sourceFileName: string;
  sourceKind: "file" | "doppelboden-example";
  batchId: string;
  parentUid: string;
  parentWasSummary: boolean;
};

export type ActivityStatus = "Planned" | "InProgress" | "Completed" | "Cancelled";
export type TaskCoordinationStatus = "InCoordination" | "Agreed";

export type PrecedenceRelationshipType =
  | "FinishToStart"
  | "StartToStart"
  | "FinishToFinish"
  | "StartToFinish";

export type StoredPrecedenceRelationship = {
  predecessorUid: string;
  relationshipType: PrecedenceRelationshipType | null;
  lag: string | null;
};

export type GaebTaskAllocation = {
  splitId: string;
  quantity: number;
};

export type BreakdownNode = {
  id: string;
  name: string;
  parentId: string | null;
};

export type ProjectContractor = {
  id: string;
  name: string;
  trades: string[];
  bpn?: string;
  taskUids?: string[];
};

export type StoredGaebEntry = {
  id: string;
  parentId: string | null;
  depth: number;
  sortOrder: number;
  kind: "heading" | "position" | "remark" | "performanceDescription";
  ordinalNumber: string | null;
  label: string;
  shortText: string | null;
  longText: string | null;
  quantity: number | null;
  quantitySplits: GaebQuantitySplit[];
  unit: string | null;
  positionType:
    | "standard"
    | "text"
    | "alternative"
    | "provisional"
    | "lump_sum"
    | "hourly"
    | "markup"
    | null;
};

export type GaebQuantitySplit = {
  id: string;
  label: string;
  quantity: number;
};

export type StoredGaebDocument = {
  version: "3.3";
  schemaDate: string | null;
  phase: "83";
  projectName: string | null;
  projectNumber: string | null;
  currency: string | null;
  openingDate: string | null;
  constructionStartDate: string | null;
  constructionFinishDate: string | null;
  entries: StoredGaebEntry[];
};

export const applicationUserProfileTable = pgTable("application_user_profile", {
  id: text("id").primaryKey().default("default"),
  senderBpn: text("sender_bpn").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertApplicationUserProfileSchema = createInsertSchema(
  applicationUserProfileTable,
).omit({ createdAt: true, updatedAt: true });

export type ApplicationUserProfile = typeof applicationUserProfileTable.$inferSelect;

export const projectsTable = pgTable("construction_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  projectCode: text("project_code"),
  sourceSystem: text("source_system", { enum: ["ms-project", "rib-itwo-4.0"] }),
  location: text("location"),
  tasks: jsonb("tasks").$type<StoredScheduleTask[]>().notNull().default([]),
  wbsNodes: jsonb("wbs_nodes").$type<BreakdownNode[]>().notNull().default([]),
  lbsNodes: jsonb("lbs_nodes").$type<BreakdownNode[]>().notNull().default([]),
  contractors: jsonb("contractors").$type<ProjectContractor[]>().notNull().default([]),
  gaebDocument: jsonb("gaeb_document").$type<StoredGaebDocument | null>(),
  gaebSourceFileName: text("gaeb_source_file_name"),
  gaebImportedAt: timestamp("gaeb_imported_at", { withTimezone: true }),
  startDate: date("start_date", { mode: "string" }),
  finishDate: date("finish_date", { mode: "string" }),
  sourceFileName: text("source_file_name"),
  importedAt: timestamp("imported_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertProjectSchema = createInsertSchema(projectsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Project = typeof projectsTable.$inferSelect;
