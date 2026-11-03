import { type ComponentType, type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  useCreateProject, useGetDashboardSummary, useGetProjectPlan, useImportProjectXml, useUpdateProjectBreakdownStructure,
  useListProjects, usePreviewProjectImport, getGetDashboardSummaryQueryKey,
  getGetProjectPlanQueryKey, getListProjectsQueryKey,
  type Project, type ProjectPlan, type ScheduleTask, type ImportPreview, type BreakdownNode,
} from '@workspace/api-client-react';
import {
  Activity, ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight, CircleAlert, Clock3,
  CloudUpload, FileCode2, FolderKanban, LayoutDashboard, MapPin, Menu, Network,
  Plus, RefreshCw, Settings2, ShieldCheck, SlidersHorizontal, Users, X, Pencil, Trash2, Save, Layers3,
} from 'lucide-react';
import { Link, Route, Switch, useLocation, useRoute, Router as WouterRouter } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from '@/components/ui/form';

const queryClient = new QueryClient();
const fmtDate = (value?: string | null) => value ? new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
const fmtShort = (value?: string | null) => value ? new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' }).format(new Date(value)) : '—';
const cls = (...values: Array<string | false | undefined>) => values.filter(Boolean).join(' ');

function Brand() {
  return <Link href="/" className="brand-link" data-testid="link-brand-home"><img className="brand-logo" src={`${import.meta.env.BASE_URL}rub-logo.png`} alt="Computing in Engineering · Ruhr-Universität Bochum"/><span className="brand-copy"><strong>Bauablaufplan</strong></span></Link>;
}

function Shell({ children }: { children: ReactNode }) {
  const [path] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const links = [
    { href: '/', label: 'Übersicht', icon: LayoutDashboard },
    { href: '/projects', label: 'Projekte', icon: FolderKanban },
    { href: '/settings', label: 'Einstellungen', icon: Settings2 },
    { href: '/users', label: 'Benutzer', icon: Users },
  ];
  return <div className="app-shell">
    <aside className={cls('sidebar', mobileOpen && 'sidebar-open')}>
      <div className="sidebar-brand"><Brand /><button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Menü schließen"><X size={18}/></button></div>
      <div className="nav-label">ARBEITSBEREICH</div>
      <nav aria-label="Hauptnavigation">{links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMobileOpen(false)} className={cls('nav-link', path === href || (href === '/projects' && path.startsWith('/projects/')) ? 'active' : '')} data-testid={`link-nav-${label.toLowerCase()}`}><Icon size={18}/><span>{label}</span>{href === '/projects' && <ChevronRight className="nav-chevron" size={15}/>}</Link>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><ShieldCheck size={17}/></div><strong>Projektservice RUB</strong><p>Strukturierte Abläufe. Klare Abhängigkeiten.</p><span>Version 1.0 · intern</span></div><div className="side-foot">Ruhr-Universität Bochum <span>•</span> CiE</div></div>
    </aside>
    {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Navigation schließen"/>}
    <div className="main-column">
      <header className="topbar"><button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Menü öffnen"><Menu size={20}/></button><div className="crumb">Projektservice <span>/</span> <b>{path === '/' ? 'Übersicht' : path === '/projects' ? 'Projekte' : path.startsWith('/projects/') ? 'Projektplan' : path.slice(1) === 'users' ? 'Benutzer' : 'Einstellungen'}</b></div><div className="topbar-right"><span className="service-status"><i/> Dienst verfügbar</span><span className="user-monogram">CiE</span></div></header>
      <main className="page-content">{children}</main>
      <footer className="page-footer"><span>Ruhr-Universität Bochum</span><span>Computing in Engineering <i>·</i> Bauablaufplan</span></footer>
    </div>
  </div>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow || 'PROJEKTSERVICE'}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-action">{action}</div>}</div>;
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="skeleton-stack" aria-label="Inhalte werden geladen">{Array.from({ length: rows }, (_, i) => <div className="skeleton-row" key={i}><i/><span/><b/></div>)}</div>;
}

function ErrorPanel({ onRetry, text = 'Die Daten konnten nicht geladen werden.' }: { onRetry: () => void; text?: string }) {
  return <div className="error-panel"><CircleAlert size={21}/><div><strong>Das hat nicht geklappt</strong><p>{text}</p><Button variant="outline" size="sm" onClick={onRetry} data-testid="button-retry"><RefreshCw size={14}/> Erneut versuchen</Button></div></div>;
}

function EmptyPanel({ title, copy, action }: { title: string; copy: string; action?: ReactNode }) {
  return <div className="empty-panel"><div className="empty-art"><FolderKanban size={26}/><span/></div><h3>{title}</h3><p>{copy}</p>{action}</div>;
}

function Metric({ label, value, hint, icon: Icon }: { label: string; value: number | string; hint: string; icon: ComponentType<{ size?: number }> }) {
  return <section className="metric"><div className="metric-top"><span>{label}</span><Icon size={17}/></div><strong>{value}</strong><small>{hint}</small></section>;
}

function ProjectTable({ projects }: { projects: Project[] }) {
  if (!projects.length) return <EmptyPanel title="Noch keine Projekte" copy="Legen Sie ein Projekt an, um einen Bauablaufplan zu importieren." action={<Link href="/projects" className="text-link">Zum Projektbereich <ArrowRight size={14}/></Link>}/>;
  return <div className="table-wrap"><table><thead><tr><th>Projekt</th><th>Ort</th><th>Aufgaben</th><th>Zeitraum</th><th>Zuletzt geändert</th><th/></tr></thead><tbody>{projects.map((p) => <tr key={p.id} data-testid={`row-project-${p.id}`}><td><Link className="project-name-link" href={`/projects/${p.id}`}><span className="project-avatar">{(p.projectCode || p.name).slice(0, 2).toUpperCase()}</span><span><b>{p.name}</b><small>{p.projectCode || p.sourceFileName || 'Projekt'}</small></span></Link></td><td>{p.location || '—'}</td><td><span className="count-pill">{p.taskCount}</span></td><td className="date-cell">{p.startDate ? `${fmtShort(p.startDate)} – ${fmtShort(p.finishDate)}` : 'Noch kein Plan'}</td><td>{fmtDate(p.updatedAt)}</td><td><Link href={`/projects/${p.id}`} className="row-arrow" aria-label={`Projekt ${p.name} öffnen`} data-testid={`link-open-project-${p.id}`}><ArrowRight size={16}/></Link></td></tr>)}</tbody></table></div>;
}

