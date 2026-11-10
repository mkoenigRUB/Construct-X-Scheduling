import type {
  BreakdownNode,
  GaebDocument,
  Project,
  ScheduleTask,
} from "@workspace/api-client-react";

export type ConstructXEntity = {
  id: string;
  type: string | string[];
  [key: string]: unknown;
};

export type ConstructXPlanningContext = {
  id: string;
  identifier: string;
  semanticModel: {
    type: "PlanningContext";
    conformsTo: string[];
  };
  content: {
    entities: ConstructXEntity[];
  };
};

export type ConstructXTaskSelection = {
  primaryTaskUids: Set<string>;
  includedTaskUids: Set<string>;
  contextTaskUids: Set<string>;
  predecessorContextTaskUids: Set<string>;
  successorContextTaskUids: Set<string>;
};

export type ConstructXDependencyOptions = {
  includePredecessors?: boolean;
  includeSuccessors?: boolean;
};

export type ConstructXExportInput = {
  project: Project;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  gaebDocument: GaebDocument | null;
  selectedTaskUids: Iterable<string>;
  baseUri: string;
  dependencyOptions?: ConstructXDependencyOptions;
  generatedAt?: string;
  purpose?: "schedule" | "refinement-request";
  refinementRequestMessage?: string;
};

const CONFORMS_TO = [
  "https://www.construct-x.org/shapes/construction-schedule/core/0.5.0",
  "https://www.construct-x.org/shapes/breakdown-structure/core/0.7.0",
  "https://www.construct-x.org/shapes/schedule-breakdown-link/core/0.6.0",
  "https://www.construct-x.org/shapes/gaeb-boq/core/0.5.0",
  "https://www.construct-x.org/shapes/schedule-boq-link/core/0.2.1",
  "https://www.construct-x.org/shapes/construction-progress-report/core/0.1.0",
  "https://www.construct-x.org/shapes/schedule-progress-report-link/core/0.1.0",
];

const literal = (value: string | number | boolean, datatype?: string) => ({
  value: String(value),
  ...(datatype ? { datatype } : {}),
});

function oneOrMany<T>(values: T[]): T | T[] | undefined {
  if (values.length === 0) return undefined;
  return values.length === 1 ? values[0] : values;
}

function safeSegment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function normalizeConstructXBaseUri(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error("Bitte geben Sie eine gültige Basis-URI ein.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Die Basis-URI muss mit https:// oder http:// beginnen.");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("Die Basis-URI darf keine Abfrage oder ein Fragment enthalten.");
  }
  return parsed.toString().replace(/\/+$/, "");
}

export function defaultConstructXBaseUri(projectId: string): string {
  return `https://data.construct-x.example/project/${safeSegment(projectId)}`;
}

function getTaskParents(tasks: ScheduleTask[]): Map<string, string> {
  const parentByUid = new Map<string, string>();
  const summaryStack: Array<{ uid: string; level: number }> = [];
  for (const task of tasks) {
    const level = Math.max(1, task.outlineLevel);
    while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) {
      summaryStack.pop();
    }
    const parent = summaryStack[summaryStack.length - 1];
    if (parent) parentByUid.set(task.uid, parent.uid);
    if (task.isSummary) summaryStack.push({ uid: task.uid, level });
  }
  return parentByUid;
}

