import type { GaebDocument } from "@workspace/api-client-react";
import { ClipboardList } from "lucide-react";
import { GaebEntryTree } from "@/components/gaeb-entry-tree";

export function GaebStructureCard({
  projectName,
  document,
  sourceFileName,
  importedAt,
}: {
  projectName: string;
  document: GaebDocument | null;
  sourceFileName: string | null;
  importedAt: string | null;
}) {
  const entries = document?.entries ?? [];
  const titleCount = entries.filter((entry) => entry.kind === "heading").length;
  const positionCount = entries.filter((entry) => entry.kind === "position").length;
  const importedDate = importedAt
    ? new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(new Date(importedAt))
    : null;

  return (
    <section className="structure-card structure-gaeb" aria-label="Leistungsverzeichnis">
      <div className="structure-card-head">
        <div className="structure-icon"><ClipboardList size={18} /></div>
        <div>
          <span className="eyebrow">GAEB-LEISTUNGSVERZEICHNIS</span>
          <h3>{document?.projectName || projectName}</h3>
          <p>
            {document
              ? `GAEB DA XML ${document.version} · X${document.phase}`
              : "Importieren Sie oben eine GAEB-X83-Datei."}
          </p>
        </div>
      </div>
      {document ? (
        <>
          <div className="structure-toolbar gaeb-structure-meta">
            <span><b>{positionCount}</b> {positionCount === 1 ? "Position" : "Positionen"}</span>
            <span><b>{titleCount}</b> LV-Titel</span>
          </div>
          {(sourceFileName || importedDate) && (
            <p className="gaeb-structure-source">
              {[sourceFileName, importedDate ? `Importiert ${importedDate}` : null].filter(Boolean).join(" · ")}
            </p>
          )}
          <GaebEntryTree entries={entries} title="Titel und Positionen" testId="saved-gaeb-tree" />
        </>
      ) : (
        <div className="structure-empty gaeb-structure-empty" data-testid="saved-gaeb-empty">
          <ClipboardList size={17} />
          <span>Noch kein Leistungsverzeichnis importiert.</span>
        </div>
      )}
    </section>
  );
}
