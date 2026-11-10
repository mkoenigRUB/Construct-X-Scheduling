import { XMLParser, XMLValidator } from "fast-xml-parser";
import type {
  ActivityStatus,
  StoredPrecedenceRelationship,
} from "@workspace/db";
import { constructXTaskIri } from "./construct-x-task-iri.ts";

export type ScheduleTask = {
  uid: string;
  iri: string;
  id: string;
  outlineNumber: string | null;
  outlineLevel: number;
  name: string;
  description: string | null;
  activityStatus: ActivityStatus;
  startDate: string | null;
  finishDate: string | null;
  earliestStart: string | null;
  earliestFinish: string | null;
  latestStart: string | null;
  latestFinish: string | null;
  durationDays: number | null;
  percentComplete: number;
  isMilestone: boolean;
  isSummary: boolean;
  predecessorUids: string[];
  predecessorRelationships: StoredPrecedenceRelationship[];
  refinement: null;
};

export type ImportIssue = {
  severity: "warning" | "error";
  code: string;
  message: string;
  taskUid: string | null;
};

export type ParsedProjectXml = {
  projectName: string | null;
  startDate: string | null;
  finishDate: string | null;
  tasks: ScheduleTask[];
  issues: ImportIssue[];
};

export class ProjectXmlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectXmlError";
  }
}

const MAX_XML_CHARACTERS = 20 * 1024 * 1024;

const parser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function getField(record: Record<string, unknown>, key: string): unknown {
  const actualKey = Object.keys(record).find(
    (candidate) => candidate.toLowerCase() === key.toLowerCase(),
  );
  return actualKey ? record[actualKey] : undefined;
}

function asArray(value: unknown): unknown[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number") {
    const result = String(value).trim();
    return result.length > 0 ? result : null;
  }
  const record = asRecord(value);
  if (record) return text(getField(record, "#text"));
  return null;
}

