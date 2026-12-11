import { createInsertSchema } from "drizzle-zod";
import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { applicationCompaniesTable } from "./companies";

export const applicationUsersTable = pgTable("application_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  fullName: text("full_name").notNull(),
  companyId: uuid("company_id")
    .references(() => applicationCompaniesTable.id, { onDelete: "restrict" }),
  isGlobalAdmin: boolean("is_global_admin")
    .notNull()
    .default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const applicationUserBpnTable = pgTable("application_user_bpn", {
  userId: text("user_id")
    .primaryKey()
    .references(() => applicationUsersTable.id, { onDelete: "cascade" }),
  senderBpn: text("sender_bpn").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertApplicationUserSchema = createInsertSchema(
  applicationUsersTable,
).omit({ createdAt: true, updatedAt: true });

export type ApplicationUser = typeof applicationUsersTable.$inferSelect;
export type ApplicationUserBpn = typeof applicationUserBpnTable.$inferSelect;
