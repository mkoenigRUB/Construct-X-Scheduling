function safeSegment(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function constructXTaskIri(projectId: string, taskUid: string): string {
  return `https://data.construct-x.example/project/${safeSegment(projectId)}/activity/${safeSegment(taskUid)}`;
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
