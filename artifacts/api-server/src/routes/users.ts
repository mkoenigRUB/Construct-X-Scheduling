import { and, eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  GetSessionUserResponse,
  ListApplicationUsersResponse,
  ListProjectMembershipsResponse,
  SetProjectMembershipBody,
  SetProjectMembershipParams,
  SetProjectMembershipResponse,
} from "@workspace/api-zod";
import {
  applicationUserBpnTable,
  applicationUsersTable,
  db,
  projectMembershipsTable,
  projectsTable,
} from "@workspace/db";
import {
  requireGlobalAdministrator,
} from "../middlewares/application-auth";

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
  const [users, bpns] = await Promise.all([
    db.select().from(applicationUsersTable).orderBy(applicationUsersTable.email),
    db.select().from(applicationUserBpnTable),
  ]);
  const bpnByUser = new Map(bpns.map(({ userId, senderBpn }) => [userId, senderBpn]));
  res.json(ListApplicationUsersResponse.parse(users.map((user) => ({
    ...user,
    senderBpn: bpnByUser.get(user.id) ?? null,
  }))));
});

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
