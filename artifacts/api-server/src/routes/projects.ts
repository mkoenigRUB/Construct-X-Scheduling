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
} from "@workspace/api-zod";
import { db, projectsTable } from "@workspace/db";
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
    tasks: project.tasks,
  };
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

    const [updatedProject] = await db
      .update(projectsTable)
      .set({
        tasks: parsedXml.tasks,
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

export default router;
