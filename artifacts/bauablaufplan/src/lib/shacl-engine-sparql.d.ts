declare module "shacl-engine/lib/sparql.js" {
  export function bindingsToObject(row: unknown): Record<string, unknown>;
  export function select(options: {
    bindings: unknown[];
    dataset: unknown;
    factory: unknown;
    query: string;
  }): Promise<unknown[]>;
}
