import { createInsertSchema } from "drizzle-zod";
import { date, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export type StoredScheduleTask = {
  uid: string;
  id: string;
  outlineNumber: string | null;
  outlineLevel: number;
  name: string;
  startDate: string | null;
  finishDate: string | null;
  durationDays: number | null;
  percentComplete: number;
  isMilestone: boolean;
  isSummary: boolean;
  predecessorUids: string[];
  wbsNodeId: string | null;
  lbsNodeId: string | null;
};

export type BreakdownNode = {
  id: string;
  name: string;
  parentId: string | null;
};

export const projectsTable = pgTable("construction_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  projectCode: text("project_code"),
  location: text("location"),
  tasks: jsonb("tasks").$type<StoredScheduleTask[]>().notNull().default([]),
  wbsNodes: jsonb("wbs_nodes").$type<BreakdownNode[]>().notNull().default([]),
  lbsNodes: jsonb("lbs_nodes").$type<BreakdownNode[]>().notNull().default([]),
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
