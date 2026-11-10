import { Router, type IRouter } from "express";
import { constructXTaskIri } from "../lib/construct-x-task-iri.ts";

const CONSTRUCTION_SCHEDULE_VOCABULARY =
  "https://www.construct-x.org/ontology/construction-schedule#";

const router: IRouter = Router();

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function identifierPage(iri: string, projectId: string, taskUid: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Construct-X activity identifier</title>
    <link rel="canonical" href="${escapeHtml(iri)}">
    <link rel="alternate" type="application/ld+json" href="${escapeHtml(iri)}">
  </head>
  <body>
    <main>
      <h1>Construct-X activity identifier</h1>
      <p>This permanent URI identifies a construction-schedule activity. This page does not publish schedule details.</p>
      <dl>
        <dt>Project identifier</dt><dd>${escapeHtml(projectId)}</dd>
        <dt>Activity identifier</dt><dd>${escapeHtml(taskUid)}</dd>
      </dl>
      <p><a href="${escapeHtml(iri)}">${escapeHtml(iri)}</a></p>
    </main>
  </body>
</html>`;
}

router.get(
  "/id/project/:projectId/activity/:taskUid",
  (req, res): void => {
    const { projectId, taskUid } = req.params;
    const iri = constructXTaskIri(projectId, taskUid);
    const representation = {
      "@context": {
        "@vocab": CONSTRUCTION_SCHEDULE_VOCABULARY,
      },
      "@id": iri,
      "@type": "Activity",
      identifier: taskUid,
    };

    res
      .status(200)
      .set({
        "Cache-Control": "public, max-age=300",
        Link: `<${CONSTRUCTION_SCHEDULE_VOCABULARY}Activity>; rel="type"`,
      })
      .vary("Accept");

    const acceptedType = req.accepts(["html", "application/ld+json", "json"]);
    if (acceptedType === "application/ld+json" || acceptedType === "json") {
      res.type(acceptedType === "json" ? "application/json" : "application/ld+json");
      res.send(JSON.stringify(representation));
      return;
    }
    if (acceptedType === "html") {
      res.type("html").send(identifierPage(iri, projectId, taskUid));
      return;
    }

    res.status(406).type("text").send("Supported formats: text/html, application/ld+json, application/json");
  },
);

export default router;
