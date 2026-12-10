import { useState } from "react";
import { ChevronRight } from "lucide-react";

type JsonPreviewMode = "structure" | "json";

const TOKEN_PATTERN = /"(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}[\],:]/g;

function getTokenClass(token: string): string {
  if (/^"(?:\\.|[^"\\])*"\s*:$/.test(token)) return "json-token-key";
  if (token.startsWith('"')) return "json-token-string";
  if (token === "true" || token === "false") return "json-token-boolean";
  if (token === "null") return "json-token-null";
  if (/^-?\d/.test(token)) return "json-token-number";
  return "json-token-punctuation";
}

function HighlightedJson({ source }: { source: string }) {
  const pieces: Array<{ text: string; className?: string }> = [];
  let previousEnd = 0;
  for (const match of source.matchAll(TOKEN_PATTERN)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > previousEnd) pieces.push({ text: source.slice(previousEnd, index) });
    pieces.push({ text: token, className: getTokenClass(token) });
    previousEnd = index + token.length;
  }
  if (previousEnd < source.length) pieces.push({ text: source.slice(previousEnd) });

  return (
    <pre className="construct-x-json-code" data-testid="construct-x-json-preview-code">
      <code>{pieces.map((piece, index) => (
        <span className={piece.className} key={`${index}-${piece.text.slice(0, 12)}`}>{piece.text}</span>
      ))}</code>
    </pre>
  );
}

function JsonTreeNode({ label, value, depth = 0 }: {
  label: string;
  value: unknown;
  depth?: number;
}) {
  const isArray = Array.isArray(value);
  const isObject = value !== null && typeof value === "object";
  const entries: Array<[string, unknown]> = isArray
    ? value.map((item, index) => [`[${index}]`, item])
    : isObject
      ? Object.entries(value as Record<string, unknown>)
      : [];
  const isContainer = isObject;
  const [expanded, setExpanded] = useState(() => depth < 2 && !isArray);

  if (!isContainer) {
    const valueType = value === null ? "null" : typeof value;
    const tokenClass = valueType === "string"
      ? "json-token-string"
      : valueType === "number"
        ? "json-token-number"
        : valueType === "boolean"
          ? "json-token-boolean"
          : "json-token-null";
    return (
      <div className="construct-x-json-leaf">
        <span className="construct-x-json-tree-key">{label}</span>
        <span className="construct-x-json-tree-colon">:</span>
        <span className={tokenClass}>{JSON.stringify(value)}</span>
      </div>
    );
  }

  const opening = isArray ? "[" : "{";
  const closing = isArray ? "]" : "}";
  const summary = isArray ? `Array · ${entries.length}` : `Objekt · ${entries.length}`;
  return (
    <div className="construct-x-json-node">
      <button
        type="button"
        className="construct-x-json-node-toggle"
        onClick={() => setExpanded((current) => !current)}
        aria-expanded={expanded}
        aria-label={`${expanded ? "Einklappen" : "Aufklappen"}: ${label}`}
      >
        <ChevronRight size={12} className={expanded ? "expanded" : ""}/>
        <span className="construct-x-json-tree-key">{label}</span>
        <span className="json-token-punctuation">{opening}</span>
        <small>{summary}</small>
        {!expanded && <span className="json-token-punctuation">{closing}</span>}
      </button>
      {expanded && entries.length > 0 && (
        <div className="construct-x-json-tree-children">
          {entries.map(([childLabel, childValue]) => (
            <JsonTreeNode
              key={`${label}-${childLabel}`}
              label={isArray ? childLabel : JSON.stringify(childLabel)}
              value={childValue}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
      {expanded && entries.length === 0 && (
        <span className="construct-x-json-empty">{opening}{closing}</span>
      )}
    </div>
  );
}

export function ConstructXJsonPreview({
  source,
  redactedInternalValues = false,
}: {
  source: string;
  redactedInternalValues?: boolean;
}) {
  const [mode, setMode] = useState<JsonPreviewMode>("structure");
  const parsedValue = JSON.parse(source) as unknown;

  return (
    <section className="construct-x-json-preview" aria-label="JSON-Vorschau">
      <div className="construct-x-json-preview-heading">
        <div>
          <b>Datenvorschau</b>
          <span>{redactedInternalValues ? "Interne Absenderdaten sind ausgeblendet." : "Vorschau des exakten Inhalts, der heruntergeladen wird"}</span>
        </div>
        <div className="construct-x-json-preview-modes" role="tablist" aria-label="Vorschauformat">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "structure"}
            className={mode === "structure" ? "selected" : ""}
            onClick={() => setMode("structure")}
            data-testid="button-json-preview-structure"
          >
            Struktur
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "json"}
            className={mode === "json" ? "selected" : ""}
            onClick={() => setMode("json")}
            data-testid="button-json-preview-source"
          >
            JSON
          </button>
        </div>
      </div>
      {mode === "structure" ? (
        <div className="construct-x-json-tree" data-testid="construct-x-json-preview">
          <JsonTreeNode label="root" value={parsedValue}/>
        </div>
      ) : (
        <HighlightedJson source={source}/>
      )}
    </section>
  );
}
