import { randomInt } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import {
  applicationCompaniesTable,
  applicationUserBpnTable,
  applicationUserProfileTable,
  applicationUsersTable,
  db,
  type ApplicationCompany,
} from "@workspace/db";

const BPN_CHARACTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const COMPANY_BPN_PATTERN = /^BPN[LS][A-Z0-9]{12}$/;
const DEFAULT_MIGRATED_COMPANY_NAME = "Ruhr-Universität Bochum";

export class CompanyBpnConflictError extends Error {
  constructor(message = "Diese BPN ist bereits einem anderen Unternehmen zugeordnet.") {
    super(message);
    this.name = "CompanyBpnConflictError";
  }
}

export function generateCompanyBpn(): string {
  let suffix = "";
  for (let index = 0; index < 12; index += 1) {
    suffix += BPN_CHARACTERS[randomInt(BPN_CHARACTERS.length)];
  }
  return `BPNL${suffix}`;
}

export function normalizeCompanyBpn(value: string): string {
  return value.trim().toUpperCase();
}

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: string; cause?: { code?: string } };
  return candidate.code === "23505" || candidate.cause?.code === "23505";
}

type DbExecutor = Pick<typeof db, "select" | "insert" | "update" | "execute">;

export async function createCompanyRecord(
  executor: DbExecutor,
  input: { name: string; bpn?: string },
): Promise<ApplicationCompany> {
  const trimmedName = input.name.trim();
  if (input.bpn !== undefined) {
    const normalizedBpn = normalizeCompanyBpn(input.bpn);
    try {
      const [created] = await executor
        .insert(applicationCompaniesTable)
        .values({ name: trimmedName, bpn: normalizedBpn })
        .returning();
      if (!created) {
        throw new Error("Das Unternehmen konnte nicht gespeichert werden.");
      }
      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new CompanyBpnConflictError();
      }
      throw error;
    }
  }

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidateBpn = generateCompanyBpn();
    const [created] = await executor
      .insert(applicationCompaniesTable)
      .values({ name: trimmedName, bpn: candidateBpn })
      .onConflictDoNothing({ target: applicationCompaniesTable.bpn })
      .returning();
    if (created) return created;
  }
  throw new Error("Es konnte keine eindeutige Unternehmens-BPN erzeugt werden.");
}

async function ensureCompanyForBpn(
  executor: DbExecutor,
  name: string,
  rawBpn: string,
): Promise<ApplicationCompany> {
  const bpn = normalizeCompanyBpn(rawBpn);
  const [existing] = await executor
    .select()
    .from(applicationCompaniesTable)
    .where(eq(applicationCompaniesTable.bpn, bpn));
  if (existing) return existing;

  const [inserted] = await executor
    .insert(applicationCompaniesTable)
    .values({ name: name.trim(), bpn })
    .onConflictDoNothing({ target: applicationCompaniesTable.bpn })
    .returning();
  if (inserted) return inserted;

  const [concurrent] = await executor
    .select()
    .from(applicationCompaniesTable)
    .where(eq(applicationCompaniesTable.bpn, bpn));
  if (!concurrent) {
    throw new Error("Unternehmens-BPN konnte nicht migriert werden.");
  }
  return concurrent;
}

export async function migrateLegacyBpnsToCompanies(
  executor: DbExecutor,
): Promise<ApplicationCompany | null> {
  await executor.execute(
    sql`select pg_advisory_xact_lock(hashtext('bauablaufplan:company-bpn-migration'))`,
  );

  const [legacyDefaultProfile] = await executor
    .select()
    .from(applicationUserProfileTable)
    .where(eq(applicationUserProfileTable.id, "default"));

  let defaultCompany: ApplicationCompany | null = null;
  if (legacyDefaultProfile?.senderBpn) {
    defaultCompany = await ensureCompanyForBpn(
      executor,
      DEFAULT_MIGRATED_COMPANY_NAME,
      legacyDefaultProfile.senderBpn,
    );
  }

  const legacyUserBpns = await executor
    .select()
    .from(applicationUserBpnTable);

  if (legacyUserBpns.length > 0) {
    const users = await executor
      .select()
      .from(applicationUsersTable);
    const userById = new Map(users.map((user) => [user.id, user]));

    for (const row of legacyUserBpns) {
      const user = userById.get(row.userId);
      if (!user || user.companyId) continue;

      const normalized = normalizeCompanyBpn(row.senderBpn);
      const isDefaultBpn =
        defaultCompany !== null && normalized === normalizeCompanyBpn(defaultCompany.bpn);
      const companyName = isDefaultBpn
        ? defaultCompany!.name
        : `Unternehmen (${user.fullName || user.email})`;
      const company = await ensureCompanyForBpn(executor, companyName, normalized);

      await executor
        .update(applicationUsersTable)
        .set({ companyId: company.id })
        .where(eq(applicationUsersTable.id, user.id));
    }
  }

  if (defaultCompany) {
    await executor
      .update(applicationUsersTable)
      .set({ companyId: defaultCompany.id })
      .where(
        sql`${applicationUsersTable.isGlobalAdmin} = true and ${applicationUsersTable.companyId} is null`,
      );
  }

  return defaultCompany;
}

let legacyMigrationPromise: Promise<void> | null = null;

export function ensureLegacyCompanyMigration(): Promise<void> {
  if (!legacyMigrationPromise) {
    legacyMigrationPromise = db
      .transaction(async (transaction) => {
        await migrateLegacyBpnsToCompanies(transaction);
      })
      .catch((error) => {
        legacyMigrationPromise = null;
        throw error;
      });
  }
  return legacyMigrationPromise;
}

export async function ensureCompanyForBootstrapAdmin(
  executor: DbExecutor,
  userId: string,
): Promise<ApplicationCompany> {
  const defaultCompany = await migrateLegacyBpnsToCompanies(executor);
  const [user] = await executor
    .select()
    .from(applicationUsersTable)
    .where(eq(applicationUsersTable.id, userId));

  if (user?.companyId) {
    const [existing] = await executor
      .select()
      .from(applicationCompaniesTable)
      .where(eq(applicationCompaniesTable.id, user.companyId));
    if (existing) return existing;
  }

  const targetCompany =
    defaultCompany ??
    (await createCompanyRecord(executor, { name: DEFAULT_MIGRATED_COMPANY_NAME }));

  await executor
    .update(applicationUsersTable)
    .set({ companyId: targetCompany.id })
    .where(eq(applicationUsersTable.id, userId));

  return targetCompany;
}
