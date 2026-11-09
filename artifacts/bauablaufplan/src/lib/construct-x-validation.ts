import { DataFactory, Parser, Store } from "n3";
import Validator, { type ShaclValidationResult } from "shacl-engine/Validator.js";
import { targetResolvers, validations } from "shacl-engine/sparql.js";
import { bindingsToObject, select as executeShaclSparql } from "shacl-engine/lib/sparql.js";
import type { ConstructXPlanningContext } from "./construct-x-export.ts";

const PREFIXES: Record<string, string> = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  owl: "http://www.w3.org/2002/07/owl#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  dcterms: "http://purl.org/dc/terms/",
  dcat: "http://www.w3.org/ns/dcat#",
  prov: "http://www.w3.org/ns/prov#",
  "conx-cs": "https://www.construct-x.org/ontology/construction-schedule#",
  "conx-bs": "https://www.construct-x.org/ontology/breakdown-structure#",
  "conx-gaeb": "https://www.construct-x.org/ontology/gaeb-boq#",
  "conx-cpr": "https://www.construct-x.org/ontology/construction-progress-report#",
  "conx-sbl": "https://www.construct-x.org/ontology/schedule-breakdown-link#",
  "conx-sbq": "https://www.construct-x.org/ontology/schedule-boq-link#",
  "conx-sprl": "https://www.construct-x.org/ontology/schedule-progress-report-link#",
};

const SH = "http://www.w3.org/ns/shacl#";
const RESOURCE_PROPERTIES = new Set([
  "dcterms:conformsTo",
  "prov:wasDerivedFrom",
  "conx-cs:hasActivity",
  "conx-cs:hasMilestone",
  "conx-cs:isSubActivityOf",
  "conx-cs:hasSubActivity",
  "conx-cs:hasPredecessor",
  "conx-cs:hasSuccessor",
  "conx-cs:hasStatus",
  "conx-cs:relationshipType",
  "conx-bs:hasNode",
  "conx-bs:hasRootNode",
  "conx-bs:isSubNodeOf",
  "conx-sbl:usesWorkBreakdownStructure",
  "conx-sbl:usesLocationBreakdownStructure",
  "conx-sbl:isClassifiedByWBSNode",
  "conx-sbl:isPerformedIn",
  "conx-sbq:usesBillOfQuantities",
  "conx-sbq:isAssignedToActivity",
  "conx-gaeb:hasRootSection",
  "conx-gaeb:hasSubSection",
  "conx-gaeb:hasDirectItem",
  "conx-gaeb:isRootSectionOf",
  "conx-gaeb:isSubSectionOf",
  "conx-gaeb:belongsToSection",
  "conx-gaeb:isDirectItemOf",
  "conx-gaeb:hasQuantitySplit",
  "conx-gaeb:isQuantitySplitOf",
  "conx-sprl:reportsOnActivity",
  "conx-cpr:activityStatus",
]);

export type ConstructXValidationResult = {
  conforms: boolean;
  issues: string[];
  totalIssues: number;
};

export type ConstructXValidationSources = Record<string, string>;

const validatorCache = new WeakMap<ConstructXValidationSources, Validator>();

