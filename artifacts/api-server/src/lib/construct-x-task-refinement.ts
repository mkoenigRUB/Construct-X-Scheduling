import { createHash, randomUUID } from "node:crypto";
import type {
  ActivityStatus,
  PrecedenceRelationshipType,
  StoredPrecedenceRelationship,
  StoredScheduleTask,
  StoredTaskRefinement,
} from "@workspace/db";
import { constructXTaskIri, legacyConstructXTaskIri } from "./construct-x-task-iri.ts";

export type TaskRefinementSourceKind = "file" | "doppelboden-example";
export type RefinementIssue = { severity: "warning" | "error"; code: string; message: string };
export type RefinementParentMapping = {
  sourceActivityIri: string;
  sourceIdentifier: string | null;
  sourceName: string;
  targetTask: Pick<StoredScheduleTask, "uid" | "id" | "outlineNumber" | "name"> | null;
};
export type RefinementActivityPreview = {
  sourceActivityIri: string;
  identifier: string;
  name: string;
  description: string | null;
  startDate: string | null;
  finishDate: string | null;
  activityStatus: ActivityStatus;
  isMilestone: boolean;
  parentSourceActivityIri: string;
  predecessorNames: string[];
};

type Entity = Record<string, unknown>;
type SourceActivity = RefinementActivityPreview & {
  parentIri: string;
  rootParentIri: string;
  earliestStart: string | null;
  earliestFinish: string | null;
  latestStart: string | null;
  latestFinish: string | null;
  hierarchyCode: string | null;
};
type SourceRelationship = {
  predecessorIri: string;
  successorIri: string;
  type: PrecedenceRelationshipType | null;
  lag: string | null;
};
export type ParsedTaskRefinement = {
  activities: SourceActivity[];
  relationships: SourceRelationship[];
  parentMappings: RefinementParentMapping[];
  issues: RefinementIssue[];
};

const statusByName: Record<string, ActivityStatus> = {
  planned: "Planned",
  inprogress: "InProgress",
  completed: "Completed",
  cancelled: "Cancelled",
};
const relationshipTypes = new Set<PrecedenceRelationshipType>([
  "FinishToStart", "StartToStart", "FinishToFinish", "StartToFinish",
]);

function object(value: unknown): Entity | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Entity
    : null;
}

function entityValue(entity: Entity, localName: string): unknown {
  const key = Object.keys(entity).find((candidate) =>
    candidate === localName || candidate.endsWith(`:${localName}`) || candidate.endsWith(`#${localName}`),
  );
  return key ? entity[key] : undefined;
}

function values(value: unknown): unknown[] {
  const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  return list.map((entry) => {
    const wrapped = object(entry);
    return wrapped && "value" in wrapped ? wrapped.value : entry;
  });
}

