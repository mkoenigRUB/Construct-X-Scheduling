import { type ComponentType, type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  useCreateProject, useGetDashboardSummary, useGetProjectPlan, useImportProjectXml, useUpdateProjectBreakdownStructure, useUpdateProjectTask,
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
const GANTT_ROW_HEIGHT = 37;
const GANTT_HEADER_HEIGHT = 38;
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

type GanttScale = 'week' | 'month' | 'quarter' | 'year';

function startOfGanttPeriod(value: number, scale: GanttScale): Date {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  if (scale === 'week') {
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  } else if (scale === 'month') {
    date.setDate(1);
  } else if (scale === 'quarter') {
    date.setDate(1);
    date.setMonth(Math.floor(date.getMonth() / 3) * 3);
  } else {
    date.setMonth(0, 1);
  }
  return date;
}

function nextGanttPeriod(value: Date, scale: GanttScale): Date {
  const date = new Date(value);
  if (scale === 'week') date.setDate(date.getDate() + 7);
  else if (scale === 'month') date.setMonth(date.getMonth() + 1);
  else if (scale === 'quarter') date.setMonth(date.getMonth() + 3);
  else date.setFullYear(date.getFullYear() + 1);
  return date;
}

function isoWeekInfo(value: Date): { week: number; year: number } {
  const date = new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return {
    week: Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7),
    year: date.getUTCFullYear(),
  };
}

function ganttPeriodLabel(value: Date, scale: GanttScale): { label: string; title: string } {
  if (scale === 'week') {
    const { week, year } = isoWeekInfo(value);
    return { label: `KW ${String(week).padStart(2, '0')}`, title: `Kalenderwoche ${week}, ${year}` };
  }
  if (scale === 'month') {
    const label = value.toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
    return { label, title: value.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) };
  }
  if (scale === 'quarter') {
    const quarter = Math.floor(value.getMonth() / 3) + 1;
    return { label: `Q${quarter} ${String(value.getFullYear()).slice(-2)}`, title: `${quarter}. Quartal ${value.getFullYear()}` };
  }
  return { label: String(value.getFullYear()), title: String(value.getFullYear()) };
}

