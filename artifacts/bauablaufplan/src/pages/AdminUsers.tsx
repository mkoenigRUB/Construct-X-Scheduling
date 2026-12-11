import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetDashboardSummaryQueryKey,
  getListApplicationUsersQueryKey,
  getListProjectMembershipsQueryKey,
  getListProjectsQueryKey,
  useListApplicationUsers,
  useListProjectMemberships,
  useListProjects,
  useSetProjectMembership,
  type ProjectMembership,
} from "@workspace/api-client-react";
import { ArrowRight, KeyRound, RefreshCw, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeading } from "@/pages/Shared";

function initials(name: string, email: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? `${words[0][0]}${words[1][0]}` : words[0]?.slice(0, 2) || email.slice(0, 2)).toLocaleUpperCase("de-DE");
}

export function AdminUsers({ isGlobalAdmin }: { isGlobalAdmin: boolean }) {
  const queryClient = useQueryClient();
  const users = useListApplicationUsers({ query: { enabled: isGlobalAdmin, queryKey: getListApplicationUsersQueryKey() } });
  const memberships = useListProjectMemberships({ query: { enabled: isGlobalAdmin, queryKey: getListProjectMembershipsQueryKey() } });
  const projects = useListProjects({ query: { enabled: isGlobalAdmin, queryKey: getListProjectsQueryKey() } });
  const setMembership = useSetProjectMembership();
  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("");
  const [userId, setUserId] = useState("");
  const [newRole, setNewRole] = useState<ProjectMembership["role"]>("editor");
  const [error, setError] = useState("");
  const [pendingKey, setPendingKey] = useState("");
  const memberKey = (pId: string, uId: string) => `${pId}:${uId}`;
  const currentMemberships = memberships.data ?? [];
  const visibleUsers = useMemo(() => (users.data ?? []).filter(user =>
    `${user.fullName} ${user.email} ${user.senderBpn ?? ""}`.toLocaleLowerCase("de-DE").includes(search.toLocaleLowerCase("de-DE")),
  ), [users.data, search]);

  const refreshMembershipData = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: getListProjectMembershipsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListApplicationUsersQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
    queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
  ]);

  const updateMembership = (pId: string, uId: string, role: ProjectMembership["role"] | null) => {
    const key = memberKey(pId, uId);
    setError("");
    setPendingKey(key);
    setMembership.mutate({ projectId: pId, userId: uId, data: { role } }, {
      onSuccess: () => { void refreshMembershipData(); setPendingKey(""); },
      onError: () => { setError("Die Projektberechtigung konnte nicht gespeichert werden. Bitte prüfen Sie Ihre Adminrechte und versuchen Sie es erneut."); setPendingKey(""); },
    });
  };

  const addMembership = () => {
    if (!projectId || !userId) {
      setError("Wählen Sie ein Projekt und eine Person aus.");
      return;
    }
    updateMembership(projectId, userId, newRole);
  };

  if (!isGlobalAdmin) return <div className="admin-access-denied" role="alert"><b>Administratorzugriff erforderlich</b>Die Benutzer- und Projektmitgliedschaften können nur von globalen Administratorinnen und Administratoren verwaltet werden.</div>;

  const loading = users.isLoading || memberships.isLoading || projects.isLoading;
  const failed = users.isError || memberships.isError || projects.isError;
  const anyMemberships = currentMemberships.length > 0;
  const retryAll = () => { void users.refetch(); void memberships.refetch(); void projects.refetch(); };

  return <div className="users-layout">
    <PageHeading eyebrow="ADMINISTRATION" title="Benutzer & Zugriffe" description="Verwalten Sie, wer auf welche Bauablaufpläne zugreifen kann."/>
    <div className="admin-callout"><ShieldCheck size={18}/><span>Projektrollen steuern den gemeinsamen Arbeitszugriff. Globale Administratorrechte bleiben zentral verwaltet und können hier nicht geändert werden.</span></div>
    {error && <div className="membership-error" role="alert">{error}</div>}
    {loading ? <section className="content-panel" aria-label="Benutzer und Mitgliedschaften werden geladen"><div className="skeleton-stack">{Array.from({ length: 5 }, (_, i) => <div className="skeleton-row" key={i}><i/><span/><b/></div>)}</div></section>
      : failed ? <section className="content-panel"><div className="error-panel"><RefreshCw size={20}/><div><strong>Verwaltungsdaten nicht verfügbar</strong><p>Benutzer, Projekte oder Mitgliedschaften konnten nicht geladen werden.</p><Button variant="outline" size="sm" onClick={retryAll}>Erneut laden</Button></div></div></section>
        : <>
          <div className="admin-metrics">
            <div className="admin-metric"><b>{users.data?.length ?? 0}</b><span>Registrierte Personen</span></div>
            <div className="admin-metric"><b>{projects.data?.length ?? 0}</b><span>Projekte</span></div>
            <div className="admin-metric"><b>{currentMemberships.length}</b><span>Projektzugriffe</span></div>
          </div>
          <section className="content-panel">
            <div className="membership-toolbar"><div><div className="eyebrow">PROJEKTZUGRIFFE</div><h2>Mitgliedschaften zuweisen</h2></div><span className="list-count">{currentMemberships.length} aktive Zuordnungen</span></div>
            {projects.data?.length && users.data?.length ? <div className="membership-add" aria-label="Neue Projektmitgliedschaft">
              <select aria-label="Projekt auswählen" value={projectId} onChange={event => setProjectId(event.target.value)} data-testid="select-membership-project">
                <option value="">Projekt auswählen …</option>{projects.data.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
              <select aria-label="Person auswählen" value={userId} onChange={event => setUserId(event.target.value)} data-testid="select-membership-user">
                <option value="">Person auswählen …</option>{users.data.map(user => <option key={user.id} value={user.id}>{user.fullName || user.email} · {user.email}</option>)}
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
          <section className="content-panel">
            <div className="membership-toolbar"><div><div className="eyebrow">ANWENDUNGSKONTEN</div><h2>Registrierte Personen</h2></div>
              <div className="search-box"><Input type="search" placeholder="Name, E-Mail oder BPN" aria-label="Personen suchen" value={search} onChange={event => setSearch(event.target.value)} data-testid="input-search-users"/></div>
            </div>
            {!visibleUsers.length ? <div className="membership-empty">{search ? "Keine Personen für diese Suche gefunden." : "Noch keine registrierten Personen."}</div> : <div className="users-table">
              <table><thead><tr><th>Person</th><th>Rolle</th><th>Sender-BPN</th><th>Projektzugriffe</th></tr></thead><tbody>
                {visibleUsers.map(user => {
                  const count = currentMemberships.filter(item => item.userId === user.id).length;
                  return <tr key={user.id} data-testid={`row-user-${user.id}`}>
                    <td><div className="user-cell"><span className="user-avatar">{initials(user.fullName, user.email)}</span><span className="user-name"><b>{user.fullName || "Name nicht angegeben"}</b><small>{user.email}</small></span></div></td>
                    <td><span className={`role-chip${user.isGlobalAdmin ? " admin" : ""}`}><ShieldCheck size={12}/>{user.isGlobalAdmin ? "Global Admin" : "Mitglied"}</span></td>
                    <td className="font-mono-data">{user.senderBpn || "—"}</td><td><span className="count-pill">{count}</span> Projekte</td>
                  </tr>;
                })}
              </tbody></table>
            </div>}
          </section>
          <div className="admin-callout"><ArrowRight size={16}/><span>Änderungen werden unmittelbar auf dem Server gespeichert. Rollenänderungen und Entzug von Zugriff sind für die betroffene Person nach dem nächsten Laden wirksam.</span></div>
        </>}
  </div>;
}
