import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

type CdpMessage = { id?: number; result?: unknown; error?: { message: string } };

const projectId = "00000000-0000-4000-8000-000000000001";

function task(uid: string, name: string, outlineLevel: number, isSummary = false) {
  return {
    uid,
    id: uid,
    outlineNumber: uid,
    outlineLevel,
    name,
    startDate: "2026-01-01",
    finishDate: "2026-01-02",
    durationDays: 1,
    percentComplete: 0,
    isMilestone: false,
    isSummary,
    predecessorUids: [],
    wbsNodeId: null,
    lbsNodeId: null,
    gaebAllocations: [],
  };
}

async function getPort(): Promise<number> {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not reserve a local port");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve()),
  );
  return address.port;
}

async function waitFor<T>(
  read: () => Promise<T>,
  predicate: (value: T) => boolean,
  description: string,
  timeoutMs = 20_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastValue: T | undefined;
  while (Date.now() < deadline) {
    try {
      lastValue = await read();
      if (predicate(lastValue)) return lastValue;
    } catch {
      // The app or browser may still be starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${description}. Last value: ${String(lastValue)}`);
}

test("Task editor saves changes and shows them again after a full page reload", { timeout: 90_000 }, async () => {
  const chromePath = process.env.CHROME_BIN || "/repl/tools/bin/chromium";
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), "bauablaufplan-ui-test-"));
  const webPort = await getPort();
  const debugPort = await getPort();
  const initialPlan = {
    project: {
      id: projectId,
      name: "UI-Testprojekt",
      projectCode: "UI-TEST",
      location: null,
      taskCount: 5,
      startDate: "2026-01-01",
      finishDate: "2026-01-02",
      sourceFileName: "test.xml",
      importedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      scheduleRevision: "1".repeat(64),
      contractors: [{
        id: "ruhr-tga",
        name: "Ruhr TGA Technik GmbH",
        trades: ["TGA-Rohinstallation", "Leitungs- und Trassenbau"],
        bpn: "BPNL000000000AAA",
        taskUids: ["a"],
      }, {
        id: "west-elektro",
        name: "Westfalen Elektroinstallation GmbH",
        trades: ["Elektroinstallation"],
        bpn: "BPNL000000000BBB",
        taskUids: ["a"],
      }],
    },
    tasks: [
      task("a", "Montage", 1),
      {
        ...task("b", "Abnahme", 1),
        earliestStart: "2026-01-01T08:00:00Z",
        earliestFinish: "2026-01-02T16:00:00Z",
        latestStart: "2026-01-04T08:00:00Z",
        latestFinish: "2026-01-05T16:00:00Z",
        wbsNodeId: "psp-2-child",
        lbsNodeId: "lbs-2-child",
        gaebAllocations: [{ splitId: "split-filter-b", quantity: 1 }],
        predecessorUids: ["a"],
        predecessorRelationships: [{
          predecessorUid: "a",
          relationshipType: "FinishToStart",
          lag: "P2D",
        }],
      },
      task("group", "Gebäudeausbau", 1, true),
      {
        ...task("c", "Boden vorbereiten", 2),
        predecessorUids: ["b"],
        predecessorRelationships: [{
          predecessorUid: "b",
          relationshipType: "StartToStart",
          lag: "P1D",
        }],
      },
      {
        ...task("d", "Boden einbauen", 2),
        predecessorUids: ["b"],
        predecessorRelationships: [{
          predecessorUid: "b",
          relationshipType: "FinishToFinish",
          lag: "P3D",
        }],
      },
    ],
    wbsNodes: [
      { id: "psp-1", name: "Rohbau", parentId: null },
      { id: "psp-1-child", name: "Baustelleneinrichtung", parentId: "psp-1" },
      { id: "psp-2", name: "Technische Ausstattung", parentId: null },
      { id: "psp-2-child", name: "Abnahme", parentId: "psp-2" },
    ],
    lbsNodes: [
      { id: "lbs-1", name: "Gebäude A", parentId: null },
      { id: "lbs-1-child", name: "Erdgeschoss", parentId: "lbs-1" },
      { id: "lbs-2", name: "Gebäude B", parentId: null },
      { id: "lbs-2-child", name: "Obergeschoss", parentId: "lbs-2" },
    ],
    gaebDocument: {
      version: "3.3",
      schemaDate: "2024-04-04",
      phase: "83",
      projectName: "Test-Leistungsverzeichnis",
      projectNumber: null,
      currency: "EUR",
      openingDate: null,
      constructionStartDate: null,
      constructionFinishDate: null,
      entries: [
        {
          id: "bvbs-heading",
          parentId: null,
          depth: 0,
          sortOrder: 0,
          kind: "heading",
          ordinalNumber: "01",
          label: "Baustelleneinrichtung",
          shortText: "Baustelleneinrichtung",
          longText: null,
          quantity: null,
          quantitySplits: [],
          unit: null,
          positionType: null,
        },
        {
          id: "bvbs-position",
          parentId: "bvbs-heading",
          depth: 1,
          sortOrder: 1,
          kind: "position",
          ordinalNumber: "01.0010",
          label: "Einrichten der Baustelle",
          shortText: "Einrichten der Baustelle",
          longText: "Langtext der Testposition",
          quantity: 1,
          quantitySplits: [{ id: "split-eg", label: "Bereich EG", quantity: 1 }],
          unit: "psch",
          positionType: "standard",
        },
        {
          id: "bvbs-heading-filter",
          parentId: null,
          depth: 0,
          sortOrder: 2,
          kind: "heading",
          ordinalNumber: "02",
          label: "Abnahme",
          shortText: "Abnahme",
          longText: null,
          quantity: null,
          quantitySplits: [],
          unit: null,
          positionType: null,
        },
        {
          id: "bvbs-position-og",
          parentId: "bvbs-heading",
          depth: 1,
          sortOrder: 3,
          kind: "position",
          ordinalNumber: "01.0020",
          label: "Einrichten Obergeschoss",
          shortText: "Einrichten Obergeschoss",
          longText: null,
          quantity: 1,
          quantitySplits: [],
          unit: "psch",
          positionType: "standard",
        },
        {
          id: "bvbs-position-filter",
          parentId: "bvbs-heading-filter",
          depth: 1,
          sortOrder: 4,
          kind: "position",
          ordinalNumber: "01.0030",
          label: "Montageabschnitt",
          shortText: "Montageabschnitt",
          longText: null,
          quantity: 1,
          quantitySplits: [{ id: "split-filter-b", label: "Abnahmebereich", quantity: 1 }],
          unit: "psch",
          positionType: "standard",
        },
      ],
    },
    gaebSourceFileName: "bvbs-test.x83",
    gaebImportedAt: "2026-01-01T00:00:00.000Z",
  };
  const children: ChildProcess[] = [];
  let socket: WebSocket | undefined;
  let chromeLog = "";
  let cdpSequence = 0;
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();

  const send = (method: string, params: Record<string, unknown> = {}) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("Chromium debugging connection is closed"));
    }
    const id = ++cdpSequence;
    const result = new Promise<unknown>((resolve, reject) => pending.set(id, { resolve, reject }));
    socket.send(JSON.stringify({ id, method, params }));
    return result;
  };

  const evaluate = async <T>(expression: string): Promise<T> => {
    const response = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    }) as { result?: { value?: T }; exceptionDetails?: { text?: string } };
    if (response.exceptionDetails) {
      throw new Error(JSON.stringify(response.exceptionDetails) || "Browser evaluation failed");
    }
    return response.result?.value as T;
  };

  const waitForBrowser = (expression: string, description: string) =>
    waitFor(() => evaluate<boolean>(expression), Boolean, description);

  try {
    const webEntry = fileURLToPath(new URL("../../node_modules/.bin/vite", import.meta.url));
    const webServer = spawn(webEntry, [
      "--config",
      "vite.config.ts",
      "--host",
      "127.0.0.1",
      "--port",
      String(webPort),
    ], {
      cwd: process.cwd(),
      env: { ...process.env, PORT: String(webPort), BASE_PATH: "/", NODE_ENV: "test" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    children.push(webServer);
    webServer.stderr?.on("data", (chunk) => { chromeLog += chunk.toString(); });

    await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${webPort}/`);
      return response.ok;
    }, Boolean, "Vite preview server");

    const chrome = spawn(chromePath, [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--remote-allow-origins=*",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ], { stdio: ["ignore", "ignore", "pipe"] });
    children.push(chrome);
    chrome.stderr?.on("data", (chunk) => { chromeLog += chunk.toString(); });

    const version = await waitFor(async () => {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      return response.ok ? response.json() as Promise<{ webSocketDebuggerUrl: string }> : null;
    }, (value): value is { webSocketDebuggerUrl: string } => Boolean(value?.webSocketDebuggerUrl), "Chromium DevTools endpoint");
    assert.ok(version.webSocketDebuggerUrl);

    const targetResponse = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" });
    assert.equal(targetResponse.ok, true, "Chromium should create a page target");
    const target = await targetResponse.json() as { webSocketDebuggerUrl: string };
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await once(socket, "open");
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as CdpMessage;
      if (message.id === undefined) return;
      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id);
      if (message.error) waiting.reject(new Error(message.error.message));
      else waiting.resolve(message.result);
    });

    await send("Page.enable");
    await send("Runtime.enable");
    const initialJson = JSON.stringify(initialPlan);
    const mockScript = `
      const initialPlan = ${initialJson};
      const nextRevision = revision => String(Number.parseInt(revision[0], 16) + 1).repeat(64);
      const storageKey = "bauablaufplan-ui-test-plan";
      window.__testPlan = JSON.parse(localStorage.getItem(storageKey) || "null") || initialPlan;
      window.__requestLog = [];
      window.__itwoOptions = [
        { id: "10000000-0000-4000-8000-000000000001", name: "Campuslabor – Innenausbau Bochum", projectCode: "ITWO-10000000", location: "Bochum", taskCount: 5, startDate: "2026-01-01", finishDate: "2026-01-02", gaebSourceFileName: "campuslabor-innenausbau-bochum-10000000-lv.x83" },
        { id: "20000000-0000-4000-8000-000000000002", name: "Campuslabor – Labor- und Forschungsflächen", projectCode: "ITWO-20000000", location: "Bochum", taskCount: 5, startDate: "2026-01-01", finishDate: "2026-01-02", gaebSourceFileName: "campuslabor-labor-und-forschungsflachen-20000000-lv.x83" },
        { id: "30000000-0000-4000-8000-000000000003", name: "Campuslabor – Ausbau der drei Geschosse", projectCode: "ITWO-30000000", location: "Bochum", taskCount: 5, startDate: "2026-01-01", finishDate: "2026-01-02", gaebSourceFileName: "campuslabor-ausbau-der-drei-geschosse-30000000-lv.x83" },
      ];
      window.__createdItwoProject = null;
      window.__failNextTaskSave = true;
      window.__lastExportBlob = null;
      window.__lastExportName = null;
      window.__pendingExportBlob = null;
      window.__exportDownloads = [];
      URL.createObjectURL = blob => { window.__lastExportBlob = blob; window.__pendingExportBlob = blob; return "blob:construct-x-test"; };
      URL.revokeObjectURL = () => {};
      HTMLAnchorElement.prototype.click = function() {
        window.__lastExportName = this.download;
        window.__exportDownloads.push({ name: this.download, blob: window.__pendingExportBlob });
      };
      window.confirm = () => true;
      const originalFetch = window.fetch.bind(window);
      window.fetch = async (input, init = {}) => {
        const url = new URL(typeof input === "string" ? input : input.url, location.origin);
        const planPath = "/api/projects/${projectId}";
        if (url.pathname === "/api/session" && (!init.method || init.method === "GET")) {
          return Response.json({ id: "ui-test-user", email: "planner@example.invalid", fullName: "UI Test", isGlobalAdmin: true });
        }
        if (url.pathname === "/api/user-profile" && (!init.method || init.method === "GET")) {
          return Response.json({ senderBpn: "BPNL000000000AAA" });
        }
        if (url.pathname === "/api/projects" && (!init.method || init.method === "GET")) {
          return Response.json([{ ...initialPlan.project, sourceSystem: null, taskCount: initialPlan.tasks.length }]);
        }
        if (url.pathname === "/api/projects/itwo-connection/options" && (!init.method || init.method === "GET")) {
          return Response.json(window.__itwoOptions);
        }
        if (url.pathname === "/api/projects/itwo-connection" && init.method === "POST") {
          const body = JSON.parse(String(init.body || "{}"));
          window.__itwoCreateBody = body;
          window.__createdItwoProject = {
            ...initialPlan.project,
            id: "40000000-0000-4000-8000-000000000004",
            name: body.name,
            projectCode: "ITWO-40000000",
            sourceSystem: "rib-itwo-4.0",
            sourceFileName: null,
            importedAt: "2026-01-02T00:00:00.000Z",
            taskCount: initialPlan.tasks.length,
          };
          return Response.json(window.__createdItwoProject);
        }
        if (url.pathname === "/api/dashboard/summary" && (!init.method || init.method === "GET")) {
          return Response.json({
            projectCount: 1,
            importedPlanCount: 1,
            totalTaskCount: 5,
            milestoneCount: 1,
            recentProjects: [{ ...initialPlan.project, taskCount: 5 }],
            unansweredRequests: [{
              projectId: initialPlan.project.id,
              projectName: initialPlan.project.name,
              contractorId: "ruhr-tga",
              contractorName: "Ruhr TGA Technik GmbH",
              taskUid: "a",
              taskName: "Montage",
              startDate: "2026-01-01",
              finishDate: "2026-01-02",
            }],
            upcomingMilestones: [{
              projectId: initialPlan.project.id,
              projectName: initialPlan.project.name,
              taskUid: "milestone-1",
              taskName: "Abnahme und Inbetriebnahme des Laborgebäudes",
              date: "2026-03-25",
            }],
          });
        }
        if (init.method && init.method !== "GET") {
          window.__requestLog.push({ method: init.method, path: url.pathname, body: init.body || null });
        }
        const contractorTasksMatch = url.pathname.match(new RegExp("^" + planPath + "/contractors/([^/]+)/tasks$"));
        if (contractorTasksMatch && init.method === "PUT") {
          const body = JSON.parse(String(init.body || "{}"));
          const contractorId = contractorTasksMatch[1];
          const contractor = window.__testPlan.project.contractors.find(item => item.id === contractorId);
          if (!contractor) return Response.json({ error: "Auftragnehmer nicht gefunden." }, { status: 404 });
          if (JSON.stringify(contractor.taskUids || []) !== JSON.stringify(body.expectedTaskUids)) {
            return Response.json({ error: "Die Aktivitätszuordnung wurde inzwischen geändert." }, { status: 409 });
          }
          window.__testPlan.project.contractors = window.__testPlan.project.contractors.map(item =>
            item.id === contractorId ? { ...item, taskUids: body.taskUids } : item
          );
          localStorage.setItem(storageKey, JSON.stringify(window.__testPlan));
          return Response.json(window.__testPlan.project);
        }
        const coordinationMatch = url.pathname.match(new RegExp("^" + planPath + "/contractors/([^/]+)/tasks/in-coordination$"));
        if (coordinationMatch && init.method === "POST") {
          const body = JSON.parse(String(init.body || "{}"));
          const contractor = window.__testPlan.project.contractors.find(item => item.id === coordinationMatch[1]);
          if (!contractor || body.taskUids.some(uid => !(contractor.taskUids || []).includes(uid))) {
            return Response.json({ error: "Die Vorgänge sind diesem Unternehmen nicht zugeordnet." }, { status: 400 });
          }
          window.__testPlan.tasks = window.__testPlan.tasks.map(task =>
            body.taskUids.includes(task.uid) ? { ...task, coordinationStatus: "InCoordination" } : task
          );
          window.__testPlan.project.scheduleRevision = nextRevision(window.__testPlan.project.scheduleRevision);
          localStorage.setItem(storageKey, JSON.stringify(window.__testPlan));
          return Response.json(window.__testPlan);
        }
        if (url.pathname === planPath && (!init.method || init.method === "GET")) {
          return Response.json(window.__testPlan);
        }
        if (url.pathname === "/api/projects/40000000-0000-4000-8000-000000000004" && (!init.method || init.method === "GET")) {
          return Response.json({
            ...window.__testPlan,
            project: { ...window.__createdItwoProject, scheduleRevision: window.__testPlan.project.scheduleRevision },
          });
        }
        if (url.pathname === planPath + "/gaeb-entries" && init.method === "PUT") {
          const body = JSON.parse(String(init.body || "{}"));
          if (window.__forceConflict) {
            window.__forceConflict = false;
            return Response.json({ code: "SCHEDULE_CONFLICT", error: "Der Plan wurde inzwischen geändert." }, { status: 409 });
          }
          const splitIds = new Set(body.entries.flatMap(entry => entry.kind === "position" ? (entry.quantitySplits || []).map(split => split.id) : []));
          window.__testPlan = {
            ...window.__testPlan,
            project: { ...window.__testPlan.project, scheduleRevision: nextRevision(body.expectedRevision) },
            gaebDocument: { ...window.__testPlan.gaebDocument, entries: body.entries },
            tasks: window.__testPlan.tasks.map(task => ({
              ...task,
              gaebAllocations: (task.gaebAllocations || []).filter(allocation => splitIds.has(allocation.splitId)),
            })),
          };
          localStorage.setItem(storageKey, JSON.stringify(window.__testPlan));
          return Response.json(window.__testPlan);
        }
        if (url.pathname === planPath + "/structures/wbs" || url.pathname === planPath + "/structures/lbs") {
          const kind = url.pathname.endsWith("/wbs") ? "wbs" : "lbs";
          const body = JSON.parse(String(init.body || "{}"));
          window.__testPlan = {
            ...window.__testPlan,
            project: { ...window.__testPlan.project, scheduleRevision: nextRevision(window.__testPlan.project.scheduleRevision) },
            [kind === "wbs" ? "wbsNodes" : "lbsNodes"]: body.nodes,
            tasks: window.__testPlan.tasks.map(task => ({
              ...task,
              [kind === "wbs" ? "wbsNodeId" : "lbsNodeId"]: body.assignments[task.uid] || null,
            })),
          };
          localStorage.setItem(storageKey, JSON.stringify(window.__testPlan));
          return Response.json({ kind, nodes: body.nodes, assignments: body.assignments, scheduleRevision: window.__testPlan.project.scheduleRevision });
        }
        const taskPath = new RegExp("^" + planPath + "/tasks/([^/]+)$");
        const taskMatch = url.pathname.match(taskPath);
        if (taskMatch && init.method === "PATCH") {
          const body = JSON.parse(String(init.body || "{}"));
          if (window.__failNextTaskSave) {
            window.__failNextTaskSave = false;
            return Response.json({ error: "Simulierter Speicherfehler" }, { status: 500 });
          }
          if (window.__forceConflict) {
            window.__forceConflict = false;
            return Response.json({ code: "SCHEDULE_CONFLICT", error: "Der Plan wurde inzwischen geändert." }, { status: 409 });
          }
          const { wbsStructure, lbsStructure, expectedRevision, ...taskProperties } = body;
          for (const [kind, structure] of [["wbs", wbsStructure], ["lbs", lbsStructure]]) {
            if (!structure) continue;
            window.__testPlan[kind === "wbs" ? "wbsNodes" : "lbsNodes"] = structure.nodes;
            window.__testPlan.tasks = window.__testPlan.tasks.map(task => ({
              ...task,
              [kind === "wbs" ? "wbsNodeId" : "lbsNodeId"]: structure.assignments[task.uid] || null,
            }));
          }
          window.__testPlan = {
            ...window.__testPlan,
            project: { ...window.__testPlan.project, scheduleRevision: nextRevision(expectedRevision) },
            tasks: window.__testPlan.tasks.map(task => task.uid === taskMatch[1] ? { ...task, ...taskProperties } : task),
          };
          localStorage.setItem(storageKey, JSON.stringify(window.__testPlan));
          return Response.json(window.__testPlan);
        }
        return originalFetch(input, init);
      };
    `;
    await send("Page.addScriptToEvaluateOnNewDocument", { source: mockScript });
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${webPort}/` });
    try {
      await waitForBrowser(
        `document.querySelector('[data-testid="unanswered-request-${projectId}-ruhr-tga-a"]') !== null`,
        "the dashboard's unanswered contractor request",
      );
    } catch (error) {
      const diagnostics = await evaluate<{ href: string; readyState: string; body: string; requests: unknown[] }>(`({
        href: location.href,
        readyState: document.readyState,
        body: document.body.innerText.slice(0, 1400),
        requests: window.__requestLog,
      })`);
      throw new Error(`${error instanceof Error ? error.message : String(error)}\\n${JSON.stringify(diagnostics)}\\n${chromeLog}`);
    }
    assert.equal(
      await evaluate<boolean>(`(() => {
        const panel = document.querySelector('[data-testid="unanswered-requests-panel"]');
        return panel?.textContent.includes("Montage")
          && panel.textContent.includes("Ruhr TGA Technik GmbH")
          && !document.body.textContent.includes("ALS NÄCHSTES")
          && document.querySelector(".milestone-panel") === null;
      })()`),
      true,
      "the overview should replace upcoming milestones with unanswered contractor requests",
    );
    await send("Page.navigate", {
      url: `http://127.0.0.1:${webPort}/projects/${projectId}`,
    });
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-task-a"]') !== null`,
      "the project schedule",
    );
    await waitForBrowser(
      `document.querySelector('[data-testid="saved-gaeb-tree"]') !== null`,
      "the saved GAEB hierarchy",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="contractor-card-ruhr-tga"]')?.textContent.includes("BPNL000000000AAA") || false`),
      true,
      "the contractor card should show the saved BPN",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="contractor-card-ruhr-tga"]')?.textContent.toLowerCase().includes("dummy") || false`),
      false,
      "the contractor BPN should not be labelled as a dummy",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-contractor-ruhr-tga"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="contractor-activity-a"]') !== null`,
      "the contractor's assigned activity tile",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-assign-contractor-ruhr-tga"]').disabled`),
      true,
      "assignment must be unavailable before selecting activities",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-export-gantt-b"]').click()`);
    await evaluate(`document.querySelector('[data-testid="checkbox-export-gantt-group"]').click()`);
    assert.equal(
      await evaluate<boolean>(`!document.querySelector('[data-testid="button-assign-contractor-ruhr-tga"]').disabled`),
      true,
      "selecting activities should enable direct contractor assignment",
    );
    await evaluate(`document.querySelector('[data-testid="button-assign-contractor-ruhr-tga"]').click()`);
    await waitForBrowser(
      `window.__testPlan.project.contractors[0].taskUids.includes("b") && window.__testPlan.project.contractors[0].taskUids.includes("c") && window.__testPlan.project.contractors[0].taskUids.includes("d")`,
      "selected leaf activities to be assigned directly",
    );
    assert.deepEqual(
      await evaluate<string[]>(`window.__testPlan.project.contractors[0].taskUids`),
      ["a", "b", "c", "d"],
      "only leaf tasks should be assigned, not the selected summary task",
    );
    await waitForBrowser(
      `document.querySelector('[data-testid="contractor-activity-b"]') !== null`,
      "the newly assigned activity tile",
    );
    await waitForBrowser(
      `document.querySelector('[data-testid="plan-export-selection-status"]') === null`,
      "the task selection to clear after direct assignment",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="plan-export-selection-status"]') === null`),
      true,
      "assignment should clear the shared checkbox selection",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-filter-contractor-task-b"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-row-b"]') !== null && document.querySelector('[data-testid="gantt-row-a"]') === null`,
      "the Gantt view to filter to the selected contractor activity",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-select-structure-wbs-psp-2-child"]') !== null && document.querySelector('[data-testid="button-select-structure-wbs-psp-1"]') === null`),
      true,
      "the PSP should show only the selected activity's assigned branch",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-select-structure-lbs-lbs-2-child"]') !== null && document.querySelector('[data-testid="button-select-structure-lbs-lbs-1"]') === null`),
      true,
      "the LBS should show only the selected activity's assigned branch",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="gaeb-entry-bvbs-position-filter"]') !== null && document.querySelector('[data-testid="gaeb-entry-bvbs-position-og"]') === null`),
      true,
      "the LV should show only the selected activity's assigned positions",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-request-date-confirmation-ruhr-tga"]').disabled`),
      false,
      "a selected activity assigned to the contractor should enable a date-confirmation request",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-request-date-confirmation-west-elektro"]').disabled`),
      true,
      "a selected activity assigned to another contractor must not enable this company's request",
    );
    await evaluate(`document.querySelector('[data-testid="button-request-date-confirmation-ruhr-tga"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-date-confirmation-ruhr-tga"]') !== null`,
      "the date-confirmation dialog for the selected company",
    );
    assert.equal(
      await evaluate<boolean>(`(() => {
        const dialog = document.querySelector('[data-testid="dialog-date-confirmation-ruhr-tga"]');
        return !dialog.textContent.includes("Nutzung nur für Bauablaufplanung") && !dialog.textContent.includes("Diese JSON-Dateien setzen keine technische Zugriffssperre");
      })()`),
      true,
      "the dialog should omit the two removed policy explanations",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="confirmation-task-b"]')?.textContent.includes("Abnahme") && document.querySelector('[data-testid="confirmation-task-a"]') === null`),
      true,
      "the dialog should show only selected activities assigned to this contractor",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="radio-detailed-scheduling"]').disabled`),
      true,
      "detailed planning should remain unavailable",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="checkbox-confirmation-start"]').checked && document.querySelector('[data-testid="checkbox-confirmation-start"]').disabled && document.querySelector('[data-testid="checkbox-confirmation-finish"]').checked && document.querySelector('[data-testid="checkbox-confirmation-finish"]').disabled`),
      true,
      "start and finish dates should be mandatory and not deselectable",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="select-confirmation-policy"]').value === "project-schedule-confirmation"`),
      true,
      "the dialog should provide the project-only date-confirmation policy",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-confirmation-earliest-start"]').click(); document.querySelector('[data-testid="checkbox-confirmation-latest-finish"]').click(); document.querySelector('[data-testid="checkbox-confirmation-predecessors"]').click(); document.querySelector('[data-testid="checkbox-confirmation-comment"]').click()`);
    await evaluate(`(() => {
      const textarea = document.querySelector('[data-testid="textarea-confirmation-comment"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      setter.call(textarea, "Bitte Zugangszeiten beachten.");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      textarea.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await evaluate(`document.querySelector('[data-testid="tab-confirmation-planning-context"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="construct-x-json-preview"]') !== null`,
      "the planning-context structure preview",
    );
    await evaluate(`document.querySelector('[data-testid="button-json-preview-source"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="construct-x-json-preview-code"]') !== null`,
      "the planning-context JSON source preview",
    );
    const policyPreview = await evaluate<string>(`(() => {
      const code = document.querySelector('[data-testid="construct-x-json-preview-code"]');
      if (!code) return "preview missing";
      const json = JSON.parse(code.textContent);
      const dataset = json.content.entities.find(entity => entity.type === "dcat:Dataset");
      return dataset?.["dcterms:rights"]?.value ?? "rights statement missing";
    })()`);
    assert.match(policyPreview, /Weitergabe/, "the planning context should carry the selected policy's rights statement");
    await evaluate(`window.__exportDownloads = []; document.querySelector('[data-testid="button-download-date-confirmation"]').click()`);
    await waitForBrowser(
      `window.__exportDownloads.length === 2`,
      "the notification and restricted planning-context JSON files",
    );
    const confirmationExport = await evaluate<{
      files: string[];
      taskIdentifiers: string[];
      targetIris: string[];
      earliestStart: boolean;
      earliestFinish: boolean;
      latestStart: boolean;
      latestFinish: boolean;
      relationshipCount: number;
      rights: string;
      comment: string;
      receiverBpn: string;
      notificationTitle: string;
    }>(
      `(async () => {
        const files = await Promise.all(window.__exportDownloads.map(async file => ({
          name: file.name,
          json: JSON.parse(await file.blob.text()),
        })));
        const context = files.find(file => file.json.semanticModel?.type === "PlanningContext").json;
        const notification = files.find(file => file.json.header?.context === "ConstructX-NotificationAPI-TaskRequest:1.0.0").json;
        const activity = context.content.entities.find(entity => entity["conx-cs:identifier"] === "b");
        const dataset = context.content.entities.find(entity => entity.type === "dcat:Dataset");
        return {
          files: files.map(file => file.name).sort(),
          taskIdentifiers: context.content.entities.filter(entity => entity.type === "conx-cs:Activity").map(entity => entity["conx-cs:identifier"]),
          targetIris: notification.content.subjectAssignments.map(subject => subject.assignedResource),
          earliestStart: Boolean(activity["conx-cs:earliestStart"]),
          earliestFinish: Boolean(activity["conx-cs:earliestFinish"]),
          latestStart: Boolean(activity["conx-cs:latestStart"]),
          latestFinish: Boolean(activity["conx-cs:latestFinish"]),
          relationshipCount: context.content.entities.filter(entity => entity.type === "conx-cs:PrecedenceRelationship").length,
          rights: dataset["dcterms:rights"].value,
          comment: JSON.stringify(dataset["dcterms:description"]),
          receiverBpn: notification.header.receiverBpn,
          notificationTitle: notification.content.title,
        };
      })()`,
    );
    assert.deepEqual(confirmationExport.files, [
      "construct-x-ui-testprojekt-terminabstimmung.json",
      "construct-x-ui-testprojekt-terminbestaetigung.json",
    ]);
    assert.deepEqual(confirmationExport.taskIdentifiers, ["a", "b"], "only the selected task and explicitly requested predecessor context should be present");
    assert.deepEqual(confirmationExport.targetIris, ["https://www.construct-x.org/id/project/00000000-0000-4000-8000-000000000001/activity/b"]);
    assert.equal(confirmationExport.earliestStart, true);
    assert.equal(confirmationExport.earliestFinish, false);
    assert.equal(confirmationExport.latestStart, false);
    assert.equal(confirmationExport.latestFinish, true);
    assert.equal(confirmationExport.relationshipCount, 1);
    assert.match(confirmationExport.rights, /Weitergabe/);
    assert.match(confirmationExport.comment, /Bitte Zugangszeiten beachten/);
    assert.equal(confirmationExport.receiverBpn, "BPNL000000000AAA");
    assert.match(confirmationExport.notificationTitle, /Bitte Termin bestätigen: Abnahme/);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-date-confirmation-ruhr-tga"]') === null`,
      "the closed date-confirmation request after JSON downloads",
    );
    await waitForBrowser(
      `window.__testPlan.tasks.find(task => task.uid === "b")?.coordinationStatus === "InCoordination"`,
      "the exported activity's saved coordination status",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="coordination-status-b"]')?.classList.contains("status-in-coordination")`),
      true,
      "the exported task should immediately show its in-coordination color",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-filter-contractor-task-b"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-row-b"]') !== null && document.querySelector('[data-testid="gantt-row-a"]') !== null`,
      "the full schedule to return after clearing the contractor activity filter",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-coordination-filters"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="coordination-filter-sheet"]') !== null`,
      "the coordination status filter fly-in",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="checkbox-filter-status-agreed"]') === null`),
      true,
      "the agreed status should remain in the legend only",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-filter-status-in-coordination"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-row-b"]') !== null && document.querySelector('[data-testid="gantt-row-a"]') === null && document.querySelector('[data-testid="gantt-row-c"]') === null`,
      "the Gantt to filter to activities in coordination",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="structure-filter-count"]')?.textContent.includes("1 von")`),
      true,
      "the status filter should count only matching activities, not summary context",
    );
    await evaluate(`document.querySelector('[data-testid="coordination-filter-sheet"] button').click()`);
    await evaluate(`document.querySelector('[data-testid="button-view-network"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="network-task-b"]') !== null`,
      "the network view's filtered in-coordination task",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="network-task-b"]').classList.contains("status-in-coordination")`),
      true,
      "the network node should use the same coordination color as the Gantt bar",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-coordination-filters"]').click()`);
    await evaluate(`document.querySelector('[data-testid="button-clear-coordination-filters"]').click()`);
    await evaluate(`document.querySelector('[data-testid="coordination-filter-sheet"] button').click()`);
    await evaluate(`document.querySelector('[data-testid="button-view-gantt"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-row-a"]') !== null && document.querySelector('[data-testid="gantt-row-b"]') !== null`,
      "the full schedule to return after clearing the coordination filter",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="gantt-button-collapse-all-summaries"]') !== null`),
      true,
      "the Gantt toolbar should offer a collapse-all action",
    );
    await evaluate(`document.querySelector('[data-testid="gantt-button-collapse-all-summaries"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-row-c"]') === null`,
      "all Gantt summary tasks to collapse",
    );
    await evaluate(`document.querySelector('[data-testid="gantt-button-expand-all-summaries"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-row-c"]') !== null`,
      "all Gantt summary tasks to expand",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="plan-export-selection-status"]')?.textContent.includes("Vorgänge ausgewählt") || false`),
      false,
      "the default full-plan JSON status should not be shown",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-open-construct-x-export"]') !== null`),
      true,
      "the project schedule should offer the Construct-X JSON exporter",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="gantt-dependency-a-b"]') === null`),
      true,
      "Gantt dependency labels should stay hidden while the existing toggle is off",
    );
    await evaluate(`document.querySelector('[data-testid="toggle-gantt-dependencies"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gantt-dependency-a-b"]') !== null`,
      "the Gantt dependency details",
    );
    assert.deepEqual(
      await evaluate<{ label: string; description: string }>(`(() => {
        const dependency = document.querySelector('[data-testid="gantt-dependency-a-b"]');
        return { label: dependency.textContent, description: dependency.getAttribute("aria-label") };
      })()`),
      {
        label: "+2 Tage",
        description: "Abhängigkeit von a Montage zu b Abnahme, Zeitabstand +2 Tage.",
      },
      "Gantt should show the lag without the relationship type",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="dependency-details"]') === null`),
      true,
      "the detailed dependency panel should be removed",
    );
    await evaluate(`document.querySelector('[data-testid="toggle-gantt-dependencies"]').click()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="gantt-dependency-a-b"]') === null`),
      true,
      "the Gantt toggle should hide dependency labels again",
    );
    await evaluate(`document.querySelector('[data-testid="button-view-network"]').click()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="network-dependency-a-b"]')?.textContent === "EA · +2 Tage"`),
      true,
      "the network plan should show the relationship type and lag",
    );
    await evaluate(`document.querySelector('[data-testid="button-view-gantt"]').click()`);
    await evaluate(`document.querySelector('[data-testid="checkbox-export-gantt-a"]').click()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="dialog-task-editor"]') === null`),
      true,
      "selecting a Gantt checkbox should not open the task editor",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-construct-x-export"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-construct-x-export"]') !== null`,
      "the Construct-X export dialog",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-slot="dialog-description"]') === null`),
      true,
      "the export dialog should not show explanatory text under its title",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="construct-x-export-summary"]') === null`),
      true,
      "the informational selection summary should be omitted",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="construct-x-json-preview"]') !== null`),
      true,
      "the export dialog should show the structured JSON preview before download",
    );
    assert.equal(
      await evaluate<boolean>(`!document.querySelector('[data-testid="checkbox-include-predecessors"]').checked && !document.querySelector('[data-testid="checkbox-include-successors"]').checked`),
      true,
      "dependency context should be explicitly disabled by default",
    );
    await evaluate(`document.querySelector('[data-testid="button-json-preview-source"]').click()`);
    assert.equal(
      await evaluate<boolean>(`(() => { const code = document.querySelector('[data-testid="construct-x-json-preview-code"]'); return Boolean(code && code.textContent.includes('"content"') && code.querySelector('.json-token-key') && code.querySelector('.json-token-string')); })()`),
      true,
      "the JSON tab should show the generated content with syntax highlighting",
    );
    await evaluate(`document.querySelector('[data-testid="button-json-preview-structure"]').click()`);
    await evaluate(`window.__lastExportBlob = null; document.querySelector('[data-testid="button-download-construct-x-json"]').click()`);
    await waitForBrowser(`window.__lastExportBlob !== null`, "the downloaded Construct-X JSON");
    const exportedFile = await evaluate<{ fileName: string; identifier: string; taskIdentifiers: string[]; relationshipCount: number }>(
      `window.__lastExportBlob.text().then(text => {
        const json = JSON.parse(text);
        return {
          fileName: window.__lastExportName,
          identifier: json.identifier,
          taskIdentifiers: json.content.entities.filter(entity => entity.type === "conx-cs:Activity").map(entity => entity["conx-cs:identifier"]),
          relationshipCount: json.content.entities.filter(entity => entity.type === "conx-cs:PrecedenceRelationship").length,
        };
      })`,
    );
    assert.equal(exportedFile.fileName, "construct-x-ui-testprojekt.json");
    assert.deepEqual(exportedFile.taskIdentifiers, ["a"], "the exported file should contain the selected task");
    assert.equal(exportedFile.relationshipCount, 0, "unselected dependencies should stay out of the JSON");
    assert.ok(exportedFile.identifier.startsWith("PCS-"));
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-construct-x-export"]') === null`,
      "the closed Construct-X export dialog",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-open-refinement-request-export"]').disabled === false`),
      true,
      "a selected task should enable the refinement request export",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-refinement-request-export"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-refinement-request-export"]') !== null`,
      "the refinement request export dialog",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="construct-x-json-preview"]') !== null`),
      true,
      "the request dialog should show the notification preview before download",
    );
    await evaluate(`document.querySelector('[data-testid="button-json-preview-source"]').click()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="construct-x-json-preview-code"]').textContent.includes('ConstructX-NotificationAPI-TaskRequest:1.0.0')`),
      true,
      "the preview should use the repository's TaskRequest notification envelope",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="construct-x-json-preview-code"]').textContent.includes('BPNL000000000AAA')`),
      false,
      "the internally stored sender BPN must not be shown in the dialog preview",
    );
    await evaluate(`(() => {
      const setValue = (selector, value) => {
        const input = document.querySelector(selector);
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setValue('[data-testid="input-refinement-request-receiver-bpn"]', "BPNL000000000ZZZ");
      setValue('[data-testid="input-refinement-request-response-by"]', "2099-01-01T12:00");
    })()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="input-refinement-request-sender-bpn"]') === null`),
      true,
      "the dialog must not ask for or display a sender BPN input",
    );
    await waitForBrowser(
      `document.querySelector('[data-testid="button-download-refinement-request-json"]')?.disabled === false`,
      "the valid notification envelope fields",
    );
    await evaluate(`window.__lastExportBlob = null; window.__exportDownloads = []; document.querySelector('[data-testid="button-download-refinement-request-json"]').click()`);
    await waitForBrowser(`window.__exportDownloads.length === 2`, "the notification and its linked PlanningContext downloads");
    const refinementRequest = await evaluate<{
      files: string[];
      contextResource: string;
      planningContextId: string;
      notificationType: string;
      taskType: string;
      senderBpn: string;
      receiverBpn: string;
      taskTargets: string[];
      planningTaskIris: string[];
    }>(
      `(async () => {
        const files = await Promise.all(window.__exportDownloads.map(async file => ({
          fileName: file.name,
          json: JSON.parse(await file.blob.text()),
        })));
        const notificationFile = files.find(file => file.json.header?.context === "ConstructX-NotificationAPI-TaskRequest:1.0.0");
        const contextFile = files.find(file => file.json.semanticModel?.type === "PlanningContext");
        const notification = notificationFile.json;
        const context = contextFile.json;
        return {
          files: files.map(file => file.fileName).sort(),
          contextResource: notification.content.contextResource,
          planningContextId: context.id,
          notificationType: notification.content.notificationType,
          taskType: notification.content.taskType,
          senderBpn: notification.header.senderBpn,
          receiverBpn: notification.header.receiverBpn,
          taskTargets: notification.content.subjectAssignments.map(subject => subject.assignedResource),
          planningTaskIris: context.content.entities.filter(entity => entity.type === "conx-cs:Activity").map(entity => entity.id),
        };
      })()`,
    );
    assert.deepEqual(refinementRequest.files, [
      "construct-x-ui-testprojekt-feinterminierungsanfrage.json",
      "construct-x-ui-testprojekt.json",
    ]);
    assert.equal(refinementRequest.contextResource, refinementRequest.planningContextId);
    assert.equal(refinementRequest.notificationType, "TaskRequested");
    assert.equal(refinementRequest.taskType, "DetailedScheduling");
    assert.equal(refinementRequest.senderBpn, "BPNL000000000AAA");
    assert.equal(refinementRequest.receiverBpn, "BPNL000000000ZZZ");
    assert.deepEqual(refinementRequest.taskTargets, refinementRequest.planningTaskIris);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-refinement-request-export"]') === null`,
      "the closed refinement request dialog",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-construct-x-export"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-construct-x-export"]') !== null`,
      "the export dialog for dependency refinement",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-include-successors"]').click()`);
    await evaluate(`window.__lastExportBlob = null; document.querySelector('[data-testid="button-download-construct-x-json"]').click()`);
    await waitForBrowser(`window.__lastExportBlob !== null`, "the successor-enriched Construct-X JSON");
    const successorExport = await evaluate<{ taskIdentifiers: string[]; relationshipCount: number }>(
      `window.__lastExportBlob.text().then(text => ({
        taskIdentifiers: JSON.parse(text).content.entities.filter(entity => entity.type === "conx-cs:Activity").map(entity => entity["conx-cs:identifier"]),
        relationshipCount: JSON.parse(text).content.entities.filter(entity => entity.type === "conx-cs:PrecedenceRelationship").length,
      }))`,
    );
    assert.deepEqual(successorExport.taskIdentifiers, ["a", "b"]);
    assert.equal(successorExport.relationshipCount, 1, "the selected task and its chosen successor should be connected");
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-construct-x-export"]') === null`,
      "the closed successor-enriched export dialog",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-export-gantt-a"]').click()`);
    await evaluate(`document.querySelector('[data-testid="button-open-construct-x-export"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="construct-x-context-options"]').disabled`,
      "dependency options disabled for an all-plan export",
    );
    await evaluate(`window.__lastExportBlob = null; document.querySelector('[data-testid="button-download-construct-x-json"]').click()`);
    await waitForBrowser(`window.__lastExportBlob !== null`, "the complete schedule JSON");
    const completeExport = await evaluate<{ taskIdentifiers: string[] }>(
      `window.__lastExportBlob.text().then(text => ({
        taskIdentifiers: JSON.parse(text).content.entities.filter(entity => entity.type === "conx-cs:Activity").map(entity => entity["conx-cs:identifier"]),
      }))`,
    );
    assert.deepEqual(completeExport.taskIdentifiers, ["a", "b", "group", "c", "d"], "an empty selection should export the complete plan");
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-construct-x-export"]') === null`,
      "the closed all-plan export dialog",
    );
    await evaluate(`document.querySelector('[data-testid="button-view-network"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="checkbox-export-network-b"]') !== null`,
      "the network plan selection checkbox",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-export-network-b"]').click()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="checkbox-export-network-b"]').checked && document.querySelector('[data-testid="dialog-task-editor"]') === null`),
      true,
      "selecting a network checkbox should update export selection without opening the task editor",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-construct-x-export"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="construct-x-export-summary"]') === null && !document.querySelector('[data-testid="construct-x-context-options"]').disabled`,
      "the network selection in the export dialog",
    );
    await evaluate(`document.querySelector('[data-testid="button-cancel-construct-x-export"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-construct-x-export"]') === null`,
      "the cancelled network selection dialog",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-export-network-group"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="checkbox-export-network-group"]').checked && document.querySelector('[data-testid="checkbox-export-network-c"]').checked && document.querySelector('[data-testid="checkbox-export-network-d"]').checked`,
      "the selected network group and its descendants",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-export-network-c"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="checkbox-export-network-group"]').indeterminate`,
      "the partially selected network group",
    );
    assert.equal(
      await evaluate<boolean>(`!document.querySelector('[data-testid="checkbox-export-network-group"]').checked && document.querySelector('[data-testid="checkbox-export-network-c"]').checked === false && document.querySelector('[data-testid="checkbox-export-network-d"]').checked`),
      true,
      "deselecting one network child should leave its sibling selected and the parent mixed",
    );
    await evaluate(`document.querySelector('[data-testid="button-view-gantt"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="checkbox-export-gantt-group"]').indeterminate`,
      "the mixed parent state in the Gantt",
    );
    await evaluate(`document.querySelector('[data-testid="checkbox-export-gantt-group"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="checkbox-export-gantt-group"]').checked && document.querySelector('[data-testid="checkbox-export-gantt-c"]').checked && document.querySelector('[data-testid="checkbox-export-gantt-d"]').checked`,
      "selecting all Gantt descendants from the parent checkbox",
    );
    await evaluate(`document.querySelector('[data-testid="button-view-gantt"]').click()`);
    assert.equal(
      await evaluate<boolean>(`(() => { const schedule = document.querySelector(".schedule-section"); const structures = document.querySelector(".structure-columns"); return Boolean(schedule && structures && (schedule.compareDocumentPosition(structures) & Node.DOCUMENT_POSITION_FOLLOWING)); })()`),
      true,
      "the saved schedule should appear before the breakdown structures",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-open-msproject-import"]') !== null && document.querySelector('[data-testid="button-open-gaeb-import"]') !== null && document.querySelectorAll(".page-content > .import-panel").length === 0`),
      true,
      "both import actions should be available without showing upload panels inline",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-msproject-import"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-msproject-import"] input[data-testid="input-xml-file"]') !== null`,
      "the MS Project import dialog",
    );
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape" });
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-msproject-import"]') === null`,
      "the closed MS Project import dialog",
    );
    await evaluate(`document.querySelector('[data-testid="button-open-gaeb-import"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-gaeb-import"] input[data-testid="input-gaeb-file"]') !== null`,
      "the GAEB import dialog",
    );
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape" });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape" });
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-gaeb-import"]') === null`,
      "the closed GAEB import dialog",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-select-structure-wbs-psp-1-child"]') !== null`),
      false,
      "PSP child nodes should start collapsed",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-select-structure-lbs-lbs-1-child"]') !== null`),
      false,
      "LBS child nodes should start collapsed",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-all-structure-wbs"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-select-structure-wbs-psp-1-child"]') !== null`,
      "expanded PSP child nodes",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-all-structure-lbs"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-select-structure-lbs-lbs-1-child"]') !== null`,
      "expanded LBS child nodes",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-all-structure-wbs"]').click(); document.querySelector('[data-testid="button-toggle-all-structure-lbs"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-select-structure-wbs-psp-1-child"]') === null && document.querySelector('[data-testid="button-select-structure-lbs-lbs-1-child"]') === null`,
      "collapsed PSP and LBS child nodes",
    );
    assert.equal(
      await evaluate<number>(`document.querySelectorAll(".structure-columns .structure-node-marker").length`),
      0,
      "PSP, LBS, and LV rows should not render decorative marker dots",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-add-wbs-root"]') !== null && document.querySelector('[data-testid="button-add-lbs-root"]') !== null`),
      false,
      "PSP and LBS edit actions should be hidden until their edit modes are enabled",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-edit-wbs"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-add-wbs-root"]') !== null`,
      "the enabled PSP edit mode",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-add-lbs-root"]') !== null`),
      false,
      "PSP and LBS edit modes should be independent",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-edit-wbs"]').click(); document.querySelector('[data-testid="button-toggle-edit-lbs"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-add-lbs-root"]') !== null`,
      "the enabled LBS edit mode",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-edit-lbs"]').click()`);
    assert.equal(
      await evaluate<number>(`getComputedStyle(document.querySelector(".structure-columns")).gridTemplateColumns.trim().split(/\\s+/).length`),
      1,
      "PSP, LBS, and GAEB cards should be stacked on desktop",
    );
    await send("Emulation.setDeviceMetricsOverride", { width: 900, height: 900, deviceScaleFactor: 1, mobile: false });
    await waitForBrowser(`window.innerWidth === 900`, "the tablet project viewport");
    assert.equal(
      await evaluate<number>(`getComputedStyle(document.querySelector(".structure-columns")).gridTemplateColumns.trim().split(/\\s+/).length`),
      1,
      "PSP, LBS, and GAEB cards should remain stacked at tablet widths",
    );
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await waitForBrowser(`window.innerWidth === 1280`, "the desktop project viewport");
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="gaeb-entry-bvbs-position"]') !== null`),
      false,
      "the LV should start with its top-level title collapsed",
    );
    await evaluate(`document.querySelector('[data-testid="saved-gaeb-tree-toggle-all"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gaeb-entry-bvbs-position"]') !== null`,
      "the expanded GAEB position",
    );
    assert.deepEqual(
      await evaluate<{ rootIndent: string; childIndent: string; toggleWidth: string; toggleHeight: string }>(`(() => {
        const root = document.querySelector('[data-testid="gaeb-entry-bvbs-heading"] .gaeb-entry-primary');
        const child = document.querySelector('[data-testid="gaeb-entry-bvbs-position"] .gaeb-entry-primary');
        const toggle = document.querySelector('[data-testid="gaeb-toggle-bvbs-heading"]');
        return {
          rootIndent: getComputedStyle(root).paddingLeft,
          childIndent: getComputedStyle(child).paddingLeft,
          toggleWidth: getComputedStyle(toggle).width,
          toggleHeight: getComputedStyle(toggle).height,
        };
      })()`),
      { rootIndent: "0px", childIndent: "17px", toggleWidth: "19px", toggleHeight: "19px" },
    );
    await evaluate(`document.querySelector('[data-testid="gaeb-toggle-bvbs-heading"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="gaeb-entry-bvbs-position"]') === null`,
      "the collapsed GAEB position",
    );
    await evaluate(`document.querySelector('[data-testid="saved-gaeb-tree-toggle-all"]').click()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-edit-gaeb-entry-bvbs-position"]') !== null`),
      false,
      "GAEB entry edit actions should be hidden until edit mode is enabled",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-edit-gaeb"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-edit-gaeb-entry-bvbs-position"]') !== null && document.querySelector('[data-testid="saved-gaeb-tree-add-root"]') !== null`,
      "the enabled GAEB edit mode",
    );
    await evaluate(`document.querySelector('[data-testid="button-edit-gaeb-entry-bvbs-position"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-gaeb-entry"]') !== null`,
      "the GAEB entry editor",
    );
    await evaluate(`(() => {
      const input = document.querySelector('[data-testid="input-gaeb-entry-label"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Einrichten der Baustelle aktualisiert");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector('[data-testid="button-apply-gaeb-entry"]').click();
    })()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-save-gaeb"]')?.disabled === false`,
      "the pending GAEB edit",
    );
    await evaluate(`document.querySelector('[data-testid="button-save-gaeb"]').click()`);
    await waitFor(async () => evaluate<boolean>(
      `JSON.parse(localStorage.getItem("bauablaufplan-ui-test-plan") || "{}").gaebDocument?.entries?.some(entry => entry.id === "bvbs-position" && entry.label === "Einrichten der Baustelle aktualisiert")`,
    ), Boolean, "the saved GAEB entry edit");

    await evaluate(`document.querySelector('[data-testid="saved-gaeb-tree-add-root"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-gaeb-entry"]') !== null`,
      "the new GAEB title editor",
    );
    await evaluate(`(() => {
      const input = document.querySelector('[data-testid="input-gaeb-entry-label"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Temporärer Prüftitel");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector('[data-testid="button-apply-gaeb-entry"]').click();
    })()`);
    await evaluate(`document.querySelector('[data-testid="button-save-gaeb"]').click()`);
    await waitFor(async () => evaluate<boolean>(
      `JSON.parse(localStorage.getItem("bauablaufplan-ui-test-plan") || "{}").gaebDocument?.entries?.some(entry => entry.label === "Temporärer Prüftitel")`,
    ), Boolean, "the saved new GAEB title");
    await evaluate(`(() => {
      const row = [...document.querySelectorAll('[data-testid^="gaeb-entry-"]')].find(element => element.textContent.includes("Temporärer Prüftitel"));
      row.querySelector('[data-testid^="button-delete-gaeb-entry-"]').click();
    })()`);
    await evaluate(`document.querySelector('[data-testid="button-save-gaeb"]').click()`);
    await waitFor(async () => evaluate<boolean>(
      `!JSON.parse(localStorage.getItem("bauablaufplan-ui-test-plan") || "{}").gaebDocument?.entries?.some(entry => entry.label === "Temporärer Prüftitel")`,
    ), Boolean, "the deleted GAEB title");

    await evaluate(`document.querySelector('[data-testid="gantt-task-a"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-task-editor"]') !== null`,
      "the task editor dialog",
    );

    await evaluate(`(() => {
      const setInput = (selector, value) => {
        const input = document.querySelector(selector);
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setInput('[data-testid="input-task-name"]', "Montage abgeschlossen");
      setInput('[data-testid="input-task-start-date"]', "2026-03-10");
      setInput('[data-testid="input-task-finish-date"]', "2026-03-25");
      setInput('[data-testid="input-task-duration"]', "15.5");
      const detailsTab = document.querySelector('[data-testid="tab-task-schedule-details"]');
      detailsTab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    })()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="textarea-task-description"]') !== null`,
      "the schedule details tab",
    );
    await evaluate(`(() => {
      const setValue = (selector, value, prototype) => {
        const element = document.querySelector(selector);
        const setter = Object.getOwnPropertyDescriptor(prototype, "value").set;
        setter.call(element, value);
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setValue('[data-testid="input-task-progress"]', "75", HTMLInputElement.prototype);
      setValue('[data-testid="textarea-task-description"]', "Kontrollierte Ablaufbeschreibung", HTMLTextAreaElement.prototype);
      setValue('[data-testid="select-task-status"]', "InProgress", HTMLSelectElement.prototype);
      setValue('[data-testid="input-task-earliest-start"]', "2026-03-10T08:00", HTMLInputElement.prototype);
      setValue('[data-testid="input-task-earliest-finish"]', "2026-03-12T17:00", HTMLInputElement.prototype);
      setValue('[data-testid="input-task-latest-start"]', "2026-03-12T08:00", HTMLInputElement.prototype);
      setValue('[data-testid="input-task-latest-finish"]', "2026-03-15T17:00", HTMLInputElement.prototype);
      const tab = document.querySelector('[data-testid="tab-task-psp"]');
      tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    })()`);
    const firstTabState = await evaluate<{ active: string | null; search: boolean; tabs: string[] }>(`(() => ({
      active: document.querySelector('[data-testid="tab-task-psp"]')?.getAttribute("data-state") || null,
      search: !!document.querySelector('[data-testid="input-search-psp"]'),
      tabs: [...document.querySelectorAll('[role="tab"]')].map(tab => tab.textContent + ":" + tab.getAttribute("data-state")),
    }))()`);
    assert.equal(firstTabState.search, true, `PSP tab did not open: ${JSON.stringify(firstTabState)}`);
    await evaluate(`(() => {
      const input = document.querySelector('[data-testid="input-search-psp"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "rohb");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector('[data-testid="option-psp-psp-1"]').click();
      const tab = document.querySelector('[data-testid="tab-task-lbs"]');
      tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    })()`);
    await waitForBrowser(`document.querySelector('[data-testid="input-search-lbs"]') !== null`, "the LBS assignment tab");
    await evaluate(`(() => {
      const input = document.querySelector('[data-testid="input-search-lbs"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "gebäude a");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector('[data-testid="option-lbs-lbs-1"]').click();
      const tab = document.querySelector('[data-testid="tab-task-gaeb"]');
      tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    })()`);
    await waitForBrowser(`document.querySelector('[data-testid="input-search-gaeb"]') !== null`, "the LV assignment tab");
    await evaluate(`(() => {
      const input = document.querySelector('[data-testid="input-search-gaeb"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "bereich eg");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector('[data-testid="option-gaeb-split-eg"]').click();
    })()`);
    await waitForBrowser(`document.querySelector('[data-testid="selected-gaeb-split-eg"]') !== null`, "the selected quantity split");
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="input-gaeb-quantity-split-eg"]') === null && document.querySelector('[aria-label="Zugeordnete Mengen"]') === null`),
      true,
      "the task editor must not expose a separate editable allocated-quantity section",
    );
    await evaluate(`(() => {
      const tab = document.querySelector('[data-testid="tab-task-predecessors"]');
      tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    })()`);
    await waitForBrowser(`document.querySelector('[data-testid="input-search-predecessor"]') !== null`, "the predecessor tab");
    await evaluate(`(() => {
      const input = document.querySelector('[data-testid="input-search-predecessor"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "abnahme");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    })()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="selected-predecessor-b"]') !== null`),
      true,
      "the predecessor should be selected through the text search",
    );
    await evaluate(`(() => {
      const type = document.querySelector('[data-testid="select-predecessor-type-b"]');
      const typeSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
      typeSetter.call(type, "FinishToStart");
      type.dispatchEvent(new Event("change", { bubbles: true }));
      const lag = document.querySelector('[data-testid="input-predecessor-lag-b"]');
      const lagSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      lagSetter.call(lag, "P1D");
      lag.dispatchEvent(new Event("input", { bubbles: true }));
      lag.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await evaluate(`document.querySelector('[data-testid="button-save-task"]').click()`);
    await waitForBrowser(
      `document.querySelector('[role="alert"]')?.textContent.includes("Speichern fehlgeschlagen")`,
      "the failed save warning",
    );
    const failedSaveState = await evaluate<{
      name: string;
      wbs: string | null;
      lbs: string | null;
      revision: string;
      requests: { method: string; path: string; body: string | null }[];
    }>(`(() => ({
      name: window.__testPlan.tasks[0].name,
      wbs: window.__testPlan.tasks[0].wbsNodeId,
      lbs: window.__testPlan.tasks[0].lbsNodeId,
      revision: window.__testPlan.project.scheduleRevision,
      requests: window.__requestLog.filter(request => request.method === "PATCH" && request.path.includes("/tasks/")),
    }))()`);
    assert.equal(failedSaveState.name, "Montage");
    assert.equal(failedSaveState.wbs, null);
    assert.equal(failedSaveState.lbs, null);
    assert.equal(failedSaveState.requests.length, 1);
    assert.equal(failedSaveState.requests[0].method, "PATCH");
    const failedRequestBody = JSON.parse(failedSaveState.requests[0].body || "{}");
    assert.equal(failedRequestBody.name, "Montage abgeschlossen");
    assert.equal(failedRequestBody.description, "Kontrollierte Ablaufbeschreibung");
    assert.equal(failedRequestBody.activityStatus, "InProgress");
    assert.ok(failedRequestBody.earliestStart.startsWith("2026-03-10T"));
    assert.ok(failedRequestBody.earliestFinish.startsWith("2026-03-12T"));
    assert.ok(failedRequestBody.latestStart.startsWith("2026-03-12T"));
    assert.ok(failedRequestBody.latestFinish.startsWith("2026-03-15T"));
    assert.deepEqual(failedRequestBody.predecessorRelationships, [{
      predecessorUid: "b",
      relationshipType: "FinishToStart",
      lag: "P1D",
    }]);
    assert.equal(failedRequestBody.wbsNodeId, "psp-1");
    assert.equal(failedRequestBody.lbsNodeId, "lbs-1");
    assert.deepEqual(failedRequestBody.gaebAllocations, [{ splitId: "split-eg", quantity: 1 }]);
    assert.equal(failedRequestBody.expectedRevision, failedSaveState.revision);

    await evaluate(`document.querySelector('[data-testid="button-save-task"]').click()`);
    await waitFor(async () => evaluate<boolean>(
      `JSON.parse(localStorage.getItem("bauablaufplan-ui-test-plan") || "{}").tasks?.[0]?.name === "Montage abgeschlossen"`,
    ), Boolean, "the editor save request");
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-task-editor"]') === null`,
      "the editor to close after saving",
    );

    const reloadComplete = new Promise<void>((resolve) => {
      const onMessage = (event: MessageEvent) => {
        const message = JSON.parse(String(event.data)) as { method?: string };
        if (message.method !== "Page.loadEventFired") return;
        socket?.removeEventListener("message", onMessage);
        resolve();
      };
      socket?.addEventListener("message", onMessage);
    });
    await send("Page.reload", { ignoreCache: true });
    await reloadComplete;
    await waitForBrowser(
      `document.readyState === "complete" && document.querySelector('[data-testid="gantt-task-a"]') !== null`,
      "the reloaded schedule",
    );
    await waitForBrowser(
      `document.querySelector('[data-testid="saved-gaeb-tree"]') !== null`,
      "the reloaded GAEB hierarchy",
    );
    const reloadedScheduleProperties = await evaluate<{
      description: string;
      activityStatus: string;
      earliestStart: string;
      earliestFinish: string;
      latestStart: string;
      latestFinish: string;
      predecessorRelationships: { predecessorUid: string; relationshipType: string; lag: string }[];
    }>(`(() => {
      const task = JSON.parse(localStorage.getItem("bauablaufplan-ui-test-plan") || "{}").tasks?.[0];
      return {
        description: task?.description,
        activityStatus: task?.activityStatus,
        earliestStart: task?.earliestStart,
        earliestFinish: task?.earliestFinish,
        latestStart: task?.latestStart,
        latestFinish: task?.latestFinish,
        predecessorRelationships: task?.predecessorRelationships,
      };
    })()`);
    assert.equal(reloadedScheduleProperties.description, "Kontrollierte Ablaufbeschreibung");
    assert.equal(reloadedScheduleProperties.activityStatus, "InProgress");
    assert.ok(reloadedScheduleProperties.earliestStart.startsWith("2026-03-10T"));
    assert.ok(reloadedScheduleProperties.earliestFinish.startsWith("2026-03-12T"));
    assert.ok(reloadedScheduleProperties.latestStart.startsWith("2026-03-12T"));
    assert.ok(reloadedScheduleProperties.latestFinish.startsWith("2026-03-15T"));
    assert.deepEqual(reloadedScheduleProperties.predecessorRelationships, [{
      predecessorUid: "b",
      relationshipType: "FinishToStart",
      lag: "P1D",
    }]);
    await evaluate(`document.querySelector('[data-testid="saved-gaeb-tree-toggle-all"]').click()`);
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="saved-gaeb-tree"]')?.textContent.includes("Einrichten der Baustelle aktualisiert") || false`),
      true,
      "the edited GAEB position should remain saved after reload",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="saved-gaeb-tree"]')?.textContent.includes("Temporärer Prüftitel") || false`),
      false,
      "the deleted GAEB title should stay deleted after reload",
    );
    await evaluate(`document.querySelector('[data-testid="button-select-gaeb-entry-bvbs-position"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="structure-filter-count"]')?.textContent.includes("1 von 5")`,
      "the GAEB position filter",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="structure-filter-status"]')?.textContent.includes("Baustelleneinrichtung") || false`),
      false,
      "the selected LV entry name should not be shown in the active filter status",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="structure-filter-count"]')?.textContent.includes("1 von 5") || false`),
      true,
      "selecting a GAEB position should filter to its allocated task",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="gantt-row-a"]') !== null && document.querySelector('[data-testid="gantt-row-b"]') === null`),
      true,
      "the GAEB position filter should leave only its linked task visible",
    );
    await evaluate(`document.querySelector('[data-testid="button-select-gaeb-entry-bvbs-heading"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="structure-filter-count"]')?.textContent.includes("1 von 5")`,
      "the GAEB title filter",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="structure-filter-count"]')?.textContent.includes("1 von 5") || false`),
      true,
      "selecting a GAEB title should include allocations to descendant positions",
    );
    await evaluate(`document.querySelector('[data-testid="button-select-gaeb-entry-bvbs-heading"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="structure-filter-status"]') === null`,
      "the cleared GAEB filter",
    );
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await waitForBrowser(
      `window.innerWidth >= 375 && window.innerWidth <= 390`,
      "the mobile project viewport",
    );
    await waitForBrowser(
      `document.querySelector('[data-testid="button-save-gaeb"]') === null`,
      "the default read-only GAEB view after reload",
    );
    await evaluate(`document.querySelector('[data-testid="button-toggle-edit-gaeb"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="button-save-gaeb"]') !== null`,
      "the GAEB save action in mobile edit mode",
    );
    const mobileGaebLayout = await evaluate<{
      pageWidth: number;
      viewportWidth: number;
      treeWidth: number;
      treeScrollWidth: number;
      entryCopyWidth: number;
      saveButtonVisible: boolean;
      overflowNodes: Array<{ tag: string; className: string; right: number; scrollWidth: number; clientWidth: number }>;
    }>(`(() => {
      const tree = document.querySelector('[data-testid="saved-gaeb-tree"]');
      const entryCopy = tree?.querySelector('.gaeb-entry-copy');
      const saveButton = document.querySelector('[data-testid="button-save-gaeb"]');
      return {
        pageWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        treeWidth: tree?.clientWidth || 0,
        treeScrollWidth: tree?.scrollWidth || 0,
        entryCopyWidth: entryCopy?.getBoundingClientRect().width || 0,
        saveButtonVisible: !!saveButton && getComputedStyle(saveButton).display !== "none",
        overflowNodes: [...document.querySelectorAll("body *")].map(node => ({
          tag: node.tagName,
          className: typeof node.className === "string" ? node.className : "",
          right: Math.round(node.getBoundingClientRect().right),
          scrollWidth: node.scrollWidth,
          clientWidth: node.clientWidth,
        })).filter(node => node.right > window.innerWidth + 1).slice(0, 12),
      };
    })()`);
    assert.equal(mobileGaebLayout.pageWidth, mobileGaebLayout.viewportWidth, `the mobile project page must not scroll horizontally: ${JSON.stringify(mobileGaebLayout)}`);
    assert.equal(mobileGaebLayout.treeScrollWidth <= mobileGaebLayout.treeWidth, true, "the mobile GAEB hierarchy must fit its card");
    assert.equal(mobileGaebLayout.entryCopyWidth >= 100, true, `mobile entry text must retain enough width to wrap naturally: ${JSON.stringify(mobileGaebLayout)}`);
    assert.equal(mobileGaebLayout.saveButtonVisible, true, "the GAEB save button must remain visible on mobile");
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await waitForBrowser(
      `window.innerWidth === 1280`,
      "the desktop project viewport",
    );
    await evaluate(`document.querySelector('[data-testid="gantt-task-a"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-task-editor"]') !== null`,
      "the reloaded task editor",
    );
    await evaluate(`document.querySelector('[data-testid="tab-task-general"]').dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))`);
    await waitForBrowser(
      `document.querySelector('[data-testid="input-task-start-date"]') !== null`,
      "the reloaded general task fields",
    );
    const generalValues = await evaluate<{
      name: string;
      startDate: string;
      finishDate: string;
      duration: string;
    }>(`(() => ({
      name: document.querySelector('[data-testid="input-task-name"]').value,
      startDate: document.querySelector('[data-testid="input-task-start-date"]').value,
      finishDate: document.querySelector('[data-testid="input-task-finish-date"]').value,
      duration: document.querySelector('[data-testid="input-task-duration"]').value,
    }))()`);
    await evaluate(`document.querySelector('[data-testid="tab-task-schedule-details"]').dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))`);
    await waitForBrowser(
      `document.querySelector('[data-testid="input-task-progress"]') !== null`,
      "the progress field under the Termine tab",
    );
    const progress = await evaluate<string>(`document.querySelector('[data-testid="input-task-progress"]').value`);
    assert.deepEqual({ ...generalValues, progress }, {
      name: "Montage abgeschlossen",
      startDate: "2026-03-10",
      finishDate: "2026-03-25",
      duration: "15.5",
      progress: "75",
    }, chromeLog);
    for (const [tabId, contentId, description] of [
      ["tab-task-psp", "selected-psp-psp-1", "saved PSP selection"],
      ["tab-task-lbs", "selected-lbs-lbs-1", "saved LBS selection"],
      ["tab-task-gaeb", "selected-gaeb-split-eg", "saved LV selection"],
      ["tab-task-predecessors", "selected-predecessor-b", "saved predecessor selection"],
    ]) {
      await evaluate(`(() => {
        const tab = document.querySelector('[data-testid="${tabId}"]');
        tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      })()`);
      await waitForBrowser(`document.querySelector('[data-testid="${contentId}"]') !== null`, description);
      if (tabId === "tab-task-gaeb") {
        assert.equal(await evaluate<boolean>(`(() => {
          const selected = document.querySelector('[data-testid="selected-gaeb-split-eg"]');
          return selected?.textContent.includes("Zuordnung: 1 psch") === true
            && document.querySelector('[data-testid="input-gaeb-quantity-split-eg"]') === null
            && document.querySelector('[aria-label="Zugeordnete Mengen"]') === null;
        })()`), true, "the linked split quantity should be visible as read-only, without a separate editor");
      }
    }
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await waitForBrowser(`window.innerWidth >= 375 && window.innerWidth <= 390`, "the mobile task editor viewport");
    const mobileEditorLayout = await evaluate<{ pageWidth: number; viewportWidth: number; dialogWidth: number; dialogScrollWidth: number; tabsWidth: number; tabsScrollWidth: number }>(`(() => {
      const dialog = document.querySelector('[data-testid="dialog-task-editor"]');
      const tabs = document.querySelector('[aria-label="Bereiche des Vorgangs"]');
      return {
        pageWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        dialogWidth: dialog?.clientWidth || 0,
        dialogScrollWidth: dialog?.scrollWidth || 0,
        tabsWidth: tabs?.clientWidth || 0,
        tabsScrollWidth: tabs?.scrollWidth || 0,
      };
    })()`);
    assert.equal(mobileEditorLayout.pageWidth, mobileEditorLayout.viewportWidth, `mobile task editor should not cause horizontal page scrolling: ${JSON.stringify(mobileEditorLayout)}`);
    assert.equal(mobileEditorLayout.tabsScrollWidth <= mobileEditorLayout.tabsWidth, true, `task editor tabs should fit the mobile dialog: ${JSON.stringify(mobileEditorLayout)}`);
    await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await waitForBrowser(`window.innerWidth === 1280`, "the desktop task editor viewport");

    await evaluate(`document.querySelectorAll('[data-testid="dialog-task-editor"] button') && [...document.querySelectorAll('[data-testid="dialog-task-editor"] button')].find(button => button.textContent.includes("Abbrechen")).click()`);
    await evaluate(`document.querySelector('[data-testid="button-select-structure-wbs-psp-1"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="structure-filter-status"]')?.textContent.includes("Filter zurücksetzen")`,
      "the filtered PSP schedule",
    );
    assert.deepEqual(await evaluate<{ a: boolean; b: boolean; pressed: string | null }>(`(() => ({
      a: document.querySelector('[data-testid="gantt-row-a"]') !== null,
      b: document.querySelector('[data-testid="gantt-row-b"]') !== null,
      pressed: document.querySelector('[data-testid="button-select-structure-wbs-psp-1"]')?.getAttribute("aria-pressed") || null,
    }))()`), { a: true, b: false, pressed: "true" });
    await evaluate(`document.querySelector('[data-testid="button-view-network"]').click()`);
    assert.deepEqual(await evaluate<{ a: boolean; b: boolean }>(`(() => ({
      a: document.querySelector('[data-testid="network-task-a"]') !== null,
      b: document.querySelector('[data-testid="network-task-b"]') !== null,
    }))()`), { a: true, b: false });
    await evaluate(`document.querySelector('[data-testid="button-select-structure-lbs-lbs-1"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="structure-filter-status"]')?.textContent.includes("Filter zurücksetzen")`,
      "the filtered LBS schedule",
    );
    await evaluate(`document.querySelector('[data-testid="button-clear-structure-filter"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="structure-filter-status"]') === null`,
      "the cleared structure filter",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="network-task-b"]') !== null`),
      true,
      "clearing the filter should restore unrelated tasks",
    );
    await evaluate(`document.querySelector('[data-testid="network-task-a"]').click()`);
    await waitForBrowser(
      `document.querySelector('[data-testid="dialog-task-editor"]') !== null`,
      "the task editor after navigating back from a structure filter",
    );

    await evaluate(`(() => {
      window.__testPlan = {
        ...window.__testPlan,
        project: { ...window.__testPlan.project, scheduleRevision: "3".repeat(64) },
        tasks: window.__testPlan.tasks.map(task => task.uid === "a" ? { ...task, name: "Änderung einer anderen Person" } : task),
      };
      window.__forceConflict = true;
      window.__failNextTaskSave = false;
      localStorage.setItem("bauablaufplan-ui-test-plan", JSON.stringify(window.__testPlan));
      const input = document.querySelector('[data-testid="input-task-name"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "Veralteter eigener Stand");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector('[data-testid="button-save-task"]').click();
    })()`);
    await waitForBrowser(
      `document.querySelector('[role="alert"]')?.textContent.includes("Plan neu")`,
      "the schedule conflict and reload action",
    );
    const conflictState = await evaluate<{ savedName: string; reloadLabel: string }>(`(() => ({
      savedName: window.__testPlan.tasks.find(task => task.uid === "a").name,
      reloadLabel: document.querySelector('[role="alert"] button')?.textContent.trim() || "",
    }))()`);
    assert.deepEqual(conflictState, {
      savedName: "Änderung einer anderen Person",
      reloadLabel: "Plan neu laden",
    });

    await send("Emulation.setDeviceMetricsOverride", { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${webPort}/` });
    await waitForBrowser(`document.querySelector('.dashboard-grid') !== null`, "the dashboard");
    const desktopLayout = await evaluate<{ columns: number; milestonesBelowProjects: boolean; noPageOverflow: boolean }>(`(() => {
      const grid = document.querySelector('.dashboard-grid');
      const projects = document.querySelector('.projects-panel').getBoundingClientRect();
      const milestones = document.querySelector('.milestone-panel, .unanswered-requests-panel').getBoundingClientRect();
      return {
        columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
        milestonesBelowProjects: milestones.top >= projects.bottom,
        noPageOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      };
    })()`);
    assert.deepEqual(desktopLayout, { columns: 1, milestonesBelowProjects: true, noPageOverflow: true });

    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const mobileLayout = await evaluate<{ noPageOverflow: boolean; noTableOverflow: boolean; milestonesBelowProjects: boolean }>(`(() => {
      const projects = document.querySelector('.projects-panel').getBoundingClientRect();
      const milestones = document.querySelector('.milestone-panel, .unanswered-requests-panel').getBoundingClientRect();
      const table = document.querySelector('.dashboard-project-table');
      return {
        noPageOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        noTableOverflow: table.scrollWidth <= table.clientWidth,
        milestonesBelowProjects: milestones.top >= projects.bottom,
      };
    })()`);
    assert.deepEqual(mobileLayout, { noPageOverflow: true, noTableOverflow: true, milestonesBelowProjects: true });

    await send("Emulation.setDeviceMetricsOverride", { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `http://127.0.0.1:${webPort}/projects` });
    await waitForBrowser(`document.querySelector('[data-testid="button-connect-itwo"]') !== null`, "the iTWO connection button");
    await evaluate(`document.querySelector('[data-testid="button-connect-itwo"]').click()`);
    await waitForBrowser(
      `document.querySelectorAll('.itwo-option-card').length === 3`,
      "the three generated iTWO project options",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="title-itwo-project-options"]').textContent.trim() === "Projekt auswählen"`),
      true,
      "the selection dialog should have a clear project title",
    );
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="dialog-itwo-project-options"]').textContent.includes("Dummy") === false`),
      true,
      "the project chooser should use production-style wording",
    );
    assert.equal(
      await evaluate<boolean>(`!window.__requestLog.some(request => request.path === "/api/projects/itwo-connection" && request.method === "POST")`),
      true,
      "opening the chooser must not create a project",
    );
    await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    const mobileOptionsLayout = await evaluate<{ noPageOverflow: boolean; optionCount: number; stacked: boolean }>(`(() => {
      const list = document.querySelector('.itwo-options-list');
      const cards = [...document.querySelectorAll('.itwo-option-card')];
      return {
        noPageOverflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        optionCount: cards.length,
        stacked: cards.length === 3 && cards[1].getBoundingClientRect().top > cards[0].getBoundingClientRect().top,
      };
    })()`);
    assert.deepEqual(mobileOptionsLayout, { noPageOverflow: true, optionCount: 3, stacked: true });
    await evaluate(`document.querySelector('.itwo-option-card input').click()`);
    await waitForBrowser(`document.querySelector('[data-testid="button-create-selected-itwo"]')?.disabled === false`, "a selected iTWO option");
    await evaluate(`document.querySelector('[data-testid="button-create-selected-itwo"]').click()`);
    await waitForBrowser(
      `window.__itwoCreateBody !== undefined && location.pathname === "/projects/40000000-0000-4000-8000-000000000004"`,
      "the created iTWO project detail",
    );
    assert.deepEqual(
      await evaluate<{ optionId: string; name: string }>(`window.__itwoCreateBody`),
      { optionId: "10000000-0000-4000-8000-000000000001", name: "Campuslabor – Innenausbau Bochum" },
      "only the selected project option should be submitted",
    );
    await waitForBrowser(`document.querySelector('[data-testid="gantt-task-a"]') !== null`, "the selected project schedule");
    assert.equal(
      await evaluate<boolean>(`document.querySelector('[data-testid="button-open-msproject-import"]') === null && document.querySelector('[data-testid="button-open-gaeb-import"]') === null && document.querySelector('[data-testid="button-open-refinement-import"]') === null`),
      true,
      "the created iTWO project should not offer file import buttons",
    );
  } finally {
    socket?.close();
    for (const child of children.reverse()) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      const didExit = await Promise.race([
        exited.then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3_000)),
      ]);
      if (!didExit) {
        const killed = once(child, "exit");
        child.kill("SIGKILL");
        await killed;
      }
    }
    await rm(userDataDir, { recursive: true, force: true });
  }
});
