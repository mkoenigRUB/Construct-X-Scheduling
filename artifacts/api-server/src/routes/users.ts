import { and, eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  CreateApplicationCompanyBody,
  CreateApplicationCompanyResponse,
  GetSessionUserResponse,
  ListApplicationCompaniesResponse,
  ListApplicationUsersResponse,
  ListProjectMembershipsResponse,
  SetApplicationUserCompanyBody,
  SetApplicationUserCompanyParams,
  SetApplicationUserCompanyResponse,
  SetProjectMembershipBody,
  SetProjectMembershipParams,
  SetProjectMembershipResponse,
  UpdateApplicationCompanyBody,
  UpdateApplicationCompanyParams,
  UpdateApplicationCompanyResponse,
} from "@workspace/api-zod";
import {
  applicationCompaniesTable,
  applicationUsersTable,
  db,
  projectMembershipsTable,
  projectsTable,
} from "@workspace/db";
import {
  CompanyBpnConflictError,
  createCompanyRecord,
  isUniqueViolation,
  normalizeCompanyBpn,
} from "../lib/company-bpn";
import { requireGlobalAdministrator } from "../middlewares/application-auth";

const router: IRouter = Router();

router.get("/session", (req, res): void => {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  res.json(GetSessionUserResponse.parse(user));
});

router.get("/admin/users", requireGlobalAdministrator, async (_req, res): Promise<void> => {
  const [users, companies] = await Promise.all([
    db.select().from(applicationUsersTable).orderBy(applicationUsersTable.email),
    db.select().from(applicationCompaniesTable),
  ]);
  const companyById = new Map(companies.map((company) => [company.id, company]));
  res.json(ListApplicationUsersResponse.parse(users.map((user) => {
    const company = user.companyId ? companyById.get(user.companyId) : undefined;
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      isGlobalAdmin: user.isGlobalAdmin,
      companyId: company?.id ?? null,
      companyName: company?.name ?? null,
      companyBpn: company?.bpn ?? null,
      senderBpn: company?.bpn ?? null,
    };
  })));
});

router.get("/admin/companies", requireGlobalAdministrator, async (_req, res): Promise<void> => {
  const [companies, users] = await Promise.all([
    db.select().from(applicationCompaniesTable).orderBy(applicationCompaniesTable.name),
    db.select({ companyId: applicationUsersTable.companyId }).from(applicationUsersTable),
  ]);
  const countByCompany = new Map<string, number>();
  for (const user of users) {
    if (!user.companyId) continue;
    countByCompany.set(user.companyId, (countByCompany.get(user.companyId) ?? 0) + 1);
  }
  res.json(ListApplicationCompaniesResponse.parse(companies.map((company) => ({
    id: company.id,
    name: company.name,
    bpn: company.bpn,
    memberCount: countByCompany.get(company.id) ?? 0,
  }))));
});

router.post("/admin/companies", requireGlobalAdministrator, async (req, res): Promise<void> => {
  const parsed = CreateApplicationCompanyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const name = parsed.data.name.trim();
  if (!name) {
    res.status(400).json({ error: "Bitte geben Sie einen Unternehmensnamen an." });
    return;
  }

  try {
    const created = await createCompanyRecord(db, {
      name,
      bpn: parsed.data.bpn,
    });
    res.status(201).json(CreateApplicationCompanyResponse.parse({
      id: created.id,
      name: created.name,
      bpn: created.bpn,
      memberCount: 0,
    }));
  } catch (error) {
    if (error instanceof CompanyBpnConflictError) {
      res.status(409).json({ error: error.message });
      return;
    }
    throw error;
  }
});

router.put(
  "/admin/companies/:companyId",
  requireGlobalAdministrator,
  async (req, res): Promise<void> => {
    const params = UpdateApplicationCompanyParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = UpdateApplicationCompanyBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const name = parsed.data.name.trim();
    if (!name) {
      res.status(400).json({ error: "Bitte geben Sie einen Unternehmensnamen an." });
      return;
    }

    const [existing] = await db
      .select()
      .from(applicationCompaniesTable)
      .where(eq(applicationCompaniesTable.id, params.data.companyId));
    if (!existing) {
      res.status(404).json({ error: "Unternehmen nicht gefunden." });
      return;
    }

    const nextBpn = parsed.data.bpn !== undefined
      ? normalizeCompanyBpn(parsed.data.bpn)
      : existing.bpn;

    try {
      const [updated] = await db
        .update(applicationCompaniesTable)
        .set({ name, bpn: nextBpn })
        .where(eq(applicationCompaniesTable.id, existing.id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: "Unternehmen nicht gefunden." });
        return;
      }

      const [memberCountRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(applicationUsersTable)
        .where(eq(applicationUsersTable.companyId, updated.id));

      res.json(UpdateApplicationCompanyResponse.parse({
        id: updated.id,
        name: updated.name,
        bpn: updated.bpn,
        memberCount: memberCountRow?.count ?? 0,
      }));
    } catch (error) {
      if (isUniqueViolation(error)) {
        res.status(409).json({ error: "Diese BPN ist bereits einem anderen Unternehmen zugeordnet." });
        return;
      }
      throw error;
    }
  },
);

