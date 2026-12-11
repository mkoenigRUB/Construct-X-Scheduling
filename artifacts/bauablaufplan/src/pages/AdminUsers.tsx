import { type FormEvent, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetDashboardSummaryQueryKey,
  getGetSessionUserQueryKey,
  getGetUserProfileQueryKey,
  getListApplicationCompaniesQueryKey,
  getListApplicationUsersQueryKey,
  getListProjectMembershipsQueryKey,
  getListProjectsQueryKey,
  useCreateApplicationCompany,
  useListApplicationCompanies,
  useListApplicationUsers,
  useListProjectMemberships,
  useListProjects,
  useSetApplicationUserCompany,
  useSetProjectMembership,
  useUpdateApplicationCompany,
  type ApplicationCompany,
  type ProjectMembership,
} from "@workspace/api-client-react";
import {
  ArrowRight,
  Building2,
  Check,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeading } from "@/pages/Shared";

const BPN_PATTERN = /^BPN[LS][A-Z0-9]{12}$/;

function initials(name: string, email: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? `${words[0][0]}${words[1][0]}` : words[0]?.slice(0, 2) || email.slice(0, 2)).toLocaleUpperCase("de-DE");
}

function readErrorMessage(cause: unknown, fallback: string): string {
  if (cause && typeof cause === "object" && "data" in cause) {
    const data = (cause as { data?: { error?: unknown } }).data;
    if (typeof data?.error === "string" && data.error.trim()) return data.error;
  }
  return fallback;
}

