import { desc, eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  CreateProjectBody,
  CreateProjectResponse,
  GetDashboardSummaryResponse,
  GetProjectPlanParams,
  GetProjectPlanResponse,
  ImportProjectXmlBody,
  ImportProjectXmlParams,
  ImportProjectXmlResponse,
  ListProjectsResponse,
  PreviewProjectImportBody,
  PreviewProjectImportParams,
  PreviewProjectImportResponse,
  UpdateProjectBreakdownStructureBody,
  UpdateProjectBreakdownStructureParams,
  UpdateProjectBreakdownStructureResponse,
  UpdateProjectTaskBody,
  UpdateProjectTaskParams,
  UpdateProjectTaskResponse,
} from "@workspace/api-zod";
import {
  db,
  projectsTable,
  type BreakdownNode,
  type StoredScheduleTask,
} from "@workspace/db";
import { parseMsProjectXml, ProjectXmlError } from "../lib/ms-project-xml";

const router: IRouter = Router();

function projectResponse(project: typeof projectsTable.$inferSelect) {
  return {
    id: project.id,
    name: project.name,
    projectCode: project.projectCode,
    location: project.location,
    taskCount: project.tasks.length,
    startDate: project.startDate,
    finishDate: project.finishDate,
    sourceFileName: project.sourceFileName,
    importedAt: project.importedAt?.toISOString() ?? null,
    updatedAt: project.updatedAt.toISOString(),
  };
}

function planResponse(project: typeof projectsTable.$inferSelect) {
  return {
    project: projectResponse(project),
    tasks: project.tasks.map((task) => ({
      ...task,
      wbsNodeId: task.wbsNodeId ?? null,
      lbsNodeId: task.lbsNodeId ?? null,
    })),
    wbsNodes: project.wbsNodes ?? [],
    lbsNodes: project.lbsNodes ?? [],
  };
}

function validateBreakdownNodes(nodes: BreakdownNode[]): string | null {
  const byId = new Map<string, BreakdownNode>();
  for (const node of nodes) {
    if (!node.name.trim()) return "Jeder Strukturknoten benötigt einen Namen.";
    if (byId.has(node.id)) return "Die Struktur enthält doppelte Knoten-IDs.";
    byId.set(node.id, node);
  }
  for (const node of nodes) {
    if (node.parentId && !byId.has(node.parentId)) {
      return `Der übergeordnete Knoten für „${node.name}“ wurde nicht gefunden.`;
    }
    const visited = new Set([node.id]);
    let parentId = node.parentId;
    while (parentId) {
      if (visited.has(parentId)) {
        return "Die Struktur enthält einen Kreis und kann nicht gespeichert werden.";
      }
      visited.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    }
  }
  return null;
}

function wouldCreateDependencyCycle(
  tasks: StoredScheduleTask[],
  taskUid: string,
  predecessorUids: string[],
): boolean {
  const predecessorsByUid = new Map(
    tasks.map((task) => [task.uid, task.predecessorUids]),
  );
  predecessorsByUid.set(taskUid, predecessorUids);

  const reachesTask = (uid: string, visited: Set<string>): boolean => {
    if (uid === taskUid) return true;
    if (visited.has(uid)) return false;
    visited.add(uid);
    return (predecessorsByUid.get(uid) ?? []).some((predecessorUid) =>
      reachesTask(predecessorUid, visited),
    );
  };

  return predecessorUids.some((predecessorUid) =>
    reachesTask(predecessorUid, new Set()),
  );
}

async function findProject(projectId: string) {
  const [project] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId));
  return project;
}

function validateXmlFileName(fileName: string): string | null {
  if (!fileName.toLowerCase().endsWith(".xml")) {
    return "Bitte eine Microsoft-Project-XML-Datei mit der Endung .xml auswählen.";
  }
  return null;
}

router.get("/dashboard/summary", async (_req, res): Promise<void> => {
  const projects = await db
    .select()
    .from(projectsTable)
    .orderBy(desc(projectsTable.updatedAt));

  const milestones = projects
    .flatMap((project) =>
      project.tasks
        .filter((task) => task.isMilestone && task.finishDate)
        .map((task) => ({
          projectId: project.id,
          projectName: project.name,
          taskUid: task.uid,
          taskName: task.name,
          date: task.finishDate,
        })),
    )
    .filter((milestone) => milestone.date && milestone.date >= new Date().toISOString().slice(0, 10))
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))
    .slice(0, 6);

  const response = GetDashboardSummaryResponse.parse({
    projectCount: projects.length,
    importedPlanCount: projects.filter((project) => project.importedAt).length,
    totalTaskCount: projects.reduce(
      (sum, project) => sum + project.tasks.length,
      0,
    ),
    milestoneCount: projects.reduce(
      (sum, project) =>
        sum + project.tasks.filter((task) => task.isMilestone).length,
      0,
    ),
    upcomingMilestones: milestones,
    recentProjects: projects.slice(0, 5).map(projectResponse),
  });

  res.json(response);
});