router.put(
  "/admin/users/:userId/company",
  requireGlobalAdministrator,
  async (req, res): Promise<void> => {
    const params = SetApplicationUserCompanyParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const parsed = SetApplicationUserCompanyBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const [[user], [company]] = await Promise.all([
      db.select().from(applicationUsersTable).where(eq(applicationUsersTable.id, params.data.userId)),
      db.select().from(applicationCompaniesTable).where(eq(applicationCompaniesTable.id, parsed.data.companyId)),
    ]);
    if (!user || !company) {
      res.status(404).json({ error: "Benutzerkonto oder Unternehmen nicht gefunden." });
      return;
    }

    const [updated] = await db
      .update(applicationUsersTable)
      .set({ companyId: company.id })
      .where(eq(applicationUsersTable.id, user.id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "Benutzerkonto nicht gefunden." });
      return;
    }

    res.json(SetApplicationUserCompanyResponse.parse({
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      isGlobalAdmin: updated.isGlobalAdmin,
      companyId: company.id,
      companyName: company.name,
      companyBpn: company.bpn,
      senderBpn: company.bpn,
    }));
  },
);

router.get("/admin/project-memberships", requireGlobalAdministrator, async (_req, res): Promise<void> => {
  const memberships = await db
    .select({
      projectId: projectMembershipsTable.projectId,
      projectName: projectsTable.name,
      userId: applicationUsersTable.id,
      email: applicationUsersTable.email,
      fullName: applicationUsersTable.fullName,
      role: projectMembershipsTable.role,
    })
    .from(projectMembershipsTable)
    .innerJoin(projectsTable, eq(projectMembershipsTable.projectId, projectsTable.id))
    .innerJoin(applicationUsersTable, eq(projectMembershipsTable.userId, applicationUsersTable.id))
    .orderBy(projectsTable.name, applicationUsersTable.email);
  res.json(ListProjectMembershipsResponse.parse(memberships));
});

router.put(
  "/admin/projects/:projectId/members/:userId",
  requireGlobalAdministrator,
  async (req, res): Promise<void> => {
    const params = SetProjectMembershipParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = SetProjectMembershipBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const [project] = await db.select().from(projectsTable)
      .where(eq(projectsTable.id, params.data.projectId));
    const [user] = await db.select().from(applicationUsersTable)
      .where(eq(applicationUsersTable.id, params.data.userId));
    if (!project || !user) {
      res.status(404).json({ error: "Projekt oder Benutzerkonto nicht gefunden." });
      return;
    }

    const [current] = await db.select().from(projectMembershipsTable).where(and(
      eq(projectMembershipsTable.projectId, project.id),
      eq(projectMembershipsTable.userId, user.id),
    ));
    if (body.data.role !== "owner" && current?.role === "owner") {
      const [ownerCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(projectMembershipsTable)
        .where(and(
          eq(projectMembershipsTable.projectId, project.id),
          eq(projectMembershipsTable.role, "owner"),
        ));
      if ((ownerCount?.count ?? 0) <= 1) {
        res.status(409).json({ error: "Ein Projekt muss mindestens eine projektverantwortliche Person behalten." });
        return;
      }
    }

    if (body.data.role === null) {
      await db.delete(projectMembershipsTable).where(and(
        eq(projectMembershipsTable.projectId, project.id),
        eq(projectMembershipsTable.userId, user.id),
      ));
      res.status(204).end();
      return;
    }

    const [membership] = await db
      .insert(projectMembershipsTable)
      .values({ projectId: project.id, userId: user.id, role: body.data.role })
      .onConflictDoUpdate({
        target: [projectMembershipsTable.projectId, projectMembershipsTable.userId],
        set: { role: body.data.role },
      })
      .returning();
    res.json(SetProjectMembershipResponse.parse({
      projectId: membership.projectId,
      projectName: project.name,
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      role: membership.role,
    }));
  },
);

export default router;