function expandIri(value: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  const separator = value.indexOf(":");
  if (separator < 1) throw new Error(`Unbekanntes Construct-X-Kürzel: ${value}`);
  const prefix = value.slice(0, separator);
  const namespace = PREFIXES[prefix];
  if (!namespace) throw new Error(`Nicht unterstütztes IRI-Präfix „${prefix}“ im SHACL-Export.`);
  return `${namespace}${value.slice(separator + 1)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toRdfObject(value: unknown, predicateKey: string) {
  if (isRecord(value) && "value" in value) {
    const lexicalValue = String(value.value);
    if (typeof value.language === "string") {
      return DataFactory.literal(lexicalValue, value.language);
    }
    if (typeof value.datatype === "string") {
      return DataFactory.literal(lexicalValue, DataFactory.namedNode(expandIri(value.datatype)));
    }
    return DataFactory.literal(lexicalValue);
  }
  if (typeof value === "string") {
    return RESOURCE_PROPERTIES.has(predicateKey)
      ? DataFactory.namedNode(expandIri(value))
      : DataFactory.literal(value);
  }
  if (typeof value === "boolean") {
    return DataFactory.literal(String(value), DataFactory.namedNode(`${PREFIXES.xsd}boolean`));
  }
  if (typeof value === "number") {
    const datatype = predicateKey === "conx-gaeb:levelNumber" ? "positiveInteger" : "decimal";
    return DataFactory.literal(String(value), DataFactory.namedNode(`${PREFIXES.xsd}${datatype}`));
  }
  throw new Error(`Ein Wert von „${predicateKey}“ lässt sich nicht als RDF-Term abbilden.`);
}

export function createConstructXRdfDataset(context: ConstructXPlanningContext) {
  const dataset = new Store();
  const rdfType = DataFactory.namedNode(`${PREFIXES.rdf}type`);
  for (const entity of context.content.entities) {
    const subject = DataFactory.namedNode(entity.id);
    const types = Array.isArray(entity.type) ? entity.type : [entity.type];
    for (const type of types) {
      dataset.addQuad(subject, rdfType, DataFactory.namedNode(expandIri(type)));
    }
    for (const [predicateKey, rawValue] of Object.entries(entity)) {
      if (predicateKey === "id" || predicateKey === "type") continue;
      const predicate = DataFactory.namedNode(expandIri(predicateKey));
      const values = Array.isArray(rawValue) ? rawValue : [rawValue];
      for (const value of values) {
        dataset.addQuad(subject, predicate, toRdfObject(value, predicateKey));
      }
    }
  }
  return dataset;
}

function describeIssue(issue: ShaclValidationResult): string {
  const focusNode = issue.focusNode?.term?.value
    ?? issue.focusNode?.terms?.[0]?.value
    ?? "";
  const message = issue.message?.find((entry) => entry.language === "de")?.value
    ?? issue.message?.[0]?.value
    ?? "Eine SHACL-Regel wurde verletzt.";
  return focusNode ? `${focusNode}: ${message}` : message;
}

function getValidator(shapeSources: ConstructXValidationSources): Validator {
  const cached = validatorCache.get(shapeSources);
  if (cached) return cached;
  const parser = new Parser({ format: "text/turtle" });
  const shapes = new Store();
  for (const [profileName, turtle] of Object.entries(shapeSources)) {
    if (!turtle.trim()) throw new Error(`Das SHACL-Profil „${profileName}“ ist leer.`);
    shapes.addQuads(parser.parse(turtle));
  }
  const normalizedShapes = separateNodeShapeSparqlConstraints(shapes);
  const profileValidations = new Map(validations);
  profileValidations.set(DataFactory.namedNode(`${SH}sparql`), compileConstructXSparql);
  const validator = new Validator(normalizedShapes, {
    factory: DataFactory,
    validations: profileValidations,
    targetResolvers,
  });
  validatorCache.set(shapeSources, validator);
  return validator;
}

function compileConstructXSparql(shape: any) {
  const constraints = [...shape.sparql];
  return {
    generic: async (context: any) => {
      const focusNode = context.focusNode.term;
      if (focusNode?.termType !== "NamedNode") {
        throw new Error("Das SHACL-Profil kann nur benannte Construct-X-Entitäten prüfen.");
      }

      for (const constraint of constraints) {
        const select = constraint.out([DataFactory.namedNode(`${SH}select`)]).term?.value;
        if (!select) throw new Error("Ein offizielles Construct-X-SHACL-Profil enthält keine SELECT-Regel.");
        if (!/\bWHERE\s*\{/i.test(select)) {
          throw new Error("Eine offizielle Construct-X-SHACL-Regel hat keine WHERE-Klausel.");
        }
        // Use a VALUES clause instead of shacl-engine's initial binding: Comunica
        // rejects pre-bound focus variables in GROUP BY queries in the GAEB profile.
        const query = select
          .replace(/\$this\b/g, "?this")
          .replace(
            /(\bWHERE\s*\{)/i,
            (where: string) => `${where}\n  VALUES ?this { <${focusNode.value}> }`,
          );
        const rows = await executeShaclSparql({
          bindings: [],
          dataset: context.focusNode.dataset,
          factory: context.factory,
          query,
        });

        for (const row of rows) {
          context.violation(DataFactory.namedNode(`${SH}SPARQLConstraintComponent`), {
            args: bindingsToObject(row),
            message: constraint.out([DataFactory.namedNode(`${SH}message`)]).terms,
            source: constraint.terms,
            value: context.focusNode.node([focusNode]),
          });
        }
      }
    },
  };
}

function separateNodeShapeSparqlConstraints(shapes: Store): Store {
  // Keep the upstream SHACL rules intact; normalize only the in-memory graph for
  // shacl-engine/Comunica, which merges multiple sh:sparql clauses on one shape
  // and cannot bind $this when it remains in GROUP BY and SELECT.
  const shacl = "http://www.w3.org/ns/shacl#";
  const rdfType = DataFactory.namedNode(`${PREFIXES.rdf}type`);
  const nodeShape = DataFactory.namedNode(`${shacl}NodeShape`);
  const sparqlPredicate = DataFactory.namedNode(`${shacl}sparql`);
  const sharedPredicates = [
    rdfType,
    ...[
      "targetClass",
      "targetNode",
      "targetSubjectsOf",
      "targetObjectsOf",
      "target",
      "severity",
      "message",
      "deactivated",
      "label",
      "description",
      "group",
      "order",
    ].map((localName) => DataFactory.namedNode(`${shacl}${localName}`)),
  ];
  const normalized = new Store([...shapes]);
  const selectPredicate = DataFactory.namedNode(`${shacl}select`);
  for (const select of normalized.getQuads(null, selectPredicate, null, null)) {
    if (select.object.termType !== "Literal") continue;
    const originalQuery = select.object.value;
    let remainingGroupVariables = "";
    const queryWithoutBoundFocusGroup = originalQuery.replace(
      /^\s*GROUP\s+BY\s+\$this(?:\s+(.+?))?\s*$/gim,
      (_line, remaining: string | undefined) => {
        remainingGroupVariables = remaining?.trim() ?? "";
        return remainingGroupVariables ? `GROUP BY ${remainingGroupVariables}` : "";
      },
    );
    const query = queryWithoutBoundFocusGroup === originalQuery
      ? originalQuery
      : queryWithoutBoundFocusGroup.replace(
        /(\bSELECT\s+)\$this(?=\s+WHERE\b)/i,
        (_projection, selectKeyword: string) =>
          `${selectKeyword}${remainingGroupVariables || "*"}`,
      );
    if (query !== select.object.value) {
      normalized.removeQuad(select);
      normalized.addQuad(select.subject, selectPredicate, DataFactory.literal(query), select.graph);
    }
  }
  const subjects = new Map(
    shapes.getQuads(null, sparqlPredicate, null, null)
      .map((quad) => [quad.subject.value, quad.subject]),
  );

  for (const shape of subjects.values()) {
    if (shapes.countQuads(shape, rdfType, nodeShape, null) === 0) continue;
    const constraints = normalized.getQuads(shape, sparqlPredicate, null, null);
    if (constraints.length < 2) continue;

    for (const constraint of constraints) normalized.removeQuad(constraint);
    for (const constraint of constraints) {
      const independentShape = DataFactory.blankNode();
      for (const predicate of sharedPredicates) {
        for (const metadata of normalized.getQuads(shape, predicate, null, null)) {
          normalized.addQuad(independentShape, metadata.predicate, metadata.object, metadata.graph);
        }
      }
      normalized.addQuad(independentShape, rdfType, nodeShape);
      normalized.addQuad(independentShape, sparqlPredicate, constraint.object, constraint.graph);
    }
  }
  return normalized;
}

export async function validateConstructXPlanningContext(
  context: ConstructXPlanningContext,
  shapeSources: ConstructXValidationSources,
): Promise<ConstructXValidationResult> {
  if (!Object.keys(shapeSources).length) {
    throw new Error("Die offiziellen Construct-X-SHACL-Profile konnten nicht geladen werden.");
  }
  const validator = getValidator(shapeSources);
  const report = await validator.validate({ dataset: createConstructXRdfDataset(context) });
  return {
    conforms: report.conforms,
    issues: report.results.slice(0, 8).map(describeIssue),
    totalIssues: report.results.length,
  };
}