export function AdminUsers({ isGlobalAdmin }: { isGlobalAdmin: boolean }) {
  const queryClient = useQueryClient();
  const users = useListApplicationUsers({ query: { enabled: isGlobalAdmin, queryKey: getListApplicationUsersQueryKey() } });
  const companies = useListApplicationCompanies({ query: { enabled: isGlobalAdmin, queryKey: getListApplicationCompaniesQueryKey() } });
  const memberships = useListProjectMemberships({ query: { enabled: isGlobalAdmin, queryKey: getListProjectMembershipsQueryKey() } });
  const projects = useListProjects({ query: { enabled: isGlobalAdmin, queryKey: getListProjectsQueryKey() } });
  const setMembership = useSetProjectMembership();
  const createCompany = useCreateApplicationCompany();
  const updateCompany = useUpdateApplicationCompany();
  const setUserCompany = useSetApplicationUserCompany();

  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("");
  const [userId, setUserId] = useState("");
  const [newRole, setNewRole] = useState<ProjectMembership["role"]>("editor");
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newCompanyBpn, setNewCompanyBpn] = useState("");
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [editCompanyName, setEditCompanyName] = useState("");
  const [editCompanyBpn, setEditCompanyBpn] = useState("");
  const [error, setError] = useState("");
  const [pendingKey, setPendingKey] = useState("");

  const memberKey = (pId: string, uId: string) => `${pId}:${uId}`;
  const currentMemberships = memberships.data ?? [];
  const currentCompanies = companies.data ?? [];
  const currentUsers = users.data ?? [];
  const unassignedCount = useMemo(
    () => currentUsers.filter(user => !user.companyId).length,
    [currentUsers],
  );
  const visibleUsers = useMemo(() => currentUsers.filter(user =>
    `${user.fullName} ${user.email} ${user.companyName ?? ""} ${user.companyBpn ?? user.senderBpn ?? ""}`
      .toLocaleLowerCase("de-DE")
      .includes(search.toLocaleLowerCase("de-DE")),
  ), [currentUsers, search]);

  const refreshAdminData = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getListProjectMembershipsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListApplicationUsersQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListApplicationCompaniesQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetSessionUserQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetUserProfileQueryKey() }),
  ]);

  const updateMembership = (pId: string, uId: string, role: ProjectMembership["role"] | null) => {
    const key = memberKey(pId, uId);
    setError("");
    setPendingKey(key);
    setMembership.mutate({ projectId: pId, userId: uId, data: { role } }, {
      onSuccess: () => { void refreshAdminData(); setPendingKey(""); },
      onError: (cause) => {
        setError(readErrorMessage(cause, "Die Projektberechtigung konnte nicht gespeichert werden. Bitte prüfen Sie Ihre Adminrechte und versuchen Sie es erneut."));
        setPendingKey("");
      },
    });
  };

  const addMembership = () => {
    if (!projectId || !userId) {
      setError("Wählen Sie ein Projekt und eine Person aus.");
      return;
    }
    updateMembership(projectId, userId, newRole);
  };

  const submitNewCompany = (event: FormEvent) => {
    event.preventDefault();
    const name = newCompanyName.trim();
    const bpn = newCompanyBpn.trim().toUpperCase();
    if (!name) {
      setError("Bitte geben Sie einen Unternehmensnamen ein.");
      return;
    }
    if (bpn && !BPN_PATTERN.test(bpn)) {
      setError("Die BPN muss dem Format BPNL… oder BPNS… mit insgesamt 16 Zeichen entsprechen.");
      return;
    }
    setError("");
    setPendingKey("company:create");
    createCompany.mutate({ data: bpn ? { name, bpn } : { name } }, {
      onSuccess: () => {
        setNewCompanyName("");
        setNewCompanyBpn("");
        void refreshAdminData();
        setPendingKey("");
      },
      onError: (cause) => {
        setError(readErrorMessage(cause, "Das Unternehmen konnte nicht angelegt werden."));
        setPendingKey("");
      },
    });
  };

  const startEditingCompany = (company: ApplicationCompany) => {
    setError("");
    setEditingCompanyId(company.id);
    setEditCompanyName(company.name);
    setEditCompanyBpn(company.bpn);
  };

  const cancelEditingCompany = () => {
    setEditingCompanyId(null);
    setEditCompanyName("");
    setEditCompanyBpn("");
  };

  const saveCompanyEdit = (companyId: string) => {
    const name = editCompanyName.trim();
    const bpn = editCompanyBpn.trim().toUpperCase();
    if (!name) {
      setError("Bitte geben Sie einen Unternehmensnamen ein.");
      return;
    }
    if (!BPN_PATTERN.test(bpn)) {
      setError("Die BPN muss dem Format BPNL… oder BPNS… mit insgesamt 16 Zeichen entsprechen.");
      return;
    }
    setError("");
    setPendingKey(`company:${companyId}`);
    updateCompany.mutate({ companyId, data: { name, bpn } }, {
      onSuccess: () => {
        cancelEditingCompany();
        void refreshAdminData();
        setPendingKey("");
      },
      onError: (cause) => {
        setError(readErrorMessage(cause, "Die Unternehmensdaten konnten nicht gespeichert werden."));
        setPendingKey("");
      },
    });
  };

  const assignUserCompany = (targetUserId: string, nextCompanyId: string) => {
    if (!nextCompanyId) return;
    setError("");
    setPendingKey(`user-company:${targetUserId}`);
    setUserCompany.mutate({ userId: targetUserId, data: { companyId: nextCompanyId } }, {
      onSuccess: () => {
        void refreshAdminData();
        setPendingKey("");
      },
      onError: (cause) => {
        setError(readErrorMessage(cause, "Die Unternehmenszuordnung konnte nicht gespeichert werden."));
        setPendingKey("");
      },
    });
  };

  if (!isGlobalAdmin) return <div className="admin-access-denied" role="alert"><b>Administratorzugriff erforderlich</b>Die Benutzer-, Unternehmens- und Projektzuordnungen können nur von globalen Administratorinnen und Administratoren verwaltet werden.</div>;

  const loading = users.isLoading || companies.isLoading || memberships.isLoading || projects.isLoading;
  const failed = users.isError || companies.isError || memberships.isError || projects.isError;
  const anyMemberships = currentMemberships.length > 0;
  const retryAll = () => { void users.refetch(); void companies.refetch(); void memberships.refetch(); void projects.refetch(); };

  return <div className="users-layout">
    <PageHeading eyebrow="ADMINISTRATION" title="Benutzer, Unternehmen & Zugriffe" description="Verwalten Sie Unternehmen mit BPN, Benutzerzuordnungen und Projektberechtigungen."/>
    <div className="admin-callout"><ShieldCheck size={18}/><span>Jedes Konto gehört genau einem Unternehmen. Dessen BPN gilt als Absender-BPN für alle zugehörigen Personen. Projektzugriffe bleiben weiterhin pro Person und Projekt geregelt.</span></div>
    {error && <div className="membership-error" role="alert" data-testid="admin-users-error">{error}</div>}
    {loading ? <section className="content-panel" aria-label="Benutzer, Unternehmen und Mitgliedschaften werden geladen"><div className="skeleton-stack">{Array.from({ length: 5 }, (_, i) => <div className="skeleton-row" key={i}><i/><span/><b/></div>)}</div></section>
      : failed ? <section className="content-panel"><div className="error-panel"><RefreshCw size={20}/><div><strong>Verwaltungsdaten nicht verfügbar</strong><p>Benutzer, Unternehmen, Projekte oder Mitgliedschaften konnten nicht geladen werden.</p><Button variant="outline" size="sm" onClick={retryAll}>Erneut laden</Button></div></div></section>
        : <>
          <div className="admin-metrics">
            <div className="admin-metric"><b>{currentCompanies.length}</b><span>Unternehmen</span></div>
            <div className="admin-metric"><b>{currentUsers.length}</b><span>Registrierte Personen</span></div>
            <div className={`admin-metric${unassignedCount > 0 ? " is-warning" : ""}`}><b>{unassignedCount}</b><span>Ohne Unternehmen</span></div>
            <div className="admin-metric"><b>{projects.data?.length ?? 0}</b><span>Projekte</span></div>
            <div className="admin-metric"><b>{currentMemberships.length}</b><span>Projektzugriffe</span></div>
          </div>

          <section className="content-panel" data-testid="section-admin-companies">
            <div className="membership-toolbar">
              <div><div className="eyebrow">UNTERNEHMEN</div><h2>Unternehmen & BPN verwalten</h2></div>
              <span className="list-count">{currentCompanies.length} Unternehmen</span>
            </div>
            <form className="company-create-form" onSubmit={submitNewCompany} aria-label="Neues Unternehmen anlegen">
              <Input
                value={newCompanyName}
                onChange={event => setNewCompanyName(event.target.value)}
                placeholder="Unternehmensname"
                aria-label="Unternehmensname"
                disabled={pendingKey === "company:create"}
                data-testid="input-company-name"
              />
              <Input
                value={newCompanyBpn}
                onChange={event => setNewCompanyBpn(event.target.value.toUpperCase())}
                placeholder="BPN (optional – wird sonst erzeugt)"
                aria-label="Unternehmens-BPN optional"
                className="font-mono-data"
                disabled={pendingKey === "company:create"}
                data-testid="input-company-bpn"
              />
              <Button type="submit" size="sm" disabled={!!pendingKey} data-testid="button-create-company">
                <Plus size={14}/> Unternehmen anlegen
              </Button>
            </form>
            {currentCompanies.length === 0
              ? <div className="membership-empty"><Building2 size={17}/><p>Noch keine Unternehmen angelegt. Legen Sie zuerst ein Unternehmen an, um Benutzer zuzuordnen.</p></div>
              : <div className="users-table">
                <table>
                  <thead><tr><th>Unternehmen</th><th>BPN</th><th>Zugeordnete Personen</th><th/></tr></thead>
                  <tbody>
                    {currentCompanies.map(company => {
                      const isEditing = editingCompanyId === company.id;
                      const isSaving = pendingKey === `company:${company.id}`;
                      return <tr key={company.id} data-testid={`row-company-${company.id}`}>
                        <td>
                          {isEditing
                            ? <Input
                                value={editCompanyName}
                                onChange={event => setEditCompanyName(event.target.value)}
                                aria-label="Unternehmensname bearbeiten"
                                disabled={isSaving}
                                data-testid={`input-edit-company-name-${company.id}`}
                              />
                            : <b className="membership-project-name">{company.name}</b>}
                        </td>
                        <td className="font-mono-data">
                          {isEditing
                            ? <Input
                                value={editCompanyBpn}
                                onChange={event => setEditCompanyBpn(event.target.value.toUpperCase())}
                                aria-label="Unternehmens-BPN bearbeiten"
                                className="font-mono-data"
                                disabled={isSaving}
                                data-testid={`input-edit-company-bpn-${company.id}`}
                              />
                            : company.bpn}
                        </td>
                        <td><span className="count-pill">{company.memberCount}</span> Personen</td>
                        <td className="company-row-actions">
                          {isEditing
                            ? <>
                                <button
                                  type="button"
                                  className="company-edit-action is-save"
                                  onClick={() => saveCompanyEdit(company.id)}
                                  disabled={isSaving}
                                  data-testid={`button-save-company-${company.id}`}
                                >
                                  <Check size={13}/>{isSaving ? "Speichert …" : "Speichern"}
                                </button>
                                <button
                                  type="button"
                                  className="company-edit-action"
                                  onClick={cancelEditingCompany}
                                  disabled={isSaving}
                                  data-testid={`button-cancel-company-${company.id}`}
                                >
                                  <X size={13}/>Abbrechen
                                </button>
                              </>
                            : <button
                                type="button"
                                className="company-edit-action"
                                onClick={() => startEditingCompany(company)}
                                disabled={!!pendingKey}
                                data-testid={`button-edit-company-${company.id}`}
                              >
                                <Pencil size={13}/>Bearbeiten
                              </button>}
                        </td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>}
          </section>

          <section className="content-panel" data-testid="section-admin-users">
            <div className="membership-toolbar">
              <div><div className="eyebrow">ANWENDUNGSKONTEN</div><h2>Registrierte Personen & Unternehmenszuordnung</h2></div>
              <div className="search-box"><Input type="search" placeholder="Name, E-Mail, Unternehmen oder BPN" aria-label="Personen suchen" value={search} onChange={event => setSearch(event.target.value)} data-testid="input-search-users"/></div>
            </div>
            {!visibleUsers.length ? <div className="membership-empty">{search ? "Keine Personen für diese Suche gefunden." : "Noch keine registrierten Personen."}</div> : <div className="users-table">
              <table><thead><tr><th>Person</th><th>Rolle</th><th>Unternehmen</th><th>Unternehmens-BPN</th><th>Projektzugriffe</th></tr></thead><tbody>
                {visibleUsers.map(user => {
                  const count = currentMemberships.filter(item => item.userId === user.id).length;
                  const isUpdatingCompany = pendingKey === `user-company:${user.id}`;
                  return <tr key={user.id} data-testid={`row-user-${user.id}`}>
                    <td>
                      <div className="user-cell">
                        <span className="user-avatar">{initials(user.fullName, user.email)}</span>
                        <span className="user-name">
                          <b>{user.fullName || "Name nicht angegeben"}</b>
                          <small>{user.email}</small>
                        </span>
                      </div>
                    </td>
                    <td><span className={`role-chip${user.isGlobalAdmin ? " admin" : ""}`}><ShieldCheck size={12}/>{user.isGlobalAdmin ? "Global Admin" : "Mitglied"}</span></td>
                    <td>
                      <div className="user-company-cell">
                        <select
                          className={`membership-role-select user-company-select${!user.companyId ? " is-unassigned" : ""}`}
                          aria-label={`Unternehmen für ${user.fullName || user.email}`}
                          value={user.companyId ?? ""}
                          disabled={isUpdatingCompany || currentCompanies.length === 0}
                          onChange={event => assignUserCompany(user.id, event.target.value)}
                          data-testid={`select-user-company-${user.id}`}
                        >
                          <option value="" disabled>
                            {currentCompanies.length === 0 ? "Erst Unternehmen anlegen …" : "Noch nicht zugeordnet …"}
                          </option>
                          {currentCompanies.map(company => (
                            <option key={company.id} value={company.id}>{company.name}</option>
                          ))}
                        </select>
                        {!user.companyId && <span className="company-pending-chip" data-testid={`badge-unassigned-${user.id}`}>Ausstehend</span>}
                      </div>
                    </td>
                    <td className="font-mono-data">{user.companyBpn || "—"}</td>
                    <td><span className="count-pill">{count}</span> Projekte</td>
                  </tr>;
                })}
              </tbody></table>
            </div>}
          </section>

          <section className="content-panel">
            <div className="membership-toolbar"><div><div className="eyebrow">PROJEKTZUGRIFFE</div><h2>Mitgliedschaften zuweisen</h2></div><span className="list-count">{currentMemberships.length} aktive Zuordnungen</span></div>
            {projects.data?.length && currentUsers.length ? <div className="membership-add" aria-label="Neue Projektmitgliedschaft">
              <select aria-label="Projekt auswählen" value={projectId} onChange={event => setProjectId(event.target.value)} data-testid="select-membership-project">
                <option value="">Projekt auswählen …</option>{projects.data.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
              <select aria-label="Person auswählen" value={userId} onChange={event => setUserId(event.target.value)} data-testid="select-membership-user">
                <option value="">Person auswählen …</option>{currentUsers.map(user => <option key={user.id} value={user.id}>{user.fullName || user.email} · {user.companyName || "ohne Unternehmen"}</option>)}
              </select>
              <select aria-label="Neue Projektrolle" value={newRole} onChange={event => setNewRole(event.target.value as ProjectMembership["role"])} data-testid="select-membership-role">
                <option value="owner">Verantwortlich</option><option value="editor">Bearbeiten</option><option value="reader">Lesen</option>
              </select>
              <Button size="sm" onClick={addMembership} disabled={!!pendingKey} data-testid="button-add-membership"><UsersRound size={14}/> Zugriff setzen</Button>
            </div> : <div className="membership-empty">Für eine Zuordnung benötigen Sie mindestens ein Projekt und eine registrierte Person.</div>}
            {!anyMemberships ? <div className="membership-empty"><KeyRound size={17}/><p>Noch keine Projektmitgliedschaften vorhanden.</p></div> : <div className="users-table">
              <table><thead><tr><th>Projekt</th><th>Person</th><th>Projektrolle</th><th/></tr></thead><tbody>
                {currentMemberships.map((membership, index) => {
                  const key = memberKey(membership.projectId, membership.userId);
                  return <tr key={`${key}-${index}`} data-testid={`row-membership-${membership.projectId}-${membership.userId}`}>
                    <td><b className="membership-project-name">{membership.projectName}</b></td>
                    <td><div className="user-cell"><span className="user-avatar">{initials(membership.fullName, membership.email)}</span><span className="user-name"><b>{membership.fullName || "Name nicht angegeben"}</b><small>{membership.email}</small></span></div></td>
                    <td><select className="membership-role-select" aria-label={`${membership.fullName} – Projektrolle`} value={membership.role} disabled={pendingKey === key} onChange={event => updateMembership(membership.projectId, membership.userId, event.target.value as ProjectMembership["role"])} data-testid={`select-role-${membership.projectId}-${membership.userId}`}>
                      <option value="owner">Verantwortlich</option><option value="editor">Bearbeiten</option><option value="reader">Lesen</option>
                    </select></td>
                    <td><button type="button" className="membership-action" onClick={() => updateMembership(membership.projectId, membership.userId, null)} disabled={pendingKey === key} aria-label={`Zugriff für ${membership.fullName} entfernen`} data-testid={`button-remove-membership-${membership.projectId}-${membership.userId}`}><Trash2 size={13}/>{pendingKey === key ? "Speichert …" : "Entfernen"}</button></td>
                  </tr>;
                })}
              </tbody></table>
            </div>}
          </section>

          <div className="admin-callout"><ArrowRight size={16}/><span>Änderungen an Unternehmen, BPN und Zuordnungen werden unmittelbar auf dem Server gespeichert und bleiben über erneute Anmeldungen hinweg erhalten.</span></div>
        </>}
  </div>;
}
