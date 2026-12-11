import type { Project, ScheduleTask } from "@workspace/api-client-react";
import {
  constructXActivityIri,
  getConstructXTaskSelection,
  normalizeConstructXBaseUri,
} from "./construct-x-export.ts";

export const CONSTRUCT_X_TASK_REQUEST_CONTEXT =
  "ConstructX-NotificationAPI-TaskRequest:1.0.0";

export type ConstructXTaskRequestNotification = {
  header: {
    messageId: string;
    context: typeof CONSTRUCT_X_TASK_REQUEST_CONTEXT;
    sentDateTime: string;
    senderBpn: string;
    receiverBpn: string;
    expectedResponseBy: string;
    version: "3.0.0";
  };
  content: {
    id: string;
    identifier: string;
    title: string;
    notificationType: "TaskRequested";
    taskType: "DetailedScheduling";
    contextResource: string;
    subjectAssignments: Array<{
      id: string;
      identifier: string;
      assignedResource: string;
      subjectRole: "Target";
    }>;
  };
};

type TaskRequestInput = {
  project: Project;
  tasks: ScheduleTask[];
  selectedTaskUids: Iterable<string>;
  baseUri: string;
  contextResource: string;
  senderBpn: string;
  receiverBpn: string;
  expectedResponseBy: string;
  sentDateTime: string;
  messageId: string;
  title?: string;
};

function safeSegment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function identifierSegment(value: string): string {
  return value.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-|-$/g, "") || "TASK";
}

function isoTimestamp(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

export function buildConstructXTaskRequestNotification(
  input: TaskRequestInput,
): ConstructXTaskRequestNotification {
  const baseUri = normalizeConstructXBaseUri(input.baseUri);
  const sentDateTime = isoTimestamp(input.sentDateTime) || input.sentDateTime;
  const selection = getConstructXTaskSelection(input.tasks, input.selectedTaskUids);
  const targets = input.tasks.filter((task) => selection.primaryTaskUids.has(task.uid));
  if (!targets.length) {
    throw new Error("Wählen Sie mindestens einen Vorgang als Ziel der Anfrage aus.");
  }

  const messageUuid = input.messageId.replace(/^urn:uuid:/, "");
  const idSuffix = identifierSegment(messageUuid);
  const timestamp = sentDateTime.replace(/[-:.TZ]/g, "");
  const projectIdentifier = identifierSegment(input.project.projectCode || input.project.id);
  const contentIdentifier = `NC-${projectIdentifier}-${timestamp}-${idSuffix.slice(0, 8)}`;
  const subjectAssignments = targets.map((task, index) => {
    const taskIdentifier = identifierSegment(task.id || task.uid);
    const subjectIdentifier = `SA-${taskIdentifier}-${index + 1}`;
    return {
      id: `${baseUri}/notification-content/subject/${safeSegment(subjectIdentifier)}`,
      identifier: subjectIdentifier,
      assignedResource: constructXActivityIri(task, baseUri),
      subjectRole: "Target" as const,
    };
  });

  return {
    header: {
      messageId: input.messageId,
      context: CONSTRUCT_X_TASK_REQUEST_CONTEXT,
      sentDateTime,
      senderBpn: input.senderBpn.trim(),
      receiverBpn: input.receiverBpn.trim(),
      expectedResponseBy: isoTimestamp(input.expectedResponseBy) || input.expectedResponseBy,
      version: "3.0.0",
    },
    content: {
      id: `${baseUri}/notification-content/${safeSegment(contentIdentifier)}`,
      identifier: contentIdentifier,
      title: input.title?.trim() || (targets.length === 1
        ? `Anforderung Feinterminplanung ${targets[0].name}`
        : `Anforderung Feinterminplanung (${targets.length} Vorgänge) – ${input.project.name}`),
      notificationType: "TaskRequested",
      taskType: "DetailedScheduling",
      contextResource: input.contextResource,
      subjectAssignments,
    },
  };
}

export function validateConstructXTaskRequestNotification(
  notification: ConstructXTaskRequestNotification,
): string[] {
  const issues: string[] = [];
  const bpnPattern = /^BPN[LS][A-Z0-9]{12}$/;
  const uuidPattern = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const isHttpIri = (value: string) => {
    try {
      const url = new URL(value);
      return (url.protocol === "http:" || url.protocol === "https:") && !!url.host;
    } catch {
      return false;
    }
  };
  if (!uuidPattern.test(notification.header.messageId)) {
    issues.push("Die Nachrichten-ID muss eine UUID im urn:uuid-Format sein.");
  }
  if (!bpnPattern.test(notification.header.senderBpn)) {
    issues.push("Geben Sie eine gültige Absender-BPN im Format BPNL… oder BPNS… ein.");
  }
  if (!bpnPattern.test(notification.header.receiverBpn)) {
    issues.push("Geben Sie eine gültige Empfänger-BPN im Format BPNL… oder BPNS… ein.");
  }
  const sentAt = Date.parse(notification.header.sentDateTime);
  const responseBy = Date.parse(notification.header.expectedResponseBy);
  if (!Number.isFinite(sentAt)) {
    issues.push("Der Versandzeitpunkt ist ungültig.");
  }
  if (!Number.isFinite(responseBy)) {
    issues.push("Legen Sie fest, bis wann eine Antwort erwartet wird.");
  } else if (!Number.isFinite(sentAt) || responseBy <= sentAt) {
    issues.push("Die Antwortfrist muss nach dem Versandzeitpunkt liegen.");
  }
  if (!notification.content.contextResource.trim()) {
    issues.push("Der Planungskontext muss in der Notification referenziert sein.");
  } else if (!isHttpIri(notification.content.contextResource)) {
    issues.push("Die Referenz auf den Planungskontext muss eine gültige HTTP(S)-IRI sein.");
  }
  if (!notification.content.subjectAssignments.length) {
    issues.push("Die Notification benötigt mindestens einen Zielvorgang.");
  }
  for (const assignment of notification.content.subjectAssignments) {
    if (!isHttpIri(assignment.id) || !isHttpIri(assignment.assignedResource)) {
      issues.push("Jede Zielzuordnung muss gültige HTTP(S)-IRIs für Zuordnung und Vorgang enthalten.");
      break;
    }
  }
  if (!notification.content.title.trim()) {
    issues.push("Geben Sie einen Titel für die Feinterminierungsanfrage an.");
  }
  return issues;
}
