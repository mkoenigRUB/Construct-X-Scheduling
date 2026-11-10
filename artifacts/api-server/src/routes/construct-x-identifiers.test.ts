import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import express from "express";
import test from "node:test";
import constructXIdentifiersRouter from "./construct-x-identifiers.ts";

const projectId = "project-123";
const taskUid = "activity-7";
const iri = `https://www.construct-x.org/id/project/${projectId}/activity/${taskUid}`;

async function startServer(): Promise<{ server: Server; baseUrl: string }> {
  const app = express();
  app.use("/api", constructXIdentifiersRouter);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not start.");
  return { server, baseUrl: `http://127.0.0.1:${address.port}/api` };
}

test("activity identifier opens as a human-readable page", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const response = await fetch(`${baseUrl}/id/project/${projectId}/activity/${taskUid}`, {
    headers: { Accept: "text/html" },
  });
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
  assert.equal(response.headers.get("cache-control"), "public, max-age=300");
  assert.equal(response.headers.get("vary"), "Accept");
  assert.ok(html.includes(`<link rel="canonical" href="${iri}">`));
  assert.ok(html.includes("Construct-X activity identifier"));
  assert.ok(html.includes("This page does not publish schedule details."));
});

test("activity identifier supports a stable JSON-LD representation", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const response = await fetch(`${baseUrl}/id/project/${projectId}/activity/${taskUid}`, {
    headers: { Accept: "application/ld+json" },
  });
  const body = await response.json() as Record<string, unknown>;

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^application\/ld\+json/);
  assert.equal(body["@id"], iri);
  assert.equal(body["@type"], "Activity");
  assert.equal(body["identifier"], taskUid);
  assert.deepEqual(body["@context"], {
    "@vocab": "https://www.construct-x.org/ontology/construction-schedule#",
  });
  assert.equal(response.headers.get("link"), '<https://www.construct-x.org/ontology/construction-schedule#Activity>; rel="type"');
});

test("activity identifiers are encoded in the returned canonical IRI", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });

  const response = await fetch(`${baseUrl}/id/project/project%3Cunsafe%3E/activity/task%3Cunsafe%3E`, {
    headers: { Accept: "application/ld+json" },
  });
  const body = await response.json() as Record<string, unknown>;

  assert.equal(response.status, 200);
  assert.equal(body["@id"], "https://www.construct-x.org/id/project/project%3Cunsafe%3E/activity/task%3Cunsafe%3E");
});
