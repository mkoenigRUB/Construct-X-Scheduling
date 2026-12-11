import { createInsertSchema } from "drizzle-zod";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const applicationCompaniesTable = pgTable("application_companies", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  bpn: text("bpn").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const insertApplicationCompanySchema = createInsertSchema(
  applicationCompaniesTable,
).omit({ id: true, createdAt: true, updatedAt: true });

export type InsertApplicationCompany = z.infer<typeof insertApplicationCompanySchema>;
export type ApplicationCompany = typeof applicationCompaniesTable.$inferSelect;
