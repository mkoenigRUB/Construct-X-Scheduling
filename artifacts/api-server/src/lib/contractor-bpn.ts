import { randomInt } from "node:crypto";

const BPN_CHARACTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const CONTRACTOR_BPN_PATTERN = /^BPNL[A-Z0-9]{12}$/;

export function isContractorBpn(value: unknown): value is string {
  return typeof value === "string" && CONTRACTOR_BPN_PATTERN.test(value);
}

export function generateUniqueContractorBpn(usedBpns: Set<string>): string {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    let suffix = "";
    for (let index = 0; index < 12; index += 1) {
      suffix += BPN_CHARACTERS[randomInt(BPN_CHARACTERS.length)];
    }
    const bpn = `BPNL${suffix}`;
    if (!usedBpns.has(bpn)) {
      usedBpns.add(bpn);
      return bpn;
    }
  }
  throw new Error("Es konnte keine eindeutige Auftragnehmer-BPN erzeugt werden.");
}

export function ensureUniqueContractorBpns<T extends { bpn?: string }>(
  contractors: T[],
): Array<T & { bpn: string }> {
  const usedBpns = new Set<string>();
  return contractors.map((contractor) => {
    const bpn = isContractorBpn(contractor.bpn) && !usedBpns.has(contractor.bpn)
      ? contractor.bpn
      : generateUniqueContractorBpn(usedBpns);
    usedBpns.add(bpn);
    return { ...contractor, bpn };
  });
}
