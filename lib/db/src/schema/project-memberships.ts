import { primaryKey, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { projectsTable } from "./projects";
import { applicationUsersTable } from "./users";

export const projectMembershipsTable = pgTable(
  "project_memberships",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projectsTable.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => applicationUsersTable.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "editor", "reader"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.userId] })],
);

export type ProjectMembership = typeof projectMembershipsTable.$inferSelect;
export type ProjectRole = ProjectMembership["role"];
