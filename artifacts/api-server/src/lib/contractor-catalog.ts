import type { ProjectContractor } from "@workspace/db";

export const contractorCatalog: ProjectContractor[] = [
  {
    id: "ruhr-tga",
    name: "Ruhr TGA Technik GmbH",
    trades: ["TGA-Rohinstallation", "Leitungs- und Trassenbau"],
  },
  {
    id: "west-elektro",
    name: "Westfalen Elektroinstallation GmbH",
    trades: ["Elektroinstallation", "Kabeltrassen", "Stark- und Schwachstrom"],
  },
  {
    id: "ruhr-trockenbau",
    name: "Ruhr Trockenbau GmbH",
    trades: ["Innenwände", "Trockenbau", "Schließarbeiten"],
  },
  {
    id: "bochum-estrich",
    name: "Bochum Estrich & Untergrund GmbH",
    trades: ["Estrich", "Untergrundvorbereitung", "Bodentrocknung"],
  },
  {
    id: "doppelboden-ruhr",
    name: "Doppelboden Ruhr GmbH",
    trades: ["Doppelbodensysteme", "Bodenaufbauten", "Bodenzubehör"],
  },
  {
    id: "west-boden",
    name: "West Bodenbeläge GmbH",
    trades: ["Bodenbeläge", "Elastische Beläge", "Bodenverlegung"],
  },
  {
    id: "malerwerk-bochum",
    name: "Malerwerk Bochum GmbH",
    trades: ["Malerarbeiten", "Beschichtungen", "Oberflächen"],
  },
  {
    id: "ruhr-tueren",
    name: "Ruhr Türenmontage GmbH",
    trades: ["Innentüren", "Beschläge", "Endmontage"],
  },
  {
    id: "campus-innenausbau",
    name: "Campus Innenausbau GmbH",
    trades: ["Innenausbau", "Gewerke-Koordination", "Montage"],
  },
  {
    id: "baucheck-west",
    name: "BauCheck West GmbH",
    trades: ["Qualitätskontrolle", "Mängelprüfung", "Teilabnahmen"],
  },
];

export function resolveContractors(ids: string[]): ProjectContractor[] | null {
  const byId = new Map(contractorCatalog.map((contractor) => [contractor.id, contractor]));
  const contractors = ids.map((id) => byId.get(id));
  return contractors.every((contractor) => contractor !== undefined)
    ? contractors as ProjectContractor[]
    : null;
}