const projectSchema = z.object({
  name: z.string().min(2, 'Bitte geben Sie mindestens 2 Zeichen ein.').max(160, 'Maximal 160 Zeichen.'),
  projectCode: z.string().max(64, 'Maximal 64 Zeichen.'),
  location: z.string().max(160, 'Maximal 160 Zeichen.'),
});
type ProjectValues = z.infer<typeof projectSchema>;

function CreateProjectDialog({ onCreated }: { onCreated?: (project: Project) => void }) {
  const [open, setOpen] = useState(false);
  const create = useCreateProject();
  const form = useForm<ProjectValues>({ resolver: zodResolver(projectSchema), defaultValues: { name: '', projectCode: '', location: '' } });
  const qc = useQueryClient();
  const submit = (values: ProjectValues) => create.mutate({ data: { name: values.name.trim(), projectCode: values.projectCode.trim() || null, location: values.location.trim() || null } }, {
    onSuccess: (project) => { qc.invalidateQueries({ queryKey: getListProjectsQueryKey() }); qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }); setOpen(false); form.reset(); onCreated?.(project); },
  });
  return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button data-testid="button-create-project"><Plus size={16}/> Neues Projekt</Button></DialogTrigger><DialogContent className="dialog-card"><DialogHeader><div className="dialog-kicker">PROJEKT ANLEGEN</div><DialogTitle>Ein neuer Bauablauf</DialogTitle><DialogDescription>Geben Sie Ihrem Projekt einen Namen. Weitere Angaben sind optional.</DialogDescription></DialogHeader>
    <Form {...form}><form onSubmit={form.handleSubmit(submit)} className="form-stack">
      <FormField control={form.control} name="name" render={({ field }) => <FormItem><FormLabel>Projektname <span className="required">*</span></FormLabel><FormControl><Input {...field} placeholder="z. B. Neubau Laborgebäude" data-testid="input-project-name"/></FormControl><FormMessage/></FormItem>}/>
      <div className="form-grid"><FormField control={form.control} name="projectCode" render={({ field }) => <FormItem><FormLabel>Projektkennung</FormLabel><FormControl><Input {...field} placeholder="z. B. RUB-CIE-24" data-testid="input-project-code"/></FormControl><FormMessage/></FormItem>}/><FormField control={form.control} name="location" render={({ field }) => <FormItem><FormLabel>Standort</FormLabel><FormControl><Input {...field} placeholder="Bochum" data-testid="input-project-location"/></FormControl><FormMessage/></FormItem>}/></div>
      {create.isError && <p className="form-error" role="alert">Projekt konnte nicht angelegt werden. Bitte versuchen Sie es erneut.</p>}
      <DialogFooter className="dialog-actions"><Button type="button" variant="outline" onClick={() => setOpen(false)} data-testid="button-cancel-project">Abbrechen</Button><Button type="submit" disabled={create.isPending} data-testid="button-submit-project">{create.isPending ? 'Wird angelegt …' : 'Projekt anlegen'} <ArrowRight size={15}/></Button></DialogFooter>
    </form></Form></DialogContent></Dialog>;
}

function Dashboard() {
  const summary = useGetDashboardSummary();
  const refresh = () => summary.refetch();
  const d = summary.data;
  return <><PageHeading eyebrow="ARBEITSPLATZ · RUB" title="Guten Tag." description="Ihre Bauabläufe, Abhängigkeiten und nächsten Meilensteine im Überblick." action={<CreateProjectDialog/>}/>
    {summary.isLoading ? <><div className="metric-grid">{[1,2,3,4].map(i => <div className="metric skeleton-metric" key={i}/>)}</div><Skeleton rows={4}/></> : summary.isError ? <ErrorPanel onRetry={refresh}/> : d ? <>
      <div className="metric-grid"><Metric label="Projekte" value={d.projectCount} hint="im Arbeitsbereich" icon={FolderKanban}/><Metric label="Importierte Pläne" value={d.importedPlanCount} hint="MS Project XML" icon={FileCode2}/><Metric label="Aufgaben gesamt" value={d.totalTaskCount.toLocaleString('de-DE')} hint="über alle Projekte" icon={Activity}/><Metric label="Meilensteine" value={d.milestoneCount} hint="in allen Bauabläufen" icon={FlagIcon}/></div>
      <div className="dashboard-grid"><section className="content-panel projects-panel"><div className="panel-heading"><div><div className="eyebrow">ZULETZT BEARBEITET</div><h2>Projekte</h2></div><Link href="/projects" className="text-link" data-testid="link-all-projects">Alle Projekte <ArrowRight size={14}/></Link></div><ProjectTable projects={d.recentProjects}/></section>
        <section className="content-panel milestone-panel"><div className="panel-heading"><div><div className="eyebrow">ALS NÄCHSTES</div><h2>Meilensteine</h2></div><CalendarDays size={19}/></div>{d.upcomingMilestones.length ? <div className="milestone-list">{d.upcomingMilestones.slice(0, 6).map((m, index) => <Link href={`/projects/${m.projectId}`} className="milestone-item" key={`${m.projectId}-${m.taskUid}`} data-testid={`milestone-${m.taskUid}`}><div className="milestone-date"><b>{fmtShort(m.date).split(' ')[0]}</b><small>{fmtShort(m.date).split(' ')[1]}</small></div><span className="milestone-line"><i/></span><span className="milestone-copy"><b>{m.taskName}</b><small>{m.projectName}</small></span><ChevronRight size={15}/></Link>)}</div> : <div className="milestone-empty"><CalendarDays size={20}/><span>Keine anstehenden Meilensteine.</span></div>}</section></div>
    </> : null}
  </>;
}

function FlagIcon({ size = 17 }: { size?: number }) { return <span className="flag-icon" style={{ width: size, height: size }}><i/></span>; }

function ProjectsPage() {
  const projects = useListProjects();
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => (projects.data || []).filter(p => `${p.name} ${p.projectCode || ''} ${p.location || ''}`.toLowerCase().includes(search.toLowerCase())), [projects.data, search]);
  return <><PageHeading eyebrow="PROJEKTÜBERSICHT" title="Projekte" description="Alle Bauvorhaben und ihre importierten Ablaufpläne." action={<CreateProjectDialog/>}/>
    <section className="content-panel project-list-panel"><div className="list-toolbar"><div className="list-count"><span>{projects.data?.length ?? 0}</span> Projekte</div><div className="search-box"><SlidersHorizontal size={16}/><Input aria-label="Projekte filtern" placeholder="Projekte durchsuchen" value={search} onChange={e => setSearch(e.target.value)} data-testid="input-search-projects"/><span className="shortcut">⌘ K</span></div></div>
      {projects.isLoading ? <Skeleton rows={5}/> : projects.isError ? <ErrorPanel onRetry={() => projects.refetch()}/> : filtered.length === 0 ? <EmptyPanel title={search ? 'Keine Treffer' : 'Hier beginnt Ihr nächster Bauablauf'} copy={search ? 'Ändern Sie den Suchbegriff und versuchen Sie es erneut.' : 'Legen Sie ein Projekt an und importieren Sie Ihren MS-Project-Plan.'} action={!search && <CreateProjectDialog/>}/> : <ProjectTable projects={filtered}/>}
    </section>
  </>;
}