function text(entity: Entity, localName: string): string | null {
  const value = values(entityValue(entity, localName))[0];
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

function resource(entity: Entity, localName: string): string | null {
  const value = values(entityValue(entity, localName))[0];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function entityTypes(entity: Entity): string[] {
  const type = entity.type;
  return (Array.isArray(type) ? type : [type]).filter((value): value is string => typeof value === "string");
}

function hasType(entity: Entity, localName: string): boolean {
  return entityTypes(entity).some((type) => type === localName || type.endsWith(`:${localName}`) || type.endsWith(`#${localName}`));
}

function lastSegment(iri: string): string {
  const segment = iri.split(/[\/#]/).filter(Boolean).at(-1) ?? iri;
  try { return decodeURIComponent(segment); } catch { return segment; }
}

function dateValue(entity: Entity, key: string): string | null {
  const value = text(entity, key);
  if (!value || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) return null;
  return value.slice(0, 10);
}

function dateTimeValue(entity: Entity, key: string): string | null {
  const value = text(entity, key);
  return value && !Number.isNaN(Date.parse(value)) ? value : null;
}

function normalizeStatus(value: string | null): ActivityStatus {
  if (!value) return "Planned";
  const normalized = value.split(/[:/#]/).at(-1)?.toLowerCase() ?? "";
  return statusByName[normalized] ?? "Planned";
}

function normalizeRelationshipType(value: string | null): PrecedenceRelationshipType | null {
  if (!value) return null;
  const normalized = value.split(/[:/#]/).at(-1) ?? "";
  return relationshipTypes.has(normalized as PrecedenceRelationshipType)
    ? normalized as PrecedenceRelationshipType
    : null;
}

function matchingTasks(
  sourceIri: string,
  projectId: string,
  tasks: StoredScheduleTask[],
): StoredScheduleTask[] {
  const assignableTasks = tasks.filter((task) => !task.refinement && !task.isMilestone);
  return assignableTasks.filter((task) => [
    task.iri,
    constructXTaskIri(projectId, task.uid),
    legacyConstructXTaskIri(projectId, task.uid),
  ].includes(sourceIri));
}

export function parseTaskRefinement(
  jsonContent: string,
  sourceFileName: string,
  sourceKind: TaskRefinementSourceKind,
  existingTasks: StoredScheduleTask[],
  projectId: string,
): { parsed: ParsedTaskRefinement; response: {
  sourceFileName: string;
  sourceKind: TaskRefinementSourceKind;
  activities: RefinementActivityPreview[];
  parentMappings: RefinementParentMapping[];
  issues: RefinementIssue[];
} } {
  const issues: RefinementIssue[] = [];
  let root: Entity;
  try {
    root = object(JSON.parse(jsonContent)) ?? {};
  } catch {
    throw new Error("Die Datei enthält kein gültiges JSON.");
  }
  const content = object(root.content);
  const rawEntities = content?.entities ?? root.nodes;
  if (!Array.isArray(rawEntities)) throw new Error("Es wurde kein Construct-X-Knotenverzeichnis (content.entities) gefunden.");
  if (root.semanticModel && object(root.semanticModel)?.type !== "PlanningContext") {
    issues.push({ severity: "warning", code: "unexpected_semantic_model", message: "Das Paket ist nicht als PlanningContext gekennzeichnet." });
  }
  const entities = rawEntities.map(object).filter((entry): entry is Entity => entry !== null);
  const entityByIri = new Map<string, Entity>();
  for (const entity of entities) {
    if (typeof entity.id === "string") entityByIri.set(entity.id, entity);
  }
  const activityEntities = entities.filter((entity) => hasType(entity, "Activity") || hasType(entity, "Milestone"));
  const activityByIri = new Map(
    activityEntities.filter((entity) => typeof entity.id === "string").map((entity) => [entity.id as string, entity]),
  );
  const importableEntities = activityEntities.filter((entity) =>
    typeof entity.id === "string" && resource(entity, "isSubActivityOf") !== null,
  );
  if (!importableEntities.length) {
    issues.push({ severity: "error", code: "no_subactivities", message: "Die Datei enthält keine untergeordneten Vorgänge mit conx-cs:isSubActivityOf." });
  }

  const duplicateIris = new Set<string>();
  const seenIris = new Set<string>();
  for (const entity of importableEntities) {
    const iri = entity.id as string;
    if (seenIris.has(iri)) duplicateIris.add(iri);
    seenIris.add(iri);
  }
  if (duplicateIris.size) {
    issues.push({ severity: "error", code: "duplicate_source_ids", message: "Die Datei enthält doppelte Vorgangs-IDs." });
  }

  const importableIris = new Set(importableEntities.map((entity) => entity.id as string));
  const rootParentFor = (parentIri: string): string => {
    let current = parentIri;
    const visited = new Set<string>();
    while (!visited.has(current)) {
      visited.add(current);
      const parentEntity = activityByIri.get(current);
      if (!parentEntity || !importableIris.has(current)) return current;
      const nextParent = resource(parentEntity, "isSubActivityOf");
      if (!nextParent) return current;
      current = nextParent;
    }
    return parentIri;
  };
  const mappingByIri = new Map<string, RefinementParentMapping>();
  const activities: SourceActivity[] = [];
  for (const entity of importableEntities) {
    const iri = entity.id as string;
    const parentIri = resource(entity, "isSubActivityOf")!;
    const rootParentIri = rootParentFor(parentIri);
    const identifier = text(entity, "identifier") || lastSegment(iri);
    const name = text(entity, "name");
    if (!name?.trim()) {
      issues.push({ severity: "error", code: "missing_activity_name", message: `Für Vorgang ${identifier} fehlt conx-cs:name.` });
    }
    if (existingTasks.some((task) => task.refinement?.sourceActivityIri === iri)) {
      issues.push({ severity: "error", code: "duplicate_activity", message: `Der Vorgang „${name || identifier}“ wurde bereits importiert. Erneuter Import wird abgelehnt.` });
    }
    const parentEntity = activityByIri.get(rootParentIri) ?? entityByIri.get(rootParentIri);
    const parentIdentifier = parentEntity ? text(parentEntity, "identifier") : lastSegment(rootParentIri);
    const parentName = parentEntity ? text(parentEntity, "name") : parentIdentifier || rootParentIri;
    if (!mappingByIri.has(rootParentIri)) {
      const candidates = matchingTasks(rootParentIri, projectId, existingTasks);
      if (candidates.length === 0) {
        issues.push({
          severity: "error",
          code: "unmatched_parent",
          message: `Für die IRI des übergeordneten Vorgangs „${parentName || parentIdentifier || rootParentIri}“ gibt es keinen passenden Vorgang im Terminplan.`,
        });
      } else if (candidates.length > 1) {
        issues.push({
          severity: "error",
          code: "ambiguous_parent",
          message: `Die übergeordnete IRI für „${parentName || parentIdentifier || rootParentIri}“ ist mehreren Vorgängen zugeordnet. Der Terminplan kann die Referenz nicht eindeutig auflösen.`,
        });
      }
      mappingByIri.set(rootParentIri, {
        sourceActivityIri: rootParentIri,
        sourceIdentifier: parentIdentifier,
        sourceName: parentName || rootParentIri,
        targetTask: candidates.length === 1
          ? {
              uid: candidates[0].uid,
              id: candidates[0].id,
              outlineNumber: candidates[0].outlineNumber,
              name: candidates[0].name,
            }
          : null,
      });
    }
    const startDate = dateValue(entity, "plannedStart");
    const finishDate = dateValue(entity, "plannedFinish");
    if (!startDate || !finishDate) {
      issues.push({ severity: "error", code: "missing_planned_dates", message: `Für „${name || identifier}“ müssen geplanter Beginn und Abschluss angegeben sein.` });
    } else if (startDate > finishDate) {
      issues.push({ severity: "error", code: "invalid_planned_dates", message: `Der Abschluss von „${name || identifier}“ liegt vor dem Beginn.` });
    }
    activities.push({
      sourceActivityIri: iri,
      identifier,
      name: name || identifier,
      description: text(entity, "description"),
      startDate,
      finishDate,
      activityStatus: normalizeStatus(resource(entity, "hasStatus")),
      isMilestone: hasType(entity, "Milestone"),
      parentSourceActivityIri: rootParentIri,
      predecessorNames: [],
      parentIri,
      rootParentIri,
      earliestStart: dateTimeValue(entity, "earliestStart"),
      earliestFinish: dateTimeValue(entity, "earliestFinish"),
      latestStart: dateTimeValue(entity, "latestStart"),
      latestFinish: dateTimeValue(entity, "latestFinish"),
      hierarchyCode: text(entity, "hierarchyCode"),
    });
  }

  const relationships: SourceRelationship[] = [];
  for (const entity of entities.filter((candidate) => hasType(candidate, "PrecedenceRelationship"))) {
    const predecessorIri = resource(entity, "hasPredecessor");
    const successorIri = resource(entity, "hasSuccessor");
    if (!predecessorIri || !successorIri || !importableIris.has(successorIri)) continue;
    const relation = {
      predecessorIri,
      successorIri,
      type: normalizeRelationshipType(resource(entity, "relationshipType")),
      lag: text(entity, "lag"),
    };
    relationships.push(relation);
    const successor = activities.find((activity) => activity.sourceActivityIri === successorIri);
    const predecessor = activityByIri.get(predecessorIri);
    if (successor) {
      successor.predecessorNames.push(predecessor ? text(predecessor, "name") || lastSegment(predecessorIri) : lastSegment(predecessorIri));
    }
  }

  const parentMappings = [...mappingByIri.values()];
  if (activities.length && parentMappings.length === 0) {
    issues.push({ severity: "error", code: "missing_parent_mapping", message: "Für die Detailvorgänge wurde kein übergeordneter Vorgang erkannt." });
  }

  const parsed = { activities, relationships, parentMappings, issues };
  return {
    parsed,
    response: {
      sourceFileName,
      sourceKind,
      activities: activities.map(({ parentIri: _p, rootParentIri: _r, earliestStart: _es, earliestFinish: _ef, latestStart: _ls, latestFinish: _lf, hierarchyCode: _hc, ...activity }) => activity),
      parentMappings,
      issues,
    },
  };
}

function makeUid(projectId: string, activityIri: string): string {
  return `cxr_${createHash("sha256").update(`${projectId}\0${activityIri}`).digest("hex").slice(0, 24)}`;
}

function dayDuration(start: string | null, finish: string | null): number | null {
  if (!start || !finish) return null;
  const startTime = Date.parse(`${start}T00:00:00Z`);
  const finishTime = Date.parse(`${finish}T00:00:00Z`);
  return Math.max(0, Math.round((finishTime - startTime) / 86_400_000));
}

export function createTaskRefinementImport(input: {
  projectId: string;
  existingTasks: StoredScheduleTask[];
  wbsNodes: Array<{ id: string; name: string }>;
  lbsNodes: Array<{ id: string; name: string }>;
  jsonContent: string;
  sourceFileName: string;
  sourceKind: TaskRefinementSourceKind;
}): { tasks: StoredScheduleTask[]; batchId: string } {
  const { parsed } = parseTaskRefinement(
    input.jsonContent,
    input.sourceFileName,
    input.sourceKind,
    input.existingTasks,
    input.projectId,
  );
  const errors = parsed.issues.filter((issue) => issue.severity === "error");
  if (errors.length) throw new Error(errors.map((issue) => issue.message).join(" "));
  const parentUidBySourceIri = new Map<string, string>();
  for (const mapping of parsed.parentMappings) {
    const parent = mapping.targetTask && input.existingTasks.find((task) => task.uid === mapping.targetTask!.uid);
    if (!parent) throw new Error(`Der übergeordnete Vorgang „${mapping.sourceName}“ ist nicht eindeutig im Terminplan enthalten.`);
    if (parent.refinement) throw new Error(`Der importierte Detailvorgang „${parent.name}“ kann nicht als Ziel verwendet werden.`);
    if (parent.isMilestone) throw new Error(`Der Meilenstein „${parent.name}“ kann keine Untervorgänge aufnehmen.`);
    parentUidBySourceIri.set(mapping.sourceActivityIri, parent.uid);
  }

  const batchId = input.sourceKind === "doppelboden-example" ? "construct-x-doppelboden-example-v1" : randomUUID();
  const sourceActivityByIri = new Map(parsed.activities.map((activity) => [activity.sourceActivityIri, activity]));
  const uidBySourceIri = new Map(parsed.activities.map((activity) => [
    activity.sourceActivityIri,
    makeUid(input.projectId, activity.sourceActivityIri),
  ]));
  const parentUidFor = (activity: SourceActivity, stack = new Set<string>()): string => {
    if (stack.has(activity.sourceActivityIri)) throw new Error("Die Vorgangshierarchie enthält einen Zyklus.");
    const nextStack = new Set(stack).add(activity.sourceActivityIri);
    const importedParent = sourceActivityByIri.get(activity.parentIri);
    if (importedParent) return uidBySourceIri.get(importedParent.sourceActivityIri)!;
    const rootUid = parentUidBySourceIri.get(activity.rootParentIri);
    if (!rootUid) throw new Error(`Der übergeordnete Vorgang für „${activity.name}“ ist nicht zugeordnet.`);
    return rootUid;
  };
  const existingByUid = new Map(input.existingTasks.map((task) => [task.uid, task]));
  const childrenByParent = new Map<string, SourceActivity[]>();
  for (const activity of parsed.activities) {
    const parentUid = parentUidFor(activity);
    const children = childrenByParent.get(parentUid) ?? [];
    children.push(activity);
    childrenByParent.set(parentUid, children);
  }
  const sourceParentUid = new Map<string, string>();
  for (const activity of parsed.activities) sourceParentUid.set(activity.sourceActivityIri, parentUidFor(activity));

  const wbsIds = new Set(input.wbsNodes.map((node) => node.id));
  const lbsIds = new Set(input.lbsNodes.map((node) => node.id));
  const knownExternalIriToUid = new Map<string, string>(uidBySourceIri);
  for (const mapping of parsed.parentMappings) knownExternalIriToUid.set(mapping.sourceActivityIri, parentUidBySourceIri.get(mapping.sourceActivityIri)!);
  const predecessorBySuccessor = new Map<string, StoredPrecedenceRelationship[]>();
  for (const relationship of parsed.relationships) {
    let predecessorUid = knownExternalIriToUid.get(relationship.predecessorIri);
    if (!predecessorUid) {
      const predecessor = input.existingTasks.find((task) =>
        task.uid === lastSegment(relationship.predecessorIri)
        || task.id === lastSegment(relationship.predecessorIri)
        || task.outlineNumber === lastSegment(relationship.predecessorIri),
      );
      predecessorUid = predecessor?.uid;
    }
    if (!predecessorUid) continue;
    const list = predecessorBySuccessor.get(relationship.successorIri) ?? [];
    list.push({ predecessorUid, relationshipType: relationship.type, lag: relationship.lag });
    predecessorBySuccessor.set(relationship.successorIri, list);
  }

  const importedTasks = parsed.activities.map((activity): StoredScheduleTask => {
    const uid = uidBySourceIri.get(activity.sourceActivityIri)!;
    const parentUid = sourceParentUid.get(activity.sourceActivityIri)!;
    const rootParent = existingByUid.get(parentUidBySourceIri.get(activity.rootParentIri) ?? "");
    const inheritedWbsId = rootParent?.wbsNodeId ?? null;
    const inheritedLbsId = rootParent?.lbsNodeId ?? null;
    const relationships = predecessorBySuccessor.get(activity.sourceActivityIri) ?? [];
    const parentWasSummary = existingByUid.get(parentUid)?.isSummary ?? true;
    const refinement: StoredTaskRefinement = {
      sourceActivityIri: activity.sourceActivityIri,
      sourceFileName: input.sourceFileName,
      sourceKind: input.sourceKind,
      batchId,
      parentUid,
      parentWasSummary,
    };
    return {
      uid,
      iri: activity.sourceActivityIri,
      id: activity.identifier,
      outlineNumber: activity.hierarchyCode || activity.identifier,
      outlineLevel: 1,
      name: activity.name,
      description: activity.description,
      activityStatus: activity.activityStatus,
      startDate: activity.startDate,
      finishDate: activity.finishDate,
      earliestStart: activity.earliestStart,
      earliestFinish: activity.earliestFinish,
      latestStart: activity.latestStart,
      latestFinish: activity.latestFinish,
      durationDays: activity.isMilestone ? 0 : dayDuration(activity.startDate, activity.finishDate),
      percentComplete: activity.activityStatus === "Completed" ? 100 : 0,
      isMilestone: activity.isMilestone,
      isSummary: childrenByParent.has(uid),
      predecessorUids: relationships.map((relationship) => relationship.predecessorUid),
      predecessorRelationships: relationships,
      wbsNodeId: inheritedWbsId && wbsIds.has(inheritedWbsId) ? inheritedWbsId : null,
      lbsNodeId: inheritedLbsId && lbsIds.has(inheritedLbsId) ? inheritedLbsId : null,
      gaebAllocations: [],
      refinement,
    };
  });

  const taskByUid = new Map(importedTasks.map((task) => [task.uid, task]));
  const normalizeLevel = (uid: string, seen = new Set<string>()): number => {
    if (seen.has(uid)) throw new Error("Die Vorgangshierarchie enthält einen Zyklus.");
    const next = new Set(seen).add(uid);
    const task = taskByUid.get(uid)!;
    const parentUid = task.refinement!.parentUid;
    const parent = existingByUid.get(parentUid) ?? taskByUid.get(parentUid);
    const parentLevel = parent?.outlineLevel ?? 1;
    const isImportedParent = taskByUid.has(parentUid);
    return isImportedParent ? normalizeLevel(parentUid, next) + 1 : parentLevel + 1;
  };
  for (const task of importedTasks) task.outlineLevel = normalizeLevel(task.uid);

  const updatedTasks = input.existingTasks.map((task) => ({
    ...task,
    ...(childrenByParent.has(task.uid) ? { isSummary: true } : {}),
  }));
  const insertions = new Map<string, StoredScheduleTask[]>();
  for (const task of importedTasks) {
    const list = insertions.get(task.refinement!.parentUid) ?? [];
    list.push(task);
    insertions.set(task.refinement!.parentUid, list);
  }
  const flattenChildren = (parentUid: string, seen = new Set<string>()): StoredScheduleTask[] => {
    if (seen.has(parentUid)) throw new Error("Die Vorgangshierarchie enthält einen Zyklus.");
    const nextSeen = new Set(seen).add(parentUid);
    return (insertions.get(parentUid) ?? []).flatMap((child) => [
      child,
      ...flattenChildren(child.uid, nextSeen),
    ]);
  };
  const result: StoredScheduleTask[] = [];
  for (let index = 0; index < updatedTasks.length; index += 1) {
    const task = updatedTasks[index];
    result.push(task);
    const additions = insertions.get(task.uid);
    if (!additions) continue;
    let end = index + 1;
    while (end < updatedTasks.length && updatedTasks[end].outlineLevel > task.outlineLevel) end += 1;
    result.push(...flattenChildren(task.uid));
    index = end - 1;
  }
  return { tasks: result, batchId };
}

export function removeExampleTaskRefinements(tasks: StoredScheduleTask[]): StoredScheduleTask[] {
  const removed = new Set(
    tasks.filter((task) => task.refinement?.sourceKind === "doppelboden-example").map((task) => task.uid),
  );
  if (!removed.size) return tasks;
  const remaining = tasks.filter((task) => !removed.has(task.uid)).map((task) => ({
    ...task,
    predecessorUids: task.predecessorUids.filter((uid) => !removed.has(uid)),
    predecessorRelationships: (task.predecessorRelationships ?? []).filter((relationship) => !removed.has(relationship.predecessorUid)),
  }));
  for (const task of tasks.filter((candidate) => removed.has(candidate.uid))) {
    const metadata = task.refinement;
    if (!metadata || metadata.parentWasSummary) continue;
    const hasOtherRefinements = remaining.some((candidate) => candidate.refinement?.parentUid === metadata.parentUid);
    if (hasOtherRefinements) continue;
    const parent = remaining.find((candidate) => candidate.uid === metadata.parentUid);
    if (!parent) continue;
    const parentIndex = remaining.indexOf(parent);
    const nextTask = remaining[parentIndex + 1];
    const hasScheduleChildren = !!nextTask && nextTask.outlineLevel > parent.outlineLevel;
    if (!hasScheduleChildren) parent.isSummary = false;
  }
  return remaining;
}

export function mergeExistingTaskRefinements(
  baseTasks: StoredScheduleTask[],
  existingTasks: StoredScheduleTask[],
): { ok: true; tasks: StoredScheduleTask[] } | { ok: false; error: string } {
  const refinements = existingTasks.filter((task) => task.refinement);
  if (!refinements.length) return { ok: true, tasks: baseTasks };
  const baseByUid = new Map(baseTasks.map((task) => [task.uid, task]));
  const refinementByUid = new Map(refinements.map((task) => [task.uid, task]));
  const missingParent = refinements.find((task) =>
    !baseByUid.has(task.refinement!.parentUid) && !refinementByUid.has(task.refinement!.parentUid),
  );
  if (missingParent) {
    return {
      ok: false,
      error: `Der übergeordnete Vorgang für „${missingParent.name}“ ist im neuen MS-Project-Plan nicht mehr vorhanden. Die bestehende Feinterminierung wurde nicht verändert.`,
    };
  }
  const children = new Map<string, StoredScheduleTask[]>();
  for (const task of refinements) {
    const parentUid = task.refinement!.parentUid;
    children.set(parentUid, [...(children.get(parentUid) ?? []), task]);
  }
  const appendChildren = (parentUid: string, level: number, path = new Set<string>()): StoredScheduleTask[] => {
    if (path.has(parentUid)) throw new Error("Die gespeicherte Vorgangshierarchie enthält einen Kreis.");
    const nextPath = new Set(path).add(parentUid);
    return (children.get(parentUid) ?? []).flatMap((task) => {
      const normalized = { ...task, outlineLevel: level + 1 };
      return [normalized, ...appendChildren(task.uid, level + 1, nextPath)];
    });
  };
  const result: StoredScheduleTask[] = [];
  for (const baseTask of baseTasks) {
    const directChildren = children.get(baseTask.uid) ?? [];
    result.push(directChildren.length ? { ...baseTask, isSummary: true } : baseTask);
    result.push(...appendChildren(baseTask.uid, baseTask.outlineLevel));
  }
  return { ok: true, tasks: result };
}
