import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import express from "express";
import test from "node:test";
import type { ApplicationUserBpn, StoredScheduleTask } from "@workspace/db";
import { constructXTaskIri } from "../lib/construct-x-task-iri.ts";
import { parseTaskRefinement } from "../lib/construct-x-task-refinement.ts";

const projectId = "a69d3b27-dbff-4f0a-8bc8-0bc5a81193aa";
const legacyIri = `https://data.construct-x.example/project/${projectId}/activity/saved-legacy-ref`;
const officialIri = constructXTaskIri(projectId, "8");
const refinementJson = readFileSync(
  resolve(process.cwd(), "../bauablaufplan/public/doppelboden-feinterminplanung-beispiel.json"),
  "utf8",
);
const adminUser = {
  id: "clerk_test_admin",
  email: "admin@example.invalid",
  fullName: "Test Administrator",
  isGlobalAdmin: true,
};

function authenticateAsAdmin(app: express.Express): void {
  app.use((req, _res, next) => {
    req.applicationUser = adminUser;
    next();
  });
}

type ApiPlan = {
  project: { scheduleRevision: string; [key: string]: unknown };
  tasks: StoredScheduleTask[];
};

function task(uid: string, iri: string, id: string, name: string): StoredScheduleTask {
  return {
    uid,
    iri,
    id,
    outlineNumber: id,
    outlineLevel: 1,
    name,
    description: null,
    activityStatus: "Planned",
    startDate: "2027-03-08",
    finishDate: "2027-03-19",
    earliestStart: null,
    earliestFinish: null,
    latestStart: null,
    latestFinish: null,
    durationDays: 11,
    percentComplete: 0,
    isMilestone: false,
    isSummary: false,
    predecessorUids: [],
    predecessorRelationships: [],
    wbsNodeId: null,
    lbsNodeId: null,
    gaebAllocations: [],
  };
}