export function getConstructXTaskSelection(
  tasks: ScheduleTask[],
  selectedTaskUids: Iterable<string>,
  dependencyOptions: ConstructXDependencyOptions = {},
): ConstructXTaskSelection {
  const taskByUid = new Map(tasks.map((task) => [task.uid, task]));
  const selected = new Set([...selectedTaskUids].filter((uid) => taskByUid.has(uid)));
  const primary = new Set(selected);
  for (const uid of selected) {
    const task = taskByUid.get(uid)!;
    if (!task.isSummary) continue;
    const taskIndex = tasks.findIndex((candidate) => candidate.uid === uid);
    for (let index = taskIndex + 1; index < tasks.length; index += 1) {
      const child = tasks[index];
      if (Math.max(1, child.outlineLevel) <= Math.max(1, task.outlineLevel)) break;
      primary.add(child.uid);
    }
  }

  const predecessorContext = new Set<string>();
  const successorContext = new Set<string>();
  if (dependencyOptions.includePredecessors) {
    for (const uid of primary) {
      for (const predecessorUid of taskByUid.get(uid)?.predecessorUids ?? []) {
        if (taskByUid.has(predecessorUid) && !primary.has(predecessorUid)) {
          predecessorContext.add(predecessorUid);
        }
      }
    }
  }
  if (dependencyOptions.includeSuccessors) {
    for (const task of tasks) {
      if (
        !primary.has(task.uid) &&
        task.predecessorUids.some((predecessorUid) => primary.has(predecessorUid))
      ) {
        successorContext.add(task.uid);
      }
    }
  }

  const context = new Set([...predecessorContext, ...successorContext]);
  const included = new Set([...primary, ...context]);
  const orderedIncluded = new Set(tasks.filter((task) => included.has(task.uid)).map((task) => task.uid));
  const orderedPrimary = new Set(tasks
    .filter((task) => primary.has(task.uid))
    .map((task) => task.uid));
  return {
    primaryTaskUids: orderedPrimary,
    includedTaskUids: orderedIncluded,
    contextTaskUids: new Set([...orderedIncluded].filter((uid) => !orderedPrimary.has(uid))),
    predecessorContextTaskUids: new Set(
      tasks.filter((task) => predecessorContext.has(task.uid)).map((task) => task.uid),
    ),
    successorContextTaskUids: new Set(
      tasks.filter((task) => successorContext.has(task.uid)).map((task) => task.uid),
    ),
  };
}

function dateTimeValue(date: string | null): { value: string; datatype: string } | undefined {
  if (!date) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { value: `${date}T00:00:00`, datatype: "xsd:dateTime" };
  }
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return { value: parsed.toISOString(), datatype: "xsd:dateTime" };
}

function addBreakdownEntities(
  entities: ConstructXEntity[],
  kind: "wbs" | "lbs",
  nodes: BreakdownNode[],
  tasks: ScheduleTask[],
  baseUri: string,
): string | undefined {
  const prefix = kind === "wbs" ? "WBS" : "LBS";
  const field = kind === "wbs" ? "wbsNodeId" : "lbsNodeId";
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const includedIds = new Set<string>();
  for (const task of tasks) {
    let nodeId: string | null = task[field];
    const seen = new Set<string>();
    while (nodeId && !seen.has(nodeId)) {
      seen.add(nodeId);
      const node = byId.get(nodeId);
      if (!node) break;
      includedIds.add(node.id);
      nodeId = node.parentId;
    }
  }
  if (!includedIds.size) return undefined;

  const structureId = `${baseUri}/breakdown/${kind}/${safeSegment(prefix)}`;
  const nodeUri = (id: string) => `${baseUri}/breakdown/${kind}/node/${safeSegment(id)}`;
  const includedNodes = nodes.filter((node) => includedIds.has(node.id));
  const rootUris = includedNodes
    .filter((node) => !node.parentId || !includedIds.has(node.parentId))
    .map((node) => nodeUri(node.id));
  entities.push({
    id: structureId,
    type: [
      "conx-bs:BreakdownStructure",
      kind === "wbs" ? "conx-bs:WorkBreakdownStructure" : "conx-bs:LocationBreakdownStructure",
    ],
    "conx-bs:identifier": `${prefix}-01`,
    "conx-bs:name": kind === "wbs" ? "Projektstrukturplan" : "Ortsstrukturplan",
    "conx-bs:hasNode": includedNodes.map((node) => nodeUri(node.id)),
    ...(oneOrMany(rootUris) ? { "conx-bs:hasRootNode": oneOrMany(rootUris) } : {}),
  });

  for (const node of includedNodes) {
    const parent = node.parentId && includedIds.has(node.parentId) ? node.parentId : null;
    entities.push({
      id: nodeUri(node.id),
      type: [
        "conx-bs:BreakdownNode",
        kind === "wbs" ? "conx-bs:WBSNode" : "conx-bs:LBSNode",
      ],
      "conx-bs:identifier": node.id,
      "conx-bs:name": node.name,
      ...(parent ? { "conx-bs:isSubNodeOf": nodeUri(parent) } : {}),
    });
  }
  return structureId;
}

type ExportedQuantityAllocation = {
  task: ScheduleTask;
  position: GaebDocument["entries"][number];
  split: GaebDocument["entries"][number]["quantitySplits"][number];
  quantity: number;
};

