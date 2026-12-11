import { useState } from "react";
import {
  getGetDashboardSummaryQueryKey,
  getGetProjectPlanQueryKey,
  getListProjectsQueryKey,
  type ContractorOption,
  type BreakdownNode,
  type GaebDocument,
  type Project,
  type ProjectPlan,
  type ScheduleTask,
  useListContractorOptions,
  useUpdateProjectContractors,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, CalendarDays, ChevronDown, ChevronRight, Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ContractorDateConfirmationDialog } from "@/components/contractor-date-confirmation-dialog";
import {
  coordinationStatusLabels,
  getTaskCoordinationStatus,
} from "@/lib/task-coordination-status";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function ContractorSection({
  project,
  tasks,
  wbsNodes,
  lbsNodes,
  gaebDocument,
  expandedContractorId,
  onToggleContractor,
  selectedTaskCount,
  assigningContractorId,
  assignmentError,
  onAssignSelectedTasks,
  filteredTaskUids,
  onToggleTaskFilter,
}: {
  project: Project;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  gaebDocument: GaebDocument | null;
  expandedContractorId: string | null;
  onToggleContractor: (contractorId: string) => void;
  selectedTaskCount: number;
  assigningContractorId: string | null;
  assignmentError: string;
  onAssignSelectedTasks: (contractorId: string) => void;
  filteredTaskUids: Set<string>;
  onToggleTaskFilter: (taskUid: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const options = useListContractorOptions({
    query: { enabled: dialogOpen, staleTime: 5 * 60 * 1000 },
  });
  const update = useUpdateProjectContractors();
  const assignedIds = project.contractors.map((contractor) => contractor.id);
  const openDialog = () => {
    setSelectedIds(new Set());
    setError("");
    setDialogOpen(true);
  };

  const saveContractors = async (contractorIds: string[]) => {
    setError("");
    try {
      const updatedProject = await update.mutateAsync({
        projectId: project.id,
        data: {
          expectedContractorIds: assignedIds,
          contractorIds,
        },
      });
      queryClient.setQueryData<ProjectPlan>(
        getGetProjectPlanQueryKey(project.id),
        (current) => current ? { ...current, project: updatedProject } : current,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(project.id) }),
        queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
      ]);
      return true;
    } catch (cause) {
      const message = typeof cause === "object" && cause !== null && "data" in cause
        && typeof cause.data === "object" && cause.data !== null && "error" in cause.data
        && typeof cause.data.error === "string"
        ? cause.data.error
        : "Die Auftragnehmer konnten nicht gespeichert werden.";
      setError(message);
      await queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(project.id) });
      return false;
    }
  };

  const addSelected = async () => {
    const nextIds = [...assignedIds, ...selectedIds];
    if (await saveContractors(nextIds)) {
      setDialogOpen(false);
      setSelectedIds(new Set());
    }
  };

  const removeContractor = (contractor: ContractorOption) => {
    void saveContractors(assignedIds.filter((id) => id !== contractor.id));
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section className="contractor-section" aria-label="Auftragnehmer" data-testid="section-contractors">
      <div className="contractor-section-header">
        <button
          type="button"
          className="contractor-section-toggle"
          aria-expanded={expanded}
          aria-controls="contractor-section-content"
          onClick={() => setExpanded((value) => !value)}
          data-testid="button-toggle-contractors"
        >
          <ChevronDown size={17} className={expanded ? "" : "is-collapsed"} />
          <Building2 size={18} />
          <span>Auftragnehmer</span>
        </button>
        <Button type="button" onClick={openDialog} data-testid="button-add-contractor">
          <Plus size={16} /> Unternehmen hinzufügen
        </Button>
      </div>

      <div id="contractor-section-content" className="contractor-section-content" hidden={!expanded}>
          {expanded && <>
          {project.contractors.length > 0 && <p className="contractor-selection-hint" role="status" data-testid="contractor-selection-hint">
            {selectedTaskCount > 0
              ? `${selectedTaskCount} Vorgänge der untersten Ebene ausgewählt.`
              : "Wählen Sie Vorgänge im Gantt oder Netzplan aus. Sammelvorgänge selbst werden nicht zugeordnet."}
          </p>}
          {project.contractors.length ? (
            <div className="contractor-card-grid">
              {project.contractors.map((contractor) => {
                const contractorTaskUids = new Set(contractor.taskUids ?? []);
                const selectedCompanyTaskUids = new Set(
                  [...filteredTaskUids].filter((uid) => contractorTaskUids.has(uid)),
                );
                return (
                  <article className="contractor-card" key={contractor.id} data-testid={`contractor-card-${contractor.id}`}>
                  <div className="contractor-card-icon"><Building2 size={17} /></div>
                  <button
                    type="button"
                    className="contractor-card-toggle"
                    aria-expanded={expandedContractorId === contractor.id}
                    aria-controls={`contractor-activities-${contractor.id}`}
                    onClick={() => onToggleContractor(contractor.id)}
                    data-testid={`button-toggle-contractor-${contractor.id}`}
                  >
                    <ChevronDown size={14} className={expandedContractorId === contractor.id ? "" : "is-collapsed"} />
                    <div className="contractor-card-copy">
                      <h3>{contractor.name}</h3>
                      <span>{contractor.trades.join(" · ")}</span>
                      {contractor.bpn && <span className="contractor-card-bpn"><b>BPN</b> <code>{contractor.bpn}</code></span>}
                    </div>
                  </button>
                  <div className="contractor-card-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="contractor-assign-button"
                      disabled={selectedTaskCount === 0 || assigningContractorId !== null || update.isPending}
                      onClick={() => onAssignSelectedTasks(contractor.id)}
                      title={selectedTaskCount === 0 ? "Wählen Sie zuerst Vorgänge im Gantt oder Netzplan aus." : `Ausgewählte Vorgänge ${contractor.name} zuordnen`}
                      data-testid={`button-assign-contractor-${contractor.id}`}
                    >
                      {assigningContractorId === contractor.id ? "Wird zugeordnet …" : "Zuordnen"}
                    </Button>
                    <ContractorDateConfirmationDialog
                      project={project}
                      contractor={contractor}
                      tasks={tasks}
                      wbsNodes={wbsNodes}
                      lbsNodes={lbsNodes}
                      gaebDocument={gaebDocument}
                      selectedTaskUids={selectedCompanyTaskUids}
                    />
                  </div>
                  <button
                    type="button"
                    className="contractor-remove"
                    aria-label={`${contractor.name} aus dem Projekt entfernen`}
                    title="Aus Projekt entfernen"
                    disabled={update.isPending}
                    onClick={() => removeContractor(contractor)}
                    data-testid={`button-remove-contractor-${contractor.id}`}
                  >
                    <X size={15} />
                  </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="contractor-empty">Noch keine Auftragnehmer zugeordnet.</p>
          )}
          {project.contractors.map((contractor) => {
            if (expandedContractorId !== contractor.id) return null;
            const assignedTaskUids = contractor.taskUids ?? [];
            const assignedTaskUidSet = new Set(assignedTaskUids);
            const assignedTasks = tasks.filter((task) => assignedTaskUidSet.has(task.uid));
            const missingAssignments = assignedTaskUids.length - assignedTasks.length;
            return (
              <section
                id={`contractor-activities-${contractor.id}`}
                className="contractor-activities"
                key={contractor.id}
                aria-label={`Zugeordnete Aktivitäten für ${contractor.name}`}
                data-testid={`contractor-activities-${contractor.id}`}
              >
                <div className="contractor-activities-heading">
                  <h3><ChevronRight size={14} /> Aktivitäten von {contractor.name}</h3>
                  <span>{assignedTasks.length} zugeordnet</span>
                </div>
                {assignedTasks.length ? (
                  <div className="contractor-activity-grid">
                    {assignedTasks.map((task) => {
                      const coordinationStatus = getTaskCoordinationStatus(task, project.contractors);
                      return <article className={`contractor-activity-card status-${coordinationStatus}`} key={task.uid} data-testid={`contractor-activity-${task.uid}`}>
                        <div className="contractor-activity-card-heading">
                          <code>{task.outlineNumber || task.id}</code>
                          <span className={`contractor-activity-status status-${coordinationStatus}`} title={coordinationStatusLabels[coordinationStatus]}>
                            <i className={`coordination-status-swatch status-${coordinationStatus}`} aria-hidden="true"/>
                            {coordinationStatusLabels[coordinationStatus]}
                          </span>
                          <span>{task.percentComplete}%</span>
                        </div>
                        <label className="contractor-activity-filter">
                          <input
                            type="checkbox"
                            checked={filteredTaskUids.has(task.uid)}
                            onChange={() => onToggleTaskFilter(task.uid)}
                            aria-label={`Bauablauf, PSP, Ortsstrukturplan und LV nach ${task.name} filtern`}
                            data-testid={`checkbox-filter-contractor-task-${task.uid}`}
                          />
                          <span>In allen Ansichten filtern</span>
                        </label>
                        <h4>{task.name}</h4>
                        <p><CalendarDays size={12} />{task.startDate || "—"} – {task.finishDate || "—"}</p>
                      </article>;
                    })}
                  </div>
                ) : (
                  <p className="contractor-empty">Diesem Unternehmen sind noch keine Aktivitäten zugeordnet.</p>
                )}
                {missingAssignments > 0 && (
                  <p className="contractor-assignment-warning" role="status">
                    {missingAssignments} gespeicherte Zuordnung(en) verweisen auf Vorgänge, die nicht mehr im Terminplan stehen.
                  </p>
                )}
              </section>
            );
          })}
          {assignmentError && <p className="contractor-error" role="alert" data-testid="contractor-assignment-error">{assignmentError}</p>}
          {error && <p className="contractor-error" role="alert">{error}</p>}
          </>}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="contractor-dialog" data-testid="dialog-add-contractors">
          <DialogHeader>
            <div className="dialog-kicker">PROJEKTTEAM</div>
            <DialogTitle>Unternehmen hinzufügen</DialogTitle>
            <DialogDescription>Wählen Sie passende Beispielunternehmen für die Leistungen dieses Projekts aus.</DialogDescription>
          </DialogHeader>
          <div className="contractor-option-list">
            {options.isLoading ? (
              <div className="contractor-options-status"><Loader2 size={17} className="spin" /> Unternehmen werden geladen …</div>
            ) : options.isError ? (
              <div className="contractor-options-status is-error">Die Unternehmen konnten nicht geladen werden.</div>
            ) : options.data?.map((contractor) => {
              const alreadyAssigned = assignedIds.includes(contractor.id);
              const checked = alreadyAssigned || selectedIds.has(contractor.id);
              return (
                <label className={`contractor-option${alreadyAssigned ? " is-assigned" : ""}`} key={contractor.id}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={alreadyAssigned || update.isPending}
                    onChange={() => toggleSelected(contractor.id)}
                    data-testid={`checkbox-contractor-${contractor.id}`}
                  />
                  <span className="contractor-option-copy">
                    <b>{contractor.name}</b>
                    <small>{contractor.trades.join(" · ")}</small>
                  </span>
                  {alreadyAssigned && <small className="contractor-assigned-label">Bereits zugeordnet</small>}
                </label>
              );
            })}
          </div>
          <p className="contractor-sample-note">Die angezeigten Unternehmen sind Beispieldaten.</p>
          {error && <p className="contractor-error" role="alert">{error}</p>}
          <DialogFooter className="dialog-actions">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} data-testid="button-cancel-add-contractors">
              Abbrechen
            </Button>
            <Button
              type="button"
              onClick={() => void addSelected()}
              disabled={selectedIds.size === 0 || update.isPending || options.isLoading || options.isError}
              data-testid="button-confirm-add-contractors"
            >
              {update.isPending ? "Wird gespeichert …" : `Auswahl hinzufügen${selectedIds.size ? ` (${selectedIds.size})` : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
