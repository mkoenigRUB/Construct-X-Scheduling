import { and, eq, sql } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import {
  applicationCompaniesTable,
  applicationUsersTable,
  db,
  projectMembershipsTable,
  projectsTable,
} from "@workspace/db";
import {
  ensureCompanyForBootstrapAdmin,
  ensureLegacyCompanyMigration,
} from "../lib/company-bpn";

export type ApplicationUserContext = {
  id: string;
  email: string;
  fullName: string;
  isGlobalAdmin: boolean;
  companyId: string | null;
  companyName: string | null;
  companyBpn: string | null;
};

declare global {
  namespace Express {
    interface Request {
      applicationUser?: ApplicationUserContext;
    }
  }
}

async function resolveCompanyDetails(companyId: string | null): Promise<{
  companyId: string | null;
  companyName: string | null;
  companyBpn: string | null;
}> {
  if (!companyId) {
    return { companyId: null, companyName: null, companyBpn: null };
  }
  const [company] = await db
    .select()
    .from(applicationCompaniesTable)
    .where(eq(applicationCompaniesTable.id, companyId));
  if (!company) {
    return { companyId: null, companyName: null, companyBpn: null };
  }
  return {
    companyId: company.id,
    companyName: company.name,
    companyBpn: company.bpn,
  };
}

async function promoteConfiguredBootstrapAdmin(
  user: ApplicationUserContext,
): Promise<ApplicationUserContext> {
  const bootstrapEmail = process.env.CLERK_BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  if (!bootstrapEmail || user.email.toLowerCase() !== bootstrapEmail) return user;

  return db.transaction(async (transaction) => {
    await transaction.execute(sql`select pg_advisory_xact_lock(hashtext('bauablaufplan:initial-admin'))`);
    const [current] = await transaction
      .select()
      .from(applicationUsersTable)
      .where(eq(applicationUsersTable.id, user.id));
    const [firstAdmin] = await transaction
      .select({ id: applicationUsersTable.id })
      .from(applicationUsersTable)
      .where(eq(applicationUsersTable.isGlobalAdmin, true))
      .limit(1);

    if (firstAdmin && firstAdmin.id !== user.id) {
      return { ...user, isGlobalAdmin: current?.isGlobalAdmin ?? false };
    }

    const [admin] = await transaction
      .update(applicationUsersTable)
      .set({ isGlobalAdmin: true })
      .where(eq(applicationUsersTable.id, user.id))
      .returning();
    if (!admin) return user;

    const legacyProjects = await transaction
      .select({ id: projectsTable.id })
      .from(projectsTable);
    for (const project of legacyProjects) {
      await transaction
        .insert(projectMembershipsTable)
        .values({ projectId: project.id, userId: user.id, role: "owner" })
        .onConflictDoNothing();
    }

    const company = await ensureCompanyForBootstrapAdmin(transaction, user.id);
    return {
      ...user,
      isGlobalAdmin: true,
      companyId: company.id,
      companyName: company.name,
      companyBpn: company.bpn,
    };
  });
}

export async function requireApplicationUser(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const auth = getAuth(req);
  const userId = auth.userId;
  if (!userId) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }

  try {
    await ensureLegacyCompanyMigration();

    const clerkUser = await clerkClient.users.getUser(userId);
    const primaryEmail = clerkUser.emailAddresses.find(
      (address) => address.id === clerkUser.primaryEmailAddressId,
    );
    if (!primaryEmail || primaryEmail.verification?.status !== "verified") {
      res.status(403).json({ error: "Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse." });
      return;
    }

    const fullName = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ")
      || primaryEmail.emailAddress;
    const [savedUser] = await db
      .insert(applicationUsersTable)
      .values({ id: userId, email: primaryEmail.emailAddress, fullName })
      .onConflictDoUpdate({
        target: applicationUsersTable.id,
        set: { email: primaryEmail.emailAddress, fullName },
      })
      .returning();
    if (!savedUser) {
      res.status(500).json({ error: "Das Benutzerkonto konnte nicht geladen werden." });
      return;
    }

    const company = await resolveCompanyDetails(savedUser.companyId);
    req.applicationUser = await promoteConfiguredBootstrapAdmin({
      id: savedUser.id,
      email: savedUser.email,
      fullName: savedUser.fullName,
      isGlobalAdmin: savedUser.isGlobalAdmin,
      ...company,
    });
    next();
  } catch (error) {
    next(error);
  }
}

export function requireGlobalAdministrator(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.applicationUser?.isGlobalAdmin) {
    res.status(403).json({ error: "Diese Funktion ist globalen Administratoren vorbehalten." });
    return;
  }
  next();
}

export function requireAssignedCompany(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  if (!user.companyId && !user.isGlobalAdmin) {
    res.status(403).json({
      error: "Ihr Konto ist noch keinem Unternehmen zugeordnet. Ein Administrator muss Sie zuerst einem Unternehmen zuweisen.",
      code: "COMPANY_ASSIGNMENT_REQUIRED",
    });
    return;
  }
  next();
}

export async function findProjectMembership(
  projectId: string,
  userId: string,
) {
  const [membership] = await db
    .select()
    .from(projectMembershipsTable)
    .where(and(
      eq(projectMembershipsTable.projectId, projectId),
      eq(projectMembershipsTable.userId, userId),
    ));
  return membership;
}