router.get("/projects", async (_req, res): Promise<void> => {
  const projects = await db
    .select()
    .from(projectsTable)
    .orderBy(desc(projectsTable.updatedAt));
  res.json(ListProjectsResponse.parse(projects.map(projectResponse)));
});

router.post("/projects", async (req, res): Promise<void> => {
  const parsed = CreateProjectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [project] = await db
    .insert(projectsTable)
    .values({
      name: parsed.data.name.trim(),
      projectCode: parsed.data.projectCode?.trim() || null,
      location: parsed.data.location?.trim() || null,
      tasks: [],
    })
    .returning();

  res.status(201).json(CreateProjectResponse.parse(projectResponse(project)));
});

router.get("/projects/:projectId", async (req, res): Promise<void> => {
  const params = GetProjectPlanParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const project = await findProject(params.data.projectId);
  if (!project) {
    res.status(404).json({ error: "Projekt nicht gefunden." });
    return;
  }

  res.json(GetProjectPlanResponse.parse(planResponse(project)));
});

router.post(
  "/projects/:projectId/imports/preview",
  async (req, res): Promise<void> => {
    const params = PreviewProjectImportParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = PreviewProjectImportBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    const fileNameError = validateXmlFileName(body.data.sourceFileName);
    if (fileNameError) {
      res.status(400).json({ error: fileNameError });
      return;
    }

    try {
      const parsedXml = parseMsProjectXml(body.data.xmlContent);
      res.json(
        PreviewProjectImportResponse.parse({
          sourceFileName: body.data.sourceFileName,
          projectName: parsedXml.projectName,
          taskCount: parsedXml.tasks.length,
          startDate: parsedXml.startDate,
          finishDate: parsedXml.finishDate,
          tasks: parsedXml.tasks,
          issues: parsedXml.issues,
        }),
      );
    } catch (error) {
      if (error instanceof ProjectXmlError) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
  },
);

router.post(
  "/projects/:projectId/imports",
  async (req, res): Promise<void> => {
    const params = ImportProjectXmlParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = ImportProjectXmlBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    const fileNameError = validateXmlFileName(body.data.sourceFileName);
    if (fileNameError) {
      res.status(400).json({ error: fileNameError });
      return;
    }

    let parsedXml;
    try {
      parsedXml = parseMsProjectXml(body.data.xmlContent);
    } catch (error) {
      if (error instanceof ProjectXmlError) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }

    const blockingIssues = parsedXml.issues.filter(
      (issue) => issue.severity === "error",
    );
    if (blockingIssues.length > 0) {
      res.status(400).json({
        error: "Der Plan enthält Fehler. Bitte korrigieren Sie diese vor dem Import.",
        issues: blockingIssues,
      });
      return;
    }

    const previousTasks = new Map(project.tasks.map((task) => [task.uid, task]));
    const wbsNodeIds = new Set((project.wbsNodes ?? []).map((node) => node.id));
    const lbsNodeIds = new Set((project.lbsNodes ?? []).map((node) => node.id));
    const importedTasks = parsedXml.tasks.map((task) => {
      const previous = previousTasks.get(task.uid);
      return {
        ...task,
        wbsNodeId:
          previous?.wbsNodeId && wbsNodeIds.has(previous.wbsNodeId)
            ? previous.wbsNodeId
            : null,
        lbsNodeId:
          previous?.lbsNodeId && lbsNodeIds.has(previous.lbsNodeId)
            ? previous.lbsNodeId
            : null,
      };
    });

    const [updatedProject] = await db
      .update(projectsTable)
      .set({
        tasks: importedTasks,
        startDate: parsedXml.startDate,
        finishDate: parsedXml.finishDate,
        sourceFileName: body.data.sourceFileName,
        importedAt: new Date(),
      })
      .where(eq(projectsTable.id, params.data.projectId))
      .returning();

    res.json(
      ImportProjectXmlResponse.parse(planResponse(updatedProject)),
    );
  },
);

router.put(
  "/projects/:projectId/structures/:kind",
  async (req, res): Promise<void> => {
    const params = UpdateProjectBreakdownStructureParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = UpdateProjectBreakdownStructureBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }

    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }

    const nodes = body.data.nodes.map((node) => ({
      ...node,
      name: node.name.trim(),
    }));
    const hierarchyError = validateBreakdownNodes(nodes);
    if (hierarchyError) {
      res.status(400).json({ error: hierarchyError });
      return;
    }

    const nodeIds = new Set(nodes.map((node) => node.id));
    const taskUids = new Set(project.tasks.map((task) => task.uid));
    for (const [taskUid, nodeId] of Object.entries(body.data.assignments)) {
      if (!taskUids.has(taskUid)) {
        res.status(400).json({
          error: `Der Vorgang „${taskUid}“ gehört nicht zu diesem Projekt.`,
        });
        return;
      }
      if (!nodeIds.has(nodeId)) {
        res.status(400).json({
          error: "Eine Vorgangszuordnung verweist auf einen nicht vorhandenen Knoten.",
        });
        return;
      }
    }

    const tasks = project.tasks.map((task) => ({
      ...task,
      ...(params.data.kind === "wbs"
        ? { wbsNodeId: body.data.assignments[task.uid] ?? null }
        : { lbsNodeId: body.data.assignments[task.uid] ?? null }),
    }));
    const updates =
      params.data.kind === "wbs"
        ? { wbsNodes: nodes, tasks }
        : { lbsNodes: nodes, tasks };

    const [updatedProject] = await db
      .update(projectsTable)
      .set(updates)
      .where(eq(projectsTable.id, params.data.projectId))
      .returning();

    res.json(
      UpdateProjectBreakdownStructureResponse.parse({
        kind: params.data.kind,
        nodes,
        assignments: body.data.assignments,
      }),
    );
  },
);

