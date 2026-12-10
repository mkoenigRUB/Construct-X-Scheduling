import { useMemo, useState } from "react";
import type {
  BreakdownNode,
  GaebDocument,
  Project,
  ScheduleTask,
} from "@workspace/api-client-react";
import { Download, Loader2, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConstructXJsonPreview } from "@/components/construct-x-json-preview";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  constructXExportFileName,
  buildConstructXPlanningContext,
  constructXRefinementRequestFileName,
  defaultConstructXBaseUri,
} from "@/lib/construct-x-export";
import { getGetUserProfileQueryKey, useGetUserProfile } from "@workspace/api-client-react";
import {
  buildConstructXTaskRequestNotification,
  validateConstructXTaskRequestNotification,
} from "@/lib/construct-x-task-request-notification";

type PreviewDocument = "notification" | "planning-context";

export function ConstructXRefinementRequestDialog({
  project,
  tasks,
  wbsNodes,
  lbsNodes,
  gaebDocument,
  selectedTaskUids,
}: {
  project: Project;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  gaebDocument: GaebDocument | null;
  selectedTaskUids: Set<string>;
}) {
  const [open, setOpen] = useState(false);
  const [baseUri, setBaseUri] = useState(() => defaultConstructXBaseUri(project.id));
  const [receiverBpn, setReceiverBpn] = useState("");
  const [expectedResponseBy, setExpectedResponseBy] = useState("");
  const [sentDateTime, setSentDateTime] = useState(() => new Date().toISOString());
  const [messageId, setMessageId] = useState(() => `urn:uuid:${crypto.randomUUID()}`);
  const [previewDocument, setPreviewDocument] = useState<PreviewDocument>("notification");
  const [error, setError] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  const userProfile = useGetUserProfile({
    query: { queryKey: getGetUserProfileQueryKey(), staleTime: Infinity, enabled: open },
  });
  const senderBpn = userProfile.data?.senderBpn ?? "";

  const preview = useMemo(() => {
    try {
      const planningContext = buildConstructXPlanningContext({
        project,
        tasks,
        wbsNodes,
        lbsNodes,
        gaebDocument,
        selectedTaskUids,
        baseUri,
        generatedAt: sentDateTime,
      });
      const notification = buildConstructXTaskRequestNotification({
        project,
        tasks,
        selectedTaskUids,
        baseUri,
        contextResource: planningContext.id,
        senderBpn,
        receiverBpn,
        expectedResponseBy,
        sentDateTime,
        messageId,
      });
      return {
        planningContext,
        notification,
        planningContextSource: `${JSON.stringify(planningContext, null, 2)}\n`,
        notificationSource: `${JSON.stringify(notification, null, 2)}\n`,
        notificationPreviewSource: `${JSON.stringify({
          ...notification,
          header: { ...notification.header, senderBpn: "[intern gespeichert]" },
        }, null, 2)}\n`,
        validationIssues: validateConstructXTaskRequestNotification(notification),
        error: "",
      };
    } catch (cause) {
      return {
        planningContext: null,
        notification: null,
        planningContextSource: "",
        notificationSource: "",
        notificationPreviewSource: "",
        validationIssues: [],
        error: cause instanceof Error
          ? cause.message
          : "Die Anfragevorschau konnte nicht erstellt werden.",
      };
    }
  }, [project, tasks, wbsNodes, lbsNodes, gaebDocument, selectedTaskUids, baseUri, senderBpn, receiverBpn, expectedResponseBy, sentDateTime, messageId]);

  const download = async () => {
    if (!preview.notification || !preview.planningContext) {
      setError(preview.error || "Die Anfragevorschau konnte nicht erstellt werden.");
      return;
    }
    if (preview.validationIssues.length > 0) {
      setError(preview.validationIssues.join("\n"));
      return;
    }
    setIsValidating(true);
    setError("");
    try {
      const [{ validateConstructXPlanningContext }, { constructXShapeSources }] = await Promise.all([
        import("@/lib/construct-x-validation"),
        import("@/lib/construct-x-shape-sources"),
      ]);
      const validation = await validateConstructXPlanningContext(preview.planningContext, constructXShapeSources);
      if (!validation.conforms) {
        const visibleIssues = validation.issues.map((issue) => `• ${issue}`).join("\n");
        const hiddenIssueCount = validation.totalIssues - validation.issues.length;
        setError(
          `Der referenzierte Planungskontext erfüllt die offiziellen Construct-X-SHACL-Profile nicht (${validation.totalIssues} ${validation.totalIssues === 1 ? "SHACL-Verstoß" : "SHACL-Verstöße"}). Der Download wurde gestoppt.\n${visibleIssues}${hiddenIssueCount > 0 ? `\n• … und ${hiddenIssueCount} weitere` : ""}`,
        );
        return;
      }

      const downloadJson = (source: string, fileName: string) => {
        const blob = new Blob([source], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      };
      downloadJson(preview.planningContextSource, constructXExportFileName(project.name));
      downloadJson(preview.notificationSource, constructXRefinementRequestFileName(project.name));
      setError("");
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Die Anfrage konnte nicht erstellt werden.");
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={selectedTaskUids.size === 0}
        title={selectedTaskUids.size === 0 ? "Markieren Sie zuerst Vorgänge im Gantt oder Netzplan." : undefined}
        onClick={() => {
          setError("");
          setSentDateTime(new Date().toISOString());
          setMessageId(`urn:uuid:${crypto.randomUUID()}`);
          setExpectedResponseBy("");
          setPreviewDocument("notification");
          setOpen(true);
        }}
        data-testid="button-open-refinement-request-export"
      >
        <MessageSquareText size={14} /> Feinterminierung anfragen
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="construct-x-export-dialog" data-testid="dialog-refinement-request-export">
          <DialogHeader>
            <div className="eyebrow">CONSTRUCT-X · ANFRAGE</div>
            <DialogTitle>Feinterminierung anfragen</DialogTitle>
          </DialogHeader>

          <div className="construct-x-uri-field">
            <label htmlFor="refinement-request-base-uri">Basis-URI für Notification und Planungskontext</label>
            <input
              id="refinement-request-base-uri"
              type="url"
              value={baseUri}
              onChange={(event) => {
                setBaseUri(event.target.value);
                setError("");
              }}
              data-testid="input-refinement-request-base-uri"
            />
          </div>

          <div className="refinement-notification-fields">
            <div className="construct-x-uri-field">
              <label htmlFor="refinement-request-receiver-bpn">Empfänger-BPN</label>
              <input
                id="refinement-request-receiver-bpn"
                value={receiverBpn}
                onChange={(event) => {
                  setReceiverBpn(event.target.value.toUpperCase());
                  setError("");
                }}
                placeholder="BPNL… oder BPNS…"
                autoComplete="off"
                data-testid="input-refinement-request-receiver-bpn"
              />
            </div>
            <div className="construct-x-uri-field refinement-response-deadline">
              <label htmlFor="refinement-request-response-by">Antwort erwartet bis</label>
              <input
                id="refinement-request-response-by"
                type="datetime-local"
                value={expectedResponseBy}
                onChange={(event) => {
                  setExpectedResponseBy(event.target.value);
                  setError("");
                }}
                data-testid="input-refinement-request-response-by"
              />
            </div>
          </div>

          {preview.notificationSource && preview.planningContextSource
            ? <>
              <div className="refinement-preview-document-tabs" role="tablist" aria-label="Notification-Dateien">
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewDocument === "notification"}
                  className={previewDocument === "notification" ? "selected" : ""}
                  onClick={() => setPreviewDocument("notification")}
                  data-testid="tab-refinement-notification"
                >
                  Notification
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewDocument === "planning-context"}
                  className={previewDocument === "planning-context" ? "selected" : ""}
                  onClick={() => setPreviewDocument("planning-context")}
                  data-testid="tab-refinement-planning-context"
                >
                  Planungskontext
                </button>
              </div>
              {previewDocument === "notification"
                ? <ConstructXJsonPreview source={preview.notificationPreviewSource} redactedInternalValues/>
                : <ConstructXJsonPreview source={preview.planningContextSource}/>}
            </>
            : <div className="construct-x-export-error" role="alert" data-testid="refinement-request-preview-error">{preview.error}</div>}
          {userProfile.isError && <div className="construct-x-export-error" role="alert" data-testid="refinement-request-profile-error">Das gespeicherte Benutzerprofil konnte nicht geladen werden. Bitte versuchen Sie es erneut.</div>}
          {!userProfile.isLoading && preview.validationIssues.length > 0 && <div className="construct-x-export-error" role="alert" data-testid="refinement-request-required-fields">{preview.validationIssues.join(" ")}</div>}
          {error && <div className="construct-x-export-error" role="alert" data-testid="refinement-request-export-error" style={{ whiteSpace: "pre-line" }}>{error}</div>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              data-testid="button-cancel-refinement-request-export"
            >
              Abbrechen
            </Button>
            <Button
              type="button"
              onClick={download}
              disabled={selectedTaskUids.size === 0 || isValidating || userProfile.isLoading || !senderBpn || !preview.notification || !preview.planningContext || preview.validationIssues.length > 0}
              data-testid="button-download-refinement-request-json"
            >
              {isValidating ? <Loader2 size={15} className="animate-spin"/> : <Download size={15}/>}
              {isValidating ? "Profile werden geprüft …" : "Beide JSON-Dateien herunterladen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