function PlanView({ tasks }: { tasks: ScheduleTask[] }) {
  const [view, setView] = useState<'gantt' | 'network'>('gantt');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [collapsedSummaryUids, setCollapsedSummaryUids] = useState<Set<string>>(() => new Set());
  const toggleSummary = (uid: string) => setCollapsedSummaryUids(current => {
    const next = new Set(current);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    return next;
  });
  const setAllSummaries = (uids: string[]) => setCollapsedSummaryUids(new Set(uids));
  const sorted = tasks;
  const selected = tasks.find(t => t.uid === selectedUid);
  const dated = sorted.filter(t => t.startDate && t.finishDate);
  const minDate = dated.length ? Math.min(...dated.map(t => new Date(t.startDate!).getTime())) : Date.now();
  const maxDate = dated.length ? Math.max(...dated.map(t => new Date(t.finishDate!).getTime())) : minDate + 86400000 * 30;
  const span = Math.max(maxDate - minDate, 86400000);
  const months: { label: string; left: number }[] = [];
  if (dated.length) {
    const cursor = new Date(minDate); cursor.setDate(1);
    while (cursor.getTime() <= maxDate) { months.push({ label: cursor.toLocaleDateString('de-DE', { month: 'short', year: '2-digit' }), left: (cursor.getTime() - minDate) / span * 100 }); cursor.setMonth(cursor.getMonth() + 1); }
  }
  return <div className="plan-card">
     <div className="plan-toolbar"><div className="plan-view-tabs"><button className={view === 'gantt' ? 'chosen' : ''} onClick={() => setView('gantt')} data-testid="button-view-gantt"><Activity size={15}/> Gantt</button><button className={view === 'network' ? 'chosen' : ''} onClick={() => setView('network')} data-testid="button-view-network"><Network size={15}/> Netzplan</button></div><span className="plan-total">{tasks.length} Vorgänge <i>·</i> {tasks.filter(t => t.isMilestone).length} Meilensteine</span></div>
     {view === 'gantt' ? <div className="gantt-scroll"><div className="gantt"><div className="gantt-head"><div className="gantt-task-label">VORGANG</div><div className="gantt-time-head">{months.map(m => <span key={m.label} style={{ left: `${m.left}%` }}>{m.label}</span>)}</div></div>
      {!sorted.length ? <div className="plan-empty">Noch keine Vorgänge vorhanden.</div> : sorted.map((task, index) => {
        const start = task.startDate ? new Date(task.startDate).getTime() : minDate;
        const finish = task.finishDate ? new Date(task.finishDate).getTime() : start + 86400000;
        const left = Math.max(0, (start - minDate) / span * 100);
        const width = Math.max(task.isMilestone ? 0 : 1.3, (finish - start) / span * 100);
        return <button key={task.uid} className={cls('gantt-row', task.isSummary && 'summary-row', selectedUid === task.uid && 'selected')} onClick={() => setSelectedUid(task.uid === selectedUid ? null : task.uid)} data-testid={`gantt-task-${task.uid}`}><span className="task-caption" style={{ paddingLeft: `${Math.max(0, task.outlineLevel - 1) * 14 + 10}px` }}><small>{task.outlineNumber || task.id}</small><b>{task.name}</b></span><span className="gantt-track">{months.map(m => <i className="month-gridline" key={m.label} style={{ left: `${m.left}%` }}/>) }{task.isMilestone ? <i className="milestone-diamond" style={{ left: `${left}%` }}/> : <i className={cls('task-bar', task.isSummary && 'summary-bar')} style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}><em style={{ width: `${task.percentComplete}%` }}/></i>}{task.isSummary && <i className="summary-cap" style={{ left: `${Math.min(left + width, 99)}%` }}/>}</span></button>;
       })}</div></div> : <NetworkView tasks={tasks} selectedUid={selectedUid} onSelect={setSelectedUid} collapsedSummaryUids={collapsedSummaryUids} onToggleSummary={toggleSummary} onSetCollapsedSummaries={setAllSummaries}/>}
    {selected && <div className="task-inspector" data-testid={`task-detail-${selected.uid}`}><div><span className="eyebrow">VORGANG {selected.outlineNumber || selected.id}</span><b>{selected.name}</b></div><span><CalendarDays size={14}/>{fmtDate(selected.startDate)} – {fmtDate(selected.finishDate)}</span><span><Clock3 size={14}/>{selected.durationDays ?? '—'} Tage</span><span className="progress-mini"><i style={{ width: `${selected.percentComplete}%` }}/></span><span>{selected.percentComplete}% abgeschlossen</span><button onClick={() => setSelectedUid(null)} aria-label="Details schließen"><X size={15}/></button></div>}
    <div className="plan-legend"><span><i className="legend-task"/> Vorgang</span><span><i className="legend-summary"/> Sammelvorgang</span><span><i className="legend-milestone"/> Meilenstein</span><span className="legend-progress"><i/> Fortschritt</span></div>
  </div>;
}

