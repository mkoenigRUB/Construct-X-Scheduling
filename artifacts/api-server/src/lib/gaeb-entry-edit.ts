import type {
  StoredGaebEntry,
  StoredScheduleTask,
} from "@workspace/db";
import { validateQuantitySplits } from "./gaeb-quantity-links.ts";

export function validateGaebEntries(
  entries: StoredGaebEntry[],
  tasks: StoredScheduleTask[],
): string | null {
  if (entries.length > 10_000) {
    return "Das Leistungsverzeichnis enthält zu viele Einträge.";
  }

  const byId = new Map<string, StoredGaebEntry>();
  const splitIds = new Set<string>();
  const sortOrders = new Set<number>();

  for (const entry of entries) {
    if (!entry.id.trim() || entry.id.length > 100 || byId.has(entry.id)) {
      return "Das Leistungsverzeichnis enthält eine ungültige oder doppelte Eintrags-ID.";
    }
    if (!entry.label.trim() || entry.label.length > 500) {
      return "Jeder LV-Eintrag benötigt eine Bezeichnung mit maximal 500 Zeichen.";
    }
    if (
      !Number.isInteger(entry.depth) ||
      entry.depth < 0 ||
      !Number.isInteger(entry.sortOrder) ||
      entry.sortOrder < 0 ||
      sortOrders.has(entry.sortOrder)
    ) {
      return "Die LV-Reihenfolge oder Einrückung ist ungültig.";
    }
    if (
      entry.ordinalNumber !== null &&
      (entry.ordinalNumber.length > 100 || !entry.ordinalNumber.trim())
    ) {
      return "Die Ordnungszahl ist ungültig.";
    }
    if (entry.quantity !== null && (!Number.isFinite(entry.quantity) || entry.quantity < 0)) {
      return "Eine Positionsmenge darf nicht negativ sein.";
    }

    if (entry.kind !== "position" && (entry.quantitySplits ?? []).length > 0) {
      return "Mengensplits sind nur für Positionen zulässig.";
    }
    if (entry.kind === "position") {
      const splits = entry.quantitySplits ?? [];
      for (const split of splits) {
        if (splitIds.has(split.id)) {
          return "Eine Mengensplit-ID wird bereits in einem anderen Eintrag verwendet.";
        }
        splitIds.add(split.id);
      }
      if (splits.length > 0) {
        const splitError = validateQuantitySplits(entry.quantity, splits, tasks);
        if (splitError) return splitError;
      }
    }

    sortOrders.add(entry.sortOrder);
    byId.set(entry.id, entry);
  }

  for (const entry of entries) {
    if (entry.parentId === null) {
      if (entry.depth !== 0) {
        return "Ein LV-Oberpunkt darf nicht eingerückt sein.";
      }
      continue;
    }

    const parent = byId.get(entry.parentId);
    if (!parent) {
      return "Ein LV-Eintrag verweist auf einen nicht vorhandenen übergeordneten Eintrag.";
    }

    const ancestors = new Set<string>([entry.id]);
    let current: StoredGaebEntry | undefined = parent;
    while (current) {
      if (ancestors.has(current.id)) {
        return "Die LV-Hierarchie enthält einen unzulässigen Kreis.";
      }
      ancestors.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    if (entry.depth !== parent.depth + 1) {
      return "Die Einrückung der LV-Einträge passt nicht zur Hierarchie.";
    }
  }

  return null;
}