function addGaebEntities(
  entities: ConstructXEntity[],
  document: GaebDocument | null,
  tasks: ScheduleTask[],
  baseUri: string,
  activityUri: (uid: string) => string,
): string | undefined {
  const allocations = tasks.flatMap((task) =>
    (task.gaebAllocations ?? []).map((allocation) => {
      const position = document?.entries.find((entry) => entry.kind === "position"
        && entry.quantitySplits.some((split) => split.id === allocation.splitId));
      const split = position?.quantitySplits.find((candidate) => candidate.id === allocation.splitId);
      if (!document || !position || !split) {
        throw new Error(`Der LV-Mengensplit „${allocation.splitId}“ für „${task.name}“ ist nicht mehr vorhanden.`);
      }
      if (position.quantity === null || !position.unit) {
        throw new Error(`Die LV-Position „${position.ordinalNumber || position.label}“ benötigt Menge und Einheit für den Construct-X-Export.`);
      }
      return { task, position, split, quantity: allocation.quantity };
    }),
  );
  if (!document || allocations.length === 0) return undefined;

  const itemUri = (entryId: string) => `${baseUri}/boq/item/${safeSegment(entryId)}`;
  const sectionUri = (entryId: string) => `${baseUri}/boq/section/${safeSegment(entryId)}`;
  const boqUri = `${baseUri}/boq/BOQ`;
  const splitUri = (taskUid: string, splitId: string) =>
    `${baseUri}/boq/split/${safeSegment(`${taskUid}-${splitId}`)}`;
  const selectedPositions = new Map(allocations.map(({ position }) => [position.id, position]));
  const selectedHeadings = new Map<string, GaebDocument["entries"][number]>();

  for (const position of selectedPositions.values()) {
    let parentId = position.parentId;
    const seen = new Set<string>();
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = document.entries.find((entry) => entry.id === parentId);
      if (!parent) break;
      if (parent.kind === "heading") selectedHeadings.set(parent.id, parent);
      parentId = parent.parentId;
    }
  }

  const parentHeadingForPosition = (position: GaebDocument["entries"][number]) => {
    let parentId = position.parentId;
    const seen = new Set<string>();
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      const parent = document.entries.find((entry) => entry.id === parentId);
      if (!parent) return null;
      if (parent.kind === "heading") return parent.id;
      parentId = parent.parentId;
    }
    return null;
  };
  const rootPositions = [...selectedPositions.values()].filter((position) =>
    !parentHeadingForPosition(position),
  );
  const roots = [...selectedHeadings.values()].filter((heading) =>
    !heading.parentId || !selectedHeadings.has(heading.parentId),
  );
  const mixedRootContent = rootPositions.length > 0 && roots.length > 0;
  const syntheticSectionUri = sectionUri("selected-items");
  const unheadedSectionUri = sectionUri("selected-unheaded-items");
  const topLevelSections = mixedRootContent
    ? [syntheticSectionUri]
    : roots.map((heading) => sectionUri(heading.id));

  const billOfQuantities: ConstructXEntity = {
    id: boqUri,
    type: ["conx-gaeb:IdentifiedEntity", "conx-gaeb:BillOfQuantities"],
    "conx-gaeb:identifier": "BOQ-SELECTED",
    "conx-gaeb:name": document.projectName || "Ausgewählte LV-Positionen",
  };
  if (topLevelSections.length) {
    billOfQuantities["conx-gaeb:hasRootSection"] = oneOrMany(topLevelSections);
  } else {
    billOfQuantities["conx-gaeb:hasDirectItem"] = oneOrMany(rootPositions.map((position) => itemUri(position.id)));
  }
  entities.push(billOfQuantities);

  if (mixedRootContent) {
    const syntheticChildren = roots.map((heading) => sectionUri(heading.id));
    if (rootPositions.length) syntheticChildren.push(unheadedSectionUri);
    entities.push({
      id: syntheticSectionUri,
      type: ["conx-gaeb:IdentifiedEntity", "conx-gaeb:BoQSection"],
      "conx-gaeb:identifier": "SECTION-SELECTED",
      "conx-gaeb:ordinalNumber": "0",
      "conx-gaeb:levelNumber": 1,
      "conx-gaeb:name": "Ausgewählte Positionen",
      "conx-gaeb:isRootSectionOf": boqUri,
      "conx-gaeb:hasSubSection": oneOrMany(syntheticChildren),
    });
    entities.push({
      id: unheadedSectionUri,
      type: ["conx-gaeb:IdentifiedEntity", "conx-gaeb:BoQSection"],
      "conx-gaeb:identifier": "SECTION-UNHEADED",
      "conx-gaeb:ordinalNumber": "0.1",
      "conx-gaeb:levelNumber": 2,
      "conx-gaeb:name": "Nicht gegliederte Positionen",
      "conx-gaeb:isSubSectionOf": syntheticSectionUri,
      "conx-gaeb:hasDirectItem": oneOrMany(rootPositions.map((position) => itemUri(position.id))),
    });
  }

  const childrenByParent = new Map<string, string[]>();
  for (const heading of selectedHeadings.values()) {
    if (heading.parentId && selectedHeadings.has(heading.parentId)) {
      const children = childrenByParent.get(heading.parentId) ?? [];
      children.push(heading.id);
      childrenByParent.set(heading.parentId, children);
    }
  }
  for (const heading of selectedHeadings.values()) {
    const parentHeadingId = heading.parentId && selectedHeadings.has(heading.parentId)
      ? heading.parentId
      : null;
    const parentSectionUri = parentHeadingId
      ? sectionUri(parentHeadingId)
      : mixedRootContent ? syntheticSectionUri : null;
    const childSections = (childrenByParent.get(heading.id) ?? []).map(sectionUri);
    const childPositions = [...selectedPositions.values()].filter((position) =>
      parentHeadingForPosition(position) === heading.id,
    );
    const hasChildSections = childSections.length > 0;
    const itemSubsectionUri = sectionUri(`${heading.id}-selected-positions`);
    if (hasChildSections && childPositions.length) childSections.push(itemSubsectionUri);
    const childItems = hasChildSections ? [] : childPositions;
    const headingLevel = Math.min(5, Math.max(1, heading.depth + 1 + (mixedRootContent ? 1 : 0)));
    entities.push({
      id: sectionUri(heading.id),
      type: ["conx-gaeb:IdentifiedEntity", "conx-gaeb:BoQSection"],
      "conx-gaeb:identifier": heading.id,
      "conx-gaeb:ordinalNumber": heading.ordinalNumber || heading.id,
      "conx-gaeb:levelNumber": headingLevel,
      "conx-gaeb:name": heading.label,
      ...(parentSectionUri
        ? { "conx-gaeb:isSubSectionOf": parentSectionUri }
        : { "conx-gaeb:isRootSectionOf": boqUri }),
      ...(childSections.length ? { "conx-gaeb:hasSubSection": oneOrMany(childSections) } : {}),
      ...(childItems.length ? { "conx-gaeb:hasDirectItem": oneOrMany(childItems.map((entry) => itemUri(entry.id))) } : {}),
    });
    if (hasChildSections && childPositions.length) {
      entities.push({
        id: itemSubsectionUri,
        type: ["conx-gaeb:IdentifiedEntity", "conx-gaeb:BoQSection"],
        "conx-gaeb:identifier": `${heading.id}-selected-positions`,
        "conx-gaeb:ordinalNumber": `${heading.ordinalNumber || heading.id}-P`,
        "conx-gaeb:levelNumber": Math.min(5, headingLevel + 1),
        "conx-gaeb:name": "Ausgewählte Positionen",
        "conx-gaeb:isSubSectionOf": sectionUri(heading.id),
        "conx-gaeb:hasDirectItem": oneOrMany(childPositions.map((entry) => itemUri(entry.id))),
      });
    }
  }

  const positionSectionById = new Map<string, string | null>();
  for (const position of selectedPositions.values()) {
    const parentHeadingId = parentHeadingForPosition(position);
    if (!parentHeadingId) {
      positionSectionById.set(position.id, mixedRootContent ? unheadedSectionUri : null);
      continue;
    }
    const hasChildren = (childrenByParent.get(parentHeadingId) ?? []).length > 0;
    positionSectionById.set(
      position.id,
      sectionUri(hasChildren ? `${parentHeadingId}-selected-positions` : parentHeadingId),
    );
  }

  const allocationsByPosition = new Map<string, ExportedQuantityAllocation[]>();
  for (const allocation of allocations) {
    const list = allocationsByPosition.get(allocation.position.id) ?? [];
    list.push(allocation);
    allocationsByPosition.set(allocation.position.id, list);
  }

  for (const position of selectedPositions.values()) {
    const parentSection = positionSectionById.get(position.id) ?? null;
    const positionAllocations = allocationsByPosition.get(position.id) ?? [];
    const exportedSplitQuantity = positionAllocations.reduce((sum, allocation) => sum + allocation.quantity, 0);
    const quantity = position.quantity!;
    const splitUris = positionAllocations.map((allocation) =>
      splitUri(allocation.task.uid, allocation.split.id));
    entities.push({
      id: itemUri(position.id),
      type: ["conx-gaeb:IdentifiedEntity", "conx-gaeb:QuantifiedEntity", "conx-gaeb:BoQItem"],
      "conx-gaeb:identifier": position.ordinalNumber || position.id,
      "conx-gaeb:ordinalNumber": position.ordinalNumber || position.id,
      "conx-gaeb:name": position.label,
      "conx-gaeb:shortText": position.shortText || position.label,
      ...(position.longText ? { "conx-gaeb:longText": literal(position.longText) } : {}),
      "conx-gaeb:quantity": literal(quantity, "xsd:decimal"),
      "conx-gaeb:unitCode": position.unit === "m²" ? "m2" : position.unit === "m³" ? "m3" : position.unit,
      "conx-gaeb:splitsAreExhaustive": Math.abs(exportedSplitQuantity - quantity) < 1e-8,
      ...(splitUris.length ? { "conx-gaeb:hasQuantitySplit": oneOrMany(splitUris) } : {}),
      ...(parentSection
        ? { "conx-gaeb:belongsToSection": parentSection }
        : { "conx-gaeb:isDirectItemOf": boqUri }),
    });
    for (const allocation of positionAllocations) {
      const externalSplitId = `${allocation.split.id}-${allocation.task.uid}`;
      entities.push({
        id: splitUri(allocation.task.uid, allocation.split.id),
        type: ["conx-gaeb:IdentifiedEntity", "conx-gaeb:QuantifiedEntity", "conx-gaeb:QuantitySplit"],
        "conx-gaeb:identifier": externalSplitId,
        "conx-gaeb:name": allocation.split.label,
        "conx-gaeb:isQuantitySplitOf": itemUri(position.id),
        "conx-gaeb:quantity": literal(allocation.quantity, "xsd:decimal"),
        "conx-gaeb:unitCode": position.unit === "m²" ? "m2" : position.unit === "m³" ? "m3" : position.unit,
        "conx-sbq:isAssignedToActivity": activityUri(allocation.task.uid),
        "dcterms:source": allocation.split.id,
      });
    }
  }
  return boqUri;
}

