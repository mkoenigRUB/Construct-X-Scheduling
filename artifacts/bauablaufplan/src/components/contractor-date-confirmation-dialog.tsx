import { useMemo, useState } from "react";
import type {
  BreakdownNode,
  GaebDocument,
  Project,
  ProjectPlan,
  ScheduleTask,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetDashboardSummaryQueryKey,
  getGetProjectPlanQueryKey,
  getListProjectsQueryKey,
  useGetUserProfile,
  useMarkContractorTasksInCoordination,
} from "@workspace/api-client-react";
import { CalendarCheck, Download, Loader2, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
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
  buildConstructXPlanningContext,
  constructXDateConfirmationNotificationFileName,
  constructXDateConfirmationPlanningContextFileName,
  defaultConstructXBaseUri,
} from "@/lib/construct-x-export";
import { getGetUserProfileQueryKey } from "@workspace/api-client-react";
import {
  buildConstructXTaskRequestNotification,
  validateConstructXTaskRequestNotification,
} from "@/lib/construct-x-task-request-notification";
import {
  buildScheduleConfirmationContext,
  projectScheduleConfirmationPolicy,
} from "@/lib/construct-x-date-confirmation";

type Contractor = Project["contractors"][number];
type PreviewDocument = "notification" | "planning-context";

function dateTimeLocalAfterDays(days: number): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("de-DE", { dateStyle: "medium" }).format(date);
}