function NetworkView({
  tasks,
  selectedUid,
  onSelect,
  collapsedSummaryUids,
  onToggleSummary,
  onSetCollapsedSummaries,
}: {
  tasks: ScheduleTask[];
  selectedUid: string | null;
  onSelect: (uid: string | null) => void;
  collapsedSummaryUids: Set<string>;
  onToggleSummary: (uid: string) => void;
  onSetCollapsedSummaries: (uids: string[]) => void;
}) {
  type NetworkTreeNode = { task: ScheduleTask; level: number; children: NetworkTreeNode[] };
  const roots: NetworkTreeNode[] = [];
  const summaryStack: NetworkTreeNode[] = [];
  for (const task of tasks) {
    const level = Math.max(1, task.outlineLevel);
    while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) summaryStack.pop();
    const node: NetworkTreeNode = { task, level, children: [] };
    const parent = summaryStack[summaryStack.length - 1];
    if (parent) parent.children.push(node);
    else roots.push(node);
    if (task.isSummary) summaryStack.push(node);
  }

  const isGroup = (node: NetworkTreeNode) => node.task.isSummary && node.children.length > 0;
  const countDescendants = (node: NetworkTreeNode): number =>
    node.children.reduce((count, child) => count + 1 + countDescendants(child), 0);
  const rows: Array<{ node: NetworkTreeNode }> = [];
  const groupRanges = new Map<string, { start: number; end: number; depth: number; descendantCount: number; node: NetworkTreeNode }>();
  const appendVisibleRows = (node: NetworkTreeNode, depth = 0) => {
    const start = rows.length;
    rows.push({ node });
    if (isGroup(node) && !collapsedSummaryUids.has(node.task.uid)) {
      node.children.forEach(child => appendVisibleRows(child, depth + 1));
    }
    if (isGroup(node)) {
      groupRanges.set(node.task.uid, {
        start,
        end: rows.length - 1,
        depth,
        descendantCount: countDescendants(node),
        node,
      });
    }
  };
  roots.forEach(appendVisibleRows);

  const taskByUid = new Map<string, ScheduleTask>(tasks.map((task) => [task.uid, task]));
  const ranks = new Map<string, number>();
  const rankOf = (uid: string, path = new Set<string>()): number => {
    const cached = ranks.get(uid);
    if (cached !== undefined) return cached;
    if (path.has(uid)) return 0;
    const nextPath = new Set(path);
    nextPath.add(uid);
    const task = taskByUid.get(uid);
    const rank = Math.max(
      0,
      ...(task?.predecessorUids ?? [])
        .filter((predecessorUid) => taskByUid.has(predecessorUid))
        .map((predecessorUid) => rankOf(predecessorUid, nextPath) + 1),
    );
    ranks.set(uid, rank);
    return rank;
  };

  const positions = new Map<string, { x: number; y: number }>();
  let maxRank = 0;
  rows.forEach(({ node }, row) => {
    const rank = rankOf(node.task.uid);
    positions.set(node.task.uid, { x: rank * 280 + 126, y: row * 96 + 48 });
    maxRank = Math.max(maxRank, rank);
  });
  const width = Math.max(560, (maxRank + 1) * 280 + 40);
  const height = Math.max(190, rows.length * 96 + 20);
  const pos = (uid: string) => positions.get(uid) ?? null;
  const groupUids = [...groupRanges.keys()];
  const collapsedCount = groupUids.filter((uid) => collapsedSummaryUids.has(uid)).length;

  return <>
    {groupUids.length > 0 && <div className="network-toolbar">
      <span>{groupUids.length} Sammelvorgänge</span>
      <div>
        <button onClick={() => onSetCollapsedSummaries([])} disabled={collapsedCount === 0} data-testid="button-expand-all-summaries"><ChevronDown size={13}/> Alle aufklappen</button>
        <button onClick={() => onSetCollapsedSummaries(groupUids)} disabled={collapsedCount === groupUids.length} data-testid="button-collapse-all-summaries"><ChevronRight size={13}/> Alle einklappen</button>
      </div>
    </div>}
    <div className="network-scroll"><div className="network-stage" style={{ width, height }}>
      {[...groupRanges.values()].sort((a, b) => a.depth - b.depth).map(({ start, end, descendantCount, node }) => {
        const members = rows.slice(start, end + 1).map(({ node: member }) => pos(member.task.uid)).filter((point): point is { x: number; y: number } => point !== null);
        if (!members.length) return null;
        const left = Math.min(...members.map((point) => point.x - 118));
        const right = Math.max(...members.map((point) => point.x + 118));
        const top = members[0].y - 38;
        const bottom = members[members.length - 1].y + 36;
        return <div key={node.task.uid} className="network-group-frame" aria-hidden="true" data-testid={`network-group-frame-${node.task.uid}`} style={{ left, top, width: right - left, height: bottom - top }} title={`${node.task.name}: ${descendantCount} Untervorgänge`}/>;
      })}
      <svg className="network-edges" width={width} height={height} aria-hidden="true">{rows.flatMap(({ node }) => node.task.predecessorUids.map(pred => { const a = pos(pred); const b = pos(node.task.uid); if (!a || !b) return null; const startX = a.x + (groupRanges.has(pred) ? 110 : 93); const endX = b.x - (groupRanges.has(node.task.uid) ? 110 : 94); const mid = (startX + endX) / 2; return <path key={`${pred}-${node.task.uid}`} d={`M ${startX} ${a.y} C ${mid} ${a.y}, ${mid} ${b.y}, ${endX} ${b.y}`} fill="none" stroke="#8eb6d0" strokeWidth="1.5" markerEnd="url(#arrow)"/>; }))}<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7z" fill="#8eb6d0"/></marker></defs></svg>
      {rows.map(({ node }) => {
        const task = node.task;
        const point = pos(task.uid)!;
        if (isGroup(node)) {
          const collapsed = collapsedSummaryUids.has(task.uid);
          const range = groupRanges.get(task.uid)!;
          return <button
            key={task.uid}
            className={cls('network-group-header', selectedUid === task.uid && 'selected', collapsed && 'collapsed')}
            style={{ left: point.x - 110, top: point.y - 29 }}
            onClick={() => { onToggleSummary(task.uid); onSelect(task.uid); }}
            aria-expanded={!collapsed}
            aria-label={`${collapsed ? 'Untervorgänge einblenden' : 'Untervorgänge ausblenden'}: ${task.name}`}
            data-testid={`button-toggle-summary-${task.uid}`}
          >
            <span className="network-group-chevron">{collapsed ? <ChevronRight size={14}/> : <ChevronDown size={14}/>}</span>
            <span className="network-group-copy"><strong>{task.name}</strong><small>{range.descendantCount} Untervorgänge · {fmtShort(task.startDate)} – {fmtShort(task.finishDate)}</small></span>
            <b className="network-group-percent">{task.percentComplete}%</b>
            <i className="network-group-progress"><em style={{ width: `${task.percentComplete}%` }}/></i>
          </button>;
        }
        return <button key={task.uid} onClick={() => onSelect(selectedUid === task.uid ? null : task.uid)} className={cls('network-node', task.isSummary && 'network-summary-leaf', selectedUid === task.uid && 'selected', task.isMilestone && 'network-milestone')} style={{ left: point.x - 93, top: point.y - 29 }} data-testid={`network-task-${task.uid}`}><span>{task.isMilestone ? <FlagIcon size={12}/> : <b>{task.outlineNumber || task.id}</b>}<small>{task.percentComplete}%</small></span><strong>{task.name}</strong><i><em style={{ width: `${task.percentComplete}%` }}/></i></button>;
      })}
      {!tasks.length && <div className="plan-empty">Noch keine Vorgänge vorhanden.</div>}
    </div></div>
  </>;
}

