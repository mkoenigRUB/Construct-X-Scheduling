import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type {
  BreakdownNode,
  GaebDocument,
  Project,
  ScheduleTask,
} from "@workspace/api-client-react";
import {
  buildConstructXPlanningContext,
  constructXRefinementRequestFileName,
  defaultConstructXBaseUri,
  type ConstructXEntity,
  getConstructXTaskSelection,
  normalizeConstructXBaseUri,
} from "./construct-x-export.ts";
import {
  buildConstructXTaskRequestNotification,
  validateConstructXTaskRequestNotification,
} from "./construct-x-task-request-notification.ts";
import {
  buildScheduleConfirmationContext,
  projectScheduleConfirmationPolicy,
} from "./construct-x-date-confirmation.ts";
import { validateConstructXPlanningContext } from "./construct-x-validation.ts";

const project: Project = {
  id: "project-1",
  name: "Campuslabor",
  projectCode: "CL-01",
  location: "Bochum",
  taskCount: 4,
  startDate: "2027-03-01",
  finishDate: "2027-03-20",
  sourceFileName: "schedule.xml",
  importedAt: null,
  updatedAt: "2026-11-08T00:00:00.000Z",
  scheduleRevision: "a".repeat(64),
};

function task(
  uid: string,
  id: string,
  name: string,
  outlineLevel: number,
  changes: Partial<ScheduleTask> = {},
): ScheduleTask {
  return {
    uid,
    id,
    outlineNumber: id,
    outlineLevel,
    name,
    description: null,
    activityStatus: "InProgress",
    startDate: "2027-03-08",
    finishDate: "2027-03-19",
    earliestStart: null,
    earliestFinish: null,
    latestStart: null,
    latestFinish: null,
    durationDays: 10,
    percentComplete: 25,
    isMilestone: false,
    isSummary: false,
    predecessorUids: [],
    predecessorRelationships: [],
    wbsNodeId: "wbs-floor",
    lbsNodeId: "lbs-floor",
    gaebAllocations: [],
    ...changes,
  };
}

const tasks = [
  task("group", "2", "Doppelboden", 1, { isSummary: true }),
  task("pred", "2.1", "TGA abschließen", 2),
  task("selected", "2.2", "Doppelboden einbauen", 2, {
    predecessorUids: ["pred"],
    gaebAllocations: [{ splitId: "split-1", quantity: 180 }],
  }),
  task("sibling", "2.3", "Sockelleisten", 2, { predecessorUids: ["selected"] }),
];

const wbsNodes: BreakdownNode[] = [
  { id: "wbs-root", name: "Ausbau", parentId: null },
  { id: "wbs-floor", name: "Doppelboden", parentId: "wbs-root" },
];
const lbsNodes: BreakdownNode[] = [
  { id: "lbs-root", name: "Gebäude", parentId: null },
  { id: "lbs-floor", name: "5. Obergeschoss", parentId: "lbs-root" },
];
const gaebDocument: GaebDocument = {
  version: "3.3",
  schemaDate: null,
  phase: "83",
  projectName: "Campuslabor LV",
  projectNumber: null,
  currency: "EUR",
  openingDate: null,
  constructionStartDate: null,
  constructionFinishDate: null,
  entries: [
    {
      id: "heading",
      parentId: null,
      depth: 0,
      sortOrder: 0,
      kind: "heading",
      ordinalNumber: "03",
      label: "Doppelboden",
      shortText: "Doppelboden",
      longText: null,
      quantity: null,
      quantitySplits: [],
      unit: null,
      positionType: null,
    },
    {
      id: "position",
      parentId: "heading",
      depth: 1,
      sortOrder: 1,
      kind: "position",
      ordinalNumber: "03.02.010",
      label: "Doppelboden liefern und einbauen",
      shortText: "Doppelboden liefern und einbauen",
      longText: "Doppelbodenarbeiten gemäß Planung",
      quantity: 300,
      quantitySplits: [{ id: "split-1", label: "5. Obergeschoss", quantity: 300 }],
      unit: "m²",
      positionType: "standard",
    },
  ],
};

function hasType(entity: ConstructXEntity, type: string): boolean {
  return Array.isArray(entity.type) ? entity.type.includes(type) : entity.type === type;
}

