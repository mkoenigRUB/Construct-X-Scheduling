import type {
  GaebQuantitySplit,
  StoredGaebDocument,
  StoredScheduleTask,
} from "@workspace/db";

export function validateQuantitySplits(
  quantity: number | null,
  splits: GaebQuantitySplit[],
  tasks: StoredScheduleTask[],
): string | null {
  if (quantity === null) return "Für diese GAEB-Position ist keine Menge hinterlegt.";
  if (splits.length > 500) return "Eine Position darf höchstens 500 Mengensplits enthalten.";

  const ids = new Set<string>();
  let splitTotal = 0;
  for (const split of splits) {
    if (!split.id.trim() || split.id.length > 100 || ids.has(split.id)) {
      return "Die Mengensplits enthalten eine ungültige oder doppelte ID.";
    }
    if (!split.label.trim() || split.label.length > 120) {
      return "Jeder Mengensplit benötigt eine Bezeichnung mit maximal 120 Zeichen.";
    }
    if (!Number.isFinite(split.quantity) || split.quantity <= 0) {
      return "Die Menge jedes Mengensplits muss größer als 0 sein.";
    }
    ids.add(split.id);
    splitTotal += split.quantity;
  }
  if (splitTotal > quantity + 1e-8) {
    return "Die Summe der Mengensplits darf die Positionsmenge nicht überschreiten.";
  }

  const usage = new Map<string, number>();
  for (const task of tasks) {
    for (const allocation of task.gaebAllocations ?? []) {
      usage.set(allocation.splitId, (usage.get(allocation.splitId) ?? 0) + allocation.quantity);
    }
  }
  for (const split of splits) {
    if ((usage.get(split.id) ?? 0) > split.quantity + 1e-8) {
      return `Der Mengensplit „${split.label}“ ist bereits mit einer größeren Menge Vorgängen zugeordnet.`;
    }
  }
  return null;
}

export function validateTaskGaebAllocations(
  tasks: StoredScheduleTask[],
  taskUid: string,
  allocations: { splitId: string; quantity: number }[],
  document: StoredGaebDocument | null,
): string | null {
  const task = tasks.find((candidate) => candidate.uid === taskUid);
  if (!task) return "Vorgang nicht gefunden.";
  if (allocations.length > 500) return "Ein Vorgang darf höchstens 500 Mengensplits zugeordnet bekommen.";
  if (allocations.length && (task.isSummary || task.isMilestone)) {
    return "Mengensplits können nur normalen Vorgängen zugeordnet werden, nicht Sammelvorgängen oder Meilensteinen.";
  }

  const splits = new Map(
    (document?.entries ?? [])
      .filter((entry) => entry.kind === "position")
      .flatMap((entry) => (entry.quantitySplits ?? []).map((split) => [split.id, split] as const)),
  );
  const nextById = new Map<string, number>();
  for (const allocation of allocations) {
    if (!splits.has(allocation.splitId)) {
      return "Eine Zuordnung verweist auf einen nicht vorhandenen Mengensplit.";
    }
    if (!Number.isFinite(allocation.quantity) || allocation.quantity <= 0) {
      return "Die zugeordnete Menge muss größer als 0 sein.";
    }
    if (nextById.has(allocation.splitId)) {
      return "Ein Mengensplit darf einem Vorgang nur einmal zugeordnet werden.";
    }
    nextById.set(allocation.splitId, allocation.quantity);
  }

  for (const [splitId, split] of splits) {
    const otherTaskUsage = tasks
      .filter((candidate) => candidate.uid !== taskUid)
      .flatMap((candidate) => candidate.gaebAllocations ?? [])
      .filter((allocation) => allocation.splitId === splitId)
      .reduce((sum, allocation) => sum + allocation.quantity, 0);
    const total = otherTaskUsage + (nextById.get(splitId) ?? 0);
    if (total > split.quantity + 1e-8) {
      return `Die zugeordnete Gesamtmenge für „${split.label}“ würde die Splitmenge überschreiten.`;
    }
  }
  return null;
}