function downloadJson(source: string, fileName: string): void {
  const blob = new Blob([source], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function ContractorDateConfirmationDialog({
  project,
  contractor,
  tasks,
  wbsNodes,
  lbsNodes,
  gaebDocument,
  selectedTaskUids,
}: {
  project: Project;
  contractor: Contractor;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  gaebDocument: GaebDocument | null;
  selectedTaskUids: Set<string>;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [requestKind, setRequestKind] = useState<"date-confirmation" | "detailed-scheduling">("date-confirmation");
  const [sentDateTime, setSentDateTime] = useState(() => new Date().toISOString());
  const [expectedResponseBy, setExpectedResponseBy] = useState(() => dateTimeLocalAfterDays(7));
  const [messageId, setMessageId] = useState(() => `urn:uuid:${crypto.randomUUID()}`);
  const [previewDocument, setPreviewDocument] = useState<PreviewDocument>("notification");
  const [includeEarliestStart, setIncludeEarliestStart] = useState(false);
  const [includeEarliestFinish, setIncludeEarliestFinish] = useState(false);
  const [includeLatestStart, setIncludeLatestStart] = useState(false);
  const [includeLatestFinish, setIncludeLatestFinish] = useState(false);
  const [includePredecessors, setIncludePredecessors] = useState(false);
  const [includeSuccessors, setIncludeSuccessors] = useState(false);
  const [includeComment, setIncludeComment] = useState(false);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  const markInCoordination = useMarkContractorTasksInCoordination();
  const userProfile = useGetUserProfile({
    query: {
      queryKey: getGetUserProfileQueryKey(),
      staleTime: Infinity,
      enabled: open,
    },
  });

  const assignedTaskUids = new Set(contractor.taskUids ?? []);
  const selectedCompanyTasks = tasks.filter(
    (task) => assignedTaskUids.has(task.uid) && selectedTaskUids.has(task.uid),
  );
  const selectedCompanyTaskUids = useMemo(
    () => new Set(selectedCompanyTasks.map((task) => task.uid)),
    [selectedCompanyTasks],
  );
  const missingRequiredDates = selectedCompanyTasks.filter(
    (task) => !task.startDate || !task.finishDate,
  );
  const senderBpn = userProfile.data?.senderBpn ?? "";
  const baseUri = defaultConstructXBaseUri(project.id);

  const preview = useMemo(() => {
    try {
      const rawContext = buildConstructXPlanningContext({
        project,
        tasks,
        wbsNodes,
        lbsNodes,
        gaebDocument,
        selectedTaskUids: selectedCompanyTaskUids,
        baseUri,
        generatedAt: sentDateTime,
        dependencyOptions: { includePredecessors, includeSuccessors },
      });
      const planningContext = buildScheduleConfirmationContext(rawContext, {
        includeEarliestStart,
        includeEarliestFinish,
        includeLatestStart,
        includeLatestFinish,
        includePredecessors,
        includeSuccessors,
        includeComment,
        comment,
      });
      const notification = buildConstructXTaskRequestNotification({
        project,
        tasks,
        selectedTaskUids: selectedCompanyTaskUids,
        baseUri,
        contextResource: planningContext.id,
        senderBpn,
        receiverBpn: contractor.bpn ?? "",
        expectedResponseBy,
        sentDateTime,
        messageId,
        title: selectedCompanyTasks.length === 1
          ? `Bitte Termin bestätigen: ${selectedCompanyTasks[0].name}`
          : `Bitte Termine bestätigen (${selectedCompanyTasks.length} Vorgänge) – ${project.name}`,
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
  }, [
    project,
    tasks,
    wbsNodes,
    lbsNodes,
    gaebDocument,
    selectedCompanyTaskUids,
    selectedCompanyTasks,
    baseUri,
    senderBpn,
    contractor.bpn,
    expectedResponseBy,
    sentDateTime,
    messageId,
    includeEarliestStart,
    includeEarliestFinish,
    includeLatestStart,
    includeLatestFinish,
    includePredecessors,
    includeSuccessors,
    includeComment,
    comment,
  ]);

  const openDialog = () => {
    setError("");
    setSentDateTime(new Date().toISOString());
    setExpectedResponseBy(dateTimeLocalAfterDays(7));
    setMessageId(`urn:uuid:${crypto.randomUUID()}`);
    setPreviewDocument("notification");
    setIncludeEarliestStart(false);
    setIncludeEarliestFinish(false);
    setIncludeLatestStart(false);
    setIncludeLatestFinish(false);
    setIncludePredecessors(false);
    setIncludeSuccessors(false);
    setIncludeComment(false);
    setComment("");
    setOpen(true);
  };

  const download = async () => {
    if (!preview.notification || !preview.planningContext) {
      setError(preview.error || "Die Anfragevorschau konnte nicht erstellt werden.");
      return;
    }
    if (missingRequiredDates.length > 0) {
      setError("Alle ausgewählten Vorgänge benötigen einen Start- und Endtermin.");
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
      const validation = await validateConstructXPlanningContext(
        preview.planningContext,
        constructXShapeSources,
      );
      if (!validation.conforms) {
        const visibleIssues = validation.issues.map((issue) => `• ${issue}`).join("\n");
        const hiddenIssueCount = validation.totalIssues - validation.issues.length;
        setError(
          `Der Planungskontext erfüllt die Construct-X-SHACL-Profile nicht (${validation.totalIssues} ${validation.totalIssues === 1 ? "Verstoß" : "Verstöße"}). Der Download wurde gestoppt.\n${visibleIssues}${hiddenIssueCount > 0 ? `\n• … und ${hiddenIssueCount} weitere` : ""}`,
        );
        return;
      }
      downloadJson(
        preview.planningContextSource,
        constructXDateConfirmationPlanningContextFileName(project.name),
      );
      downloadJson(
        preview.notificationSource,
        constructXDateConfirmationNotificationFileName(project.name),
      );
      let updatedPlan: ProjectPlan;
      try {
        updatedPlan = await markInCoordination.mutateAsync({
          projectId: project.id,
          contractorId: contractor.id,
          data: {
            expectedRevision: project.scheduleRevision,
            taskUids: [...selectedCompanyTaskUids],
          },
        });
      } catch (cause) {
        await queryClient.invalidateQueries({
          queryKey: getGetProjectPlanQueryKey(project.id),
        });
        const detail = typeof cause === "object" && cause !== null && "data" in cause
          && typeof cause.data === "object" && cause.data !== null && "error" in cause.data
          && typeof cause.data.error === "string"
          ? cause.data.error
          : "Bitte laden Sie den Projektplan neu und versuchen Sie es erneut.";
        setError(`Die JSON-Dateien wurden heruntergeladen, aber der Status konnte nicht gespeichert werden. ${detail}`);
        return;
      }
      queryClient.setQueryData<ProjectPlan>(
        getGetProjectPlanQueryKey(project.id),
        updatedPlan,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(project.id) }),
        queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
      ]);
      toast.success("Die Terminabstimmung wurde als zwei JSON-Dateien heruntergeladen.");
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message
        : "Die JSON-Dateien konnten nicht erstellt werden.");
    } finally {
      setIsValidating(false);
    }
  };

  const disabledReason = selectedCompanyTaskUids.size === 0
    ? "Markieren Sie zuerst mindestens einen Vorgang dieses Unternehmens."
    : !contractor.bpn
      ? "Für dieses Unternehmen ist keine BPN gespeichert."
      : undefined;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="contractor-confirm-button"
        disabled={Boolean(disabledReason)}
        title={disabledReason}
        onClick={openDialog}
        data-testid={`button-request-date-confirmation-${contractor.id}`}
      >
        <MessageSquareText size={14} /> Abstimmung anfragen
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="date-confirmation-dialog"
          data-testid={`dialog-date-confirmation-${contractor.id}`}
        >
          <DialogHeader>
            <div className="eyebrow">TERMINABSTIMMUNG · {contractor.name}</div>
            <DialogTitle>Termine bestätigen lassen</DialogTitle>
          </DialogHeader>

          <div className="date-confirmation-scroll">
            <fieldset className="date-confirmation-modes">
              <legend>Art der Abstimmung</legend>
              <label className={requestKind === "date-confirmation" ? "selected" : ""}>
                <input
                  type="radio"
                  name={`request-kind-${contractor.id}`}
                  value="date-confirmation"
                  checked={requestKind === "date-confirmation"}
                  onChange={() => setRequestKind("date-confirmation")}
                  data-testid="radio-confirm-date-confirmation"
                />
                <CalendarCheck size={16} />
                <span><b>Termine bestätigen</b><small>Die ausgewählten Termine prüfen und rückmelden.</small></span>
              </label>
              <label className="is-disabled">
                <input
                  type="radio"
                  name={`request-kind-${contractor.id}`}
                  value="detailed-scheduling"
                  checked={requestKind === "detailed-scheduling"}
                  onChange={() => setRequestKind("detailed-scheduling")}
                  disabled
                  data-testid="radio-detailed-scheduling"
                />
                <CalendarCheck size={16} />
                <span><b>Feinplanung vornehmen</b><small>Wird später verfügbar sein.</small></span>
              </label>
            </fieldset>

            <section className="date-confirmation-activities" aria-label="Vorgänge zur Abstimmung">
              <h3>Ausgewählte Vorgänge</h3>
              {selectedCompanyTasks.map((task) => (
                <article className="date-confirmation-activity" key={task.uid} data-testid={`confirmation-task-${task.uid}`}>
                  <code>{task.outlineNumber || task.id}</code>
                  <b>{task.name}</b>
                  <span>{formatDate(task.startDate)} – {formatDate(task.finishDate)}</span>
                </article>
              ))}
              {selectedCompanyTasks.length === 0 && (
                <p className="date-confirmation-empty">Für dieses Unternehmen ist kein Vorgang markiert.</p>
              )}
              {missingRequiredDates.length > 0 && (
                <p className="date-confirmation-warning" role="alert">
                  Bei {missingRequiredDates.length} ausgewählten Vorgang/Vorgängen fehlen Start- oder Endtermine.
                </p>
              )}
            </section>

            <div className="date-confirmation-fields">
              <label className="date-confirmation-field">
                <span>Policy</span>
                <select value={projectScheduleConfirmationPolicy.id} data-testid="select-confirmation-policy">
                  <option value={projectScheduleConfirmationPolicy.id}>
                    {projectScheduleConfirmationPolicy.label}
                  </option>
                </select>
              </label>
              <label className="date-confirmation-field">
                <span>Antwort erwartet bis</span>
                <input
                  type="datetime-local"
                  value={expectedResponseBy}
                  onChange={(event) => {
                    setExpectedResponseBy(event.target.value);
                    setError("");
                  }}
                  data-testid="input-confirmation-response-by"
                />
              </label>
            </div>

            <fieldset className="date-confirmation-data-fields">
              <legend>Zu übermittelnde Termindaten</legend>
              <label>
                <input type="checkbox" checked disabled data-testid="checkbox-confirmation-start" />
                <span>Starttermin <small>Immer enthalten</small></span>
              </label>
              <label>
                <input type="checkbox" checked disabled data-testid="checkbox-confirmation-finish" />
                <span>Endtermin <small>Immer enthalten</small></span>
              </label>
              <label>
                <input type="checkbox" checked={includeEarliestStart} onChange={(event) => setIncludeEarliestStart(event.target.checked)} data-testid="checkbox-confirmation-earliest-start" />
                <span>Frühester Starttermin</span>
              </label>
              <label>
                <input type="checkbox" checked={includeEarliestFinish} onChange={(event) => setIncludeEarliestFinish(event.target.checked)} data-testid="checkbox-confirmation-earliest-finish" />
                <span>Frühester Endtermin</span>
              </label>
              <label>
                <input type="checkbox" checked={includeLatestStart} onChange={(event) => setIncludeLatestStart(event.target.checked)} data-testid="checkbox-confirmation-latest-start" />
                <span>Spätester Starttermin</span>
              </label>
              <label>
                <input type="checkbox" checked={includeLatestFinish} onChange={(event) => setIncludeLatestFinish(event.target.checked)} data-testid="checkbox-confirmation-latest-finish" />
                <span>Spätester Endtermin</span>
              </label>
              <label>
                <input type="checkbox" checked={includePredecessors} onChange={(event) => setIncludePredecessors(event.target.checked)} data-testid="checkbox-confirmation-predecessors" />
                <span>Informationen zu Vorgängern</span>
              </label>
              <label>
                <input type="checkbox" checked={includeSuccessors} onChange={(event) => setIncludeSuccessors(event.target.checked)} data-testid="checkbox-confirmation-successors" />
                <span>Informationen zu Nachfolgern</span>
              </label>
            </fieldset>

            <fieldset className="date-confirmation-comment">
              <legend>Kommentar</legend>
              <label>
                <input type="checkbox" checked={includeComment} onChange={(event) => setIncludeComment(event.target.checked)} data-testid="checkbox-confirmation-comment" />
                <span>Kommentar in den Planungskontext aufnehmen</span>
              </label>
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                disabled={!includeComment}
                maxLength={2000}
                rows={3}
                placeholder="Optionaler Hinweis zur Terminabstimmung"
                data-testid="textarea-confirmation-comment"
              />
            </fieldset>

            {preview.notificationSource && preview.planningContextSource
              ? <>
                <div className="refinement-preview-document-tabs" role="tablist" aria-label="Anfragevorschau">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewDocument === "notification"}
                    className={previewDocument === "notification" ? "selected" : ""}
                    onClick={() => setPreviewDocument("notification")}
                    data-testid="tab-confirmation-notification"
                  >
                    Notification
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewDocument === "planning-context"}
                    className={previewDocument === "planning-context" ? "selected" : ""}
                    onClick={() => setPreviewDocument("planning-context")}
                    data-testid="tab-confirmation-planning-context"
                  >
                    Planungskontext
                  </button>
                </div>
                {previewDocument === "notification"
                  ? <ConstructXJsonPreview source={preview.notificationPreviewSource} redactedInternalValues />
                  : <ConstructXJsonPreview source={preview.planningContextSource} />}
              </>
              : <div className="construct-x-export-error" role="alert">{preview.error}</div>}
            {userProfile.isError && (
              <div className="construct-x-export-error" role="alert" data-testid="confirmation-profile-error">
                Das gespeicherte Benutzerprofil konnte nicht geladen werden.
              </div>
            )}
            {!userProfile.isLoading && preview.validationIssues.length > 0 && (
              <div className="construct-x-export-error" role="alert" data-testid="confirmation-required-fields">
                {preview.validationIssues.join(" ")}
              </div>
            )}
            {error && (
              <div className="construct-x-export-error" role="alert" data-testid="confirmation-export-error" style={{ whiteSpace: "pre-line" }}>
                {error}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} data-testid="button-cancel-date-confirmation">
              Abbrechen
            </Button>
            <Button
              type="button"
              onClick={download}
              disabled={
                selectedCompanyTaskUids.size === 0
                || missingRequiredDates.length > 0
                || isValidating
                || userProfile.isLoading
                || userProfile.isError
                || !senderBpn
                || !contractor.bpn
                || !expectedResponseBy
                || !preview.notification
                || !preview.planningContext
                || preview.validationIssues.length > 0
              }
              data-testid="button-download-date-confirmation"
            >
              {isValidating ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              {isValidating ? "Anfrage wird erstellt …" : "Anfrage als JSON herunterladen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