const profileFiles = [
  "construction-schedule-core-0.5.0.ttl",
  "breakdown-structure-core-0.7.0.ttl",
  "gaeb-boq-core-0.5.0.ttl",
  "construction-progress-report-core-0.1.0.ttl",
  "schedule-breakdown-link-core-0.6.0.ttl",
  "schedule-boq-link-core-0.2.1.ttl",
  "schedule-progress-report-link-core-0.1.0.ttl",
];

async function loadOfficialConstructXProfiles() {
  return Object.fromEntries(await Promise.all(profileFiles.map(async (fileName) => [
    fileName,
    await readFile(new URL(`./construct-x-shapes/${fileName}`, import.meta.url), "utf8"),
  ])));
}

test("selected task export can be refined with direct predecessors and successors", () => {
  const selection = getConstructXTaskSelection(tasks, ["selected"]);
  assert.deepEqual([...selection.primaryTaskUids], ["selected"]);
  assert.deepEqual([...selection.includedTaskUids], ["selected"]);
  assert.deepEqual([...selection.contextTaskUids], []);

  const withPredecessors = getConstructXTaskSelection(
    tasks,
    ["selected"],
    { includePredecessors: true },
  );
  assert.deepEqual([...withPredecessors.includedTaskUids], ["pred", "selected"]);
  assert.deepEqual([...withPredecessors.predecessorContextTaskUids], ["pred"]);
  assert.deepEqual([...withPredecessors.successorContextTaskUids], []);

  const withSuccessors = getConstructXTaskSelection(
    tasks,
    ["selected"],
    { includeSuccessors: true },
  );
  assert.deepEqual([...withSuccessors.includedTaskUids], ["selected", "sibling"]);
  assert.deepEqual([...withSuccessors.predecessorContextTaskUids], []);
  assert.deepEqual([...withSuccessors.successorContextTaskUids], ["sibling"]);

  const withBoth = getConstructXTaskSelection(
    tasks,
    ["selected"],
    { includePredecessors: true, includeSuccessors: true },
  );
  assert.deepEqual([...withBoth.includedTaskUids], ["pred", "selected", "sibling"]);
  assert.deepEqual([...withBoth.contextTaskUids], ["pred", "sibling"]);
});

test("selecting a summary includes its descendants without adding unselected context", () => {
  const selection = getConstructXTaskSelection(tasks, ["group"]);
  assert.deepEqual([...selection.primaryTaskUids], ["group", "pred", "selected", "sibling"]);
  assert.deepEqual([...selection.includedTaskUids], ["group", "pred", "selected", "sibling"]);
  assert.equal(selection.contextTaskUids.size, 0);
});

