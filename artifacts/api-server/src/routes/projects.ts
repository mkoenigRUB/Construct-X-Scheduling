import { randomInt, randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { Router, type IRouter, type Response } from "express";
import {
  CreateProjectBody,
  CreateProjectResponse,
  CreateItwoProjectBody,
  ListItwoProjectOptionsResponse,
  GetDashboardSummaryResponse,
  GetProjectPlanParams,
  GetProjectPlanResponse,
  ImportProjectGaebX83Body,
  ImportProjectGaebX83Params,
  ImportProjectGaebX83Response,
  ImportProjectXmlBody,
  ImportProjectXmlParams,
  ImportProjectXmlResponse,
  ListProjectsResponse,
  PreviewProjectImportBody,
  PreviewProjectImportParams,
  PreviewProjectImportResponse,
  PreviewGaebX83ImportBody,
  PreviewGaebX83ImportParams,
  PreviewGaebX83ImportResponse,
  UpdateGaebQuantitySplitsBody,
  UpdateGaebQuantitySplitsParams,
  UpdateGaebQuantitySplitsResponse,
  UpdateGaebEntriesBody,
  UpdateGaebEntriesParams,
  UpdateGaebEntriesResponse,
  UpdateProjectBreakdownStructureBody,
  UpdateProjectBreakdownStructureParams,
  UpdateProjectBreakdownStructureResponse,
  UpdateProjectTaskBody,
  UpdateProjectTaskParams,
  UpdateProjectTaskResponse,
  PreviewProjectTaskRefinementImportBody,
  PreviewProjectTaskRefinementImportParams,
  PreviewProjectTaskRefinementImportResponse,
  ImportProjectTaskRefinementsBody,
  ImportProjectTaskRefinementsParams,
  ImportProjectTaskRefinementsResponse,
  RemoveProjectTaskRefinementExampleBody,
  RemoveProjectTaskRefinementExampleParams,
  RemoveProjectTaskRefinementExampleResponse,
  ListContractorOptionsResponse,
  UpdateProjectContractorsBody,
  UpdateProjectContractorsParams,
  UpdateProjectContractorsResponse,
  UpdateContractorTasksBody,
  UpdateContractorTasksParams,
  UpdateContractorTasksResponse,
  MarkContractorTasksInCoordinationBody,
  MarkContractorTasksInCoordinationParams,
  MarkContractorTasksInCoordinationResponse,
} from "@workspace/api-zod";
import {
  db,
  projectMembershipsTable,
  projectsTable,
  type BreakdownNode,
  type StoredGaebEntry,
  type StoredScheduleTask,
} from "@workspace/db";
import { parseMsProjectXml, ProjectXmlError } from "../lib/ms-project-xml";
import { constructXTaskIri, withConstructXTaskIris } from "../lib/construct-x-task-iri";
import { GaebX83Error, parseGaebX83Xml } from "../lib/gaeb-x83-xml";
import { updateProjectTaskEdit } from "../lib/project-task-edit";
import {
  validateQuantitySplits,
  validateTaskGaebAllocations,
} from "../lib/gaeb-quantity-links";
import { validateGaebEntries } from "../lib/gaeb-entry-edit";
import {
  getScheduleRevision,
  matchesScheduleRevision,
} from "../lib/schedule-revision";
import {
  createTaskRefinementImport,
  mergeExistingTaskRefinements,
  parseTaskRefinement,
  removeExampleTaskRefinements,
} from "../lib/construct-x-task-refinement";
import { contractorCatalog, resolveContractors } from "../lib/contractor-catalog";
import { ensureUniqueContractorBpns } from "../lib/contractor-bpn";
import { findProjectMembership, requireAssignedCompany } from "../middlewares/application-auth";

const router: IRouter = Router();

router.use(["/dashboard", "/projects"], requireAssignedCompany);

async function listAccessibleProjectIds(userId: string, isGlobalAdmin: boolean): Promise<Set<string> | null> {
  if (isGlobalAdmin) return null;
  const memberships = await db
    .select({ projectId: projectMembershipsTable.projectId })
    .from(projectMembershipsTable)
    .where(eq(projectMembershipsTable.userId, userId));
  return new Set(memberships.map(({ projectId }) => projectId));
}

router.use("/projects/:projectId", async (req, res, next): Promise<void> => {
  const projectId = req.params.projectId;
  if (typeof projectId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId)) {
    next();
    return;
  }
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  if (user.isGlobalAdmin) {
    next();
    return;
  }

  const membership = await findProjectMembership(projectId, user.id);
  if (!membership) {
    res.status(404).json({ error: "Projekt nicht gefunden." });
    return;
  }

  const isPreview = req.method === "POST" && req.path.endsWith("/preview");
  const canEdit = membership.role === "owner" || membership.role === "editor";
  if (req.method !== "GET" && !isPreview && !canEdit) {
    res.status(403).json({ error: "Für diese Änderung benötigen Sie Bearbeitungsrechte." });
    return;
  }
  next();
});
const itwoProjectNames = [
  "Campuslabor – Innenausbau Bochum",
  "Campuslabor – Labor- und Forschungsflächen",
  "Campuslabor – Ausbau der drei Geschosse",
  "Campuslabor – Innenausbau und Endmontage",
  "Campuslabor – Ausbau der Laborbereiche",
  "Campuslabor – Innenausbau mit Doppelboden",
  "Campuslabor – TGA und Ausbau",
  "Campuslabor – Forschungsflächen Bochum",
  "Campuslabor – Innenausbau EG bis 2. OG",
];