function PlanView({ tasks, onEditTask }: { tasks: ScheduleTask[]; onEditTask: (task: ScheduleTask) => void }) {
  const [view, setView] = useState<'gantt' | 'network'>('gantt');
  const [ganttScale, setGanttScale] = useState<GanttScale>('month');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [collapsedSummaryUids, setCollapsedSummaryUids] = useState<Set<string>>(() => new Set());
  const ganttTimeHeadRef = useRef<HTMLDivElement>(null);
  const [ganttAxisGeometry, setGanttAxisGeometry] = useState({ width: 600, left: 155 });
  useEffect(() => {
    if (view !== 'gantt' || !ganttTimeHeadRef.current || typeof ResizeObserver === 'undefined') return;
    const timeHead = ganttTimeHeadRef.current;
    const gantt = timeHead.closest<HTMLElement>('.gantt');
    if (!gantt) return;
    const measure = () => {
      const timeRect = timeHead.getBoundingClientRect();
      const ganttRect = gantt.getBoundingClientRect();
      setGanttAxisGeometry(current =>
        Math.abs(current.width - timeRect.width) < 0.5 && Math.abs(current.left - (timeRect.left - ganttRect.left)) < 0.5
          ? current
          : { width: timeRect.width, left: timeRect.left - ganttRect.left },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(timeHead);
    observer.observe(gantt);
    measure();
    return () => observer.disconnect();
  }, [view]);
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
  const timelineStart = startOfGanttPeriod(minDate, ganttScale);
  const timelineEnd = nextGanttPeriod(startOfGanttPeriod(maxDate, ganttScale), ganttScale);
  const timelineStartMs = timelineStart.getTime();
  const span = Math.max(timelineEnd.getTime() - timelineStartMs, 86400000);
  const tickDates: Date[] = [];
  for (let cursor = new Date(timelineStart); cursor < timelineEnd; cursor = nextGanttPeriod(cursor, ganttScale)) {
    tickDates.push(cursor);
  }
  const minimumLabelWidth = ganttScale === 'week' ? 34 : ganttScale === 'month' ? 40 : ganttScale === 'quarter' ? 44 : 38;
  const maxLabelCount = Math.max(1, Math.floor(ganttAxisGeometry.width / minimumLabelWidth));
  const labelCount = Math.min(tickDates.length, maxLabelCount);
  const labeledIndexes = new Set(Array.from({ length: labelCount }, (_, index) =>
    labelCount === 1 ? 0 : Math.round(index * (tickDates.length - 1) / (labelCount - 1))));
  const ticks = tickDates.map((date, index) => ({
    ...ganttPeriodLabel(date, ganttScale),
    left: (date.getTime() - timelineStartMs) / span * 100,
    showLabel: labeledIndexes.has(index),
  }));
  const summaryStack: Array<{ uid: string; level: number }> = [];
  const summaryUidsWithChildren = new Set<string>();
  const visibleTasks: ScheduleTask[] = [];
  for (const task of sorted) {
    const level = Math.max(1, task.outlineLevel);
    while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) summaryStack.pop();
    if (summaryStack.length) summaryUidsWithChildren.add(summaryStack[summaryStack.length - 1].uid);
    const hiddenByCollapsedParent = summaryStack.some(summary => collapsedSummaryUids.has(summary.uid));
    if (!hiddenByCollapsedParent) visibleTasks.push(task);
    if (task.isSummary) summaryStack.push({ uid: task.uid, level });
  }
  const taskPositions = new Map(sorted.map(task => {
    const start = task.startDate ? new Date(task.startDate).getTime() : minDate;
    const finish = task.finishDate ? new Date(task.finishDate).getTime() : start + 86400000;
    const left = Math.min(100, Math.max(0, (start - timelineStartMs) / span * 100));
    const width = Math.max(task.isMilestone ? 0 : 1.3, (finish - start) / span * 100);
    return [task.uid, { left, right: Math.min(100, left + width) }] as const;
  }));
  const visibleTaskIndexes = new Map(visibleTasks.map((task, index) => [task.uid, index]));
  const dependencyEdges = visibleTasks.flatMap((successor, successorIndex) =>
    successor.predecessorUids.flatMap(predecessorUid => {
      const predecessorIndex = visibleTaskIndexes.get(predecessorUid);
      const predecessor = tasks.find(task => task.uid === predecessorUid);
      const predecessorPosition = taskPositions.get(predecessorUid);
      const successorPosition = taskPositions.get(successor.uid);
      if (predecessorIndex === undefined || !predecessor || !predecessorPosition || !successorPosition) return [];
      return [{
        key: `${predecessorUid}-${successor.uid}`,
        x1: (predecessor.isMilestone ? predecessorPosition.left : predecessorPosition.right) * ganttAxisGeometry.width / 100,
        y1: predecessorIndex * GANTT_ROW_HEIGHT + GANTT_ROW_HEIGHT / 2,
        x2: successorPosition.left * ganttAxisGeometry.width / 100,
        y2: successorIndex * GANTT_ROW_HEIGHT + GANTT_ROW_HEIGHT / 2,
      }];
    }),
  );
  const openTask = (task: ScheduleTask) => {
    setSelectedUid(task.uid);
    onEditTask(task);
  };
  return <div className="plan-card">
      <div className="plan-toolbar">
        <div className="plan-toolbar-left">
          <div className="plan-view-tabs"><button className={view === 'gantt' ? 'chosen' : ''} onClick={() => setView('gantt')} data-testid="button-view-gantt"><Activity size={15}/> Gantt</button><button className={view === 'network' ? 'chosen' : ''} onClick={() => setView('network')} data-testid="button-view-network"><Network size={15}/> Netzplan</button></div>
          {view === 'gantt' && <div className="gantt-scale-tabs" role="group" aria-label="Zeitskala">
            {([['week', 'Woche'], ['month', 'Monat'], ['quarter', 'Quartal'], ['year', 'Jahr']] as const).map(([scale, label]) => <button key={scale} type="button" className={ganttScale === scale ? 'active' : ''} aria-pressed={ganttScale === scale} onClick={() => setGanttScale(scale)} data-testid={`button-gantt-scale-${scale}`}>{label}</button>)}
          </div>}
        </div>
        <span className="plan-total">{tasks.length} Vorgänge <i>·</i> {tasks.filter(t => t.isMilestone).length} Meilensteine</span>
      </div>
      {view === 'gantt' ? <div className="gantt-scroll"><div className="gantt"><div className="gantt-head"><div className="gantt-task-label">VORGANG</div><div className="gantt-time-head" ref={ganttTimeHeadRef}>{ticks.filter(tick => tick.showLabel).map(tick => <span key={tick.left} title={tick.title} style={{ left: `${tick.left}%` }}>{tick.label}</span>)}</div></div>
       {dependencyEdges.length > 0 && ganttAxisGeometry.width > 0 && <svg className="gantt-dependency-layer" aria-hidden="true" data-testid="gantt-dependency-layer" style={{ left: `${ganttAxisGeometry.left}px`, top: `${GANTT_HEADER_HEIGHT}px`, width: `${ganttAxisGeometry.width}px`, height: `${visibleTasks.length * GANTT_ROW_HEIGHT}px` }} viewBox={`0 0 ${ganttAxisGeometry.width} ${visibleTasks.length * GANTT_ROW_HEIGHT}`}>
         <defs><marker id="gantt-dependency-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" fill="currentColor"/></marker></defs>
         {dependencyEdges.map(edge => {
           const gap = edge.x2 - edge.x1;
           const direction = Math.sign(gap) || 1;
           const elbowX = Math.abs(gap) < 1 ? edge.x1 - 7 : edge.x1 + direction * Math.min(12, Math.abs(gap) / 2);
           return <path key={edge.key} d={`M ${edge.x1} ${edge.y1} H ${elbowX} V ${edge.y2} H ${edge.x2}`} markerEnd="url(#gantt-dependency-arrow)" data-dependency={edge.key}/>;
         })}
       </svg>}
       {!sorted.length ? <div className="plan-empty">Noch keine Vorgänge vorhanden.</div> : visibleTasks.map((task, index) => {
         const position = taskPositions.get(task.uid) || { left: 0, right: task.isMilestone ? 0 : 1.3 };
         const { left } = position;
         const width = position.right - position.left;
         const hasChildren = summaryUidsWithChildren.has(task.uid);
         const isCollapsed = collapsedSummaryUids.has(task.uid);
         const durationTooltip = task.durationDays == null
           ? 'Dauer nicht angegeben'
           : `Dauer: ${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(task.durationDays)} Tage`;
         return <div key={task.uid} className={cls('gantt-row', task.isSummary && 'summary-row', selectedUid === task.uid && 'selected')} data-testid={`gantt-row-${task.uid}`}>
           <span className="task-caption" style={{ paddingLeft: `${Math.max(0, task.outlineLevel - 1) * 14 + 10}px` }}>
             {hasChildren
               ? <button type="button" className="gantt-collapse-toggle" onClick={() => toggleSummary(task.uid)} aria-expanded={!isCollapsed} aria-label={`${isCollapsed ? 'Untervorgänge einblenden' : 'Untervorgänge ausblenden'}: ${task.name}`} data-testid={`gantt-toggle-summary-${task.uid}`}>{isCollapsed ? <ChevronRight size={12}/> : <ChevronDown size={12}/>}</button>
               : <span className="gantt-collapse-spacer"/>}
             <button type="button" className="gantt-task-open" onClick={() => openTask(task)} aria-label={`${task.outlineNumber || task.id} ${task.name}: bearbeiten`} data-testid={`gantt-task-${task.uid}`}><small>{task.outlineNumber || task.id}</small><b>{task.name}</b></button>
           </span>
           <button type="button" className="gantt-track-button" onClick={() => openTask(task)} aria-label={`Terminbalken bearbeiten: ${task.name} · ${durationTooltip}`}>
              <span className="gantt-track">{ticks.map((tick, index) => <i className="gantt-gridline" key={index} style={{ left: `${tick.left}%` }}/>) }{task.isMilestone ? <i className="milestone-diamond" title={`${task.name} · ${durationTooltip}`} style={{ left: `${left}%` }}/> : <i className={cls('task-bar', task.isSummary && 'summary-bar')} title={`${task.name} · ${durationTooltip}`} style={{ left: `${left}%`, width: `${width}%` }}><em style={{ width: `${task.percentComplete}%` }}/></i>}{task.isSummary && <i className="summary-cap" style={{ left: `${position.right}%` }}/>}</span>
           </button>
         </div>;
        })}</div></div> : <NetworkView tasks={tasks} selectedUid={selectedUid} onSelect={setSelectedUid} onEditTask={onEditTask} collapsedSummaryUids={collapsedSummaryUids} onToggleSummary={toggleSummary} onSetCollapsedSummaries={setAllSummaries}/>}
    {selected && <div className="task-inspector" data-testid={`task-detail-${selected.uid}`}><div><span className="eyebrow">VORGANG {selected.outlineNumber || selected.id}</span><b>{selected.name}</b></div><span><CalendarDays size={14}/>{fmtDate(selected.startDate)} – {fmtDate(selected.finishDate)}</span><span><Clock3 size={14}/>{selected.durationDays ?? '—'} Tage</span><span className="progress-mini"><i style={{ width: `${selected.percentComplete}%` }}/></span><span>{selected.percentComplete}% abgeschlossen</span><button onClick={() => setSelectedUid(null)} aria-label="Details schließen"><X size={15}/></button></div>}
     <div className="plan-legend"><span><i className="legend-task"/> Vorgang</span><span><i className="legend-summary"/> Sammelvorgang</span><span><i className="legend-milestone"/> Meilenstein</span>{view === 'gantt' && <span><i className="legend-dependency"/> Abhängigkeit</span>}<span className="legend-progress"><i/> Fortschritt</span></div>
  </div>;
}

function NetworkView({
  tasks,
  selectedUid,
  onSelect,
  onEditTask,
  collapsedSummaryUids,
  onToggleSummary,
  onSetCollapsedSummaries,
}: {
  tasks: ScheduleTask[];
  selectedUid: string | null;
  onSelect: (uid: string | null) => void;
  onEditTask: (task: ScheduleTask) => void;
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
  const rankGap = 236;
  const rowGap = 76;
  const groupHalfWidth = 100;
  const taskHalfWidth = 88;
  let maxRank = 0;
  rows.forEach(({ node }, row) => {
    const rank = rankOf(node.task.uid);
    positions.set(node.task.uid, { x: rank * rankGap + 112, y: row * rowGap + 40 });
    maxRank = Math.max(maxRank, rank);
  });
  const width = Math.max(520, (maxRank + 1) * rankGap);
  const height = Math.max(190, rows.length * rowGap + 16);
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
        const left = Math.min(...members.map((point) => point.x - groupHalfWidth - 10));
        const right = Math.max(...members.map((point) => point.x + groupHalfWidth + 10));
        const top = members[0].y - 34;
        const bottom = members[members.length - 1].y + 34;
        return <div key={node.task.uid} className="network-group-frame" aria-hidden="true" data-testid={`network-group-frame-${node.task.uid}`} style={{ left, top, width: right - left, height: bottom - top }} title={`${node.task.name}: ${descendantCount} Untervorgänge`}/>;
      })}
      <svg className="network-edges" width={width} height={height} aria-hidden="true">{rows.flatMap(({ node }) => node.task.predecessorUids.map(pred => { const a = pos(pred); const b = pos(node.task.uid); if (!a || !b) return null; const startX = a.x + (groupRanges.has(pred) ? groupHalfWidth : taskHalfWidth); const endX = b.x - (groupRanges.has(node.task.uid) ? groupHalfWidth : taskHalfWidth); const mid = (startX + endX) / 2; return <path key={`${pred}-${node.task.uid}`} d={`M ${startX} ${a.y} C ${mid} ${a.y}, ${mid} ${b.y}, ${endX} ${b.y}`} fill="none" stroke="#8eb6d0" strokeWidth="1.5" markerEnd="url(#arrow)"/>; }))}<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7z" fill="#8eb6d0"/></marker></defs></svg>
      {rows.map(({ node }) => {
        const task = node.task;
        const point = pos(task.uid)!;
        if (isGroup(node)) {
          const collapsed = collapsedSummaryUids.has(task.uid);
          const range = groupRanges.get(task.uid)!;
          return <div
            key={task.uid}
            className={cls('network-group-header', selectedUid === task.uid && 'selected', collapsed && 'collapsed')}
            style={{ left: point.x - groupHalfWidth, top: point.y - 28 }}
            data-testid={`network-summary-${task.uid}`}
          >
            <button type="button" className="network-group-chevron" onClick={() => onToggleSummary(task.uid)} aria-expanded={!collapsed} aria-label={`${collapsed ? 'Untervorgänge einblenden' : 'Untervorgänge ausblenden'}: ${task.name}`} data-testid={`button-toggle-summary-${task.uid}`}>{collapsed ? <ChevronRight size={14}/> : <ChevronDown size={14}/>}</button>
            <button type="button" className="network-group-copy" onClick={() => { onSelect(task.uid); onEditTask(task); }} aria-label={`${task.name}: bearbeiten`} data-testid={`network-task-${task.uid}`}><strong>{task.name}</strong><small>{range.descendantCount} Untervorgänge · {fmtShort(task.startDate)} – {fmtShort(task.finishDate)}</small></button>
            <b className="network-group-percent">{task.percentComplete}%</b>
            <i className="network-group-progress"><em style={{ width: `${task.percentComplete}%` }}/></i>
          </div>;
        }
        return <button key={task.uid} onClick={() => { onSelect(task.uid); onEditTask(task); }} className={cls('network-node', task.isSummary && 'network-summary-leaf', selectedUid === task.uid && 'selected', task.isMilestone && 'network-milestone')} style={{ left: point.x - taskHalfWidth, top: point.y - 29 }} aria-label={`${task.outlineNumber || task.id} ${task.name}: bearbeiten`} data-testid={`network-task-${task.uid}`}><span>{task.isMilestone ? <FlagIcon size={12}/> : <b>{task.outlineNumber || task.id}</b>}<small>{task.percentComplete}%</small></span><strong>{task.name}</strong><i><em style={{ width: `${task.percentComplete}%` }}/></i></button>;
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

function collapsedTopLevelNodes(nodes: BreakdownNode[]): Set<string> {
  const parentsWithChildren = new Set<string>();
  for (const node of nodes) {
    if (node.parentId) parentsWithChildren.add(node.parentId);
  }
  return new Set(nodes
    .filter(node => node.parentId === null && parentsWithChildren.has(node.id))
    .map(node => node.id));
}

function BreakdownEditor({ projectId, tasks, wbsNodes, lbsNodes, editingTask, onEditTask }: {
  projectId: string;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  editingTask: ScheduleTask | null;
  onEditTask: (task: ScheduleTask | null) => void;
}) {
  const [wbs, setWbs] = useState<BreakdownNode[]>(wbsNodes);
  const [lbs, setLbs] = useState<BreakdownNode[]>(lbsNodes);
  const [wbsAssignments, setWbsAssignments] = useState<Record<string, string>>({});
  const [lbsAssignments, setLbsAssignments] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Record<StructureKind, boolean>>({ wbs: false, lbs: false });
  const [collapsedStructureNodes, setCollapsedStructureNodes] = useState<Record<StructureKind, Set<string>>>(() => ({
    wbs: collapsedTopLevelNodes(wbsNodes),
    lbs: collapsedTopLevelNodes(lbsNodes),
  }));
  const [adding, setAdding] = useState<{ kind: StructureKind; parentId: string | null } | null>(null);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ kind: StructureKind; id: string } | null>(null);
  const [editName, setEditName] = useState('');
  const [editWbsAssignment, setEditWbsAssignment] = useState('');
  const [editLbsAssignment, setEditLbsAssignment] = useState('');
  const [editTaskName, setEditTaskName] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editFinishDate, setEditFinishDate] = useState('');
  const [editDurationDays, setEditDurationDays] = useState('');
  const [editPercentComplete, setEditPercentComplete] = useState('0');
  const [editIsMilestone, setEditIsMilestone] = useState(false);
  const [editPredecessors, setEditPredecessors] = useState<string[]>([]);
  const [editTaskError, setEditTaskError] = useState('');
  const saveMutation = useUpdateProjectBreakdownStructure();
  const updateTaskMutation = useUpdateProjectTask();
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

  useEffect(() => {
    if (!editingTask) return;
    setEditTaskName(editingTask.name);
    setEditStartDate(editingTask.startDate ?? '');
    setEditFinishDate(editingTask.finishDate ?? '');
    setEditDurationDays(editingTask.durationDays == null ? '' : String(editingTask.durationDays));
    setEditPercentComplete(String(editingTask.percentComplete));
    setEditIsMilestone(editingTask.isMilestone);
    setEditPredecessors(editingTask.predecessorUids);
    setEditTaskError('');
  }, [editingTask?.uid]);

  useEffect(() => {
    if (!editingTask) return;
    setEditWbsAssignment(wbsAssignments[editingTask.uid] || '');
    setEditLbsAssignment(lbsAssignments[editingTask.uid] || '');
  }, [editingTask?.uid, wbsAssignments, lbsAssignments]);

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
  const toggleStructureNode = (kind: StructureKind, nodeId: string) => setCollapsedStructureNodes(current => {
    const next = new Set(current[kind]);
    if (next.has(nodeId)) next.delete(nodeId); else next.add(nodeId);
    return { ...current, [kind]: next };
  });
  const expandStructureNode = (kind: StructureKind, nodeId: string) => setCollapsedStructureNodes(current => {
    if (!current[kind].has(nodeId)) return current;
    const next = new Set(current[kind]);
    next.delete(nodeId);
    return { ...current, [kind]: next };
  });
  const getLabel = (kind: StructureKind, nodeId: string, seen = new Set<string>()): string => {
    const node = nodesFor(kind).find(item => item.id === nodeId);
    if (!node || seen.has(node.id)) return node?.name || '';
    return node.parentId ? `${getLabel(kind, node.parentId, new Set([...seen, node.id]))} / ${node.name}` : node.name;
  };
  const nested = (kind: StructureKind, parentId: string | null, depth = 0): ReactNode =>
    nodesFor(kind).filter(node => node.parentId === parentId).map(node => <div className="structure-node-wrap" key={node.id}>
      {(() => {
        const hasChildren = nodesFor(kind).some(child => child.parentId === node.id);
        const collapsed = collapsedStructureNodes[kind].has(node.id);
        return <>
      <div className="structure-node" style={{ '--node-depth': depth } as CSSProperties}>
        <span className="structure-node-marker"><i/></span>
        {hasChildren && <button type="button" className="structure-collapse-toggle" onClick={() => toggleStructureNode(kind, node.id)} aria-expanded={!collapsed} aria-label={`${collapsed ? 'Unterpunkte einblenden' : 'Unterpunkte ausblenden'}: ${node.name}`} title={collapsed ? 'Unterpunkte einblenden' : 'Unterpunkte ausblenden'} data-testid={`button-toggle-structure-${kind}-${node.id}`}>{collapsed ? <ChevronRight size={13}/> : <ChevronDown size={13}/>}</button>}
        {editing?.kind === kind && editing.id === node.id ? <form className="structure-rename" onSubmit={event => {
          event.preventDefault();
          const value = editName.trim();
          if (!value) return;
          setNodesFor(kind, nodesFor(kind).map(item => item.id === node.id ? { ...item, name: value.slice(0, 160) } : item));
          setEditing(null);
        }}><Input autoFocus value={editName} maxLength={160} aria-label="Bezeichnung bearbeiten" onChange={event => setEditName(event.target.value)}/><button aria-label="Änderung übernehmen" type="submit" className="icon-action"><Check size={15}/></button><button aria-label="Bearbeitung abbrechen" type="button" className="icon-action" onClick={() => setEditing(null)}><X size={15}/></button></form> : <strong>{node.name}</strong>}
        <span className="structure-node-actions">
          <button className="icon-action" aria-label={`${node.name}: Unterpunkt hinzufügen`} title="Unterpunkt hinzufügen" onClick={() => { setEditing(null); expandStructureNode(kind, node.id); setAdding({ kind, parentId: node.id }); setNewName(''); }}><Plus size={14}/></button>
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
            setCollapsedStructureNodes(current => {
              const next = new Set(current[kind]);
              descendants.forEach(id => next.delete(id));
              return { ...current, [kind]: next };
            });
            setAssignmentMap(kind, current => Object.fromEntries(Object.entries(current).filter(([, id]) => !descendants.has(id))));
          }}><Trash2 size={13}/></button>
        </span>
      </div>
      {adding?.kind === kind && adding.parentId === node.id && <form className="structure-add-child" style={{ '--node-depth': depth } as CSSProperties} onSubmit={event => {
        event.preventDefault(); const name = newName.trim(); if (!name) return;
        setNodesFor(kind, [...nodesFor(kind), { id: crypto.randomUUID(), name: name.slice(0, 160), parentId: node.id }]);
        setAdding(null); setNewName('');
      }}><Input autoFocus value={newName} maxLength={160} placeholder="Name des Unterpunkts" aria-label="Name des Unterpunkts" onChange={event => setNewName(event.target.value)}/><Button size="sm" type="submit" disabled={!newName.trim()}>Hinzufügen</Button><button type="button" className="icon-action" aria-label="Abbrechen" onClick={() => setAdding(null)}><X size={14}/></button></form>}
      {!collapsed && nested(kind, node.id, depth + 1)}
        </>;
      })()}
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

  const saveTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingTask) return;
    const durationValue = editDurationDays.trim() ? Number(editDurationDays) : null;
    const progressValue = Number(editPercentComplete);
    if (
      (durationValue !== null && (!Number.isFinite(durationValue) || durationValue < 0)) ||
      !Number.isInteger(progressValue) ||
      progressValue < 0 ||
      progressValue > 100
    ) {
      setEditTaskError('Bitte prüfen Sie Dauer und Fortschritt.');
      return;
    }

    const nextWbs = { ...wbsAssignments };
    const nextLbs = { ...lbsAssignments };
    if (editWbsAssignment) nextWbs[editingTask.uid] = editWbsAssignment;
    else delete nextWbs[editingTask.uid];
    if (editLbsAssignment) nextLbs[editingTask.uid] = editLbsAssignment;
    else delete nextLbs[editingTask.uid];
    setWbsAssignments(nextWbs);
    setLbsAssignments(nextLbs);
    setEditTaskError('');
    try {
      if (dirty.wbs || editWbsAssignment !== (editingTask.wbsNodeId ?? '')) {
        const savedWbs = await saveMutation.mutateAsync({
          projectId, kind: 'wbs',
          data: { nodes: wbs, assignments: nextWbs },
        });
        applySaved('wbs', savedWbs);
      }
      if (dirty.lbs || editLbsAssignment !== (editingTask.lbsNodeId ?? '')) {
        const savedLbs = await saveMutation.mutateAsync({
          projectId, kind: 'lbs',
          data: { nodes: lbs, assignments: nextLbs },
        });
        applySaved('lbs', savedLbs);
      }
      const updatedPlan = await updateTaskMutation.mutateAsync({
        projectId,
        taskUid: editingTask.uid,
        data: {
          name: editTaskName.trim(),
          startDate: editStartDate || null,
          finishDate: editIsMilestone && editStartDate ? editStartDate : editFinishDate || null,
          durationDays: editIsMilestone ? 0 : durationValue,
          percentComplete: progressValue,
          isMilestone: editingTask.isSummary ? false : editIsMilestone,
          predecessorUids: editPredecessors,
          wbsNodeId: editWbsAssignment || null,
          lbsNodeId: editLbsAssignment || null,
        },
      });
      qc.setQueryData(getGetProjectPlanQueryKey(projectId), updatedPlan);
      void qc.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
      void qc.invalidateQueries({ queryKey: getListProjectsQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
      onEditTask(null);
    } catch {
      setEditTaskError('Die Änderungen konnten nicht vollständig gespeichert werden. Bitte Angaben prüfen und erneut versuchen.');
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
    <div className="schedule-title breakdown-title"><div><div className="eyebrow">PROJEKTSTRUKTUR</div><h2>Projektstruktur & Ortsstruktur</h2><p>Ordnen Sie das Projekt nach Arbeitspaketen und Ausführungsorten. Vorgangszuordnungen bearbeiten Sie im jeweiligen Vorgangs-Editor.</p></div><span className="structure-count">{tasks.length} Vorgänge</span></div>
    <div className="structure-columns">
      {structureColumn('wbs', 'Projektstrukturplan (PSP)', 'Wie ist das Projekt gegliedert?', <Layers3 size={18}/>)}
      {structureColumn('lbs', 'Ortsstrukturplan (LBS)', 'Wo wird ausgeführt?', <MapPin size={18}/>)}
    </div>
    <Dialog open={!!editingTask} onOpenChange={open => { if (!open && !saveMutation.isPending && !updateTaskMutation.isPending) onEditTask(null); }}>
      <DialogContent className="dialog-card task-editor-dialog" data-testid="dialog-task-editor">
        <DialogHeader>
          <div className="dialog-kicker">VORGANG BEARBEITEN</div>
          <DialogTitle>{editTaskName || 'Vorgang bearbeiten'}</DialogTitle>
          <DialogDescription>{editingTask ? `Vorgang ${editingTask.outlineNumber || editingTask.id} · UID ${editingTask.uid}${editingTask.isSummary ? ' · Sammelvorgang' : ''}` : 'Bearbeiten Sie Termine, Fortschritt, Abhängigkeiten und Zuordnungen.'}</DialogDescription>
        </DialogHeader>
        <form className="task-editor-form" onSubmit={saveTask}>
          <div className="task-editor-fields">
            <label className="task-editor-field task-editor-wide"><span>Bezeichnung</span><Input value={editTaskName} onChange={event => setEditTaskName(event.target.value)} maxLength={160} required data-testid="input-task-name"/></label>
            <label className="task-editor-field"><span>Beginn</span><Input type="date" value={editStartDate} onChange={event => { setEditStartDate(event.target.value); if (editIsMilestone) setEditFinishDate(event.target.value); }} data-testid="input-task-start-date"/></label>
            <label className="task-editor-field"><span>Ende</span><Input type="date" value={editFinishDate} onChange={event => setEditFinishDate(event.target.value)} data-testid="input-task-finish-date"/></label>
            <label className="task-editor-field"><span>Dauer (Tage)</span><Input type="number" min={0} step="any" value={editDurationDays} onChange={event => setEditDurationDays(event.target.value)} placeholder="Nicht angegeben" data-testid="input-task-duration"/></label>
            <label className="task-editor-field"><span>Fortschritt (%)</span><Input type="number" min={0} max={100} step={1} value={editPercentComplete} onChange={event => setEditPercentComplete(event.target.value)} required data-testid="input-task-progress"/></label>
            <div className="task-editor-field">
              <span>Vorgangsart</span>
              {editingTask?.isSummary
                ? <div className="task-editor-static">Sammelvorgang · durch Untervorgänge bestimmt</div>
                : <label className="task-editor-checkbox"><input type="checkbox" checked={editIsMilestone} onChange={event => {
                  const checked = event.target.checked;
                  setEditIsMilestone(checked);
                  if (checked) {
                    setEditDurationDays('0');
                    if (editStartDate) setEditFinishDate(editStartDate);
                  } else if (editDurationDays === '0') {
                    setEditDurationDays('');
                  }
                }} data-testid="checkbox-task-milestone"/><span>Meilenstein</span></label>}
            </div>
            <label className="task-editor-field"><span>Projektstrukturplan (PSP)</span><select value={editWbsAssignment} onChange={event => setEditWbsAssignment(event.target.value)} data-testid="select-task-psp">
              <option value="">Nicht zugeordnet</option>{wbs.map(node => <option value={node.id} key={node.id}>{getLabel('wbs', node.id)}</option>)}
            </select></label>
            <label className="task-editor-field task-editor-select-lbs"><span>Ortsstrukturplan (LBS)</span><select value={editLbsAssignment} onChange={event => setEditLbsAssignment(event.target.value)} data-testid="select-task-lbs">
              <option value="">Nicht zugeordnet</option>{lbs.map(node => <option value={node.id} key={node.id}>{getLabel('lbs', node.id)}</option>)}
            </select></label>
            <div className="task-editor-field task-editor-wide">
              <div><span>Vorgänger</span><small>Die Pfeile im Gantt zeigen jeweils vom Vorgänger zum Vorgang.</small></div>
              <div className="task-predecessor-list" role="group" aria-label="Vorgänger auswählen">
                {tasks.filter(task => task.uid !== editingTask?.uid).map(task => <label className="task-predecessor-option" key={task.uid}>
                  <input type="checkbox" checked={editPredecessors.includes(task.uid)} onChange={event => {
                    const checked = event.target.checked;
                    setEditPredecessors(current => checked ? [...current, task.uid] : current.filter(uid => uid !== task.uid));
                  }} data-testid={`checkbox-predecessor-${task.uid}`}/>
                  <span><small>{task.outlineNumber || task.id}</small><b>{task.name}</b></span>
                </label>)}
                {tasks.length <= 1 && <span className="task-predecessor-empty">Weitere Vorgänge sind erforderlich, um Vorgänger festzulegen.</span>}
              </div>
            </div>
          </div>
          {editTaskError && <p className="structure-error" role="alert">{editTaskError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onEditTask(null)} disabled={saveMutation.isPending || updateTaskMutation.isPending}>Abbrechen</Button>
            <Button type="submit" disabled={saveMutation.isPending || updateTaskMutation.isPending} data-testid="button-save-task">
              <Save size={15}/>{saveMutation.isPending || updateTaskMutation.isPending ? 'Wird gespeichert …' : 'Vorgang speichern'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </section>;
}

function ProjectDetail() {
  const [, params] = useRoute('/projects/:projectId');
  const projectId = params?.projectId || '';
  const [editingTask, setEditingTask] = useState<ScheduleTask | null>(null);
  const plan = useGetProjectPlan(projectId, { query: { enabled: !!projectId, queryKey: getGetProjectPlanQueryKey(projectId) } });
  if (plan.isLoading) return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Projekte</Link></div><PageHeading title="Projektplan" description="Projektinformationen und Bauablauf."/><div className="content-panel"><Skeleton rows={6}/></div></>;
  if (plan.isError || !plan.data) return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Projekte</Link></div><PageHeading title="Projekt nicht verfügbar"/><ErrorPanel onRetry={() => plan.refetch()} text="Der Projektplan ist nicht verfügbar. Das Projekt wurde möglicherweise entfernt."/></>;
  const { project, tasks, wbsNodes, lbsNodes } = plan.data;
  return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Alle Projekte</Link><span>/</span><b>{project.projectCode || project.name}</b></div>
    <PageHeading eyebrow={`PROJEKT ${project.projectCode ? `· ${project.projectCode}` : ''}`} title={project.name} description="Bauablauf und Vorgangsabhängigkeiten." action={<span className="project-status"><i/>{project.sourceFileName ? 'Plan importiert' : 'Plan ausstehend'}</span>}/>
    <div className="detail-meta"><span><MapPin size={15}/>{project.location || 'Standort nicht angegeben'}</span><span><CalendarDays size={15}/>{project.startDate ? `${fmtDate(project.startDate)} – ${fmtDate(project.finishDate)}` : 'Noch kein Zeitraum'}</span><span><Activity size={15}/>{tasks.length} Vorgänge</span>{project.sourceFileName && <span><FileCode2 size={15}/>{project.sourceFileName}</span>}</div>
    <ImportPanel projectId={projectId}/>
      <BreakdownEditor key={projectId} projectId={projectId} tasks={tasks} wbsNodes={wbsNodes} lbsNodes={lbsNodes} editingTask={editingTask} onEditTask={setEditingTask}/>
     <section className="schedule-section"><div className="schedule-title"><div><div className="eyebrow">GESPEICHERTER ABLAUF</div><h2>Zeitplan & Abhängigkeiten</h2><p>Beide Ansichten zeigen dieselben gespeicherten Vorgänge und Verknüpfungen.</p></div><span className="saved-tag"><i/> Gespeichert</span></div>{tasks.length ? <PlanView tasks={tasks} onEditTask={setEditingTask}/> : <div className="content-panel plan-first"><EmptyPanel title="Noch kein Bauablauf importiert" copy="Wählen Sie oben eine MS-Project-XML-Datei aus. Sie sehen vor dem Speichern eine vollständige Vorschau." action={<button className="text-link" onClick={() => document.querySelector('[data-testid=\"button-select-xml\"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))}>XML-Datei auswählen <ArrowRight size={14}/></button>}/></div>}</section>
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