test("an empty selection exports the complete schedule", () => {
  const context = buildConstructXPlanningContext({
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: [],
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const activities = context.content.entities.filter((entity) => hasType(entity, "conx-cs:Activity"));
  assert.deepEqual(
    activities.map((activity) => activity["conx-cs:identifier"]),
    tasks.map((entry) => entry.id),
  );
});

test("default export identifiers use the official Construct-X domain", () => {
  const baseUri = defaultConstructXBaseUri(project.id);
  const context = buildConstructXPlanningContext({
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: ["selected"],
    baseUri,
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const taskIris = context.content.entities
    .filter((entity) => hasType(entity, "conx-cs:Activity"))
    .map((entity) => entity.id);

  assert.equal(baseUri, "https://www.construct-x.org/id/project/project-1");
  assert.ok(taskIris.includes(`${baseUri}/activity/selected`));
  assert.equal(JSON.stringify(context).includes("construct-x.example"), false);
});

test("Construct-X export preserves selected task data and explicitly requested dependency context", () => {
  const context = buildConstructXPlanningContext({
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: ["selected"],
    dependencyOptions: { includePredecessors: true },
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const entities = context.content.entities;
  const byType = (type: string) => entities.filter((entity) => hasType(entity, type));
  const activities = byType("conx-cs:Activity");
  const selectedActivity = activities.find((entity) => entity["conx-cs:identifier"] === "2.2");
  const summaryActivity = activities.find((entity) => entity["conx-cs:identifier"] === "2");
  const predecessor = byType("conx-cs:PrecedenceRelationship")[0];
  const split = byType("conx-gaeb:QuantitySplit")[0];
  const position = byType("conx-gaeb:BoQItem")[0];
  const progress = byType("conx-cpr:ConstructionProgressReport")
    .find((entity) => entity["conx-sprl:reportsOnActivity"] === selectedActivity?.id);

  assert.equal(context.semanticModel.type, "PlanningContext");
  assert.equal(activities.length, 2, "selected task and explicitly requested predecessor should be present");
  assert.ok(selectedActivity);
  assert.equal(summaryActivity, undefined, "unselected parent summaries should not be added implicitly");
  assert.equal(selectedActivity["conx-cs:plannedStart"] && (selectedActivity["conx-cs:plannedStart"] as { value: string }).value, "2027-03-08T00:00:00");
  assert.equal(selectedActivity["conx-sbl:isClassifiedByWBSNode"], "https://data.example.org/project/campuslabor/breakdown/wbs/node/wbs-floor");
  assert.equal(predecessor["conx-cs:hasPredecessor"], "https://data.example.org/project/campuslabor/activity/pred");
  assert.equal(predecessor["conx-cs:hasSuccessor"], "https://data.example.org/project/campuslabor/activity/selected");
  assert.equal("conx-cs:relationshipType" in predecessor, false, "the app does not store a precise relationship type");
  assert.equal(split["conx-gaeb:quantity"] && (split["conx-gaeb:quantity"] as { value: string }).value, "180");
  assert.equal(split["conx-sbq:isAssignedToActivity"], "https://data.example.org/project/campuslabor/activity/selected");
  assert.equal(position["conx-gaeb:splitsAreExhaustive"], false, "partial task exports must not claim full quantity coverage");
  assert.equal((progress?.["conx-cpr:completionPercentage"] as { value: string }).value, "25");
  assert.equal(progress?.["conx-cpr:recordedAt"] && (progress["conx-cpr:recordedAt"] as { value: string }).value, "2027-03-01T09:00:00.000Z");
  assert.equal(entities.some((entity) => entity["conx-bs:identifier"] === "wbs-root"), true);
  assert.equal(entities.some((entity) => entity["conx-bs:identifier"] === "lbs-root"), true);
  assert.equal(activities.some((entity) => entity["conx-cs:identifier"] === "2.3"), false);
});

test("task request notifications follow the repository envelope and reference their PlanningContext", async () => {
  const context = buildConstructXPlanningContext({
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: ["selected"],
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const notification = buildConstructXTaskRequestNotification({
    project,
    tasks,
    selectedTaskUids: ["selected"],
    baseUri: "https://data.example.org/project/campuslabor",
    contextResource: context.id,
    senderBpn: "BPNL000000000AAA",
    receiverBpn: "BPNL000000000ZZZ",
    expectedResponseBy: "2027-03-03T16:00:00.000Z",
    sentDateTime: "2027-03-01T09:00:00.000Z",
    messageId: "urn:uuid:11111111-1111-4111-8111-111111111111",
  });

  assert.deepEqual(Object.keys(notification), ["header", "content"]);
  assert.deepEqual(notification.header, {
    messageId: "urn:uuid:11111111-1111-4111-8111-111111111111",
    context: "ConstructX-NotificationAPI-TaskRequest:1.0.0",
    sentDateTime: "2027-03-01T09:00:00.000Z",
    senderBpn: "BPNL000000000AAA",
    receiverBpn: "BPNL000000000ZZZ",
    expectedResponseBy: "2027-03-03T16:00:00.000Z",
    version: "3.0.0",
  });
  assert.equal(notification.content.notificationType, "TaskRequested");
  assert.equal(notification.content.taskType, "DetailedScheduling");
  assert.equal(notification.content.contextResource, context.id);
  assert.equal(notification.content.title, "Anforderung Feinterminplanung Doppelboden einbauen");
  assert.deepEqual(notification.content.subjectAssignments, [{
    id: "https://data.example.org/project/campuslabor/notification-content/subject/SA-2.2-1",
    identifier: "SA-2.2-1",
    assignedResource: "https://data.example.org/project/campuslabor/activity/selected",
    subjectRole: "Target",
  }]);
  assert.deepEqual(validateConstructXTaskRequestNotification(notification), []);

  const multipleTargets = buildConstructXTaskRequestNotification({
    project,
    tasks,
    selectedTaskUids: ["selected", "sibling"],
    baseUri: "https://data.example.org/project/campuslabor",
    contextResource: context.id,
    senderBpn: "BPNL000000000AAA",
    receiverBpn: "BPNL000000000ZZZ",
    expectedResponseBy: "2027-03-03T16:00:00.000Z",
    sentDateTime: "2027-03-01T09:00:00.000Z",
    messageId: "urn:uuid:22222222-2222-4222-8222-222222222222",
  });
  assert.deepEqual(
    multipleTargets.content.subjectAssignments.map((assignment) => assignment.assignedResource),
    [
      "https://data.example.org/project/campuslabor/activity/selected",
      "https://data.example.org/project/campuslabor/activity/sibling",
    ],
  );
  assert.equal(multipleTargets.content.subjectAssignments.every((assignment) => assignment.subjectRole === "Target"), true);
  assert.ok(validateConstructXTaskRequestNotification({
    ...notification,
    header: { ...notification.header, senderBpn: "", expectedResponseBy: "" },
  }).length >= 2);
  assert.equal(
    constructXRefinementRequestFileName("Musterprojekt – Campuslabor"),
    "construct-x-musterprojekt-campuslabor-feinterminierungsanfrage.json",
  );
});

test("date confirmation export keeps required dates, filters optional fields, and carries the project policy", async () => {
  const context = buildConstructXPlanningContext({
    project,
    tasks: tasks.map((entry) => entry.uid === "selected"
      ? {
          ...entry,
          earliestStart: "2027-03-07T08:00:00Z",
          earliestFinish: "2027-03-16T17:00:00Z",
          latestStart: "2027-03-10T08:00:00Z",
          latestFinish: "2027-03-20T17:00:00Z",
        }
      : entry),
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: ["selected"],
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const confirmation = buildScheduleConfirmationContext(context, {
    includeEarliestStart: true,
    includeEarliestFinish: false,
    includeLatestStart: false,
    includeLatestFinish: true,
    includePredecessors: false,
    includeSuccessors: false,
    includeComment: true,
    comment: "Bitte den Zugang berücksichtigen.",
  });
  const activity = confirmation.content.entities.find(
    (entity) => entity["conx-cs:identifier"] === "2.2",
  )!;
  const dataset = confirmation.content.entities.find((entity) => entity.type === "dcat:Dataset")!;

  assert.equal((activity["conx-cs:plannedStart"] as { value: string }).value, "2027-03-08T00:00:00");
  assert.equal((activity["conx-cs:plannedFinish"] as { value: string }).value, "2027-03-19T00:00:00");
  assert.ok(activity["conx-cs:earliestStart"]);
  assert.equal(activity["conx-cs:earliestFinish"], undefined);
  assert.equal(activity["conx-cs:latestStart"], undefined);
  assert.ok(activity["conx-cs:latestFinish"]);
  assert.deepEqual(dataset["dcterms:rights"], {
    value: projectScheduleConfirmationPolicy.rightsStatement,
    language: "de",
  });
  assert.ok(
    JSON.stringify(dataset["dcterms:description"]).includes("Bitte den Zugang berücksichtigen."),
  );
  assert.equal(
    confirmation.content.entities.some((entity) => entity.type === "conx-cs:PrecedenceRelationship"),
    false,
    "dependency information remains excluded unless requested",
  );
  const validation = await validateConstructXPlanningContext(
    confirmation,
    await loadOfficialConstructXProfiles(),
  );
  assert.equal(validation.conforms, true, validation.issues.join("\n"));
});

test("Construct-X export reuses the stored activity IRI for nodes and linked data", () => {
  const taskIri = "https://data.construct-x.example/project/campuslabor/activity/selected";
  const context = buildConstructXPlanningContext({
    project,
    tasks: tasks.map((entry) => entry.uid === "selected" ? { ...entry, iri: taskIri } : entry),
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: ["selected"],
    dependencyOptions: { includePredecessors: true },
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const activity = context.content.entities.find((entity) =>
    hasType(entity, "conx-cs:Activity") && entity["conx-cs:identifier"] === "2.2");
  const relationship = context.content.entities.find((entity) =>
    hasType(entity, "conx-cs:PrecedenceRelationship")
    && entity["conx-cs:hasSuccessor"] === taskIri);
  const split = context.content.entities.find((entity) => hasType(entity, "conx-gaeb:QuantitySplit"));
  const report = context.content.entities.find((entity) =>
    hasType(entity, "conx-cpr:ConstructionProgressReport")
    && entity["conx-sprl:reportsOnActivity"] === taskIri);

  assert.equal(activity?.id, taskIri);
  assert.equal(relationship?.["conx-cs:hasSuccessor"], taskIri);
  assert.equal(split?.["conx-sbq:isAssignedToActivity"], taskIri);
  assert.equal(report?.["conx-sprl:reportsOnActivity"], taskIri);
});

test("selected successors are included as one-hop context with their relationship", () => {
  const context = buildConstructXPlanningContext({
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: ["selected"],
    dependencyOptions: { includeSuccessors: true },
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const entities = context.content.entities;
  const activities = entities.filter((entity) => hasType(entity, "conx-cs:Activity"));
  const relationships = entities.filter((entity) => hasType(entity, "conx-cs:PrecedenceRelationship"));

  assert.deepEqual(
    activities.map((activity) => activity["conx-cs:identifier"]),
    ["2.2", "2.3"],
    "only the selected activity and its direct successor should be included",
  );
  assert.equal(relationships.length, 1);
  assert.equal(relationships[0]["conx-cs:hasPredecessor"], "https://data.example.org/project/campuslabor/activity/selected");
  assert.equal(relationships[0]["conx-cs:hasSuccessor"], "https://data.example.org/project/campuslabor/activity/sibling");
});

test("root-level LV positions use the direct-item branch of the GAEB profile", async () => {
  const directPositionDocument: GaebDocument = {
    ...gaebDocument,
    entries: [{ ...gaebDocument.entries[1], parentId: null, depth: 0 }],
  };
  const context = buildConstructXPlanningContext({
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument: directPositionDocument,
    selectedTaskUids: ["selected"],
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });
  const boq = context.content.entities.find((entity) => hasType(entity, "conx-gaeb:BillOfQuantities"));
  const item = context.content.entities.find((entity) => hasType(entity, "conx-gaeb:BoQItem"));
  assert.ok(boq);
  assert.ok(item);
  assert.equal(boq["conx-gaeb:hasRootSection"], undefined);
  assert.equal(boq["conx-gaeb:hasDirectItem"], item.id);
  assert.equal(item["conx-gaeb:isDirectItemOf"], boq.id);

  const validation = await validateConstructXPlanningContext(
    context,
    await loadOfficialConstructXProfiles(),
  );
  assert.equal(validation.conforms, true, validation.issues.join("\n"));
});

test("the generated Planning Context passes the pinned official Construct-X SHACL profiles", async () => {
  const shapeSources = await loadOfficialConstructXProfiles();
  const context = buildConstructXPlanningContext({
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedTaskUids: ["selected"],
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });

  const valid = await validateConstructXPlanningContext(context, shapeSources);
  assert.equal(valid.conforms, true, valid.issues.join("\n"));

  const invalidContext = structuredClone(context);
  const schedule = invalidContext.content.entities.find((entity) => hasType(entity, "conx-cs:ConstructionSchedule"));
  assert.ok(schedule);
  delete schedule["conx-cs:hasActivity"];
  const invalid = await validateConstructXPlanningContext(invalidContext, shapeSources);
  assert.equal(invalid.conforms, false, "the official schedule shape requires at least one activity");
  assert.ok(invalid.totalIssues > 0);

  const cyclicContext = structuredClone(context);
  const cyclicActivity = cyclicContext.content.entities.find(
    (entity) => entity["conx-cs:identifier"] === "2.2",
  );
  assert.ok(cyclicActivity);
  cyclicActivity["conx-cs:isSubActivityOf"] = cyclicActivity.id;
  const cycle = await validateConstructXPlanningContext(cyclicContext, shapeSources);
  assert.equal(cycle.conforms, false, "official SPARQL cycle constraints must be applied");
  assert.match(cycle.issues.join("\n"), /Vorgangshierarchie darf keinen Zyklus enthalten/);

  const falselyExhaustiveContext = structuredClone(context);
  const falselyExhaustivePosition = falselyExhaustiveContext.content.entities.find(
    (entity) => hasType(entity, "conx-gaeb:BoQItem"),
  );
  assert.ok(falselyExhaustivePosition);
  falselyExhaustivePosition["conx-gaeb:splitsAreExhaustive"] = true;
  const splitSum = await validateConstructXPlanningContext(falselyExhaustiveContext, shapeSources);
  assert.equal(splitSum.conforms, false, "the official grouped quantity-sum rule must be applied");
  assert.match(splitSum.issues.join("\n"), /als vollständig gekennzeichneten Mengensplits/);
});

test("official profiles accept nested and mixed root-level LV hierarchies with partial task splits", async () => {
  const nestedAndDirectDocument: GaebDocument = {
    ...gaebDocument,
    entries: [
      {
        ...gaebDocument.entries[0],
        id: "root-heading",
        parentId: null,
        depth: 0,
        ordinalNumber: "03",
      },
      {
        ...gaebDocument.entries[0],
        id: "nested-heading",
        parentId: "root-heading",
        depth: 1,
        ordinalNumber: "03.02",
        label: "Doppelboden Unterbereich",
        shortText: "Doppelboden Unterbereich",
      },
      {
        ...gaebDocument.entries[1],
        id: "nested-position",
        parentId: "nested-heading",
        depth: 2,
        ordinalNumber: "03.02.010",
        quantitySplits: [{ id: "split-nested", label: "Obergeschoss", quantity: 300 }],
      },
      {
        ...gaebDocument.entries[1],
        id: "root-position",
        parentId: null,
        depth: 0,
        ordinalNumber: "04.010",
        label: "Nicht gegliederte Position",
        shortText: "Nicht gegliederte Position",
        quantity: 50,
        quantitySplits: [{ id: "split-root", label: "Pauschal", quantity: 50 }],
      },
    ],
  };
  const tasksWithTwoPartialSplits = tasks.map((entry) => entry.uid === "selected"
    ? {
      ...entry,
      gaebAllocations: [
        { splitId: "split-nested", quantity: 180 },
        { splitId: "split-root", quantity: 20 },
      ],
    }
    : entry);
  const context = buildConstructXPlanningContext({
    project,
    tasks: tasksWithTwoPartialSplits,
    wbsNodes,
    lbsNodes,
    gaebDocument: nestedAndDirectDocument,
    selectedTaskUids: ["selected"],
    baseUri: "https://data.example.org/project/campuslabor",
    generatedAt: "2027-03-01T09:00:00.000Z",
  });

  const validation = await validateConstructXPlanningContext(
    context,
    await loadOfficialConstructXProfiles(),
  );
  assert.equal(validation.conforms, true, validation.issues.join("\n"));

  const entities = context.content.entities;
  const boq = entities.find((entity) => hasType(entity, "conx-gaeb:BillOfQuantities"));
  const nestedSection = entities.find((entity) => entity["conx-gaeb:identifier"] === "nested-heading");
  const nestedItem = entities.find((entity) => entity["conx-gaeb:identifier"] === "03.02.010");
  const rootItem = entities.find((entity) => entity["conx-gaeb:identifier"] === "04.010");
  assert.ok(boq);
  assert.ok(nestedSection);
  assert.ok(nestedItem);
  assert.ok(rootItem);
  assert.equal(nestedItem["conx-gaeb:belongsToSection"], nestedSection.id);
  assert.notEqual(rootItem["conx-gaeb:belongsToSection"], undefined);
  assert.equal(rootItem["conx-gaeb:isDirectItemOf"], undefined);
  assert.equal(boq["conx-gaeb:hasDirectItem"], undefined);
});

test("URI prefix validation rejects non-web and fragmented addresses", () => {
  assert.equal(normalizeConstructXBaseUri("https://data.example.org/project/").endsWith("/"), false);
  assert.throws(() => normalizeConstructXBaseUri("javascript:alert(1)"), /https:\/\/ oder http:\/\//);
  assert.throws(() => normalizeConstructXBaseUri("https://data.example.org/project#fragment"), /Abfrage oder ein Fragment/);
});