function dateOnly(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (!match) return null;
  const date = new Date(`${match[1]}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10) === match[1] ? match[1] : null;
}

function numeric(value: unknown, fallback: number): number {
  const raw = text(value);
  if (raw == null) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function truthy(value: unknown): boolean {
  const raw = text(value)?.toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

function durationInWorkingDays(value: unknown): number | null {
  const raw = text(value);
  if (!raw) return null;
  const match =
    /^P(?:(\d+(?:\.\d+)?)W)?(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(
      raw,
    );
  if (!match) return null;
  const weeks = Number(match[1] ?? 0);
  const days = Number(match[2] ?? 0);
  const hours = Number(match[3] ?? 0);
  const minutes = Number(match[4] ?? 0);
  const seconds = Number(match[5] ?? 0);
  const result =
    weeks * 5 +
    days +
    hours / 8 +
    minutes / (8 * 60) +
    seconds / (8 * 60 * 60);
  return Math.round(result * 100) / 100;
}

function relationshipType(
  value: unknown,
): StoredPrecedenceRelationship["relationshipType"] {
  const raw = text(value);
  if (raw == null || !/^\d+$/.test(raw)) return null;
  switch (Number(raw)) {
    case 0:
      return "FinishToFinish";
    case 1:
      return "FinishToStart";
    case 2:
      return "StartToFinish";
    case 3:
      return "StartToStart";
    default:
      return null;
  }
}

function lagFromLinkLag(value: unknown): string | null {
  const raw = text(value);
  if (raw == null || !/^[+-]?\d+(?:\.\d+)?$/.test(raw)) return null;

  // MSPDI stores LinkLag in tenths of a minute, regardless of its display format.
  const seconds = Number(raw) * 6;
  if (!Number.isFinite(seconds) || seconds === 0) return null;

  const sign = seconds < 0 ? "-" : "";
  let remainingSeconds = Math.abs(seconds);
  const days = Math.floor(remainingSeconds / 86_400);
  remainingSeconds -= days * 86_400;
  const hours = Math.floor(remainingSeconds / 3_600);
  remainingSeconds -= hours * 3_600;
  const minutes = Math.floor(remainingSeconds / 60);
  remainingSeconds -= minutes * 60;
  const normalizedSeconds = Number(remainingSeconds.toFixed(6));
  const datePart = days ? `${days}D` : "";
  const timePart = [
    hours ? `${hours}H` : "",
    minutes ? `${minutes}M` : "",
    normalizedSeconds ? `${normalizedSeconds}S` : "",
  ].join("");

  return `${sign}P${datePart}${timePart ? `T${timePart}` : ""}`;
}

function minDate(values: Array<string | null>): string | null {
  const dates = values.filter((value): value is string => value !== null);
  return dates.length > 0 ? dates.sort()[0] : null;
}

function maxDate(values: Array<string | null>): string | null {
  const dates = values.filter((value): value is string => value !== null);
  return dates.length > 0 ? dates.sort()[dates.length - 1] : null;
}

function calculateDuration(
  startDate: string | null,
  finishDate: string | null,
): number | null {
  if (!startDate || !finishDate) return null;
  const elapsed =
    (Date.parse(`${finishDate}T00:00:00Z`) -
      Date.parse(`${startDate}T00:00:00Z`)) /
    86_400_000;
  return Math.max(0, Math.round(elapsed * 100) / 100);
}

export function parseMsProjectXml(xml: string, projectId: string): ParsedProjectXml {
  if (xml.length === 0) {
    throw new ProjectXmlError("Die XML-Datei ist leer.");
  }
  if (xml.length > MAX_XML_CHARACTERS) {
    throw new ProjectXmlError("Die XML-Datei ist größer als 20 MB.");
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new ProjectXmlError(
      "XML-Dateien mit externen Entitäten oder DTDs werden nicht unterstützt.",
    );
  }

  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    throw new ProjectXmlError("Die Datei enthält kein gültiges XML.");
  }

  let document: Record<string, unknown>;
  try {
    document = parser.parse(xml) as Record<string, unknown>;
  } catch {
    throw new ProjectXmlError("Die MS-Project-XML-Datei konnte nicht gelesen werden.");
  }

  const root = asRecord(getField(document, "Project"));
  if (!root) {
    throw new ProjectXmlError(
      "Das XML-Dokument enthält kein MS-Project-Element.",
    );
  }

  const tasksContainer = asRecord(getField(root, "Tasks"));
  const rawTasks = asArray(tasksContainer ? getField(tasksContainer, "Task") : null)
    .map(asRecord)
    .filter((task): task is Record<string, unknown> => task !== null);

  if (rawTasks.length === 0) {
    throw new ProjectXmlError(
      "Im MS-Project-XML wurden keine Vorgänge gefunden.",
    );
  }

  const issues: ImportIssue[] = [];
  const usedUids = new Set<string>();
  const tasks: ScheduleTask[] = rawTasks.map((rawTask, index) => {
    const sourceUid = text(getField(rawTask, "UID"));
    const sourceId = text(getField(rawTask, "ID"));
    const uid = sourceUid ?? sourceId ?? `task-${index + 1}`;
    if (!sourceUid) {
      issues.push({
        severity: "warning",
        code: "missing_uid",
        message: `Vorgang ${sourceId ?? index + 1}: UID fehlt; die ID wird als Ersatz verwendet.`,
        taskUid: uid,
      });
    }
    if (usedUids.has(uid)) {
      issues.push({
        severity: "error",
        code: "duplicate_uid",
        message: `Die Vorgangs-UID „${uid}“ kommt mehrfach vor.`,
        taskUid: uid,
      });
    }
    usedUids.add(uid);

    const name = text(getField(rawTask, "Name"));
    if (!name) {
      issues.push({
        severity: "warning",
        code: "missing_name",
        message: "Ein Vorgang hat keinen Namen.",
        taskUid: uid,
      });
    }

    const rawStart = text(getField(rawTask, "Start"));
    const rawFinish = text(getField(rawTask, "Finish"));
    const start = dateOnly(rawStart);
    const finish = dateOnly(rawFinish);
    if (rawStart && !start) {
      issues.push({
        severity: "warning",
        code: "invalid_start_date",
        message: `Der Starttermin von „${name ?? uid}“ konnte nicht gelesen werden.`,
        taskUid: uid,
      });
    }
    if (rawFinish && !finish) {
      issues.push({
        severity: "warning",
        code: "invalid_finish_date",
        message: `Der Endtermin von „${name ?? uid}“ konnte nicht gelesen werden.`,
        taskUid: uid,
      });
    }
    const outlineLevel = Math.max(
      0,
      Math.floor(numeric(getField(rawTask, "OutlineLevel"), 0)),
    );
    const complete = numeric(getField(rawTask, "PercentComplete"), 0);
    const percentComplete = Math.min(100, Math.max(0, Math.round(complete)));
    const rawPredecessorLinks = asArray(getField(rawTask, "PredecessorLink"))
      .map(asRecord)
      .filter((link): link is Record<string, unknown> => link !== null);
    const predecessorRelationships = rawPredecessorLinks.flatMap((link) => {
      const predecessorUid = text(getField(link, "PredecessorUID"));
      return predecessorUid
        ? [{
            predecessorUid,
            relationshipType: relationshipType(getField(link, "Type")),
            lag: lagFromLinkLag(getField(link, "LinkLag")),
          }]
        : [];
    });
    const rawPredecessors = predecessorRelationships.map(
      (relationship) => relationship.predecessorUid,
    );

    if (start && finish && finish < start) {
      issues.push({
        severity: "error",
        code: "finish_before_start",
        message: `Der Endtermin von „${name ?? uid}“ liegt vor dem Starttermin.`,
        taskUid: uid,
      });
    }
    if (complete < 0 || complete > 100) {
      issues.push({
        severity: "warning",
        code: "progress_out_of_range",
        message: `Der Fortschritt von „${name ?? uid}“ liegt außerhalb von 0–100 % und wurde angepasst.`,
        taskUid: uid,
      });
    }

    const parsedDuration = durationInWorkingDays(getField(rawTask, "Duration"));
    return {
      uid,
      iri: constructXTaskIri(projectId, uid),
      id: sourceId ?? uid,
      outlineNumber: text(getField(rawTask, "OutlineNumber")),
      outlineLevel,
      name: name ?? "Unbenannter Vorgang",
      description: text(getField(rawTask, "Notes")),
      activityStatus:
        percentComplete >= 100
          ? "Completed"
          : percentComplete > 0
            ? "InProgress"
            : "Planned",
      startDate: start,
      finishDate: finish,
      earliestStart: null,
      earliestFinish: null,
      latestStart: null,
      latestFinish: null,
      durationDays:
        parsedDuration ?? calculateDuration(start, finish),
      percentComplete,
      isMilestone: truthy(getField(rawTask, "Milestone")),
      isSummary: truthy(getField(rawTask, "Summary")),
      predecessorUids: rawPredecessors,
      predecessorRelationships,
      refinement: null,
      wbsNodeId: null,
      lbsNodeId: null,
      gaebAllocations: [],
    };
  });

  for (const task of tasks) {
    for (const predecessorUid of task.predecessorUids) {
      if (!usedUids.has(predecessorUid)) {
        issues.push({
          severity: "warning",
          code: "missing_predecessor",
          message: `Die Vorgängerbeziehung zu UID „${predecessorUid}“ verweist auf keinen importierten Vorgang.`,
          taskUid: task.uid,
        });
      }
    }
  }

  const tasksByUid = new Map(tasks.map((task) => [task.uid, task]));
  const visited = new Set<string>();
  const cyclicUids = new Set<string>();
  const visit = (uid: string, path: Set<string>) => {
    if (path.has(uid)) {
      cyclicUids.add(uid);
      return;
    }
    if (visited.has(uid)) return;
    const nextPath = new Set(path);
    nextPath.add(uid);
    const task = tasksByUid.get(uid);
    for (const predecessorUid of task?.predecessorUids ?? []) {
      if (tasksByUid.has(predecessorUid)) visit(predecessorUid, nextPath);
    }
    visited.add(uid);
  };
  for (const task of tasks) visit(task.uid, new Set());
  for (const uid of cyclicUids) {
    issues.push({
      severity: "error",
      code: "dependency_cycle",
      message: `Die Vorgängerbeziehungen für UID „${uid}“ enthalten einen Abhängigkeitszyklus.`,
      taskUid: uid,
    });
  }

  const projectName = text(getField(root, "Name")) ?? text(getField(root, "Title"));
  const startDate =
    dateOnly(getField(root, "Start")) ??
    minDate(tasks.map((task) => task.startDate));
  const finishDate =
    dateOnly(getField(root, "Finish")) ??
    maxDate(tasks.map((task) => task.finishDate));

  return { projectName, startDate, finishDate, tasks, issues };
}
