function safeSegment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

const CONSTRUCT_X_BASE_IRI = "https://www.construct-x.org/id";
const LEGACY_CONSTRUCT_X_BASE_IRI = "https://data.construct-x.example";

export function constructXTaskIri(projectId: string, taskUid: string): string {
  return `${CONSTRUCT_X_BASE_IRI}/project/${safeSegment(projectId)}/activity/${safeSegment(taskUid)}`;
}

export function legacyConstructXTaskIri(projectId: string, taskUid: string): string {
  return `${LEGACY_CONSTRUCT_X_BASE_IRI}/project/${safeSegment(projectId)}/activity/${safeSegment(taskUid)}`;
}

export function withConstructXTaskIris<T extends { uid: string; iri?: string | null }>(
  projectId: string,
  tasks: T[],
): Array<T & { iri: string }> {
  return tasks.map((task) => ({
    ...task,
    iri: task.iri || constructXTaskIri(projectId, task.uid),
  }));
}