export function buildConstructXPlanningContext(
  input: ConstructXExportInput,
): ConstructXPlanningContext {
  const baseUri = normalizeConstructXBaseUri(input.baseUri);
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  if (Number.isNaN(new Date(generatedAt).getTime())) {
    throw new Error("Der Exportzeitpunkt ist ungültig.");
  }
  const generatedAtIso = new Date(generatedAt).toISOString();
  const requestedTaskUids = [...input.selectedTaskUids];
  const isRefinementRequest = input.purpose === "refinement-request";
  if (isRefinementRequest && requestedTaskUids.length === 0) {
    throw new Error("Wählen Sie mindestens einen Vorgang für die Verfeinerungsanfrage aus.");
  }
  const selection = getConstructXTaskSelection(
    input.tasks,
    requestedTaskUids.length > 0 ? requestedTaskUids : input.tasks.map((task) => task.uid),
    input.dependencyOptions,
  );
  if (selection.primaryTaskUids.size === 0) {
    throw new Error("Wählen Sie mindestens einen Vorgang für den Export aus.");
  }

  const includedTasks = input.tasks.filter((task) => selection.includedTaskUids.has(task.uid));
  const taskByUid = new Map(input.tasks.map((task) => [task.uid, task]));
  const parentByUid = getTaskParents(input.tasks);
  const activityUri = (uid: string) =>
    taskByUid.get(uid)?.iri || `${baseUri}/activity/${safeSegment(uid)}`;
  const scheduleUri = `${baseUri}/schedule/${safeSegment(input.project.id)}`;
  const datasetIdentifier = `${isRefinementRequest ? "PFR" : "PCS"}-${safeSegment(input.project.id)}-${generatedAtIso.replace(/[-:.TZ]/g, "")}`;
  const datasetUri = `${baseUri}/exchange/package/${datasetIdentifier}`;
  const entities: ConstructXEntity[] = [];
  const activities = includedTasks.map((task) => activityUri(task.uid));
  const milestoneIds = includedTasks
    .filter((task) => task.isMilestone)
    .map((task) => activityUri(task.uid));
  const childrenByParent = new Map<string, string[]>();
  for (const task of includedTasks) {
    const parentUid = parentByUid.get(task.uid);
    if (!parentUid || !selection.includedTaskUids.has(parentUid)) continue;
    const children = childrenByParent.get(parentUid) ?? [];
    children.push(activityUri(task.uid));
    childrenByParent.set(parentUid, children);
  }

  entities.push({
    id: datasetUri,
    type: "dcat:Dataset",
    "dcterms:identifier": datasetIdentifier,
    "dcterms:title": {
      value: isRefinementRequest
        ? `Anfrage zur Feinterminierung – ${input.project.name}`
        : `Planning Context – ${input.project.name}`,
      language: "de",
    },
    "dcterms:description": {
      value: isRefinementRequest
        ? input.refinementRequestMessage?.trim() || "Bitte erstellen Sie eine Feinterminierung der ausgewählten Vorgänge als ausführbare Untervorgänge. Verweisen Sie jeden neuen Vorgang mit conx-cs:isSubActivityOf auf die IRI des jeweiligen Ausgangsvorgangs."
        : "Construct-X-Planungskontext mit ausgewählten Vorgängen und den zugehörigen Termin-, Fortschritts-, Struktur- und LV-Verknüpfungen. Termine sind im Quellsystem taggenau gespeichert; fehlende Uhrzeiten werden nicht ergänzt.",
      language: "de",
    },
    "dcterms:conformsTo": CONFORMS_TO,
    "prov:generatedAtTime": literal(generatedAtIso, "xsd:dateTime"),
    "prov:wasDerivedFrom": scheduleUri,
  });
  const scheduleEntity: ConstructXEntity = {
    id: scheduleUri,
    type: "conx-cs:ConstructionSchedule",
    "conx-cs:identifier": input.project.projectCode || input.project.id,
    "conx-cs:name": input.project.name,
    "conx-cs:hasActivity": activities,
    ...(milestoneIds.length ? { "conx-cs:hasMilestone": milestoneIds } : {}),
  };
  entities.push(scheduleEntity);

  for (const task of includedTasks) {
    const parentUid = parentByUid.get(task.uid);
    const start = dateTimeValue(task.startDate);
    const finish = dateTimeValue(task.finishDate);
    const earliestStart = dateTimeValue(task.earliestStart ?? null);
    const earliestFinish = dateTimeValue(task.earliestFinish ?? null);
    const latestStart = dateTimeValue(task.latestStart ?? null);
    const latestFinish = dateTimeValue(task.latestFinish ?? null);
    const activityStatus = task.activityStatus ?? (
      task.percentComplete >= 100
        ? "Completed"
        : task.percentComplete > 0
          ? "InProgress"
          : "Planned"
    );
    const isMilestone = task.isMilestone;
    entities.push({
      id: activityUri(task.uid),
      type: isMilestone
        ? ["conx-cs:Activity", "conx-cs:Milestone"]
        : "conx-cs:Activity",
      "conx-cs:identifier": task.id,
      ...(task.outlineNumber ? { "conx-cs:hierarchyCode": task.outlineNumber } : {}),
      "conx-cs:name": task.name,
      ...(task.description ? { "conx-cs:description": task.description } : {}),
      "conx-cs:hasStatus": `https://www.construct-x.org/vocab/construction-schedule/activity-status#${activityStatus}`,
      ...(start ? { "conx-cs:plannedStart": start } : {}),
      ...(finish ? { "conx-cs:plannedFinish": finish } : {}),
      ...(earliestStart ? { "conx-cs:earliestStart": earliestStart } : {}),
      ...(earliestFinish ? { "conx-cs:earliestFinish": earliestFinish } : {}),
      ...(latestStart ? { "conx-cs:latestStart": latestStart } : {}),
      ...(latestFinish ? { "conx-cs:latestFinish": latestFinish } : {}),
      ...(parentUid && selection.includedTaskUids.has(parentUid)
        ? { "conx-cs:isSubActivityOf": activityUri(parentUid) }
        : {}),
      ...(childrenByParent.has(task.uid)
        ? { "conx-cs:hasSubActivity": oneOrMany(childrenByParent.get(task.uid)!) }
        : {}),
      ...(task.wbsNodeId && input.wbsNodes.some((node) => node.id === task.wbsNodeId)
        ? { "conx-sbl:isClassifiedByWBSNode": `${baseUri}/breakdown/wbs/node/${safeSegment(task.wbsNodeId)}` }
        : {}),
      ...(task.lbsNodeId && input.lbsNodes.some((node) => node.id === task.lbsNodeId)
        ? { "conx-sbl:isPerformedIn": `${baseUri}/breakdown/lbs/node/${safeSegment(task.lbsNodeId)}` }
        : {}),
    });
  }

  for (const task of includedTasks) {
    for (const predecessorUid of task.predecessorUids) {
      if (
        !selection.includedTaskUids.has(predecessorUid) ||
        !taskByUid.has(predecessorUid) ||
        (!selection.primaryTaskUids.has(task.uid) && !selection.primaryTaskUids.has(predecessorUid))
      ) continue;
      const predecessor = taskByUid.get(predecessorUid)!;
      const relationshipDetails = task.predecessorRelationships?.find(
        (relationship) => relationship.predecessorUid === predecessorUid,
      );
      const relationIdentifier = `PR-${safeSegment(predecessor.uid)}-${safeSegment(task.uid)}`;
      entities.push({
        id: `${baseUri}/precedence/${safeSegment(predecessor.uid)}-${safeSegment(task.uid)}`,
        type: "conx-cs:PrecedenceRelationship",
        "conx-cs:identifier": relationIdentifier,
        "conx-cs:name": `${predecessor.id} vor ${task.id}`,
        "conx-cs:hasPredecessor": activityUri(predecessor.uid),
        "conx-cs:hasSuccessor": activityUri(task.uid),
        ...(relationshipDetails?.relationshipType
          ? {
              "conx-cs:relationshipType": `https://www.construct-x.org/vocab/construction-schedule/precedence-relationship-type#${relationshipDetails.relationshipType}`,
            }
          : {}),
        ...(relationshipDetails?.lag
          ? { "conx-cs:lag": literal(relationshipDetails.lag, "xsd:duration") }
          : {}),
      });
    }
  }

  for (const task of includedTasks) {
    const progressId = `${baseUri}/progress-report/${safeSegment(task.uid)}/${generatedAtIso.replace(/[-:.TZ]/g, "")}`;
    const status = task.percentComplete >= 100
      ? "Completed"
      : task.percentComplete > 0 ? "InProgress" : "Planned";
    entities.push({
      id: progressId,
      type: "conx-cpr:ConstructionProgressReport",
      "conx-cpr:identifier": `CPR-${safeSegment(task.id)}-${generatedAtIso.replace(/[-:.TZ]/g, "")}`,
      "conx-cpr:recordedAt": literal(generatedAtIso, "xsd:dateTime"),
      "conx-cpr:activityStatus": `https://www.construct-x.org/vocab/construction-schedule/activity-status#${status}`,
      "conx-cpr:completionPercentage": literal(task.percentComplete, "xsd:decimal"),
      "conx-sprl:reportsOnActivity": activityUri(task.uid),
    });
  }

  const wbsStructureUri = addBreakdownEntities(entities, "wbs", input.wbsNodes, includedTasks, baseUri);
  const lbsStructureUri = addBreakdownEntities(entities, "lbs", input.lbsNodes, includedTasks, baseUri);
  const boqUri = addGaebEntities(
    entities,
    input.gaebDocument,
    input.tasks.filter((task) => selection.primaryTaskUids.has(task.uid)),
    baseUri,
    activityUri,
  );
  if (wbsStructureUri) scheduleEntity["conx-sbl:usesWorkBreakdownStructure"] = wbsStructureUri;
  if (lbsStructureUri) scheduleEntity["conx-sbl:usesLocationBreakdownStructure"] = lbsStructureUri;
  if (boqUri) scheduleEntity["conx-sbq:usesBillOfQuantities"] = boqUri;

  return {
    id: datasetUri,
    identifier: datasetIdentifier,
    semanticModel: {
      type: "PlanningContext",
      conformsTo: CONFORMS_TO,
    },
    content: { entities },
  };
}

export function constructXExportFileName(projectName: string): string {
  const safeName = safeProjectFileSegment(projectName);
  return `construct-x-${safeName || "planungskontext"}.json`;
}

export function constructXRefinementRequestFileName(projectName: string): string {
  const safeName = safeProjectFileSegment(projectName);
  return `construct-x-${safeName || "projekt"}-feinterminierungsanfrage.json`;
}

function safeProjectFileSegment(projectName: string): string {
  return projectName
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}
