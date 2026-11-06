import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { StoredGaebDocument, StoredGaebEntry } from "@workspace/db";

export type GaebImportIssue = {
  severity: "warning" | "error";
  code: string;
  message: string;
};

export type ParsedGaebX83 = {
  document: StoredGaebDocument;
  issues: GaebImportIssue[];
};

export class GaebX83Error extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GaebX83Error";
  }
}

type XmlNode = Record<string, unknown>;

const MAX_XML_CHARACTERS = 20 * 1024 * 1024;
const GAEB_X83_NAMESPACE = "http://www.gaeb.de/GAEB_DA_XML/DA83/3.3";

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

function asRecord(value: unknown): XmlNode | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as XmlNode)
    : null;
}

function nodeName(node: XmlNode): string | null {
  const rawName = Object.keys(node).find((key) => key !== ":@" && key !== "#text");
  return rawName?.split(":").pop() ?? null;
}

function childNodes(node: XmlNode): XmlNode[] {
  const name = nodeName(node);
  const contents = name ? node[name] : null;
  return Array.isArray(contents)
    ? contents.map(asRecord).filter((child): child is XmlNode => child !== null)
    : [];
}

function childrenNamed(node: XmlNode, name: string): XmlNode[] {
  const normalizedName = name.toLowerCase();
  return childNodes(node).filter((child) => nodeName(child)?.toLowerCase() === normalizedName);
}

function firstChild(node: XmlNode, name: string): XmlNode | null {
  return childrenNamed(node, name)[0] ?? null;
}

function textContent(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") {
    return String(value).trim();
  }
  if (Array.isArray(value)) {
    return value.map(textContent).filter(Boolean).join(" ");
  }
  const record = asRecord(value);
  if (!record) return "";
  const ownText = record["#text"];
  if (typeof ownText === "string" || typeof ownText === "number") {
    return String(ownText).trim();
  }
  const children = childNodes(record);
  const parts = children.map(textContent).filter(Boolean);
  const containsParagraphs = children.some(
    (child) => nodeName(child)?.toLowerCase() === "p",
  );
  return parts.join(containsParagraphs ? "\n" : " ");
}

function childText(node: XmlNode, name: string): string | null {
  const child = firstChild(node, name);
  if (!child) return null;
  const value = textContent(child).replace(/[ \t]+/g, " ").trim();
  return value || null;
}