router.patch(
  "/projects/:projectId/tasks/:taskUid",
  async (req, res): Promise<void> => {
    const params = UpdateProjectTaskParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = UpdateProjectTaskBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }

    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }

    const currentTask = project.tasks.find(
      (task) => task.uid === params.data.taskUid,
    );
    if (!currentTask) {
      res.status(404).json({ error: "Vorgang nicht gefunden." });
      return;
    }

    const name = body.data.name.trim();
    if (!name) {
      res.status(400).json({ error: "Die Vorgangsbezeichnung darf nicht leer sein." });
      return;
    }
    if (
      body.data.startDate &&
      body.data.finishDate &&
      body.data.finishDate < body.data.startDate
    ) {
      res.status(400).json({ error: "Das Ende darf nicht vor dem Beginn liegen." });
      return;
    }
    if (currentTask.isSummary && body.data.isMilestone) {
      res.status(400).json({
        error: "Ein Sammelvorgang kann nicht als Meilenstein gespeichert werden.",
      });
      return;
    }

    const taskUids = new Set(project.tasks.map((task) => task.uid));
    if (
      new Set(body.data.predecessorUids).size !==
        body.data.predecessorUids.length ||
      body.data.predecessorUids.some(
        (uid) => uid === currentTask.uid || !taskUids.has(uid),
      )
    ) {
      res.status(400).json({
        error: "Eine Vorgängerbeziehung verweist auf einen ungültigen Vorgang.",
      });
      return;
    }
    if (
      wouldCreateDependencyCycle(
        project.tasks,
        currentTask.uid,
        body.data.predecessorUids,
      )
    ) {
      res.status(400).json({
        error: "Diese Vorgängerbeziehung würde einen Abhängigkeitskreis erzeugen.",
      });
      return;
    }

    const wbsNodeIds = new Set(project.wbsNodes.map((node) => node.id));
    const lbsNodeIds = new Set(project.lbsNodes.map((node) => node.id));
    if (body.data.wbsNodeId && !wbsNodeIds.has(body.data.wbsNodeId)) {
      res.status(400).json({
        error: "Das ausgewählte PSP-Element gehört nicht zu diesem Projekt.",
      });
      return;
    }
    if (body.data.lbsNodeId && !lbsNodeIds.has(body.data.lbsNodeId)) {
      res.status(400).json({
        error: "Der ausgewählte Ort gehört nicht zu diesem Projekt.",
      });
      return;
    }

    const normalizedTask = {
      ...currentTask,
      name,
      startDate: body.data.startDate,
      finishDate:
        body.data.isMilestone && body.data.startDate
          ? body.data.startDate
          : body.data.finishDate,
      durationDays: body.data.isMilestone ? 0 : body.data.durationDays,
      percentComplete: body.data.percentComplete,
      isMilestone: body.data.isMilestone,
      predecessorUids: body.data.predecessorUids,
      wbsNodeId: body.data.wbsNodeId,
      lbsNodeId: body.data.lbsNodeId,
    };
    const tasks = project.tasks.map((task) =>
      task.uid === currentTask.uid ? normalizedTask : task,
    );
    const startDates = tasks
      .map((task) => task.startDate)
      .filter((date): date is string => date !== null);
    const finishDates = tasks
      .map((task) => task.finishDate)
      .filter((date): date is string => date !== null);

    const [updatedProject] = await db
      .update(projectsTable)
      .set({
        tasks,
        startDate: startDates.length ? startDates.sort()[0] : null,
        finishDate: finishDates.length
          ? finishDates.sort().at(-1)!
          : null,
      })
      .where(eq(projectsTable.id, project.id))
      .returning();

    if (!updatedProject) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }

    res.json(UpdateProjectTaskResponse.parse(planResponse(updatedProject)));
  },
);

export default router;