function itwoGaebFileName(projectName: string, suffix: string): string {
  const stem = projectName
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("de-DE")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${stem}-${suffix.toLowerCase()}-lv.x83`;
}

function generateItwoProjectOptions(template: typeof projectsTable.$inferSelect) {
  const names = [...itwoProjectNames];
  for (let index = names.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [names[index], names[swapIndex]] = [names[swapIndex]!, names[index]!];
  }
  return names.slice(0, 3).map((label) => {
    const id = randomUUID();
    const suffix = id.slice(0, 8).toUpperCase();
    return {
      id,
      name: label,
      projectCode: `ITWO-${suffix}`,
      location: template.location,
      taskCount: template.tasks.length,
      startDate: template.startDate,
      finishDate: template.finishDate,
      gaebSourceFileName: itwoGaebFileName(label, suffix),
    };
  });
}

function projectResponse(project: typeof projectsTable.$inferSelect) {
  return {
    id: project.id,
    name: project.name,
    projectCode: project.projectCode,
    location: project.location,
    sourceSystem: project.sourceSystem ?? null,
    taskCount: project.tasks.length,
    startDate: project.startDate,
    finishDate: project.finishDate,
    sourceFileName: project.sourceFileName,
    importedAt: project.importedAt?.toISOString() ?? null,
    updatedAt: project.updatedAt.toISOString(),
    scheduleRevision: getScheduleRevision(project),
    contractors: project.contractors ?? [],
  };
}

function retainAssignedCoordinationTargets(
  tasks: StoredScheduleTask[],
  contractors: Array<{ id: string; taskUids?: string[] }>,
): StoredScheduleTask[] {
  const assignedContractorsByTaskUid = new Map<string, Set<string>>();
  for (const contractor of contractors) {
    for (const taskUid of contractor.taskUids ?? []) {
      const contractorIds = assignedContractorsByTaskUid.get(taskUid) ?? new Set<string>();
      contractorIds.add(contractor.id);
      assignedContractorsByTaskUid.set(taskUid, contractorIds);
    }
  }

  return tasks.map((task) => {
    const coordinationContractorIds = task.coordinationContractorIds ?? [];
    if (coordinationContractorIds.length === 0) return task;
    const retainedIds = coordinationContractorIds.filter((contractorId) =>
      assignedContractorsByTaskUid.get(task.uid)?.has(contractorId),
    );
    if (retainedIds.length === coordinationContractorIds.length) return task;
    return {
      ...task,
      coordinationContractorIds: retainedIds,
      ...(retainedIds.length === 0 ? { coordinationStatus: null } : {}),
    };
  });
}

function planResponse(project: typeof projectsTable.$inferSelect) {
  const gaebDocument = project.gaebDocument
    ? {
        ...project.gaebDocument,
        entries: project.gaebDocument.entries.map((entry) => ({
          ...entry,
          quantitySplits: entry.quantitySplits ?? [],
        })),
      }
    : null;
  return {
    project: projectResponse(project),
    tasks: project.tasks.map((task) => {
      const relationshipsByPredecessor = new Map(
        (task.predecessorRelationships ?? []).map((relationship) => [
          relationship.predecessorUid,
          relationship,
        ]),
      );
      return {
        ...task,
        iri: task.iri ?? constructXTaskIri(project.id, task.uid),
        description: task.description ?? null,
        activityStatus:
          task.activityStatus ??
          (task.percentComplete >= 100
            ? "Completed"
            : task.percentComplete > 0
              ? "InProgress"
              : "Planned"),
        coordinationStatus: task.coordinationStatus ?? null,
        coordinationContractorIds: task.coordinationContractorIds ?? [],
        earliestStart: task.earliestStart ?? null,
        earliestFinish: task.earliestFinish ?? null,
        latestStart: task.latestStart ?? null,
        latestFinish: task.latestFinish ?? null,
        predecessorRelationships: task.predecessorUids.map(
          (predecessorUid) =>
            relationshipsByPredecessor.get(predecessorUid) ?? {
              predecessorUid,
              relationshipType: null,
              lag: null,
            },
        ),
        wbsNodeId: task.wbsNodeId ?? null,
        lbsNodeId: task.lbsNodeId ?? null,
        gaebAllocations: task.gaebAllocations ?? [],
        refinement: task.refinement ?? null,
      };
    }),
    wbsNodes: project.wbsNodes ?? [],
    lbsNodes: project.lbsNodes ?? [],
    gaebDocument,
    gaebSourceFileName: project.gaebSourceFileName ?? null,
    gaebImportedAt: project.gaebImportedAt?.toISOString() ?? null,
  };
}

async function persistMissingTaskIris(
  initialProject: typeof projectsTable.$inferSelect,
): Promise<typeof projectsTable.$inferSelect | undefined> {
  let project: typeof projectsTable.$inferSelect | undefined = initialProject;
  for (let attempt = 0; attempt < 3 && project; attempt += 1) {
    if (project.tasks.every((task) => Boolean(task.iri))) return project;
    const tasks = withConstructXTaskIris(project.id, project.tasks);
    const [updatedProject] = await db
      .update(projectsTable)
      .set({ tasks })
      .where(
        and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.updatedAt, project.updatedAt),
        ),
      )
      .returning();
    if (updatedProject) return updatedProject;

    [project] = await db
      .select()
      .from(projectsTable)
      .where(eq(projectsTable.id, initialProject.id));
  }
  return project;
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

async function findProject(projectId: string) {
  const [project] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId));
  return project ? persistMissingTaskIris(project) : project;
}

async function ensureProjectContractorBpns(
  project: typeof projectsTable.$inferSelect,
  retry = 0,
): Promise<typeof projectsTable.$inferSelect> {
  const currentContractors = project.contractors ?? [];
  const contractors = ensureUniqueContractorBpns(currentContractors);
  if (JSON.stringify(contractors) === JSON.stringify(currentContractors)) {
    return project;
  }

  const [updatedProject] = await db
    .update(projectsTable)
    .set({ contractors })
    .where(
      and(
        eq(projectsTable.id, project.id),
        eq(projectsTable.contractors, currentContractors),
      ),
    )
    .returning();
  if (updatedProject) return updatedProject;

  if (retry < 1) {
    const latestProject = await findProject(project.id);
    if (latestProject) return ensureProjectContractorBpns(latestProject, retry + 1);
  }
  return project;
}

function validateXmlFileName(fileName: string): string | null {
  if (!fileName.toLowerCase().endsWith(".xml")) {
    return "Bitte eine Microsoft-Project-XML-Datei mit der Endung .xml auswählen.";
  }
  return null;
}

function validateGaebFileName(fileName: string): string | null {
  if (!/\.(x83|xml)$/i.test(fileName)) {
    return "Bitte wählen Sie eine GAEB-X83-Datei mit der Endung .x83 oder .xml.";
  }
  return null;
}

function validateTaskRefinementFileName(fileName: string): string | null {
  if (!/^[^/\\]+\.json$/i.test(fileName) || fileName.length > 255) {
    return "Bitte wählen Sie eine JSON-Datei mit der Endung .json.";
  }
  return null;
}

function refinementFileKindIsValid(sourceKind: string, fileName: string): boolean {
  return sourceKind !== "doppelboden-example" || fileName === "doppelboden-feinterminplanung-beispiel.json";
}

function makeGaebPreview(sourceFileName: string, parsed: ReturnType<typeof parseGaebX83Xml>) {
  return PreviewGaebX83ImportResponse.parse({
    sourceFileName,
    document: parsed.document,
    entryCount: parsed.document.entries.length,
    headingCount: parsed.document.entries.filter((entry) => entry.kind === "heading").length,
    positionCount: parsed.document.entries.filter((entry) => entry.kind === "position").length,
    issues: parsed.issues,
  });
}

function sendScheduleConflict(res: Response) {
  res.status(409).json({
    code: "SCHEDULE_CONFLICT",
    error: "Der Zeitplan wurde inzwischen geändert. Laden Sie den Plan neu und prüfen Sie Ihre Änderung erneut.",
  });
}

router.get("/dashboard/summary", async (req, res): Promise<void> => {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  const accessibleIds = await listAccessibleProjectIds(user.id, user.isGlobalAdmin);
  const projectRows = await db
    .select()
    .from(projectsTable)
    .orderBy(desc(projectsTable.updatedAt));
  const visibleRows = accessibleIds
    ? projectRows.filter((project) => accessibleIds.has(project.id))
    : projectRows;
  const projects = (await Promise.all(visibleRows.map(persistMissingTaskIris)))
    .filter((project): project is typeof projectRows[number] => project !== undefined);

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

  const unansweredRequests = projects.flatMap((project) => {
    const contractors = project.contractors ?? [];
    const contractorById = new Map(contractors.map((contractor) => [contractor.id, contractor]));
    return project.tasks.flatMap((task) => {
      if (task.coordinationStatus !== "InCoordination") return [];
      const recordedTargetIds = task.coordinationContractorIds ?? [];
      // Older requests predate explicit recipient storage; retain useful visibility
      // by resolving them to the task's current company assignments.
      const targetIds = recordedTargetIds.length > 0
        ? recordedTargetIds
        : contractors
          .filter((contractor) => contractor.taskUids?.includes(task.uid))
          .map((contractor) => contractor.id);
      return targetIds.flatMap((contractorId) => {
        const contractor = contractorById.get(contractorId);
        if (!contractor || !contractor.taskUids?.includes(task.uid)) return [];
        return [{
          projectId: project.id,
          projectName: project.name,
          contractorId: contractor.id,
          contractorName: contractor.name,
          taskUid: task.uid,
          taskName: task.name,
          startDate: task.startDate,
          finishDate: task.finishDate,
        }];
      });
    });
  });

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
    unansweredRequests,
    recentProjects: projects.slice(0, 5).map(projectResponse),
  });

  res.json(response);
});

router.get("/projects", async (req, res): Promise<void> => {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  const accessibleIds = await listAccessibleProjectIds(user.id, user.isGlobalAdmin);
  const projectRows = await db
    .select()
    .from(projectsTable)
    .orderBy(desc(projectsTable.updatedAt));
  const visibleRows = accessibleIds
    ? projectRows.filter((project) => accessibleIds.has(project.id))
    : projectRows;
  const projects = (await Promise.all(visibleRows.map(persistMissingTaskIris)))
    .filter((project): project is typeof projectRows[number] => project !== undefined);
  res.json(ListProjectsResponse.parse(projects.map(projectResponse)));
});

router.post("/projects", async (req, res): Promise<void> => {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  const parsed = CreateProjectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const project = await db.transaction(async (transaction) => {
    const [createdProject] = await transaction
      .insert(projectsTable)
      .values({
        name: parsed.data.name.trim(),
        projectCode: parsed.data.projectCode?.trim() || null,
        location: parsed.data.location?.trim() || null,
        tasks: [],
      })
      .returning();
    await transaction.insert(projectMembershipsTable)
      .values({ projectId: createdProject.id, userId: user.id, role: "owner" });
    return createdProject;
  });

  res.status(201).json(CreateProjectResponse.parse(projectResponse(project)));
});

router.get("/projects/itwo-connection/options", async (req, res): Promise<void> => {
  const [templateRow] = await db
    .select()
    .from(projectsTable)
    .where(
      and(
        eq(projectsTable.name, "Musterprojekt – Campuslabor"),
        eq(projectsTable.projectCode, "DEMO-01"),
      ),
    );
  if (!templateRow) {
    res.status(404).json({ error: "Das Musterprojekt Campuslabor wurde nicht gefunden." });
    return;
  }
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  if (!user.isGlobalAdmin && !await findProjectMembership(templateRow.id, user.id)) {
    res.status(404).json({ error: "Das Musterprojekt Campuslabor wurde nicht gefunden." });
    return;
  }
  const template = await persistMissingTaskIris(templateRow);
  if (!template) {
    res.status(404).json({ error: "Das Musterprojekt Campuslabor wurde nicht gefunden." });
    return;
  }
  if (!template.tasks.length || !template.gaebDocument) {
    res.status(409).json({
      error: "Das Musterprojekt benötigt einen gespeicherten Terminplan und ein GAEB-Leistungsverzeichnis.",
    });
    return;
  }

  res.json(ListItwoProjectOptionsResponse.parse(generateItwoProjectOptions(template)));
});

router.get("/projects/contractor-options", (_req, res): void => {
  res.json(ListContractorOptionsResponse.parse(contractorCatalog));
});

router.put(
  "/projects/:projectId/contractors",
  async (req, res): Promise<void> => {
    const params = UpdateProjectContractorsParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = UpdateProjectContractorsBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }

    const currentContractors = project.contractors ?? [];
    const currentIds = currentContractors.map((contractor) => contractor.id);
    if (
      JSON.stringify(currentIds) !==
      JSON.stringify(body.data.expectedContractorIds)
    ) {
      res.status(409).json({
        error: "Die Auftragnehmer wurden inzwischen geändert. Laden Sie die Projektansicht neu.",
      });
      return;
    }
    const resolvedContractors = resolveContractors(body.data.contractorIds);
    if (!resolvedContractors) {
      res.status(400).json({
        error: "Die Auswahl enthält ein unbekanntes Unternehmen.",
      });
      return;
    }
    const currentById = new Map(currentContractors.map((contractor) => [contractor.id, contractor]));
    const contractors = ensureUniqueContractorBpns(
      resolvedContractors.map((contractor) => ({
        ...contractor,
        bpn: currentById.get(contractor.id)?.bpn,
        taskUids: currentById.get(contractor.id)?.taskUids ?? [],
      })),
    );
    const tasks = retainAssignedCoordinationTargets(project.tasks, contractors);

    const [updatedProject] = await db
      .update(projectsTable)
      .set({ contractors, tasks })
      .where(
        and(
          eq(projectsTable.id, params.data.projectId),
          eq(projectsTable.contractors, currentContractors),
          eq(projectsTable.tasks, project.tasks),
        ),
      )
      .returning();
    if (!updatedProject) {
      res.status(409).json({
        error: "Die Auftragnehmer wurden inzwischen geändert. Laden Sie die Projektansicht neu.",
      });
      return;
    }

    res.json(
      UpdateProjectContractorsResponse.parse(projectResponse(updatedProject)),
    );
  },
);

router.put(
  "/projects/:projectId/contractors/:contractorId/tasks",
  async (req, res): Promise<void> => {
    const params = UpdateContractorTasksParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = UpdateContractorTasksBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }

    const currentContractors = project.contractors ?? [];
    const contractor = currentContractors.find(({ id }) => id === params.data.contractorId);
    if (!contractor) {
      res.status(404).json({ error: "Auftragnehmer nicht gefunden." });
      return;
    }

    const currentTaskUids = contractor.taskUids ?? [];
    if (JSON.stringify(currentTaskUids) !== JSON.stringify(body.data.expectedTaskUids)) {
      res.status(409).json({
        error: "Die Aktivitätszuordnung wurde inzwischen geändert. Laden Sie die Projektansicht neu.",
      });
      return;
    }

    const taskUids = new Set(project.tasks.map(({ uid }) => uid));
    if (body.data.taskUids.some((uid) => !taskUids.has(uid))) {
      res.status(400).json({
        error: "Die Auswahl enthält einen Vorgang, der nicht mehr im Terminplan vorhanden ist.",
      });
      return;
    }

    const tasksWithChildren = new Set<string>();
    const summaryStack: Array<{ uid: string; level: number }> = [];
    for (const task of project.tasks) {
      const level = Math.max(1, task.outlineLevel);
      while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) {
        summaryStack.pop();
      }
      const parent = summaryStack[summaryStack.length - 1];
      if (parent) tasksWithChildren.add(parent.uid);
      if (task.isSummary) summaryStack.push({ uid: task.uid, level });
    }
    if (body.data.taskUids.some((uid) => tasksWithChildren.has(uid))) {
      res.status(400).json({
        error: "Nur Vorgänge ohne untergeordnete Vorgänge können Auftragnehmern zugeordnet werden.",
      });
      return;
    }

    const contractors = currentContractors.map((item) =>
      item.id === contractor.id ? { ...item, taskUids: body.data.taskUids } : item,
    );
    const tasks = retainAssignedCoordinationTargets(project.tasks, contractors);
    const [updatedProject] = await db
      .update(projectsTable)
      .set({ contractors, tasks })
      .where(
        and(
          eq(projectsTable.id, params.data.projectId),
          eq(projectsTable.contractors, currentContractors),
          eq(projectsTable.tasks, project.tasks),
        ),
      )
      .returning();
    if (!updatedProject) {
      res.status(409).json({
        error: "Die Auftragnehmer wurden inzwischen geändert. Laden Sie die Projektansicht neu.",
      });
      return;
    }

    res.json(UpdateContractorTasksResponse.parse(projectResponse(updatedProject)));
  },
);

router.post(
  "/projects/:projectId/contractors/:contractorId/tasks/in-coordination",
  async (req, res): Promise<void> => {
    const params = MarkContractorTasksInCoordinationParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = MarkContractorTasksInCoordinationBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }

    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    if (!matchesScheduleRevision(project, body.data.expectedRevision)) {
      sendScheduleConflict(res);
      return;
    }

    const contractor = project.contractors.find(
      (item) => item.id === params.data.contractorId,
    );
    if (!contractor) {
      res.status(404).json({ error: "Auftragnehmer nicht gefunden." });
      return;
    }

    const assignedTaskUids = new Set(contractor.taskUids ?? []);
    const requestedTaskUids = new Set(body.data.taskUids);
    const taskByUid = new Map(project.tasks.map((task) => [task.uid, task]));
    if (body.data.taskUids.some(
      (uid) => !taskByUid.has(uid) || !assignedTaskUids.has(uid),
    )) {
      res.status(400).json({
        error: "Alle angefragten Vorgänge müssen diesem Auftragnehmer zugeordnet sein.",
      });
      return;
    }

    const tasks = project.tasks.map((task) => {
      if (!requestedTaskUids.has(task.uid)) return task;
      const coordinationContractorIds = new Set(task.coordinationContractorIds ?? []);
      coordinationContractorIds.add(contractor.id);
      return {
        ...task,
        coordinationStatus: "InCoordination" as const,
        coordinationContractorIds: [...coordinationContractorIds],
      };
    });
    const [updatedProject] = await db
      .update(projectsTable)
      .set({ tasks })
      .where(
        and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.contractors, project.contractors),
        ),
      )
      .returning();

    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }

    res.json(
      MarkContractorTasksInCoordinationResponse.parse(planResponse(updatedProject)),
    );
  },
);

router.post("/projects/itwo-connection", async (req, res): Promise<void> => {
  const user = req.applicationUser;
  if (!user) {
    res.status(401).json({ error: "Anmeldung erforderlich." });
    return;
  }
  const parsed = CreateItwoProjectBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const suffix = parsed.data.optionId.slice(0, 8).toUpperCase();
  if (!itwoProjectNames.includes(parsed.data.name)) {
    res.status(400).json({ error: "Die ausgewählte iTWO-Projektoption ist ungültig." });
    return;
  }

  const [templateRow] = await db
    .select()
    .from(projectsTable)
    .where(
      and(
        eq(projectsTable.name, "Musterprojekt – Campuslabor"),
        eq(projectsTable.projectCode, "DEMO-01"),
      ),
    );
  if (!templateRow) {
    res.status(404).json({ error: "Das Musterprojekt Campuslabor wurde nicht gefunden." });
    return;
  }
  if (!user.isGlobalAdmin && !await findProjectMembership(templateRow.id, user.id)) {
    res.status(404).json({ error: "Das Musterprojekt Campuslabor wurde nicht gefunden." });
    return;
  }
  const template = await persistMissingTaskIris(templateRow);
  if (!template) {
    res.status(404).json({ error: "Das Musterprojekt Campuslabor wurde nicht gefunden." });
    return;
  }
  if (!template.tasks.length || !template.gaebDocument) {
    res.status(409).json({
      error: "Das Musterprojekt benötigt einen gespeicherten Terminplan und ein GAEB-Leistungsverzeichnis.",
    });
    return;
  }

  const id = randomUUID();
  const projectCode = `ITWO-${suffix}`;
  const name = parsed.data.name;
  const gaebSourceFileName = itwoGaebFileName(name, suffix);
  const importedAt = new Date();
  const taskIris = new Map(
    template.tasks.map((task) => [task.iri ?? constructXTaskIri(template.id, task.uid), constructXTaskIri(id, task.uid)]),
  );
  const tasks = template.tasks.map((task) => ({
    ...structuredClone(task),
    iri: constructXTaskIri(id, task.uid),
    ...(task.refinement
      ? {
          refinement: {
            ...task.refinement,
            sourceActivityIri:
              taskIris.get(task.refinement.sourceActivityIri) ??
              task.refinement.sourceActivityIri,
          },
        }
      : {}),
  }));
  const gaebDocument = {
    ...structuredClone(template.gaebDocument),
    projectName: name,
    projectNumber: projectCode,
  };
  const project = await db.transaction(async (transaction) => {
    const [createdProject] = await transaction
      .insert(projectsTable)
      .values({
        id,
        name,
        projectCode,
        sourceSystem: "rib-itwo-4.0",
        location: template.location,
        tasks,
        wbsNodes: structuredClone(template.wbsNodes ?? []),
        lbsNodes: structuredClone(template.lbsNodes ?? []),
        gaebDocument,
        gaebSourceFileName,
        gaebImportedAt: importedAt,
        startDate: template.startDate,
        finishDate: template.finishDate,
        sourceFileName: null,
        importedAt,
      })
      .returning();
    await transaction.insert(projectMembershipsTable)
      .values({ projectId: createdProject.id, userId: user.id, role: "owner" });
    return createdProject;
  });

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

  const projectWithContractorBpns = await ensureProjectContractorBpns(project);
  res.json(GetProjectPlanResponse.parse(planResponse(projectWithContractorBpns)));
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
      const parsedXml = parseMsProjectXml(body.data.xmlContent, project.id);
      res.json(
        PreviewProjectImportResponse.parse({
          sourceFileName: body.data.sourceFileName,
          projectName: parsedXml.projectName,
          taskCount: parsedXml.tasks.length,
          startDate: parsedXml.startDate,
          finishDate: parsedXml.finishDate,
          tasks: parsedXml.tasks.map((task) => ({
            ...task,
            coordinationStatus: null,
            coordinationContractorIds: [],
          })),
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
    if (
      !matchesScheduleRevision(project, body.data.expectedRevision)
    ) {
      sendScheduleConflict(res);
      return;
    }
    const fileNameError = validateXmlFileName(body.data.sourceFileName);
    if (fileNameError) {
      res.status(400).json({ error: fileNameError });
      return;
    }

    let parsedXml;
    try {
      parsedXml = parseMsProjectXml(body.data.xmlContent, project.id);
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
    const activeGaebSplitIds = new Set(
      (project.gaebDocument?.entries ?? []).flatMap((entry) =>
        (entry.quantitySplits ?? []).map((split) => split.id),
      ),
    );
    const importedTasks = parsedXml.tasks.map((task) => {
      const previous = previousTasks.get(task.uid);
      return {
        ...task,
        iri: previous?.iri ?? task.iri,
        description:
          previous?.description !== undefined
            ? previous.description
            : task.description,
        activityStatus:
          previous?.activityStatus ?? task.activityStatus,
        earliestStart:
          previous?.earliestStart ?? task.earliestStart,
        earliestFinish:
          previous?.earliestFinish ?? task.earliestFinish,
        latestStart:
          previous?.latestStart ?? task.latestStart,
        latestFinish:
          previous?.latestFinish ?? task.latestFinish,
        wbsNodeId:
          previous?.wbsNodeId && wbsNodeIds.has(previous.wbsNodeId)
            ? previous.wbsNodeId
            : null,
        lbsNodeId:
          previous?.lbsNodeId && lbsNodeIds.has(previous.lbsNodeId)
            ? previous.lbsNodeId
            : null,
        gaebAllocations: (previous?.gaebAllocations ?? []).filter(
          (allocation) => activeGaebSplitIds.has(allocation.splitId),
        ),
      };
    });
    const preservedRefinements = mergeExistingTaskRefinements(importedTasks, project.tasks);
    if (!preservedRefinements.ok) {
      res.status(409).json({ code: "REFINEMENT_PARENT_REMOVED", error: preservedRefinements.error });
      return;
    }

    const [updatedProject] = await db
      .update(projectsTable)
      .set({
        tasks: preservedRefinements.tasks,
        startDate: parsedXml.startDate,
        finishDate: parsedXml.finishDate,
        sourceFileName: body.data.sourceFileName,
        sourceSystem: "ms-project",
        importedAt: new Date(),
      })
      .where(
        and(
          eq(projectsTable.id, params.data.projectId),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.wbsNodes, project.wbsNodes),
          eq(projectsTable.lbsNodes, project.lbsNodes),
          eq(projectsTable.gaebDocument, project.gaebDocument),
        ),
      )
      .returning();

    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }

    res.json(
      ImportProjectXmlResponse.parse(planResponse(updatedProject)),
    );
  },
);

router.post(
  "/projects/:projectId/gaeb-imports/preview",
  async (req, res): Promise<void> => {
    const params = PreviewGaebX83ImportParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = PreviewGaebX83ImportBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    const fileNameError = validateGaebFileName(body.data.sourceFileName);
    if (fileNameError) {
      res.status(400).json({ error: fileNameError });
      return;
    }

    try {
      const parsedGaeb = parseGaebX83Xml(body.data.xmlContent);
      res.json(makeGaebPreview(body.data.sourceFileName, parsedGaeb));
    } catch (error) {
      if (error instanceof GaebX83Error) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
  },
);

router.post(
  "/projects/:projectId/gaeb-imports",
  async (req, res): Promise<void> => {
    const params = ImportProjectGaebX83Params.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = ImportProjectGaebX83Body.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    const fileNameError = validateGaebFileName(body.data.sourceFileName);
    if (fileNameError) {
      res.status(400).json({ error: fileNameError });
      return;
    }

    let parsedGaeb: ReturnType<typeof parseGaebX83Xml>;
    try {
      parsedGaeb = parseGaebX83Xml(body.data.xmlContent);
    } catch (error) {
      if (error instanceof GaebX83Error) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
    const blockingIssues = parsedGaeb.issues.filter((issue) => issue.severity === "error");
    if (blockingIssues.length > 0) {
      res.status(400).json({
        error: "Das Leistungsverzeichnis enthält Fehler und kann nicht übernommen werden.",
        issues: blockingIssues,
      });
      return;
    }

    const previousSplitsByEntryId = new Map(
      (project.gaebDocument?.entries ?? []).map((entry) => [
        entry.id,
        entry.quantitySplits ?? [],
      ]),
    );
    const preservedDocument = {
      ...parsedGaeb.document,
      entries: parsedGaeb.document.entries.map((entry) => {
        const previousSplits = previousSplitsByEntryId.get(entry.id) ?? [];
        let splitTotal = 0;
        const quantitySplits =
          entry.kind === "position" && entry.quantity !== null
            ? previousSplits.filter((split) => {
                if (splitTotal + split.quantity > entry.quantity! + 1e-8) return false;
                splitTotal += split.quantity;
                return true;
              })
            : [];
        return { ...entry, quantitySplits };
      }),
    };
    const keptSplitIds = new Set(
      preservedDocument.entries.flatMap((entry) =>
        entry.quantitySplits.map((split) => split.id),
      ),
    );
    const tasksWithValidAllocations = project.tasks.map((task) => ({
      ...task,
      gaebAllocations: (task.gaebAllocations ?? []).filter((allocation) =>
        keptSplitIds.has(allocation.splitId),
      ),
    }));

    const [updatedProject] = await db
      .update(projectsTable)
      .set({
        gaebDocument: preservedDocument,
        tasks: tasksWithValidAllocations,
        gaebSourceFileName: body.data.sourceFileName,
        gaebImportedAt: new Date(),
      })
      .where(
        and(
          eq(projectsTable.id, params.data.projectId),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.gaebDocument, project.gaebDocument),
        ),
      )
      .returning();

    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }

    res.json(ImportProjectGaebX83Response.parse(planResponse(updatedProject)));
  },
);

router.post(
  "/projects/:projectId/task-refinements/preview",
  async (req, res): Promise<void> => {
    const params = PreviewProjectTaskRefinementImportParams.safeParse(req.params);
    const body = PreviewProjectTaskRefinementImportBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: params.error?.message ?? body.error?.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    const fileNameError = validateTaskRefinementFileName(body.data.sourceFileName);
    if (fileNameError || !refinementFileKindIsValid(body.data.sourceKind, body.data.sourceFileName)) {
      res.status(400).json({ error: fileNameError ?? "Das fest hinterlegte Beispiel darf nicht umbenannt werden." });
      return;
    }
    try {
      const { response } = parseTaskRefinement(
        body.data.jsonContent,
        body.data.sourceFileName,
        body.data.sourceKind,
        project.tasks,
        project.id,
      );
      res.json(PreviewProjectTaskRefinementImportResponse.parse(response));
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "Die Construct-X-Datei konnte nicht geprüft werden.",
      });
    }
  },
);

router.post(
  "/projects/:projectId/task-refinements",
  async (req, res): Promise<void> => {
    const params = ImportProjectTaskRefinementsParams.safeParse(req.params);
    const body = ImportProjectTaskRefinementsBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: params.error?.message ?? body.error?.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    if (!matchesScheduleRevision(project, body.data.expectedRevision)) {
      sendScheduleConflict(res);
      return;
    }
    const fileNameError = validateTaskRefinementFileName(body.data.sourceFileName);
    if (fileNameError || !refinementFileKindIsValid(body.data.sourceKind, body.data.sourceFileName)) {
      res.status(400).json({ error: fileNameError ?? "Das fest hinterlegte Beispiel darf nicht umbenannt werden." });
      return;
    }
    let parsed;
    try {
      parsed = parseTaskRefinement(
        body.data.jsonContent,
        body.data.sourceFileName,
        body.data.sourceKind,
        project.tasks,
        project.id,
      ).parsed;
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Die Datei konnte nicht geprüft werden." });
      return;
    }
    const errors = parsed.issues.filter((issue) => issue.severity === "error");
    if (errors.length) {
      const duplicate = errors.some((issue) => issue.code === "duplicate_activity");
      res.status(duplicate ? 409 : 400).json({
        code: duplicate ? "REFINEMENT_ALREADY_IMPORTED" : "INVALID_REFINEMENT",
        error: errors.map((issue) => issue.message).join(" "),
        issues: errors,
      });
      return;
    }
    let tasks: typeof project.tasks;
    try {
      tasks = createTaskRefinementImport({
        projectId: project.id,
        existingTasks: project.tasks,
        wbsNodes: project.wbsNodes ?? [],
        lbsNodes: project.lbsNodes ?? [],
        jsonContent: body.data.jsonContent,
        sourceFileName: body.data.sourceFileName,
        sourceKind: body.data.sourceKind,
      }).tasks;
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Die Vorgangsdetails konnten nicht übernommen werden." });
      return;
    }
    const [updatedProject] = await db
      .update(projectsTable)
      .set({ tasks })
      .where(
        and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.wbsNodes, project.wbsNodes),
          eq(projectsTable.lbsNodes, project.lbsNodes),
          eq(projectsTable.gaebDocument, project.gaebDocument),
        ),
      )
      .returning();
    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }
    res.json(ImportProjectTaskRefinementsResponse.parse(planResponse(updatedProject)));
  },
);

router.post(
  "/projects/:projectId/task-refinements/example/remove",
  async (req, res): Promise<void> => {
    const params = RemoveProjectTaskRefinementExampleParams.safeParse(req.params);
    const body = RemoveProjectTaskRefinementExampleBody.safeParse(req.body);
    if (!params.success || !body.success) {
      res.status(400).json({ error: params.error?.message ?? body.error?.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    if (!matchesScheduleRevision(project, body.data.expectedRevision)) {
      sendScheduleConflict(res);
      return;
    }
    const tasks = removeExampleTaskRefinements(project.tasks);
    if (tasks.length === project.tasks.length) {
      res.status(404).json({ error: "Für dieses Projekt gibt es keine importierten Doppelboden-Beispielvorgänge." });
      return;
    }
    const [updatedProject] = await db
      .update(projectsTable)
      .set({ tasks })
      .where(
        and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.wbsNodes, project.wbsNodes),
          eq(projectsTable.lbsNodes, project.lbsNodes),
          eq(projectsTable.gaebDocument, project.gaebDocument),
        ),
      )
      .returning();
    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }
    res.json(RemoveProjectTaskRefinementExampleResponse.parse(planResponse(updatedProject)));
  },
);

router.put(
  "/projects/:projectId/gaeb-entries",
  async (req, res): Promise<void> => {
    const params = UpdateGaebEntriesParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = UpdateGaebEntriesBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }

    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    if (!project.gaebDocument) {
      res.status(404).json({ error: "Für dieses Projekt ist kein Leistungsverzeichnis gespeichert." });
      return;
    }
    if (!matchesScheduleRevision(project, body.data.expectedRevision)) {
      sendScheduleConflict(res);
      return;
    }

    const entries: StoredGaebEntry[] = body.data.entries.map((entry) => ({
      ...entry,
      label: entry.label.trim(),
      ordinalNumber: entry.ordinalNumber?.trim() || null,
      shortText: entry.shortText?.trim() || null,
      unit: entry.unit?.trim() || null,
      quantitySplits: entry.quantitySplits ?? [],
    }));
    const hierarchyError = validateGaebEntries(entries, project.tasks);
    if (hierarchyError) {
      res.status(400).json({ error: hierarchyError });
      return;
    }

    const gaebDocument = { ...project.gaebDocument, entries };
    const validSplitIds = new Set(
      entries
        .filter((entry) => entry.kind === "position")
        .flatMap((entry) => entry.quantitySplits.map((split) => split.id)),
    );
    const tasks = project.tasks.map((task) => ({
      ...task,
      gaebAllocations: (task.gaebAllocations ?? []).filter((allocation) =>
        validSplitIds.has(allocation.splitId),
      ),
    }));
    for (const task of tasks) {
      const allocationError = validateTaskGaebAllocations(
        tasks,
        task.uid,
        task.gaebAllocations,
        gaebDocument,
      );
      if (allocationError) {
        res.status(400).json({ error: allocationError });
        return;
      }
    }

    const [updatedProject] = await db
      .update(projectsTable)
      .set({ gaebDocument, tasks })
      .where(
        and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.wbsNodes, project.wbsNodes),
          eq(projectsTable.lbsNodes, project.lbsNodes),
          eq(projectsTable.gaebDocument, project.gaebDocument),
        ),
      )
      .returning();
    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }

    res.json(UpdateGaebEntriesResponse.parse(planResponse(updatedProject)));
  },
);

router.put(
  "/projects/:projectId/gaeb-entries/:entryId/quantity-splits",
  async (req, res): Promise<void> => {
    const params = UpdateGaebQuantitySplitsParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const body = UpdateGaebQuantitySplitsBody.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.message });
      return;
    }
    const project = await findProject(params.data.projectId);
    if (!project) {
      res.status(404).json({ error: "Projekt nicht gefunden." });
      return;
    }
    if (!matchesScheduleRevision(project, body.data.expectedRevision)) {
      sendScheduleConflict(res);
      return;
    }
    const document = project.gaebDocument;
    const entry = document?.entries.find((candidate) => candidate.id === params.data.entryId);
    if (!document || !entry || entry.kind !== "position") {
      res.status(404).json({ error: "GAEB-Position nicht gefunden." });
      return;
    }
    const splitError = validateQuantitySplits(entry.quantity, body.data.splits, project.tasks);
    if (splitError) {
      res.status(400).json({ error: splitError });
      return;
    }
    const splitIdsUsedByOtherPositions = new Set(
      document.entries
        .filter((candidate) => candidate.id !== entry.id)
        .flatMap((candidate) => (candidate.quantitySplits ?? []).map((split) => split.id)),
    );
    if (body.data.splits.some((split) => splitIdsUsedByOtherPositions.has(split.id))) {
      res.status(400).json({ error: "Eine Mengensplit-ID wird bereits in einer anderen Position verwendet." });
      return;
    }
    const gaebDocument = {
      ...document,
      entries: document.entries.map((candidate) =>
        candidate.id === entry.id
          ? { ...candidate, quantitySplits: body.data.splits }
          : candidate,
      ),
    };
    const [updatedProject] = await db
      .update(projectsTable)
      .set({ gaebDocument })
      .where(
        and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.wbsNodes, project.wbsNodes),
          eq(projectsTable.lbsNodes, project.lbsNodes),
          eq(projectsTable.gaebDocument, project.gaebDocument),
        ),
      )
      .returning();
    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }
    res.json(UpdateGaebQuantitySplitsResponse.parse(planResponse(updatedProject)));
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
    if (
      !matchesScheduleRevision(project, body.data.expectedRevision)
    ) {
      sendScheduleConflict(res);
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
      const assignedTask = project.tasks.find((task) => task.uid === taskUid);
      if (!taskUids.has(taskUid)) {
        res.status(400).json({
          error: `Der Vorgang „${taskUid}“ gehört nicht zu diesem Projekt.`,
        });
        return;
      }
      const currentNodeId = params.data.kind === "wbs"
        ? assignedTask?.wbsNodeId ?? null
        : assignedTask?.lbsNodeId ?? null;
      if (assignedTask?.refinement && nodeId !== currentNodeId) {
        res.status(400).json({
          error: `Der importierte Detailvorgang „${assignedTask.name}“ ist schreibgeschützt.`,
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
      .set({
        ...updates,
      })
      .where(
        and(
          eq(projectsTable.id, params.data.projectId),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.wbsNodes, project.wbsNodes),
          eq(projectsTable.lbsNodes, project.lbsNodes),
        ),
      )
      .returning();

    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }

    res.json(
      UpdateProjectBreakdownStructureResponse.parse({
        kind: params.data.kind,
        nodes,
        assignments: body.data.assignments,
        scheduleRevision: getScheduleRevision(updatedProject),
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
    if (
      !matchesScheduleRevision(project, body.data.expectedRevision)
    ) {
      sendScheduleConflict(res);
      return;
    }

    const currentTask = project.tasks.find(
      (task) => task.uid === params.data.taskUid,
    );
    if (!currentTask) {
      res.status(404).json({ error: "Vorgang nicht gefunden." });
      return;
    }
    if (currentTask.refinement) {
      res.status(400).json({ error: "Importierte Detailvorgänge sind schreibgeschützt." });
      return;
    }

    const update = updateProjectTaskEdit(
      project.tasks,
      project.wbsNodes,
      project.lbsNodes,
      currentTask.uid,
      body.data,
    );
    if (!update.ok) {
      res.status(400).json({ error: update.error });
      return;
    }
    const allocationError = validateTaskGaebAllocations(
      project.tasks,
      currentTask.uid,
      body.data.gaebAllocations,
      project.gaebDocument,
    );
    if (allocationError) {
      res.status(400).json({ error: allocationError });
      return;
    }

    const [updatedProject] = await db
      .update(projectsTable)
      .set({
        tasks: update.tasks,
        wbsNodes: update.wbsNodes,
        lbsNodes: update.lbsNodes,
        startDate: update.startDate,
        finishDate: update.finishDate,
      })
      .where(
        and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.tasks, project.tasks),
          eq(projectsTable.wbsNodes, project.wbsNodes),
          eq(projectsTable.lbsNodes, project.lbsNodes),
          eq(projectsTable.gaebDocument, project.gaebDocument),
        ),
      )
      .returning();

    if (!updatedProject) {
      sendScheduleConflict(res);
      return;
    }

    res.json(UpdateProjectTaskResponse.parse(planResponse(updatedProject)));
  },
);

export default router;
