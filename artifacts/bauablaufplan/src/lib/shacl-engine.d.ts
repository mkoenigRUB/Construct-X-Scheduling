declare module "shacl-engine/Validator.js" {
  type TermLike = {
    value: string;
    termType?: string;
  };

  type PathListLike = {
    term?: TermLike;
    terms?: TermLike[];
  };

  export type ShaclValidationResult = {
    message?: Array<{ value: string; language?: string }>;
    focusNode?: PathListLike;
    path?: PathListLike;
  };

  export type ShaclValidationReport = {
    conforms: boolean;
    results: ShaclValidationResult[];
  };

  export default class Validator {
    constructor(
      shapes: unknown,
      options: {
        factory: unknown;
        validations?: Map<unknown, unknown>;
        targetResolvers?: Map<unknown, unknown>;
      },
    );
    validate(data: { dataset: unknown }): Promise<ShaclValidationReport>;
  }
}

declare module "shacl-engine/sparql.js" {
  export const validations: Map<unknown, unknown>;
  export const targetResolvers: Map<unknown, unknown>;
}