function attribute(node: XmlNode, name: string): string | null {
  const attrs = asRecord(node[":@"]);
  if (!attrs) return null;
  const wanted = `@_${name}`.toLowerCase();
  const key = Object.keys(attrs).find((candidate) => candidate.toLowerCase() === wanted);
  const value = key ? attrs[key] : null;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function exists(node: XmlNode, name: string): boolean {
  return childrenNamed(node, name).length > 0;
}

function extractDescription(node: XmlNode): {
  shortText: string | null;
  longText: string | null;
} {
  const completeText = firstChild(node, "CompleteText");
  const outlineText =
    (completeText && firstChild(completeText, "OutlineText")) ??
    firstChild(node, "OutlineText");
  const detailText =
    (completeText && firstChild(completeText, "DetailTxt")) ??
    firstChild(node, "DetailTxt");
  const short = outlineText ? textContent(outlineText) : "";
  const long = detailText ? textContent(detailText) : "";
  const fallback = short || long ? "" : textContent(node);
  const fallbackLine = fallback.split("\n")[0]?.trim() ?? "";
  return {
    shortText: short || (long ? long.slice(0, 180) : fallbackLine) || null,
    longText: long || (fallback && fallback !== short ? fallback : null),
  };
}

function parseIsoDate(value: string | null, label: string, issues: GaebImportIssue[]): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})$/.exec(value);
  if (!match) {
    issues.push({
      severity: "warning",
      code: "invalid_date",
      message: `${label} „${value}“ konnte nicht als Datum übernommen werden.`,
    });
    return null;
  }
  const date = new Date(`${match[1]}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== match[1]) {
    issues.push({
      severity: "warning",
      code: "invalid_date",
      message: `${label} „${value}“ ist kein gültiges Datum.`,
    });
    return null;
  }
  return match[1];
}

function parsePositionType(
  node: XmlNode,
  sourceKind: string,
): StoredGaebEntry["positionType"] {
  if (sourceKind.toLowerCase() === "markupitem") return "markup";
  if (exists(node, "TextItem")) return "text";
  if (exists(node, "AlternativeItem") || exists(node, "ALNGroupNo")) return "alternative";
  if (exists(node, "Provis")) return "provisional";
  if (childText(node, "LumpSumItem")?.toLowerCase() === "yes") return "lump_sum";
  if (exists(node, "HourIt")) return "hourly";
  return "standard";
}

export function parseGaebX83Xml(xml: string): ParsedGaebX83 {
  if (xml.length === 0) throw new GaebX83Error("Die GAEB-Datei ist leer.");
  if (xml.length > MAX_XML_CHARACTERS) {
    throw new GaebX83Error("Die GAEB-Datei ist größer als 20 MB.");
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new GaebX83Error(
      "XML-Dateien mit externen Entitäten oder DTDs werden nicht unterstützt.",
    );
  }
  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    throw new GaebX83Error("Die GAEB-Datei enthält kein gültiges XML.");
  }

  let parsed: unknown;
  try {
    parsed = parser.parse(xml);
  } catch {
    throw new GaebX83Error("Die GAEB-Datei konnte nicht gelesen werden.");
  }
  if (!Array.isArray(parsed)) {
    throw new GaebX83Error("Die GAEB-Datei enthält kein GAEB-XML-Dokument.");
  }
  const root = parsed
    .map(asRecord)
    .find((node): node is XmlNode => node !== null && nodeName(node)?.toLowerCase() === "gaeb");
  if (!root) throw new GaebX83Error("Das XML-Dokument enthält kein GAEB-Element.");

  const rootOpeningTag =
    /<(?:[A-Za-z_][\w.-]*:)?GAEB\b[^>]*>/i.exec(xml)?.[0] ?? "";
  const namespaces = Array.from(
    rootOpeningTag.matchAll(/\bxmlns(?::[\w.-]+)?\s*=\s*(["'])(.*?)\1/g),
    (match) => match[2],
  );
  if (!namespaces.includes(GAEB_X83_NAMESPACE)) {
    throw new GaebX83Error("Unterstützt wird nur GAEB DA XML 3.3 in der Phase X83.");
  }

  const gaebInfo = firstChild(root, "GAEBInfo");
  const version = gaebInfo ? childText(gaebInfo, "Version") : null;
  if (version !== "3.3") {
    throw new GaebX83Error("Unterstützt wird nur GAEB DA XML in der Version 3.3.");
  }
  const award = firstChild(root, "Award");
  if (!award || childText(award, "DP") !== "83") {
    throw new GaebX83Error("Die Datei muss die GAEB-Austauschphase X83 enthalten.");
  }
  const boqs = childrenNamed(award, "BoQ");
  if (boqs.length === 0) {
    throw new GaebX83Error("Im GAEB-Dokument wurde kein Leistungsverzeichnis gefunden.");
  }

  const issues: GaebImportIssue[] = [];
  const entries: StoredGaebEntry[] = [];
  const ordinals = new Set<string>();
  let order = 0;

  const addEntry = (
    value: Omit<StoredGaebEntry, "id" | "sortOrder">,
  ): string => {
    const id = `gaeb-entry-${order + 1}`;
    entries.push({ ...value, id, sortOrder: order });
    order += 1;
    if (
      value.ordinalNumber &&
      (value.kind === "heading" || value.kind === "position")
    ) {
      if (ordinals.has(value.ordinalNumber)) {
        issues.push({
          severity: "warning",
          code: "duplicate_ordinal_number",
          message: `Die Ordnungszahl „${value.ordinalNumber}“ kommt mehrfach vor. Die Positionen bleiben über ihre jeweilige Hierarchie unterscheidbar.`,
        });
      }
      ordinals.add(value.ordinalNumber);
    }
    return id;
  };

  const addTextEntry = (
    node: XmlNode,
    kind: "remark" | "performanceDescription",
    parentId: string | null,
    depth: number,
  ) => {
    const descriptions = childrenNamed(node, "Description")
      .map(extractDescription)
      .filter((description) => description.shortText || description.longText);
    const shortText = descriptions.map((description) => description.shortText).filter(Boolean).join("\n") || null;
    const longText = descriptions.map((description) => description.longText).filter(Boolean).join("\n") || null;
    const ordinalNumber = kind === "performanceDescription" ? childText(node, "PerfNo") : null;
    const label =
      (kind === "performanceDescription" ? childText(node, "PerfLbl") : null) ??
      (kind === "remark" ? "Hinweis" : "Ausführungsbeschreibung");
    addEntry({
      parentId,
      depth,
      kind,
      ordinalNumber,
      label,
      shortText,
      longText,
      quantity: null,
      quantitySplits: [],
      unit: null,
      positionType: null,
    });
  };

  const parseItem = (
    node: XmlNode,
    sourceKind: string,
    parentId: string | null,
    depth: number,
    numberParts: string[],
  ) => {
    const rNoPart = attribute(node, "RNoPart");
    if (!rNoPart) {
      issues.push({
        severity: "error",
        code: "missing_ordinal_number",
        message: "Eine GAEB-Position enthält keine Teil-Ordnungszahl und kann nicht eindeutig zugeordnet werden.",
      });
    }
    const fullNumber = [...numberParts, ...(rNoPart ? [rNoPart] : [])].join(".") || null;
    const description = firstChild(node, "Description");
    const texts = description ? extractDescription(description) : { shortText: null, longText: null };
    const label = texts.shortText ?? texts.longText ?? "Position ohne Beschreibung";
    const positionType = parsePositionType(node, sourceKind);
    const rawQuantity = childText(node, "Qty");
    let quantity: number | null = null;
    if (rawQuantity !== null) {
      if (!/^[+-]?\d+(?:\.\d+)?$/.test(rawQuantity)) {
        issues.push({
          severity: "error",
          code: "invalid_quantity",
          message: `Die Menge der Position „${fullNumber ?? label}“ ist ungültig.`,
        });
      } else {
        const parsedQuantity = Number(rawQuantity);
        if (!Number.isFinite(parsedQuantity) || parsedQuantity < 0) {
          issues.push({
            severity: "error",
            code: "invalid_quantity",
            message: `Die Menge der Position „${fullNumber ?? label}“ ist ungültig.`,
          });
        } else {
          quantity = parsedQuantity;
        }
      }
    }
    if (label === "Position ohne Beschreibung") {
      issues.push({
        severity: "warning",
        code: "missing_description",
        message: `Die Position „${fullNumber ?? "ohne Ordnungszahl"}“ enthält keinen Beschreibungstext.`,
      });
    }
    addEntry({
      parentId,
      depth,
      kind: "position",
      ordinalNumber: fullNumber,
      label,
      shortText: texts.shortText,
      longText: texts.longText,
      quantity,
      quantitySplits: [],
      unit: childText(node, "QU"),
      positionType,
    });
  };

  const parseItemlist = (
    itemlist: XmlNode,
    parentId: string | null,
    depth: number,
    numberParts: string[],
  ) => {
    for (const child of childNodes(itemlist)) {
      const name = nodeName(child)?.toLowerCase();
      if (name === "item" || name === "markupitem") {
        parseItem(child, name, parentId, depth, numberParts);
      } else if (name === "remark") {
        addTextEntry(child, "remark", parentId, depth);
      } else if (name === "perfdescr") {
        addTextEntry(child, "performanceDescription", parentId, depth);
      }
    }
  };

  const parseBody = (
    body: XmlNode,
    parentId: string | null,
    depth: number,
    numberParts: string[],
  ) => {
    for (const child of childNodes(body)) {
      const name = nodeName(child)?.toLowerCase();
      if (name === "boqctgy") {
        const rNoPart = attribute(child, "RNoPart");
        if (!rNoPart) {
          issues.push({
            severity: "error",
            code: "missing_heading_number",
            message: "Ein LV-Titel enthält keine Teil-Ordnungszahl.",
          });
        }
        const fullNumber = [...numberParts, ...(rNoPart ? [rNoPart] : [])].join(".") || null;
        const label = childText(child, "LblTx") ?? "Unbenannter LV-Titel";
        if (label === "Unbenannter LV-Titel") {
          issues.push({
            severity: "warning",
            code: "missing_heading_text",
            message: `Der LV-Titel „${fullNumber ?? "ohne Ordnungszahl"}“ enthält keinen Titeltext.`,
          });
        }
        const headingId = addEntry({
          parentId,
          depth,
          kind: "heading",
          ordinalNumber: fullNumber,
          label,
          shortText: label,
          longText: null,
          quantity: null,
          quantitySplits: [],
          unit: null,
          positionType: null,
        });
        const categoryBody = firstChild(child, "BoQBody");
        if (categoryBody) {
          parseBody(categoryBody, headingId, depth + 1, rNoPart ? [...numberParts, rNoPart] : numberParts);
        }
      } else if (name === "itemlist") {
        parseItemlist(child, parentId, depth, numberParts);
      } else if (name === "remark") {
        addTextEntry(child, "remark", parentId, depth);
      } else if (name === "perfdescr") {
        addTextEntry(child, "performanceDescription", parentId, depth);
      }
    }
  };

  for (const boq of boqs) {
    const info = firstChild(boq, "BoQInfo");
    const label = info
      ? childText(info, "LblBoQ") ?? childText(info, "Name")
      : null;
    let parentId: string | null = null;
    let depth = 0;
    if (label) {
      parentId = addEntry({
        parentId: null,
        depth: 0,
        kind: "heading",
        ordinalNumber: null,
        label,
        shortText: label,
        longText: null,
        quantity: null,
        quantitySplits: [],
        unit: null,
        positionType: null,
      });
      depth = 1;
    }
    const body = firstChild(boq, "BoQBody");
    if (body) parseBody(body, parentId, depth, []);
  }

  if (entries.length === 0) {
    throw new GaebX83Error("Im Leistungsverzeichnis wurden keine Titel oder Positionen gefunden.");
  }

  const projectInfo = firstChild(root, "PrjInfo");
  const awardInfo = firstChild(award, "AwardInfo");
  const document: StoredGaebDocument = {
    version: "3.3",
    schemaDate: gaebInfo ? childText(gaebInfo, "VersDate") : null,
    phase: "83",
    projectName: projectInfo ? childText(projectInfo, "NamePrj") : null,
    projectNumber: projectInfo ? childText(projectInfo, "PrjID") : null,
    currency:
      (projectInfo ? childText(projectInfo, "Cur") : null) ??
      (awardInfo ? childText(awardInfo, "Cur") : null),
    openingDate: parseIsoDate(
      awardInfo ? childText(awardInfo, "OpenDate") : null,
      "Eröffnungstermin",
      issues,
    ),
    constructionStartDate: parseIsoDate(
      awardInfo ? childText(awardInfo, "CnstStart") : null,
      "Baubeginn",
      issues,
    ),
    constructionFinishDate: parseIsoDate(
      awardInfo ? childText(awardInfo, "CnstEnd") : null,
      "Bauende",
      issues,
    ),
    entries,
  };

  return { document, issues };
}