function ImportPanel({ projectId }: { projectId: string }) {
  const [fileName, setFileName] = useState('');
  const [xmlContent, setXmlContent] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [localError, setLocalError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const previewMutation = usePreviewProjectImport();
  const importMutation = useImportProjectXml();
  const qc = useQueryClient();
  const input = { sourceFileName: fileName, xmlContent };
  const onFile = async (file?: File) => {
    setLocalError(''); setPreview(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xml')) { setLocalError('Bitte wählen Sie eine MS-Project-XML-Datei (.xml).'); return; }
    if (file.size > 15 * 1024 * 1024) { setLocalError('Die Datei ist größer als 15 MB. Bitte wählen Sie eine kleinere Datei.'); return; }
    try { const text = await file.text(); if (!text.trim()) throw new Error('Die Datei enthält keinen Inhalt.'); setFileName(file.name); setXmlContent(text); }
    catch { setLocalError('Die XML-Datei konnte nicht gelesen werden.'); }
  };
  const runPreview = () => { setLocalError(''); if (!xmlContent) { setLocalError('Bitte wählen Sie zuerst eine XML-Datei aus.'); return; } previewMutation.mutate({ projectId, data: input }, { onSuccess: setPreview, onError: () => setLocalError('Die Datei konnte nicht geprüft werden. Prüfen Sie das XML-Format und versuchen Sie es erneut.') }); };
  const confirmImport = () => importMutation.mutate({ projectId, data: input }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) }); qc.invalidateQueries({ queryKey: getListProjectsQueryKey() }); qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }); setPreview(null); setFileName(''); setXmlContent(''); }, onError: () => setLocalError('Der Import konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.') });
  return <section className="import-panel content-panel"><div className="import-head"><div><div className="eyebrow">PLAN IMPORTIEREN</div><h2>MS Project XML</h2><p>Importieren Sie einen aktuellen Ablaufplan. Der bestehende Plan wird nach Bestätigung ersetzt.</p></div><div className="xml-badge"><FileCode2 size={17}/> .XML</div></div>
    <input ref={inputRef} type="file" accept=".xml,application/xml,text/xml" className="hidden" onChange={e => onFile(e.currentTarget.files?.[0])} data-testid="input-xml-file"/>
    <div className="upload-row"><button className={cls('upload-drop', fileName && 'has-file')} onClick={() => inputRef.current?.click()} data-testid="button-select-xml"><span className="upload-icon">{fileName ? <Check size={19}/> : <CloudUpload size={20}/>}</span><span><b>{fileName || 'XML-Datei auswählen'}</b><small>{fileName ? 'Datei ausgewählt · zum Ändern erneut klicken' : 'MS Project XML · maximal 15 MB'}</small></span><span className="browse-file">{fileName ? 'Ändern' : 'Durchsuchen'} <ArrowRight size={14}/></span></button><Button onClick={runPreview} disabled={!fileName || previewMutation.isPending} data-testid="button-preview-import">{previewMutation.isPending ? 'Wird geprüft …' : 'Datei prüfen'} <ArrowRight size={15}/></Button></div>
    {localError && <div className="inline-error" role="alert"><CircleAlert size={16}/>{localError}</div>}
    {preview && <div className="preview-box" data-testid="import-preview"><div className="preview-title"><div><span className="eyebrow">IMPORT-VORSCHAU</span><h3>{preview.projectName || fileName}</h3><small>{preview.sourceFileName}</small></div><div className="preview-valid"><Check size={15}/> Prüfung abgeschlossen</div></div><div className="preview-stats"><div><small>Vorgänge</small><b>{preview.taskCount}</b></div><div><small>Beginn</small><b>{fmtDate(preview.startDate)}</b></div><div><small>Abschluss</small><b>{fmtDate(preview.finishDate)}</b></div><div><small>Meilensteine</small><b>{preview.tasks.filter(t => t.isMilestone).length}</b></div></div>
      {preview.issues.length > 0 && <div className="issue-list">{preview.issues.map((issue, i) => <div key={`${issue.code}-${i}`} className={issue.severity === 'error' ? 'issue-error' : 'issue-warning'}><CircleAlert size={15}/><span><b>{issue.severity === 'error' ? 'Fehler' : 'Hinweis'}</b>{issue.message}</span></div>)}</div>}
      <div className="preview-sample"><b>Vorgänge in der Vorschau</b><div>{preview.tasks.slice(0, 5).map(t => <span key={t.uid}><i>{t.outlineNumber || t.id}</i>{t.name}</span>)}{preview.tasks.length > 5 && <small>und {preview.tasks.length - 5} weitere Vorgänge</small>}</div></div>
      <div className="preview-actions"><span><ShieldCheck size={15}/> Erst nach Ihrer Bestätigung werden Daten gespeichert.</span><Button variant="outline" onClick={() => setPreview(null)} data-testid="button-cancel-import">Vorschau schließen</Button><Button onClick={confirmImport} disabled={importMutation.isPending || preview.issues.some(issue => issue.severity === 'error')} data-testid="button-confirm-import">{importMutation.isPending ? 'Import läuft …' : 'Plan übernehmen'} <Check size={15}/></Button></div></div>}
    {importMutation.isSuccess && !preview && <div className="import-success" role="status"><Check size={16}/> Plan erfolgreich importiert. Der gespeicherte Zeitplan wurde aktualisiert.</div>}
  </section>;
}

type StructureKind = 'wbs' | 'lbs';