function projectRow(tasks: StoredScheduleTask[]) {
  const now = new Date("2026-11-10T12:00:00.000Z");
  return {
    id: projectId,
    name: "Identifier-Integrationstest",
    projectCode: "ID-TEST",
    location: null,
    tasks,
    wbsNodes: [],
    lbsNodes: [],
    contractors: [],
    gaebDocument: null,
    gaebSourceFileName: null,
    gaebImportedAt: null,
    startDate: "2027-03-08",
    finishDate: "2027-03-19",
    sourceFileName: "previous.xml",
    importedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

function xmlSchedule(): string {
  return `<Project>
    <Name>Identifier-Integrationstest</Name>
    <Tasks>
      <Task><UID>7</UID><ID>7</ID><Name>Legacy Vorgang</Name><Start>2027-03-08T08:00:00</Start><Finish>2027-03-19T17:00:00</Finish></Task>
      <Task><UID>8</UID><ID>8</ID><Name>Offizieller Vorgang</Name><Start>2027-03-08T08:00:00</Start><Finish>2027-03-19T17:00:00</Finish></Task>
    </Tasks>
  </Project>`;
}

async function startServer(app: express.Express): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Testserver konnte nicht gestartet werden.");
  return { server, baseUrl: `http://127.0.0.1:${address.port}/api` };
}

test("project API reload and MS Project reimport preserve task IRIs used by refinement and export", async (t) => {
  process.env.DATABASE_URL ??= "postgres://test:test@127.0.0.1:1/test";
  const { db } = await import("@workspace/db");
  const { default: projectsRouter } = await import("./projects.ts");
  const exportModuleUrl = pathToFileURL(
    resolve(process.cwd(), "../bauablaufplan/src/lib/construct-x-export.ts"),
  ).href;
  const { buildConstructXPlanningContext } = await import(exportModuleUrl);

  let savedProject = projectRow([
    task("7", legacyIri, "7", "Legacy Vorgang"),
    task("8", officialIri, "8", "Offizieller Vorgang"),
  ]);
  const mutableDb = db as unknown as Record<string, (...args: never[]) => unknown>;
  const previousSelect = mutableDb.select;
  const previousUpdate = mutableDb.update;
  mutableDb.select = () => ({
    from: () => ({
      where: async () => [structuredClone(savedProject)],
      orderBy: async () => [structuredClone(savedProject)],
    }),
  });
  mutableDb.update = () => ({
    set: (values: Record<string, unknown>) => ({
      where: () => ({
        returning: async () => {
          savedProject = { ...savedProject, ...values, updatedAt: new Date() };
          return [structuredClone(savedProject)];
        },
      }),
    }),
  });
  t.after(() => {
    mutableDb.select = previousSelect;
    mutableDb.update = previousUpdate;
  });

  const app = express();
  authenticateAsAdmin(app);
  app.use(express.json());
  app.use("/api", projectsRouter);
  const { server, baseUrl } = await startServer(app);
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const initialResponse = await fetch(`${baseUrl}/projects/${projectId}`);
  assert.equal(initialResponse.status, 200);
  const initialPlan = await initialResponse.json() as ApiPlan;
  assert.deepEqual(
    initialPlan.tasks.map((entry) => entry.iri),
    [legacyIri, officialIri],
    "API reload must expose the exact saved legacy and official task IRIs",
  );

  const importResponse = await fetch(`${baseUrl}/projects/${projectId}/imports`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      sourceFileName: "reimport.xml",
      xmlContent: xmlSchedule(),
      expectedRevision: initialPlan.project.scheduleRevision,
    }),
  });
  assert.equal(importResponse.status, 200);
  const importedPlan = await importResponse.json() as ApiPlan;
  assert.deepEqual(
    importedPlan.tasks.map((entry) => entry.iri),
    [legacyIri, officialIri],
    "MS Project reimport must keep each saved IRI for its matching UID",
  );

  const reloadedResponse = await fetch(`${baseUrl}/projects/${projectId}`);
  assert.equal(reloadedResponse.status, 200);
  const reloadedPlan = await reloadedResponse.json() as ApiPlan;
  assert.deepEqual(
    reloadedPlan.tasks.map((entry) => entry.iri),
    [legacyIri, officialIri],
    "a second API reload must return the same task references",
  );

  const refinementJsonWithSavedLegacyReference = refinementJson.replaceAll(
    `https://www.construct-x.org/id/project/${projectId}/activity/7`,
    legacyIri,
  );
  const refinement = parseTaskRefinement(
    refinementJsonWithSavedLegacyReference,
    "doppelboden-feinterminplanung-beispiel.json",
    "doppelboden-example",
    reloadedPlan.tasks as unknown as StoredScheduleTask[],
    projectId,
  );
  assert.equal(refinement.response.parentMappings[0]?.targetTask?.uid, "7");
  assert.equal(refinement.response.issues.some((issue) => issue.code === "unmatched_parent"), false);

  const exported = buildConstructXPlanningContext({
    project: reloadedPlan.project,
    tasks: reloadedPlan.tasks,
    wbsNodes: [],
    lbsNodes: [],
    gaebDocument: null,
    selectedTaskUids: ["7", "8"],
    baseUri: `https://www.construct-x.org/id/project/${projectId}`,
    generatedAt: "2026-11-10T12:00:00.000Z",
  });
  const exportedTaskIris = exported.content.entities
    .filter((entity: { type: string | string[] }) => entity.type === "conx-cs:Activity")
    .map((entity: { id: string }) => entity.id);
  assert.ok(exportedTaskIris.includes(legacyIri), "Construct-X export must use the saved legacy IRI");
  assert.ok(exportedTaskIris.includes(officialIri), "Construct-X export must use the official task IRI");
});

test("contractor options and project assignments persist through the project API", async (t) => {
  process.env.DATABASE_URL ??= "postgres://test:test@127.0.0.1:1/test";
  const { db } = await import("@workspace/db");
  const { default: projectsRouter } = await import("./projects.ts");

  type TestContractor = { id: string; name: string; trades: string[]; bpn?: string; taskUids?: string[] };
  let savedProject = {
    ...projectRow([
      { ...task("group", constructXTaskIri(projectId, "group"), "1", "Ausbau"), isSummary: true },
      { ...task("1", constructXTaskIri(projectId, "1"), "2", "TGA-Rohinstallation"), outlineLevel: 2 },
      { ...task("2", constructXTaskIri(projectId, "2"), "3", "Doppelboden einbauen"), outlineLevel: 2 },
    ]),
    contractors: [] as TestContractor[],
  };
  const mutableDb = db as unknown as Record<string, (...args: never[]) => unknown>;
  const previousSelect = mutableDb.select;
  const previousUpdate = mutableDb.update;
  mutableDb.select = () => ({
    from: () => ({
      where: async () => [structuredClone(savedProject)],
      orderBy: async () => [structuredClone(savedProject)],
    }),
  });
  mutableDb.update = () => ({
    set: (values: Record<string, unknown>) => ({
      where: () => ({
        returning: async () => {
          savedProject = {
            ...savedProject,
            ...values,
            updatedAt: new Date(),
          } as typeof savedProject;
          return [structuredClone(savedProject)];
        },
      }),
    }),
  });
  t.after(() => {
    mutableDb.select = previousSelect;
    mutableDb.update = previousUpdate;
  });

  const app = express();
  authenticateAsAdmin(app);
  app.use(express.json());
  app.use("/api", projectsRouter);
  const { server, baseUrl } = await startServer(app);
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const optionsResponse = await fetch(`${baseUrl}/projects/contractor-options`);
  assert.equal(optionsResponse.status, 200);
  const options = await optionsResponse.json() as Array<{ id: string; name: string; trades: string[] }>;
  assert.equal(options.length, 10);
  assert.ok(options.some((option) => option.trades.some((trade) => trade.includes("Doppelboden"))));

  const updateResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      expectedContractorIds: [],
      contractorIds: ["ruhr-tga", "doppelboden-ruhr"],
    }),
  });
  assert.equal(updateResponse.status, 200);
  const updatedProject = await updateResponse.json() as {
    contractors: Array<{ id: string; name: string; trades: string[]; bpn?: string }>;
  };
  assert.deepEqual(
    updatedProject.contractors.map((contractor) => contractor.id),
    ["ruhr-tga", "doppelboden-ruhr"],
  );
  const assignedBpns = updatedProject.contractors.map((contractor) => contractor.bpn);
  assert.ok(assignedBpns.every((bpn) => bpn && /^BPNL[A-Z0-9]{12}$/.test(bpn)));
  assert.equal(new Set(assignedBpns).size, 2, "each selected contractor should receive a unique BPN");
  assert.equal(savedProject.contractors.length, 2);

  const assignRuhrResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors/ruhr-tga/tasks`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ expectedTaskUids: [], taskUids: ["1", "2"] }),
  });
  assert.equal(assignRuhrResponse.status, 200);
  const assignedRuhrProject = await assignRuhrResponse.json() as {
    contractors: Array<{ id: string; taskUids?: string[] }>;
  };
  assert.deepEqual(
    assignedRuhrProject.contractors.find(({ id }) => id === "ruhr-tga")?.taskUids,
    ["1", "2"],
  );

  const planBeforeCoordinationResponse = await fetch(`${baseUrl}/projects/${projectId}`);
  assert.equal(planBeforeCoordinationResponse.status, 200);
  const planBeforeCoordination = await planBeforeCoordinationResponse.json() as {
    project: { scheduleRevision: string };
  };
  const markCoordinationResponse = await fetch(
    `${baseUrl}/projects/${projectId}/contractors/ruhr-tga/tasks/in-coordination`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedRevision: planBeforeCoordination.project.scheduleRevision,
        taskUids: ["1"],
      }),
    },
  );
  assert.equal(markCoordinationResponse.status, 200);
  const markedPlan = await markCoordinationResponse.json() as {
    tasks: Array<{ uid: string; coordinationStatus: string | null; coordinationContractorIds: string[] }>;
  };
  assert.equal(
    markedPlan.tasks.find(({ uid }) => uid === "1")?.coordinationStatus,
    "InCoordination",
  );
  assert.equal(
    markedPlan.tasks.find(({ uid }) => uid === "2")?.coordinationStatus,
    null,
    "only the explicitly requested activities should change status",
  );
  assert.deepEqual(
    markedPlan.tasks.find(({ uid }) => uid === "1")?.coordinationContractorIds,
    ["ruhr-tga"],
    "the request recipient should be stored with the activity",
  );
  const dashboardWithOpenRequestResponse = await fetch(`${baseUrl}/dashboard/summary`);
  assert.equal(dashboardWithOpenRequestResponse.status, 200);
  const dashboardWithOpenRequest = await dashboardWithOpenRequestResponse.json() as {
    unansweredRequests: Array<{
      projectId: string;
      contractorId: string;
      taskUid: string;
    }>;
  };
  assert.deepEqual(
    dashboardWithOpenRequest.unansweredRequests.map(({ projectId: openProjectId, contractorId, taskUid }) => ({
      projectId: openProjectId,
      contractorId,
      taskUid,
    })),
    [{ projectId, contractorId: "ruhr-tga", taskUid: "1" }],
    "the dashboard should list the activity under the contractor who received the request",
  );
  const wrongContractorCoordinationResponse = await fetch(
    `${baseUrl}/projects/${projectId}/contractors/doppelboden-ruhr/tasks/in-coordination`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedRevision: planBeforeCoordination.project.scheduleRevision,
        taskUids: ["1"],
      }),
    },
  );
  assert.equal(wrongContractorCoordinationResponse.status, 409, "the previous revision is stale after marking coordination");
  const unassignedCoordinationPlanResponse = await fetch(`${baseUrl}/projects/${projectId}`);
  const unassignedCoordinationPlan = await unassignedCoordinationPlanResponse.json() as {
    project: { scheduleRevision: string };
  };
  const unassignedCoordinationResponse = await fetch(
    `${baseUrl}/projects/${projectId}/contractors/doppelboden-ruhr/tasks/in-coordination`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        expectedRevision: unassignedCoordinationPlan.project.scheduleRevision,
        taskUids: ["1"],
      }),
    },
  );
  assert.equal(unassignedCoordinationResponse.status, 400, "activities not assigned to this company cannot be marked in coordination");

  const summaryAssignmentResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors/ruhr-tga/tasks`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ expectedTaskUids: ["1", "2"], taskUids: ["group", "1", "2"] }),
  });
  assert.equal(summaryAssignmentResponse.status, 400);
  assert.match(
    (await summaryAssignmentResponse.json() as { error: string }).error,
    /ohne untergeordnete Vorgänge/,
    "summary tasks must not be stored as contractor assignments",
  );

  const assignFlooringResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors/doppelboden-ruhr/tasks`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ expectedTaskUids: [], taskUids: ["2"] }),
  });
  assert.equal(assignFlooringResponse.status, 200);

  const staleActivityResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors/ruhr-tga/tasks`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ expectedTaskUids: [], taskUids: ["1"] }),
  });
  assert.equal(staleActivityResponse.status, 409);
  const unknownActivityResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors/ruhr-tga/tasks`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ expectedTaskUids: ["1", "2"], taskUids: ["not-in-plan"] }),
  });
  assert.equal(unknownActivityResponse.status, 400);

  const repeatedUpdateResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      expectedContractorIds: ["ruhr-tga", "doppelboden-ruhr"],
      contractorIds: ["ruhr-tga", "doppelboden-ruhr"],
    }),
  });
  assert.equal(repeatedUpdateResponse.status, 200);
  const repeatedUpdate = await repeatedUpdateResponse.json() as {
    contractors: Array<{ id: string; bpn?: string; taskUids?: string[] }>;
  };
  assert.deepEqual(
    repeatedUpdate.contractors.map((contractor) => contractor.bpn),
    assignedBpns,
    "saving the same company again must preserve its BPN",
  );
  assert.deepEqual(
    repeatedUpdate.contractors.map((contractor) => contractor.taskUids),
    [["1", "2"], ["2"]],
    "saving the contractor list must preserve task assignments",
  );
  const removeLastActivityAssignmentResponse = await fetch(
    `${baseUrl}/projects/${projectId}/contractors/ruhr-tga/tasks`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expectedTaskUids: ["1", "2"], taskUids: ["2"] }),
    },
  );
  assert.equal(removeLastActivityAssignmentResponse.status, 200);
  const planAfterRemovingAssignmentResponse = await fetch(`${baseUrl}/projects/${projectId}`);
  const planAfterRemovingAssignment = await planAfterRemovingAssignmentResponse.json() as {
    tasks: Array<{ uid: string; coordinationStatus: string | null }>;
  };
  assert.equal(
    planAfterRemovingAssignment.tasks.find(({ uid }) => uid === "1")?.coordinationStatus,
    null,
    "removing the last company assignment should clear the coordination status",
  );
  const dashboardAfterRemovingAssignmentResponse = await fetch(`${baseUrl}/dashboard/summary`);
  const dashboardAfterRemovingAssignment = await dashboardAfterRemovingAssignmentResponse.json() as {
    unansweredRequests: Array<{ taskUid: string }>;
  };
  assert.deepEqual(dashboardAfterRemovingAssignment.unansweredRequests, []);

  const staleResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      expectedContractorIds: [],
      contractorIds: ["west-elektro"],
    }),
  });
  assert.equal(staleResponse.status, 409);

  const invalidResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      expectedContractorIds: ["ruhr-tga", "doppelboden-ruhr"],
      contractorIds: ["not-in-catalog"],
    }),
  });
  assert.equal(invalidResponse.status, 400);

  const removeResponse = await fetch(`${baseUrl}/projects/${projectId}/contractors`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      expectedContractorIds: ["ruhr-tga", "doppelboden-ruhr"],
      contractorIds: ["doppelboden-ruhr"],
    }),
  });
  assert.equal(removeResponse.status, 200);
  const removedProject = await removeResponse.json() as {
    contractors: Array<{ id: string; bpn?: string; taskUids?: string[] }>;
  };
  assert.deepEqual(removedProject.contractors.map(({ id }) => id), ["doppelboden-ruhr"]);
  assert.deepEqual(removedProject.contractors[0]?.taskUids, ["2"]);

  const { bpn: _legacyBpn, ...legacyContractor } = savedProject.contractors[0]!;
  savedProject = {
    ...savedProject,
    contractors: [legacyContractor],
  } as typeof savedProject;
  const projectResponse = await fetch(`${baseUrl}/projects/${projectId}`);
  assert.equal(projectResponse.status, 200);
  const projectPlan = await projectResponse.json() as {
    project: { contractors: Array<{ id: string; bpn?: string }> };
  };
  assert.match(projectPlan.project.contractors[0]?.bpn ?? "", /^BPNL[A-Z0-9]{12}$/);
  assert.equal(
    savedProject.contractors[0]?.bpn,
    projectPlan.project.contractors[0]?.bpn,
    "loading a legacy company without a BPN must backfill and persist it",
  );
});

test("iTWO connection creates an independent Campuslabor project with its schedule and GAEB data", async (t) => {
  process.env.DATABASE_URL ??= "postgres://test:test@127.0.0.1:1/test";
  const { db, projectMembershipsTable, projectsTable } = await import("@workspace/db");
  const { default: projectsRouter } = await import("./projects.ts");
  const now = new Date("2026-11-10T12:00:00.000Z");
  const firstTask = {
    ...task("2.1", constructXTaskIri(projectId, "2.1"), "2.1", "Rohinstallation"),
    predecessorUids: ["1"],
    gaebAllocations: [{ splitId: "split-eg", quantity: 14 }],
  };
  const template = {
    ...projectRow([task("1", constructXTaskIri(projectId, "1"), "1", "Freigabe"), firstTask]),
    name: "Musterprojekt – Campuslabor",
    projectCode: "DEMO-01",
    wbsNodes: [{ id: "wbs-1", name: "Innenausbau", parentId: null }],
    lbsNodes: [{ id: "lbs-eg", name: "Erdgeschoss", parentId: null }],
    gaebDocument: {
      version: "3.3" as const,
      schemaDate: null,
      phase: "83" as const,
      projectName: "Musterprojekt – Campuslabor",
      projectNumber: "DEMO-01",
      currency: "EUR",
      openingDate: null,
      constructionStartDate: null,
      constructionFinishDate: null,
      entries: [],
    },
    gaebSourceFileName: "Campuslabor-Innenausbau-Test-LV.x83",
    gaebImportedAt: now,
  };
  let insertedValues: Record<string, unknown> | undefined;
  let insertedMembership: Record<string, unknown> | undefined;
  const mutableDb = db as unknown as Record<string, (...args: never[]) => unknown>;
  const previousSelect = mutableDb.select;
  const previousInsert = mutableDb.insert;
  const previousTransaction = mutableDb.transaction;
  mutableDb.select = () => ({
    from: () => ({
      where: async () => [structuredClone(template)],
    }),
  }) as never;
  mutableDb.insert = (table: never) => ({
    values: (values: Record<string, unknown>) => {
      if (table === projectsTable) insertedValues = structuredClone(values);
      if (table === projectMembershipsTable) insertedMembership = structuredClone(values);
      return { returning: async () => [{ ...values, createdAt: now, updatedAt: now }] };
    },
  }) as never;
  mutableDb.transaction = (async (callback: (transaction: unknown) => unknown) =>
    callback(db)) as never;
  t.after(() => {
    mutableDb.select = previousSelect;
    mutableDb.insert = previousInsert;
    mutableDb.transaction = previousTransaction;
  });

  const app = express();
  authenticateAsAdmin(app);
  app.use(express.json());
  app.use("/api", projectsRouter);
  const { server, baseUrl } = await startServer(app);
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const response = await fetch(`${baseUrl}/projects/itwo-connection`, { method: "POST" });
  assert.equal(response.status, 400, "creating without a selected option must be rejected");
  const optionsResponse = await fetch(`${baseUrl}/projects/itwo-connection/options`);
  assert.equal(optionsResponse.status, 200);
  const options = await optionsResponse.json() as Array<{
    id: string;
    name: string;
    projectCode: string;
    taskCount: number;
    gaebSourceFileName: string | null;
  }>;
  assert.equal(options.length, 3);
  assert.equal(new Set(options.map((option) => option.id)).size, 3);
  assert.equal(new Set(options.map((option) => option.projectCode)).size, 3);
  assert.ok(options.every((option) => option.taskCount === template.tasks.length));
  assert.equal(new Set(options.map((option) => option.gaebSourceFileName)).size, 3);
  assert.ok(options.every((option) => option.gaebSourceFileName !== template.gaebSourceFileName));
  assert.equal(insertedValues, undefined, "showing options must not save projects");

  const selectedOption = options[1]!;
  const selectedNameStem = selectedOption.name
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("de-DE")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  assert.equal(
    selectedOption.gaebSourceFileName,
    `${selectedNameStem}-${selectedOption.projectCode.slice("ITWO-".length).toLowerCase()}-lv.x83`,
  );
  const createResponse = await fetch(`${baseUrl}/projects/itwo-connection`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ optionId: selectedOption.id, name: selectedOption.name }),
  });
  assert.equal(createResponse.status, 201);
  const project = await createResponse.json() as {
    id: string;
    name: string;
    projectCode: string;
    sourceSystem: string;
    taskCount: number;
  };
  assert.notEqual(project.id, template.id);
  assert.equal(project.name, selectedOption.name);
  assert.equal(project.projectCode, selectedOption.projectCode);
  assert.equal(project.sourceSystem, "rib-itwo-4.0");
  assert.equal(project.taskCount, template.tasks.length);
  assert.deepEqual(insertedMembership, {
    projectId: project.id,
    userId: adminUser.id,
    role: "owner",
  }, "the creating account must receive project-owner access in the same transaction");
  const insertedProject = insertedValues as Record<string, unknown> | undefined;
  assert.ok(insertedProject);
  const clonedTasks = insertedProject.tasks as StoredScheduleTask[];
  assert.equal(clonedTasks[1]?.predecessorUids[0], "1");
  assert.deepEqual(clonedTasks[1]?.gaebAllocations, [{ splitId: "split-eg", quantity: 14 }]);
  assert.equal(clonedTasks[0]?.iri, constructXTaskIri(project.id, "1"));
  assert.notEqual(clonedTasks[0]?.iri, template.tasks[0]?.iri);
  assert.deepEqual(insertedProject.wbsNodes, template.wbsNodes);
  assert.deepEqual(insertedProject.lbsNodes, template.lbsNodes);
  assert.equal(insertedProject.gaebSourceFileName, selectedOption.gaebSourceFileName);
  assert.deepEqual(
    insertedProject.gaebDocument && {
      projectName: (insertedProject.gaebDocument as { projectName: string }).projectName,
      projectNumber: (insertedProject.gaebDocument as { projectNumber: string }).projectNumber,
    },
    { projectName: project.name, projectNumber: project.projectCode },
  );
  assert.equal(insertedProject.sourceFileName, null);
});

test("user profile creates and reuses an account-scoped sender BPN", async (t) => {
  process.env.DATABASE_URL ??= "postgres://test:test@127.0.0.1:1/test";
  const { db } = await import("@workspace/db");
  const { default: userProfileRouter } = await import("./user-profile.ts");
  let storedProfile: ApplicationUserBpn | undefined;
  let insertCount = 0;
  const mutableDb = db as unknown as Record<string, (...args: never[]) => unknown>;
  const previousSelect = mutableDb.select;
  const previousInsert = mutableDb.insert;
  mutableDb.select = () => ({
    from: () => ({
      where: async () => storedProfile ? [structuredClone(storedProfile)] : [],
    }),
  }) as never;
  mutableDb.insert = () => ({
    values: (values: { userId: string; senderBpn: string }) => ({
      onConflictDoNothing: () => ({
        returning: async () => {
          insertCount += 1;
          const now = new Date();
          storedProfile = { ...values, createdAt: now, updatedAt: now };
          return [structuredClone(storedProfile)];
        },
      }),
    }),
  }) as never;
  t.after(() => {
    mutableDb.select = previousSelect;
    mutableDb.insert = previousInsert;
  });

  const app = express();
  authenticateAsAdmin(app);
  app.use("/api", userProfileRouter);
  const { server, baseUrl } = await startServer(app);
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const firstResponse = await fetch(`${baseUrl}/user-profile`);
  assert.equal(firstResponse.status, 200);
  const firstProfile = await firstResponse.json() as { senderBpn: string };
  assert.match(firstProfile.senderBpn, /^BPNL[A-Z0-9]{12}$/);
  assert.equal(insertCount, 1);
  assert.equal(storedProfile?.userId, adminUser.id);

  const secondResponse = await fetch(`${baseUrl}/user-profile`);
  assert.equal(secondResponse.status, 200);
  assert.deepEqual(await secondResponse.json(), firstProfile);
  assert.equal(insertCount, 1, "a reload must reuse the persisted BPN");
});

test("project routes reject anonymous and foreign users and block reader writes", async (t) => {
  process.env.DATABASE_URL ??= "postgres://test:test@127.0.0.1:1/test";
  const { db, projectMembershipsTable, projectsTable } = await import("@workspace/db");
  const { default: projectsRouter } = await import("./projects.ts");
  const savedProject = projectRow([
    task("1", constructXTaskIri(projectId, "1"), "1", "Planleseprobe"),
  ]);
  let activeUserId: string | undefined;
  const mutableDb = db as unknown as Record<string, (...args: never[]) => unknown>;
  const previousSelect = mutableDb.select;
  mutableDb.select = () => ({
    from: (table: unknown) => ({
      where: async () => table === projectMembershipsTable
        ? activeUserId === "reader"
          ? [{ projectId, userId: activeUserId, role: "reader" }]
          : []
        : table === projectsTable
          ? [structuredClone(savedProject)]
          : [],
    }),
  }) as never;
  t.after(() => {
    mutableDb.select = previousSelect;
  });

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    activeUserId = req.get("x-test-user") ?? "reader";
    if (activeUserId !== "anonymous") {
      req.applicationUser = {
        id: activeUserId,
        email: `${activeUserId}@example.invalid`,
        fullName: activeUserId,
        isGlobalAdmin: false,
      };
    }
    next();
  });
  app.use("/api", projectsRouter);
  const { server, baseUrl } = await startServer(app);
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const anonymous = await fetch(`${baseUrl}/projects/${projectId}`, {
    headers: { "x-test-user": "anonymous" },
  });
  assert.equal(anonymous.status, 401);

  const foreign = await fetch(`${baseUrl}/projects/${projectId}`, {
    headers: { "x-test-user": "outsider" },
  });
  assert.equal(foreign.status, 404);

  const readerPlan = await fetch(`${baseUrl}/projects/${projectId}`, {
    headers: { "x-test-user": "reader" },
  });
  assert.equal(readerPlan.status, 200);

  const readerWrite = await fetch(`${baseUrl}/projects/${projectId}/contractors`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "x-test-user": "reader",
    },
    body: JSON.stringify({}),
  });
  assert.equal(readerWrite.status, 403);
});