function BreakdownEditor({ projectId, tasks, wbsNodes, lbsNodes }: {
  projectId: string;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
}) {
  const [wbs, setWbs] = useState<BreakdownNode[]>(wbsNodes);
  const [lbs, setLbs] = useState<BreakdownNode[]>(lbsNodes);
  const [wbsAssignments, setWbsAssignments] = useState<Record<string, string>>({});
  const [lbsAssignments, setLbsAssignments] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Record<StructureKind, boolean>>({ wbs: false, lbs: false });
  const [adding, setAdding] = useState<{ kind: StructureKind; parentId: string | null } | null>(null);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ kind: StructureKind; id: string } | null>(null);
  const [editName, setEditName] = useState('');
  const [editingTask, setEditingTask] = useState<ScheduleTask | null>(null);
  const [editWbsAssignment, setEditWbsAssignment] = useState('');
  const [editLbsAssignment, setEditLbsAssignment] = useState('');
  const [editAssignmentError, setEditAssignmentError] = useState('');
  const saveMutation = useUpdateProjectBreakdownStructure();
  const qc = useQueryClient();

  useEffect(() => {
    if (!dirty.wbs) {
      setWbs(wbsNodes);
      setWbsAssignments(Object.fromEntries(tasks.filter(task => task.wbsNodeId).map(task => [task.uid, task.wbsNodeId!])));
    }
    if (!dirty.lbs) {
      setLbs(lbsNodes);
      setLbsAssignments(Object.fromEntries(tasks.filter(task => task.lbsNodeId).map(task => [task.uid, task.lbsNodeId!])));
    }
  }, [wbsNodes, lbsNodes, tasks, dirty.wbs, dirty.lbs]);

  const nodesFor = (kind: StructureKind) => kind === 'wbs' ? wbs : lbs;
  const setNodesFor = (kind: StructureKind, nodes: BreakdownNode[]) => {
    setDirty(current => ({ ...current, [kind]: true }));
    if (kind === 'wbs') setWbs(nodes); else setLbs(nodes);
  };
  const assignmentMap = (kind: StructureKind) => kind === 'wbs' ? wbsAssignments : lbsAssignments;
  const setAssignmentMap = (kind: StructureKind, update: (current: Record<string, string>) => Record<string, string>) => {
    setDirty(current => ({ ...current, [kind]: true }));
    if (kind === 'wbs') setWbsAssignments(update); else setLbsAssignments(update);
  };
  const getLabel = (kind: StructureKind, nodeId: string, seen = new Set<string>()): string => {
    const node = nodesFor(kind).find(item => item.id === nodeId);
    if (!node || seen.has(node.id)) return node?.name || '';
    return node.parentId ? `${getLabel(kind, node.parentId, new Set([...seen, node.id]))} / ${node.name}` : node.name;
  };
  const nested = (kind: StructureKind, parentId: string | null, depth = 0): ReactNode =>
    nodesFor(kind).filter(node => node.parentId === parentId).map(node => <div className="structure-node-wrap" key={node.id}>
      <div className="structure-node" style={{ '--node-depth': depth } as CSSProperties}>
        <span className="structure-node-marker"><i/></span>
        {editing?.kind === kind && editing.id === node.id ? <form className="structure-rename" onSubmit={event => {
          event.preventDefault();
          const value = editName.trim();
          if (!value) return;
          setNodesFor(kind, nodesFor(kind).map(item => item.id === node.id ? { ...item, name: value.slice(0, 160) } : item));
          setEditing(null);
        }}><Input autoFocus value={editName} maxLength={160} aria-label="Bezeichnung bearbeiten" onChange={event => setEditName(event.target.value)}/><button aria-label="Änderung übernehmen" type="submit" className="icon-action"><Check size={15}/></button><button aria-label="Bearbeitung abbrechen" type="button" className="icon-action" onClick={() => setEditing(null)}><X size={15}/></button></form> : <strong>{node.name}</strong>}
        <span className="structure-node-actions">
          <button className="icon-action" aria-label={`${node.name}: Unterpunkt hinzufügen`} title="Unterpunkt hinzufügen" onClick={() => { setEditing(null); setAdding({ kind, parentId: node.id }); setNewName(''); }}><Plus size={14}/></button>
          <button className="icon-action" aria-label={`${node.name}: umbenennen`} title="Umbenennen" onClick={() => { setEditing({ kind, id: node.id }); setEditName(node.name); setAdding(null); }}><Pencil size={13}/></button>
          <button className="icon-action danger-action" aria-label={`${node.name}: löschen`} title="Löschen" onClick={() => {
            const all = nodesFor(kind);
            const descendants = new Set<string>([node.id]);
            let changed = true;
            while (changed) {
              changed = false;
              all.forEach(item => { if (item.parentId && descendants.has(item.parentId) && !descendants.has(item.id)) { descendants.add(item.id); changed = true; } });
            }
            const used = Object.values(assignmentMap(kind)).filter(id => descendants.has(id)).length;
            const detail = `${descendants.size > 1 ? ` Dieser Eintrag hat ${descendants.size - 1} Unterpunkte.` : ''}${used ? ` ${used} Vorgangszuordnung${used === 1 ? ' wird' : 'en werden'} ebenfalls entfernt.` : ''}`;
            if (!window.confirm(`„${node.name}“ wirklich löschen?${detail} Diese Änderung wird erst nach dem Speichern übernommen.`)) return;
            setNodesFor(kind, all.filter(item => !descendants.has(item.id)));
            setAssignmentMap(kind, current => Object.fromEntries(Object.entries(current).filter(([, id]) => !descendants.has(id))));
          }}><Trash2 size={13}/></button>
        </span>
      </div>
      {adding?.kind === kind && adding.parentId === node.id && <form className="structure-add-child" style={{ '--node-depth': depth } as CSSProperties} onSubmit={event => {
        event.preventDefault(); const name = newName.trim(); if (!name) return;
        setNodesFor(kind, [...nodesFor(kind), { id: crypto.randomUUID(), name: name.slice(0, 160), parentId: node.id }]);
        setAdding(null); setNewName('');
      }}><Input autoFocus value={newName} maxLength={160} placeholder="Name des Unterpunkts" aria-label="Name des Unterpunkts" onChange={event => setNewName(event.target.value)}/><Button size="sm" type="submit" disabled={!newName.trim()}>Hinzufügen</Button><button type="button" className="icon-action" aria-label="Abbrechen" onClick={() => setAdding(null)}><X size={14}/></button></form>}
      {nested(kind, node.id, depth + 1)}
    </div>);

  const submitNewNode = (kind: StructureKind, parentId: string | null) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setNodesFor(kind, [...nodesFor(kind), { id: crypto.randomUUID(), name: name.slice(0, 160), parentId }]);
    setAdding(null); setNewName('');
  };
  const save = (kind: StructureKind) => saveMutation.mutate({
    projectId, kind,
    data: { nodes: nodesFor(kind), assignments: Object.fromEntries(Object.entries(assignmentMap(kind)).filter(([, id]) => !!id)) },
  }, {
    onSuccess: saved => applySaved(kind, saved),
  });

  const applySaved = (kind: StructureKind, saved: Awaited<ReturnType<typeof saveMutation.mutateAsync>>) => {
      setDirty(current => ({ ...current, [kind]: false }));
      qc.setQueryData<ProjectPlan>(getGetProjectPlanQueryKey(projectId), current => {
        if (!current) return current;
        const tasks = current.tasks.map(task => ({
          ...task,
          ...(kind === 'wbs'
            ? { wbsNodeId: saved.assignments[task.uid] ?? null }
            : { lbsNodeId: saved.assignments[task.uid] ?? null }),
        }));
        return kind === 'wbs'
          ? { ...current, wbsNodes: saved.nodes, tasks }
          : { ...current, lbsNodes: saved.nodes, tasks };
      });
      qc.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
  };

  const openTaskAssignment = (task: ScheduleTask) => {
    setEditingTask(task);
    setEditWbsAssignment(wbsAssignments[task.uid] || '');
    setEditLbsAssignment(lbsAssignments[task.uid] || '');
    setEditAssignmentError('');
  };

  const saveTaskAssignment = async () => {
    if (!editingTask) return;
    const nextWbs = { ...wbsAssignments };
    const nextLbs = { ...lbsAssignments };
    if (editWbsAssignment) nextWbs[editingTask.uid] = editWbsAssignment;
    else delete nextWbs[editingTask.uid];
    if (editLbsAssignment) nextLbs[editingTask.uid] = editLbsAssignment;
    else delete nextLbs[editingTask.uid];
    setWbsAssignments(nextWbs);
    setLbsAssignments(nextLbs);
    setDirty(current => ({ ...current, wbs: true, lbs: true }));
    setEditAssignmentError('');
    try {
      const savedWbs = await saveMutation.mutateAsync({
        projectId, kind: 'wbs',
        data: { nodes: wbs, assignments: nextWbs },
      });
      applySaved('wbs', savedWbs);
      const savedLbs = await saveMutation.mutateAsync({
        projectId, kind: 'lbs',
        data: { nodes: lbs, assignments: nextLbs },
      });
      applySaved('lbs', savedLbs);
      setEditingTask(null);
    } catch {
      setEditAssignmentError('Die Zuordnung konnte nicht vollständig gespeichert werden. Bitte erneut versuchen.');
    }
  };

  const structureColumn = (kind: StructureKind, title: string, subtitle: string, icon: ReactNode) => {
    const nodes = nodesFor(kind);
    const assignments = assignmentMap(kind);
    return <section className={`structure-card structure-${kind}`} aria-label={title}>
      <div className="structure-card-head"><div className="structure-icon">{icon}</div><div><span className="eyebrow">{kind === 'wbs' ? 'PROJEKTSTRUKTURPLAN' : 'ORTSSTRUKTURPLAN'}</span><h3>{title}</h3><p>{subtitle}</p></div></div>
      <div className="structure-toolbar"><span><b>{nodes.length}</b> {nodes.length === 1 ? 'Eintrag' : 'Einträge'}</span><Button variant="outline" size="sm" onClick={() => { setEditing(null); setAdding({ kind, parentId: null }); setNewName(''); }} data-testid={`button-add-${kind}-root`}><Plus size={14}/> Oberpunkt</Button></div>
      {adding?.kind === kind && adding.parentId === null && <form className="structure-add-root" onSubmit={submitNewNode(kind, null)}><Input autoFocus value={newName} maxLength={160} placeholder="Name des Oberpunkts" aria-label={`Name des ${title}-Oberpunkts`} onChange={event => setNewName(event.target.value)}/><Button size="sm" type="submit" disabled={!newName.trim()}>Hinzufügen</Button><button type="button" className="icon-action" aria-label="Abbrechen" onClick={() => setAdding(null)}><X size={14}/></button></form>}
      <div className="structure-tree">{nodes.length ? nested(kind, null) : <div className="structure-empty"><Layers3 size={17}/><span>Noch keine Strukturpunkte angelegt.</span></div>}</div>
      <div className="structure-assigned-count">{Object.values(assignments).length} Vorgänge zugeordnet</div>
      <Button className="structure-save" onClick={() => save(kind)} disabled={saveMutation.isPending} data-testid={`button-save-${kind}`}><Save size={15}/>{saveMutation.isPending ? 'Wird gespeichert …' : `${title} speichern`}</Button>
      {saveMutation.isError && <p className="structure-error" role="alert">{title} konnte nicht gespeichert werden. Bitte erneut versuchen.</p>}
    </section>;
  };

  return <section className="breakdown-section">
    <div className="schedule-title breakdown-title"><div><div className="eyebrow">VORGANGSZUORDNUNG</div><h2>Projektstruktur & Orte verknüpfen</h2><p>Jeder Vorgang wird einem PSP-Element und unabhängig davon einem Ort zugeordnet.</p></div><span className="structure-count">{tasks.length} Vorgänge</span></div>
    <div className="structure-columns">
      {structureColumn('wbs', 'Projektstrukturplan (PSP)', 'Wie ist das Projekt gegliedert?', <Layers3 size={18}/>)}
      {structureColumn('lbs', 'Ortsstrukturplan (LBS)', 'Wo wird ausgeführt?', <MapPin size={18}/>)}
    </div>
    {tasks.length > 0 && <div className="assignment-panel">
      <div className="assignment-heading"><div><span className="eyebrow">ZUORDNUNGEN</span><h3>Vorgänge im Bauablauf</h3></div><p>Vorgang anklicken, um PSP-Element und Ort zuzuordnen.</p></div>
      <div className="assignment-list">{tasks.map(task => <div className="assignment-row" key={task.uid} data-testid={`assignment-row-${task.uid}`}>
        <button type="button" className="assignment-task" onClick={() => openTaskAssignment(task)} aria-label={`${task.outlineNumber || task.id} ${task.name}: Zuordnung bearbeiten`} data-testid={`button-edit-assignment-${task.uid}`}>
          <span>{task.outlineNumber || task.id}</span><b>{task.name}</b><Pencil size={13}/>
        </button>
        {(['wbs', 'lbs'] as StructureKind[]).map(kind => <div className={`assignment-field assignment-${kind}`} key={kind}>
          <span>{kind === 'wbs' ? 'PSP-Element' : 'Ort'}</span>
          <b className="assignment-value">{assignmentMap(kind)[task.uid] ? getLabel(kind, assignmentMap(kind)[task.uid]) : 'Nicht zugeordnet'}</b>
        </div>)}
      </div>)}</div>
      <div className="assignment-footnote"><CircleAlert size={14}/> Eine Zuordnung kann jederzeit geändert oder aufgehoben werden.</div>
    </div>}
    <Dialog open={!!editingTask} onOpenChange={open => { if (!open && !saveMutation.isPending) setEditingTask(null); }}>
      <DialogContent className="dialog-card task-assignment-dialog">
        <DialogHeader>
          <div className="dialog-kicker">VORGANG BEARBEITEN</div>
          <DialogTitle>{editingTask?.name || 'Zuordnung bearbeiten'}</DialogTitle>
          <DialogDescription>{editingTask ? `Vorgang ${editingTask.outlineNumber || editingTask.id} · PSP-Element und Ort zuordnen` : 'Ordnen Sie den Vorgang der Projekt- und Ortsstruktur zu.'}</DialogDescription>
        </DialogHeader>
        <div className="task-assignment-fields">
          <label className="task-assignment-select"><span>Projektstrukturplan (PSP)</span><select value={editWbsAssignment} onChange={event => setEditWbsAssignment(event.target.value)} data-testid="select-task-psp">
            <option value="">Nicht zugeordnet</option>{wbs.map(node => <option value={node.id} key={node.id}>{getLabel('wbs', node.id)}</option>)}
          </select></label>
          <label className="task-assignment-select task-assignment-select-lbs"><span>Ortsstrukturplan (LBS)</span><select value={editLbsAssignment} onChange={event => setEditLbsAssignment(event.target.value)} data-testid="select-task-lbs">
            <option value="">Nicht zugeordnet</option>{lbs.map(node => <option value={node.id} key={node.id}>{getLabel('lbs', node.id)}</option>)}
          </select></label>
        </div>
        {editAssignmentError && <p className="structure-error" role="alert">{editAssignmentError}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setEditingTask(null)} disabled={saveMutation.isPending}>Abbrechen</Button>
          <Button onClick={saveTaskAssignment} disabled={saveMutation.isPending} data-testid="button-save-task-assignment">
            <Save size={15}/>{saveMutation.isPending ? 'Wird gespeichert …' : 'Zuordnung speichern'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}

function ProjectDetail() {
  const [, params] = useRoute('/projects/:projectId');
  const projectId = params?.projectId || '';
  const plan = useGetProjectPlan(projectId, { query: { enabled: !!projectId, queryKey: getGetProjectPlanQueryKey(projectId) } });
  if (plan.isLoading) return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Projekte</Link></div><PageHeading title="Projektplan" description="Projektinformationen und Bauablauf."/><div className="content-panel"><Skeleton rows={6}/></div></>;
  if (plan.isError || !plan.data) return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Projekte</Link></div><PageHeading title="Projekt nicht verfügbar"/><ErrorPanel onRetry={() => plan.refetch()} text="Der Projektplan ist nicht verfügbar. Das Projekt wurde möglicherweise entfernt."/></>;
  const { project, tasks, wbsNodes, lbsNodes } = plan.data;
  return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Alle Projekte</Link><span>/</span><b>{project.projectCode || project.name}</b></div>
    <PageHeading eyebrow={`PROJEKT ${project.projectCode ? `· ${project.projectCode}` : ''}`} title={project.name} description="Bauablauf und Vorgangsabhängigkeiten." action={<span className="project-status"><i/>{project.sourceFileName ? 'Plan importiert' : 'Plan ausstehend'}</span>}/>
    <div className="detail-meta"><span><MapPin size={15}/>{project.location || 'Standort nicht angegeben'}</span><span><CalendarDays size={15}/>{project.startDate ? `${fmtDate(project.startDate)} – ${fmtDate(project.finishDate)}` : 'Noch kein Zeitraum'}</span><span><Activity size={15}/>{tasks.length} Vorgänge</span>{project.sourceFileName && <span><FileCode2 size={15}/>{project.sourceFileName}</span>}</div>
    <ImportPanel projectId={projectId}/>
     <BreakdownEditor projectId={projectId} tasks={tasks} wbsNodes={wbsNodes} lbsNodes={lbsNodes}/>
    <section className="schedule-section"><div className="schedule-title"><div><div className="eyebrow">GESPEICHERTER ABLAUF</div><h2>Zeitplan & Abhängigkeiten</h2><p>Beide Ansichten zeigen dieselben gespeicherten Vorgänge und Verknüpfungen.</p></div><span className="saved-tag"><i/> Gespeichert</span></div>{tasks.length ? <PlanView tasks={tasks}/> : <div className="content-panel plan-first"><EmptyPanel title="Noch kein Bauablauf importiert" copy="Wählen Sie oben eine MS-Project-XML-Datei aus. Sie sehen vor dem Speichern eine vollständige Vorschau." action={<button className="text-link" onClick={() => document.querySelector('[data-testid=\"button-select-xml\"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))}>XML-Datei auswählen <ArrowRight size={14}/></button>}/></div>}</section>
  </>;
}

function SettingsPage() {
  return <><PageHeading eyebrow="ARBEITSBEREICH" title="Einstellungen" description="Hinweise zur Nutzung des Projektservice."/><section className="content-panel placeholder-panel"><div className="placeholder-icon"><Settings2 size={22}/></div><div><h2>Arbeitsbereich</h2><p>Die Einstellungen für diesen Projektservice werden zentral durch den RUB-Projektservice verwaltet. Es sind keine individuellen Einstellungen verfügbar.</p><span className="placeholder-note"><ShieldCheck size={15}/> RUB Computing in Engineering</span></div></section></>;
}

function UsersPage() {
  return <><PageHeading eyebrow="ARBEITSBEREICH" title="Benutzer" description="Informationen zur Nutzung des Projektservice."/><section className="content-panel placeholder-panel"><div className="placeholder-icon"><Users size={22}/></div><div><h2>Zugriff über RUB</h2><p>Der Projektservice ist für die interne Planung vorgesehen. Die Benutzerverwaltung erfolgt außerhalb dieser Anwendung.</p><span className="placeholder-note"><ShieldCheck size={15}/> Ruhr-Universität Bochum</span></div></section></>;
}

function NotFound() {
  return <section className="not-found"><div className="eyebrow">404 · NICHT GEFUNDEN</div><h1>Dieser Ablauf ist unbekannt.</h1><p>Die angeforderte Seite ist nicht verfügbar.</p><Link href="/" className="text-link">Zur Übersicht <ArrowRight size={15}/></Link></section>;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function Router() {
  return <RoutedErrorBoundary><Shell><Switch>
    <Route path="/" component={Dashboard}/>
    <Route path="/projects" component={ProjectsPage}/>
    <Route path="/projects/:projectId" component={ProjectDetail}/>
    <Route path="/settings" component={SettingsPage}/>
    <Route path="/users" component={UsersPage}/>
    <Route component={NotFound}/>
  </Switch></Shell></RoutedErrorBoundary>;
}

function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router/></WouterRouter><Toaster/></TooltipProvider></QueryClientProvider>;
}

export default App;
