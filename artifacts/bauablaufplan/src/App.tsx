import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  useCreateItwoProject, useCreateProject, useGetDashboardSummary, useGetProjectPlan, useImportProjectXml, useListItwoProjectOptions, useUpdateProjectBreakdownStructure, useUpdateProjectTask,
  useListProjects, usePreviewProjectImport, useUpdateContractorTasks, getGetDashboardSummaryQueryKey,
  getGetSessionUserQueryKey, useGetSessionUser, type SessionUser,
  getGetProjectPlanQueryKey, getListProjectsQueryKey,
   type Project, type ProjectPlan, type ScheduleTask, type ImportPreview, type BreakdownNode, type GaebDocument, type ItwoProjectOption,
} from '@workspace/api-client-react';
import {
   Activity, ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight, CircleAlert, Clock3,
   CloudUpload, FileCode2, Filter, FolderKanban, LayoutDashboard, MapPin, Menu, Network,
   PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Settings2, ShieldCheck, SlidersHorizontal, Users, X, Pencil, Trash2, Save, Layers3, LockKeyhole, Link2, MessageSquareText,
} from 'lucide-react';
import { Link, Redirect, Route, Switch, useLocation, useRoute, Router as WouterRouter } from 'wouter';
import { ClerkProvider, useAuth, useClerk } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { deDE } from '@clerk/localizations';
import { ErrorBoundary } from '@/components/error-boundary';
import { ConstructXExportDialog } from '@/components/construct-x-export-dialog';
import { ConstructXRefinementRequestDialog } from '@/components/construct-x-refinement-request-dialog';
import { ContractorSection } from '@/components/contractor-section';
import { GaebImportPanel } from '@/components/gaeb-import-panel';
import { GaebStructureCard } from '@/components/gaeb-structure-card';
import { TaskRefinementImportDialog } from '@/components/task-refinement-import-dialog';
import { createGanttTimeline, getGanttBarPosition, type GanttScale } from '@/lib/gantt-calendar';
import { getDependencyPresentation, getGanttDependencyEdges, getVisibleGanttTasks } from '@/lib/gantt-dependencies';
import { createGaebTaskFilter, createStructureTaskFilter, createTaskUidFilter, getAssignedNodeIds, getStructureNodeLabel, type StructureKind, type StructureSelectionKind, type StructureTaskFilter } from '@/lib/structure-task-filter';
import { buildTaskEditorPayload } from '@/lib/task-editor';
import { getLeafTaskUids, getTaskSelectionCheckboxStates, normalizeTaskSelection, toggleTaskSelection, type TaskSelectionCheckboxState } from '@/lib/task-selection';
import { createCoordinationTaskFilter, coordinationStatusLabels, filterableCoordinationStatuses, getTaskCoordinationStatus, type CoordinationDisplayStatus } from '@/lib/task-coordination-status';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { AdminUsers } from '@/pages/AdminUsers';
import { PublicLanding, SignInPage, SignUpPage } from '@/pages/AuthViews';

const queryClient = new QueryClient();
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
function stripBase(path: string): string {
  return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path;
}
if (!clerkPubKey) throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');
const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/rub-logo.png`,
  },
  variables: {
    colorPrimary: '#07517c',
    colorForeground: '#183247',
    colorMutedForeground: '#5c7382',
    colorDanger: '#a43830',
    colorBackground: '#ffffff',
    colorInput: '#fbfdfe',
    colorInputForeground: '#183247',
    colorNeutral: '#183247',
    fontFamily: "'DM Sans', sans-serif",
    borderRadius: '3px',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-white rounded-sm w-[440px] max-w-full overflow-hidden border border-[#dce6ed] shadow-[0_16px_40px_rgba(24,50,71,0.08)]',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    dividerRow: 'hidden',
    headerTitle: 'text-[#123b58] font-bold tracking-[-0.03em]',
    headerSubtitle: 'text-[#526b7b]',
    socialButtonsBlockButtonText: 'text-[#25455b] font-semibold',
    formFieldLabel: 'text-[#315268] font-semibold',
    footerActionLink: 'text-[#005184] font-semibold',
    footerActionText: 'text-[#5c7382]',
    dividerText: 'text-[#667c8b]',
    identityPreviewEditButton: 'text-[#005184]',
    formFieldSuccessText: 'text-[#337357]',
    alertText: 'text-[#873930]',
    logoBox: 'mx-auto',
    logoImage: 'max-h-12',
    socialButtonsBlockButton: 'hidden',
    formButtonPrimary: 'bg-[#003b5c] hover:bg-[#07577d] text-white font-semibold',
    formFieldInput: 'border-[#d5e1e7] bg-[#fbfdfe] text-[#183247]',
    footerAction: 'text-[#5c7382]',
    dividerLine: 'bg-[#e2ebf0]',
    alert: 'border-[#efd4cf] bg-[#fff8f7]',
    otpCodeFieldInput: 'border-[#d5e1e7] text-[#183247]',
    formFieldRow: 'gap-1',
    main: 'gap-4',
  },
};
const GANTT_ROW_HEIGHT = 37;
const GANTT_HEADER_HEIGHT = 38;
const fmtDate = (value?: string | null) => value ? new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
const fmtShort = (value?: string | null) => value ? new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' }).format(new Date(value)) : '—';
const toDateTimeLocal = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};
const cls = (...values: Array<string | false | undefined>) => values.filter(Boolean).join(' ');
const displayBreakdownName = (kind: StructureKind, name: string) => kind === 'wbs'
  ? name.replace(/^\s*\d+(?:\.\d+)*(?:[.)])?(?:\s*[-–—:]\s*|\s+)/, '').trim()
  : name;
type PredecessorRelationEdit = {
  relationshipType: ScheduleTask['predecessorRelationships'][number]['relationshipType'];
  lag: string;
};
const isScheduleConflict = (error: unknown) => {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: number; data?: { code?: string } };
  return candidate.status === 409 || candidate.data?.code === 'SCHEDULE_CONFLICT';
};
const reloadSchedule = () => window.location.reload();

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'bauablaufplan.sidebarCollapsed';

function Brand() {
  return <Link href="/" className="brand-link" data-testid="link-brand-home" title="Terminkoordination · Übersicht"><img className="brand-logo" src={`${import.meta.env.BASE_URL}rub-logo.png`} alt="Computing in Engineering · Ruhr-Universität Bochum"/><span className="brand-copy"><strong>Terminkoordination</strong></span><span className="brand-mini" aria-hidden="true">CX</span></Link>;
}

function Shell({ children, user }: { children: ReactNode; user: SessionUser }) {
  const [path] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const { signOut } = useClerk();
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed(current => {
      const next = !current;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write failures in restricted browser contexts.
      }
      return next;
    });
  };
  const links = [
    { href: '/', label: 'Übersicht', icon: LayoutDashboard },
    { href: '/projects', label: 'Projekte', icon: FolderKanban },
    { href: '/settings', label: 'Einstellungen', icon: Settings2 },
    { href: '/users', label: 'Benutzer', icon: Users },
  ];
  return <div className="app-shell">
    <aside className={cls('sidebar', mobileOpen && 'sidebar-open', sidebarCollapsed && 'sidebar-collapsed')}>
      <div className="sidebar-brand"><Brand /><button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Menü schließen"><X size={18}/></button></div>
      <div className="nav-label">ARBEITSBEREICH</div>
      <nav aria-label="Hauptnavigation">{links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMobileOpen(false)} className={cls('nav-link', path === href || (href === '/projects' && path.startsWith('/projects/')) ? 'active' : '')} title={sidebarCollapsed ? label : undefined} aria-label={label} data-testid={`link-nav-${label.toLowerCase()}`}><Icon size={18}/><span>{label}</span>{href === '/projects' && <ChevronRight className="nav-chevron" size={15}/>}</Link>)}</nav>
      <div className="sidebar-bottom"><div className="side-foot">Ruhr-Universität Bochum</div></div>
    </aside>
    {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Navigation schließen"/>}
    <div className="main-column">
      <header className="topbar">
        <div className="topbar-left">
          <button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Menü öffnen"><Menu size={20}/></button>
          <button type="button" className="sidebar-toggle" onClick={toggleSidebarCollapsed} aria-expanded={!sidebarCollapsed} aria-label={sidebarCollapsed ? 'Seitenmenü ausklappen' : 'Seitenmenü minimieren'} title={sidebarCollapsed ? 'Seitenmenü ausklappen' : 'Seitenmenü minimieren'} data-testid="button-toggle-sidebar">{sidebarCollapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button>
          <div className="crumb">Terminkoordination <span>/</span> <b>{path === '/' ? 'Übersicht' : path === '/projects' ? 'Projekte' : path.startsWith('/projects/') ? 'Projektplan' : path.slice(1) === 'users' ? 'Benutzer' : 'Einstellungen'}</b></div>
        </div>
        <div className="topbar-account"><span className="account-avatar" aria-hidden="true">{user.fullName.trim().split(/\s+/).map(part => part[0]).slice(0,2).join('').toLocaleUpperCase('de-DE') || user.email.slice(0,2).toLocaleUpperCase('de-DE')}</span><span className="account-identity"><b>{user.fullName || user.email}</b><span>{user.companyName ? user.companyName : user.isGlobalAdmin ? 'Globaler Administrator' : 'Unternehmenszuordnung ausstehend'}</span></span><button className="account-logout" onClick={() => void signOut({ redirectUrl: basePath || '/' })} aria-label="Abmelden" title="Abmelden" data-testid="button-logout"><LockKeyhole size={14}/> Abmelden</button></div>
      </header>
      <main className="page-content">{children}</main>
      <footer className="page-footer">
        <span className="footer-brand">Construct-X</span>
        <nav className="footer-links" aria-label="Rechtliche Informationen und Kontakt">
          <a href="https://www.ruhr-uni-bochum.de/de/impressum" target="_blank" rel="noopener noreferrer">Impressum</a>
          <a href="https://www.ruhr-uni-bochum.de/de/datenschutz" target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a>
          <a href="https://www.inf.bi.ruhr-uni-bochum.de/iib/kontakt/index.html.de" target="_blank" rel="noopener noreferrer">Kontakt</a>
        </nav>
      </footer>
    </div>
  </div>;
}

function PageHeading({ eyebrow, title, description, action, className, hideEyebrow }: { eyebrow?: string; title: string; description?: string; action?: ReactNode; className?: string; hideEyebrow?: boolean }) {
  return <div className={cls('page-heading', className)}><div>{!hideEyebrow && <div className="eyebrow">{eyebrow || 'CONSTRUCT-X'}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-action">{action}</div>}</div>;
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="skeleton-stack" aria-label="Inhalte werden geladen">{Array.from({ length: rows }, (_, i) => <div className="skeleton-row" key={i}><i/><span/><b/></div>)}</div>;
}

function ErrorPanel({ onRetry, text = 'Die Daten konnten nicht geladen werden.' }: { onRetry: () => void; text?: string }) {
  return <div className="error-panel"><CircleAlert size={21}/><div><strong>Das hat nicht geklappt</strong><p>{text}</p><Button variant="outline" size="sm" onClick={onRetry} data-testid="button-retry"><RefreshCw size={14}/> Erneut versuchen</Button></div></div>;
}

type SearchableChoice = { id: string; label: string; detail?: string };
const normalizeTaskSearch = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('de-DE');

function SearchablePicker({
  label,
  items,
  selectedIds,
  onToggle,
  placeholder,
  emptyMessage,
  testId,
}: {
  label: string;
  items: SearchableChoice[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  placeholder: string;
  emptyMessage: string;
  testId: string;
}) {
  const [query, setQuery] = useState('');
  const firstSuggestionRef = useRef<HTMLButtonElement>(null);
  const normalizedQuery = normalizeTaskSearch(query.trim());
  const selected = items.filter(item => selectedIds.includes(item.id));
  const suggestions = items.filter(item => !selectedIds.includes(item.id)
    && (!normalizedQuery || normalizeTaskSearch(`${item.label} ${item.detail ?? ''}`).includes(normalizedQuery)));

  return <div className="task-search-picker" role="group" aria-label={label}>
    <Input className="task-search-input" type="search" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
      if (event.key === 'ArrowDown' && suggestions.length > 0) {
        event.preventDefault();
        firstSuggestionRef.current?.focus();
      } else if (event.key === 'Enter' && suggestions.length > 0) {
        event.preventDefault();
        onToggle(suggestions[0].id);
        setQuery('');
      } else if (event.key === 'Escape' && query) {
        event.preventDefault();
        setQuery('');
      }
    }} placeholder={placeholder} aria-label={`${label} suchen`} autoComplete="off" data-testid={`input-search-${testId}`}/>
    {selected.length > 0 && <div className="task-search-selected" aria-label={`Ausgewählt: ${label}`}>
      {selected.map(item => <div className="task-search-selected-item" key={item.id} data-testid={`selected-${testId}-${item.id}`}>
        <span><b>{item.label}</b>{item.detail && <small>{item.detail}</small>}</span>
        <button type="button" className="task-search-remove" onClick={() => onToggle(item.id)} aria-label={`${item.label} entfernen`} data-testid={`remove-${testId}-${item.id}`}><X size={13}/></button>
      </div>)}
    </div>}
    <div className="task-search-options" role="listbox" aria-label={`${label} Suchergebnisse`}>
      {suggestions.map((item, index) => <button type="button" role="option" aria-selected="false" className="task-search-option" key={item.id} ref={index === 0 ? firstSuggestionRef : undefined} onClick={() => { onToggle(item.id); setQuery(''); }} data-testid={`option-${testId}-${item.id}`}>
        <span><b>{item.label}</b>{item.detail && <small>{item.detail}</small>}</span><Plus size={14}/>
      </button>)}
      {suggestions.length === 0 && <span className="task-search-empty">{items.length === 0 ? emptyMessage : normalizedQuery ? 'Keine passenden Einträge gefunden.' : 'Alle passenden Einträge sind bereits ausgewählt.'}</span>}
    </div>
  </div>;
}

function EmptyPanel({ title, copy, action }: { title: string; copy: string; action?: ReactNode }) {
  return <div className="empty-panel"><div className="empty-art"><FolderKanban size={26}/><span/></div><h3>{title}</h3><p>{copy}</p>{action}</div>;
}

function ProjectTable({ projects, compact = false }: { projects: Project[]; compact?: boolean }) {
  if (!projects.length) return <EmptyPanel title="Noch keine Projekte" copy="Legen Sie ein Projekt an, um einen Bauablaufplan zu importieren." action={<Link href="/projects" className="text-link">Zum Projektbereich <ArrowRight size={14}/></Link>}/>;
  return <div className={cls('table-wrap', compact && 'dashboard-project-table')}><table><thead><tr><th>Projekt</th><th>Ort</th>{!compact && <th>Aufgaben</th>}<th>Zeitraum</th><th>Zuletzt geändert</th><th/></tr></thead><tbody>{projects.map((p) => <tr key={p.id} data-testid={`row-project-${p.id}`}><td><Link className="project-name-link" href={`/projects/${p.id}`}><span><b>{p.name}</b><small>{p.projectCode || p.sourceFileName || 'Projekt'}</small></span></Link></td><td>{p.location || '—'}</td>{!compact && <td><span className="count-pill">{p.taskCount}</span></td>}<td className="date-cell">{p.startDate ? `${fmtShort(p.startDate)} – ${fmtShort(p.finishDate)}` : 'Noch kein Plan'}</td><td>{fmtDate(p.updatedAt)}</td><td><Link href={`/projects/${p.id}`} className="row-arrow" aria-label={`Projekt ${p.name} öffnen`} data-testid={`link-open-project-${p.id}`}><ArrowRight size={16}/></Link></td></tr>)}</tbody></table></div>;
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

function CreateItwoProjectButton() {
  const [open, setOpen] = useState(false);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const options = useListItwoProjectOptions({ query: { enabled: open, staleTime: 0 } });
  const create = useCreateItwoProject();
  const qc = useQueryClient();
  const [, setLocation] = useLocation();
  const selectedOption = options.data?.find((option) => option.id === selectedOptionId);
  const closeDialog = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setSelectedOptionId(null);
      create.reset();
    } else {
      setSelectedOptionId(null);
      create.reset();
    }
  };
  const createSelectedProject = () => {
    if (!selectedOption) return;
    create.mutate({ data: { optionId: selectedOption.id, name: selectedOption.name } }, {
      onSuccess: (project) => {
        void qc.invalidateQueries({ queryKey: getListProjectsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        setOpen(false);
        setLocation(`/projects/${project.id}`);
      },
    });
  };
  return <div className="itwo-create-action">
    <Dialog open={open} onOpenChange={closeDialog}>
      <DialogTrigger asChild>
        <Button data-testid="button-connect-itwo"><Link2 size={16}/>RIB 4.0 verbinden</Button>
      </DialogTrigger>
      <DialogContent className="dialog-card itwo-choice-dialog" data-testid="dialog-itwo-project-options">
        <DialogHeader>
          <div className="dialog-kicker">RIB 4.0</div>
          <DialogTitle data-testid="title-itwo-project-options">Projekt auswählen</DialogTitle>
          <DialogDescription>Wählen Sie eines der angezeigten Vorhaben. Projektname, Terminplan und das dazugehörige Leistungsverzeichnis werden gemeinsam übernommen.</DialogDescription>
        </DialogHeader>
        {options.isFetching ? <div className="itwo-options-status" role="status"><RefreshCw size={16} className="spin"/> Drei Projektoptionen werden erstellt …</div>
          : options.isError ? <div className="itwo-options-error" role="alert"><CircleAlert size={18}/><span>Die Projektliste ist momentan nicht verfügbar. Bitte versuchen Sie es erneut.</span><Button type="button" variant="outline" size="sm" onClick={() => void options.refetch()}>Erneut versuchen</Button></div>
            : <div className="itwo-options-list" role="radiogroup" aria-label="RIB-4.0-Projekt auswählen">
              {(options.data ?? []).map((option: ItwoProjectOption) => <label
                className={`itwo-option-card${option.id === selectedOptionId ? ' selected' : ''}`}
                key={option.id}
                data-testid={`option-itwo-${option.id}`}
              >
                <input
                  type="radio"
                  name="itwo-project-option"
                  value={option.id}
                  checked={option.id === selectedOptionId}
                  onChange={() => setSelectedOptionId(option.id)}
                />
                <span className="itwo-option-title"><span className="itwo-option-icon"><FolderKanban size={17}/></span><span className="itwo-option-name"><b>{option.name}</b><small>{option.projectCode}</small></span><span className="itwo-option-check">{option.id === selectedOptionId && <Check size={16}/>}</span></span>
                <span className="itwo-option-details"><span><MapPin size={13}/>{option.location || 'Standort nicht angegeben'}</span><span><Activity size={13}/>{option.taskCount} Vorgänge</span><span><CalendarDays size={13}/>{fmtShort(option.startDate)} – {fmtShort(option.finishDate)}</span></span>
                {option.gaebSourceFileName && <span className="itwo-option-lv"><Layers3 size={13}/><b>GAEB-LV</b><span>{option.gaebSourceFileName}</span></span>}
              </label>)}
            </div>}
        {create.isError && <p className="form-error" role="alert">Das ausgewählte Projekt konnte nicht angelegt werden. Bitte versuchen Sie es erneut.</p>}
        <DialogFooter className="dialog-actions">
          <Button type="button" variant="outline" onClick={() => closeDialog(false)} disabled={create.isPending}>Abbrechen</Button>
          <Button type="button" onClick={createSelectedProject} disabled={!selectedOption || create.isPending || options.isFetching} data-testid="button-create-selected-itwo">
            {create.isPending ? 'Projekt wird angelegt …' : 'Auswahl übernehmen'} <ArrowRight size={15}/>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

function Dashboard() {
  const summary = useGetDashboardSummary();
  const refresh = () => summary.refetch();
  const d = summary.data;
  return <><PageHeading hideEyebrow title="Übersicht"/>
    {summary.isLoading ? <Skeleton rows={4}/> : summary.isError ? <ErrorPanel onRetry={refresh}/> : d ? <>
      <div className="dashboard-grid">
        <section className="content-panel projects-panel">
          <div className="panel-heading"><div><div className="eyebrow">ZULETZT BEARBEITET</div><h2>Projekte</h2></div><Link href="/projects" className="text-link" data-testid="link-all-projects">Alle Projekte <ArrowRight size={14}/></Link></div>
          <ProjectTable projects={d.recentProjects} compact/>
        </section>
        <section className="content-panel unanswered-requests-panel" data-testid="unanswered-requests-panel">
          <div className="panel-heading">
            <div><div className="eyebrow">AUFTRAGNEHMER</div><h2>Noch nicht beantwortete Anfragen an Auftragnehmer</h2></div>
            <MessageSquareText size={19}/>
          </div>
          {d.unansweredRequests.length > 0
            ? <div className="unanswered-request-list">
              {d.unansweredRequests.map((request) => <Link
                href={`/projects/${request.projectId}`}
                className="unanswered-request-item"
                key={`${request.projectId}-${request.contractorId}-${request.taskUid}`}
                data-testid={`unanswered-request-${request.projectId}-${request.contractorId}-${request.taskUid}`}
              >
                <span className="unanswered-request-icon"><MessageSquareText size={15}/></span>
                <span className="unanswered-request-copy">
                  <b>{request.taskName}</b>
                  <small><strong>{request.contractorName}</strong> · {request.projectName}</small>
                  <small>{request.startDate ? `${fmtShort(request.startDate)} – ${fmtShort(request.finishDate)}` : "Termin noch nicht festgelegt"}</small>
                </span>
                <span className="unanswered-request-status"><i/> In Abstimmung</span>
                <ChevronRight size={15}/>
              </Link>)}
            </div>
            : <div className="unanswered-requests-empty" data-testid="unanswered-requests-empty">
              <MessageSquareText size={20}/>
              <span>Keine offenen Anfragen an Auftragnehmer.</span>
            </div>}
        </section>
      </div>
    </> : null}
  </>;
}

function FlagIcon({ size = 17 }: { size?: number }) { return <span className="flag-icon" style={{ width: size, height: size }}><i/></span>; }

function ProjectsPage() {
  const projects = useListProjects();
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => (projects.data || []).filter(p => `${p.name} ${p.projectCode || ''} ${p.location || ''}`.toLowerCase().includes(search.toLowerCase())), [projects.data, search]);
  return <><PageHeading eyebrow="PROJEKTÜBERSICHT" title="Projekte" action={<div className="project-list-actions"><CreateItwoProjectButton/><CreateProjectDialog/></div>}/>
    <section className="content-panel project-list-panel"><div className="list-toolbar"><div className="list-count"><span>{projects.data?.length ?? 0}</span> Projekte</div><div className="search-box"><SlidersHorizontal size={16}/><Input aria-label="Projekte filtern" placeholder="Projekte durchsuchen" value={search} onChange={e => setSearch(e.target.value)} data-testid="input-search-projects"/><span className="shortcut">⌘ K</span></div></div>
      {projects.isLoading ? <Skeleton rows={5}/> : projects.isError ? <ErrorPanel onRetry={() => projects.refetch()}/> : filtered.length === 0 ? <EmptyPanel title={search ? 'Keine Treffer' : 'Hier beginnt Ihr nächster Bauablauf'} copy={search ? 'Ändern Sie den Suchbegriff und versuchen Sie es erneut.' : 'Legen Sie ein Projekt an und importieren Sie Ihren MS-Project-Plan.'} action={!search && <CreateProjectDialog/>}/> : <ProjectTable projects={filtered}/>}
    </section>
  </>;
}

function PlanExportCheckbox({ state, label, title, testId, onChange, className }: {
  state: TaskSelectionCheckboxState;
  label: string;
  title: string;
  testId: string;
  onChange: () => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = state.indeterminate;
  }, [state.indeterminate]);

  return <input
    ref={inputRef}
    className={cls('plan-export-checkbox', className)}
    type="checkbox"
    checked={state.checked}
    aria-checked={state.indeterminate ? 'mixed' : state.checked}
    aria-label={label}
    title={title}
    onChange={onChange}
    data-testid={testId}
  />;
}

function PlanView({ tasks, contractors, onEditTask, structureFilter, onClearStructureFilter, selectedExportTaskUids, onToggleExportTask, onClearExportSelection }: {
  tasks: ScheduleTask[];
  contractors: Project['contractors'];
  onEditTask: (task: ScheduleTask) => void;
  structureFilter: StructureTaskFilter | null;
  onClearStructureFilter: () => void;
  selectedExportTaskUids: Set<string>;
  onToggleExportTask: (uid: string) => void;
  onClearExportSelection: () => void;
}) {
  const [view, setView] = useState<'gantt' | 'network'>('gantt');
  const [ganttScale, setGanttScale] = useState<GanttScale>('month');
  const [showDependencies, setShowDependencies] = useState(false);
  const [selectedCoordinationStatuses, setSelectedCoordinationStatuses] = useState<Set<CoordinationDisplayStatus>>(() => new Set());
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [collapsedSummaryUids, setCollapsedSummaryUids] = useState<Set<string>>(() => new Set());
  const checkboxPurpose = "Vorgang auswählen";
  const exportCheckboxStates = useMemo(
    () => getTaskSelectionCheckboxStates(tasks, selectedExportTaskUids),
    [tasks, selectedExportTaskUids],
  );
  const taskFilter = useMemo(
    () => createCoordinationTaskFilter(
      tasks,
      contractors,
      selectedCoordinationStatuses,
      structureFilter,
    ),
    [tasks, contractors, selectedCoordinationStatuses, structureFilter],
  );
  const toggleCoordinationStatus = (status: CoordinationDisplayStatus) => {
    setSelectedCoordinationStatuses((current) => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  };
  const clearAllTaskFilters = () => {
    setSelectedCoordinationStatuses(new Set());
    onClearStructureFilter();
  };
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
  const sorted = taskFilter
    ? tasks.filter(task => taskFilter.includedTaskUids.has(task.uid))
    : tasks;
  const displayCollapsedSummaryUids = taskFilter
    ? new Set([...collapsedSummaryUids].filter(uid => !taskFilter.contextTaskUids.has(uid)))
    : collapsedSummaryUids;
  const selected = tasks.find(t => t.uid === selectedUid);
  const dated = sorted.filter(t => t.startDate && t.finishDate);
  const minDate = dated.length ? Math.min(...dated.map(t => new Date(t.startDate!).getTime())) : Date.now();
  const maxDate = dated.length ? Math.max(...dated.map(t => new Date(t.finishDate!).getTime())) : minDate + 86400000 * 30;
  const timeline = createGanttTimeline(minDate, maxDate, ganttScale);
  const { ticks: tickDates } = timeline;
  const minimumLabelWidth = ganttScale === 'week' ? 34 : ganttScale === 'month' ? 40 : ganttScale === 'quarter' ? 44 : 38;
  const maxLabelCount = Math.max(1, Math.floor(ganttAxisGeometry.width / minimumLabelWidth));
  const labelCount = Math.min(tickDates.length, maxLabelCount);
  const labeledIndexes = new Set(Array.from({ length: labelCount }, (_, index) =>
    labelCount === 1 ? 0 : Math.round(index * (tickDates.length - 1) / (labelCount - 1))));
  const ticks = tickDates.map((tick, index) => ({
    ...tick,
    showLabel: labeledIndexes.has(index),
  }));
  const summaryUidsWithChildren = new Set<string>();
  const summaryStack: Array<{ uid: string; level: number }> = [];
  for (const task of sorted) {
    const level = Math.max(1, task.outlineLevel);
    while (summaryStack.length && summaryStack[summaryStack.length - 1].level >= level) summaryStack.pop();
    if (summaryStack.length) summaryUidsWithChildren.add(summaryStack[summaryStack.length - 1].uid);
    if (task.isSummary) summaryStack.push({ uid: task.uid, level });
  }
  const controllableSummaryUids = [...summaryUidsWithChildren]
    .filter(uid => !taskFilter?.contextTaskUids.has(uid));
  const collapsedSummaryCount = controllableSummaryUids
    .filter(uid => displayCollapsedSummaryUids.has(uid)).length;
  const visibleTasks = getVisibleGanttTasks(sorted, displayCollapsedSummaryUids);
  const taskPositions = new Map(sorted.map(task => {
    const start = task.startDate ? new Date(task.startDate).getTime() : minDate;
    const finish = task.finishDate ? new Date(task.finishDate).getTime() : start + 86400000;
    const { left, width } = getGanttBarPosition(start, finish, timeline, task.isMilestone ? 0 : 1.3);
    return [task.uid, { left, right: Math.min(100, left + width) }] as const;
  }));
  const dependencyEdges = getGanttDependencyEdges(
    tasks,
    visibleTasks,
    taskPositions,
    ganttAxisGeometry.width,
    GANTT_ROW_HEIGHT,
  );
  const openTask = (task: ScheduleTask) => {
    setSelectedUid(task.uid);
    onEditTask(task);
  };
  return <div className="plan-card">
      <div className="plan-toolbar">
        <div className="plan-toolbar-left">
          <div className="plan-view-tabs"><button className={view === 'gantt' ? 'chosen' : ''} onClick={() => setView('gantt')} data-testid="button-view-gantt"><Activity size={15}/> Gantt</button><button className={view === 'network' ? 'chosen' : ''} onClick={() => setView('network')} data-testid="button-view-network"><Network size={15}/> Netzplan</button></div>
          <Sheet>
            <SheetTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="coordination-filter-trigger" data-testid="button-open-coordination-filters">
                <Filter size={14}/> Filter
                {selectedCoordinationStatuses.size > 0 && <span className="coordination-filter-count">{selectedCoordinationStatuses.size}</span>}
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="coordination-filter-sheet" data-testid="coordination-filter-sheet">
              <SheetHeader>
                <SheetTitle>Vorgänge filtern</SheetTitle>
                <SheetDescription>Nach Auftragnehmer-Zuordnung und Terminabstimmung filtern.</SheetDescription>
              </SheetHeader>
              <fieldset className="coordination-filter-options">
                <legend>Zuordnung und Abstimmung</legend>
                {filterableCoordinationStatuses.map((status) => {
                  return <label key={status}>
                    <input
                      type="checkbox"
                      checked={selectedCoordinationStatuses.has(status)}
                      onChange={() => toggleCoordinationStatus(status)}
                      data-testid={`checkbox-filter-status-${status}`}
                    />
                    <i className={`coordination-status-swatch status-${status}`} aria-hidden="true"/>
                    <span>{coordinationStatusLabels[status]}</span>
                  </label>;
                })}
              </fieldset>
              <div className="coordination-filter-footer">
                <Button type="button" variant="outline" onClick={clearAllTaskFilters} disabled={!taskFilter} data-testid="button-clear-coordination-filters">
                  Filter zurücksetzen
                </Button>
              </div>
            </SheetContent>
          </Sheet>
          {view === 'gantt' && <div className="gantt-scale-tabs" role="group" aria-label="Zeitskala">
            {([['week', 'Woche'], ['month', 'Monat'], ['quarter', 'Quartal'], ['year', 'Jahr']] as const).map(([scale, label]) => <button key={scale} type="button" className={ganttScale === scale ? 'active' : ''} aria-pressed={ganttScale === scale} onClick={() => setGanttScale(scale)} data-testid={`button-gantt-scale-${scale}`}>{label}</button>)}
          </div>}
          {view === 'gantt' && <label className="gantt-dependency-toggle" title="Abhängigkeitspfeile im Gantt anzeigen">
            <input type="checkbox" checked={showDependencies} onChange={event => setShowDependencies(event.target.checked)} aria-label="Abhängigkeitspfeile anzeigen" data-testid="toggle-gantt-dependencies"/>
            <span>Beziehungen</span>
          </label>}
          {view === 'gantt' && controllableSummaryUids.length > 0 && <div className="gantt-summary-controls" role="group" aria-label="Sammelvorgänge ein- und ausklappen">
            <button type="button" onClick={() => setAllSummaries([])} disabled={collapsedSummaryCount === 0} data-testid="gantt-button-expand-all-summaries"><ChevronDown size={13}/> Alle aufklappen</button>
            <button type="button" onClick={() => setAllSummaries(controllableSummaryUids)} disabled={collapsedSummaryCount === controllableSummaryUids.length} data-testid="gantt-button-collapse-all-summaries"><ChevronRight size={13}/> Alle einklappen</button>
          </div>}
        </div>
        <div className="plan-toolbar-right">
          {taskFilter ? <div className="structure-filter-status" role="status" data-testid="structure-filter-status">
            <button type="button" onClick={clearAllTaskFilters} aria-label="Filter zurücksetzen" data-testid="button-clear-structure-filter"><X size={13}/> Filter zurücksetzen</button>
          </div> : <span className="plan-total">{tasks.length} Vorgänge <i>·</i> {tasks.filter(t => t.isMilestone).length} Meilensteine</span>}
          {selectedExportTaskUids.size > 0 && <div className="plan-export-selection" role="status" data-testid="plan-export-selection-status">
            <span>{selectedExportTaskUids.size} Vorgänge ausgewählt</span>
            <button type="button" onClick={onClearExportSelection} data-testid="button-clear-plan-export-selection">Auswahl leeren</button>
          </div>}
        </div>
      </div>
      {taskFilter && <div className="structure-filter-count" data-testid="structure-filter-count">{taskFilter.matchTaskUids.size} von {tasks.length} Vorgängen im Filter</div>}
      {view === 'gantt' ? <div className="gantt-scroll"><div className="gantt"><div className="gantt-head"><div className="gantt-task-label">VORGANG</div><div className="gantt-time-head" ref={ganttTimeHeadRef}>{ticks.filter(tick => tick.showLabel).map(tick => <span key={tick.left} title={tick.title} style={{ left: `${tick.left}%` }}>{tick.label}</span>)}</div></div>
       {showDependencies && dependencyEdges.length > 0 && ganttAxisGeometry.width > 0 && <svg className="gantt-dependency-layer" aria-hidden="true" data-testid="gantt-dependency-layer" style={{ left: `${ganttAxisGeometry.left}px`, top: `${GANTT_HEADER_HEIGHT}px`, width: `${ganttAxisGeometry.width}px`, height: `${visibleTasks.length * GANTT_ROW_HEIGHT}px` }} viewBox={`0 0 ${ganttAxisGeometry.width} ${visibleTasks.length * GANTT_ROW_HEIGHT}`}>
         <defs><marker id="gantt-dependency-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8Z" fill="currentColor"/></marker></defs>
         {dependencyEdges.map(edge => {
           const gap = edge.x2 - edge.x1;
           const direction = Math.sign(gap) || 1;
           const elbowX = Math.abs(gap) < 1 ? edge.x1 - 7 : edge.x1 + direction * Math.min(12, Math.abs(gap) / 2);
           return <path key={edge.key} d={`M ${edge.x1} ${edge.y1} H ${elbowX} V ${edge.y2} H ${edge.x2}`} markerEnd="url(#gantt-dependency-arrow)" data-dependency={edge.key}/>;
         })}
       </svg>}
         {showDependencies && dependencyEdges.filter(edge => edge.label).map(edge => <button
          key={`gantt-label-${edge.key}`}
          type="button"
          className="dependency-label gantt-dependency-label"
          style={{
            left: `${ganttAxisGeometry.left + (edge.x1 + edge.x2) / 2}px`,
            top: `${GANTT_HEADER_HEIGHT + (edge.y1 + edge.y2) / 2}px`,
          }}
          title={edge.description}
          aria-label={edge.description}
          data-testid={`gantt-dependency-${edge.key}`}
        >{edge.label}</button>)}
        {!sorted.length ? <div className="plan-empty" role={taskFilter ? 'status' : undefined}>{taskFilter ? 'Für diesen Filter sind keine Vorgänge zugeordnet.' : 'Noch keine Vorgänge vorhanden.'}</div> : visibleTasks.map((task, index) => {
         const position = taskPositions.get(task.uid) || { left: 0, right: task.isMilestone ? 0 : 1.3 };
         const { left } = position;
         const width = position.right - position.left;
         const hasChildren = summaryUidsWithChildren.has(task.uid);
          const isCollapsed = displayCollapsedSummaryUids.has(task.uid);
         const coordinationStatus = getTaskCoordinationStatus(task, contractors);
         const coordinationLabel = coordinationStatusLabels[coordinationStatus];
         const durationTooltip = task.durationDays == null
           ? 'Dauer nicht angegeben'
           : `Dauer: ${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(task.durationDays)} Tage`;
          return <div key={task.uid} className={cls('gantt-row', task.isSummary && 'summary-row', selectedUid === task.uid && 'selected', taskFilter?.matchTaskUids.has(task.uid) && 'structure-filter-match', taskFilter?.contextTaskUids.has(task.uid) && 'structure-filter-context')} data-testid={`gantt-row-${task.uid}`}>
           <span className="task-caption" style={{ paddingLeft: `${Math.max(0, task.outlineLevel - 1) * 14 + 10}px` }}>
              <PlanExportCheckbox
                state={exportCheckboxStates.get(task.uid) ?? { checked: false, indeterminate: false }}
                onChange={() => onToggleExportTask(task.uid)}
                label={`${checkboxPurpose}: ${task.outlineNumber || task.id} ${task.name}`}
                title={task.isSummary ? 'Sammelvorgang auswählen; zugeordnet werden nur Vorgänge ohne Untervorgänge' : checkboxPurpose}
                testId={`checkbox-export-gantt-${task.uid}`}
              />
             {hasChildren
                ? <button type="button" className="gantt-collapse-toggle" onClick={() => toggleSummary(task.uid)} disabled={!!taskFilter?.contextTaskUids.has(task.uid)} aria-expanded={!isCollapsed} aria-label={`${isCollapsed ? 'Untervorgänge einblenden' : 'Untervorgänge ausblenden'}: ${task.name}`} title={taskFilter?.contextTaskUids.has(task.uid) ? 'Sammelvorgang bleibt geöffnet, damit gefilterte Vorgänge sichtbar sind' : undefined} data-testid={`gantt-toggle-summary-${task.uid}`}>{isCollapsed ? <ChevronRight size={12}/> : <ChevronDown size={12}/>}</button>
               : <span className="gantt-collapse-spacer"/>}
               <span className={`coordination-status-marker status-${coordinationStatus}`} role="img" aria-label={coordinationLabel} title={coordinationLabel} data-testid={`coordination-status-${task.uid}`}/>
               <button type="button" className="gantt-task-open" onClick={() => openTask(task)} aria-label={`${task.outlineNumber || task.id} ${task.name}: ${coordinationLabel}; ${task.refinement ? 'importierte Details anzeigen' : 'bearbeiten'}`} data-testid={`gantt-task-${task.uid}`}><small>{task.outlineNumber || task.id}</small><b>{task.name}</b>{task.refinement && <span className="imported-refinement-badge"><LockKeyhole size={9}/> Importiert</span>}</button>
           </span>
           <button type="button" className="gantt-track-button" onClick={() => openTask(task)} aria-label={`Terminbalken bearbeiten: ${task.name} · ${durationTooltip}`}>
               <span className="gantt-track">{ticks.map((tick, index) => <i className="gantt-gridline" key={index} style={{ left: `${tick.left}%` }}/>) }{task.isMilestone ? <i className="milestone-diamond" title={`${task.name} · ${coordinationLabel} · ${durationTooltip}`} style={{ left: `${left}%` }}/> : <i className={cls('task-bar', `status-${coordinationStatus}`, task.isSummary && 'summary-bar')} title={`${task.name} · ${coordinationLabel} · ${durationTooltip}`} style={{ left: `${left}%`, width: `${width}%` }}><em style={{ width: `${task.percentComplete}%` }}/></i>}{task.isSummary && <i className="summary-cap" style={{ left: `${position.right}%` }}/>}</span>
           </button>
         </div>;
           })}</div></div> : sorted.length ? <NetworkView tasks={sorted} contractors={contractors} selectedUid={selectedUid} onSelect={setSelectedUid} onEditTask={onEditTask} collapsedSummaryUids={displayCollapsedSummaryUids} onToggleSummary={toggleSummary} onSetCollapsedSummaries={uids => setAllSummaries(taskFilter ? uids.filter(uid => !taskFilter.contextTaskUids.has(uid)) : uids)} matchTaskUids={taskFilter?.matchTaskUids ?? null} contextTaskUids={taskFilter?.contextTaskUids ?? null} exportCheckboxStates={exportCheckboxStates} onToggleExportTask={onToggleExportTask} checkboxPurpose={checkboxPurpose}/> : <div className="network-scroll"><div className="plan-empty" role="status">Für „{taskFilter?.label}“ sind keine Vorgänge zugeordnet.</div></div>}
    {selected && <div className="task-inspector" data-testid={`task-detail-${selected.uid}`}><div><span className="eyebrow">VORGANG {selected.outlineNumber || selected.id}</span><b>{selected.name}</b></div><span><CalendarDays size={14}/>{fmtDate(selected.startDate)} – {fmtDate(selected.finishDate)}</span><span><Clock3 size={14}/>{selected.durationDays ?? '—'} Tage</span><span className="progress-mini"><i style={{ width: `${selected.percentComplete}%` }}/></span><span>{selected.percentComplete}% abgeschlossen</span><button onClick={() => setSelectedUid(null)} aria-label="Details schließen"><X size={15}/></button></div>}
      <div className="plan-legend"><span><i className="legend-task"/> Vorgang</span><span><i className="legend-summary"/> Sammelvorgang</span><span><i className="legend-milestone"/> Meilenstein</span>{view === 'gantt' && showDependencies && <span><i className="legend-dependency"/> Abhängigkeit</span>}<span className="legend-progress"><i/> Fortschritt</span>{(["unassigned", "assigned", "in-coordination", "agreed"] as CoordinationDisplayStatus[]).map(status => <span key={status}><i className={`coordination-status-swatch status-${status}`}/>{coordinationStatusLabels[status]}</span>)}</div>
  </div>;
}

function NetworkView({
  tasks,
  contractors,
  selectedUid,
  onSelect,
  onEditTask,
  collapsedSummaryUids,
  onToggleSummary,
  onSetCollapsedSummaries,
  matchTaskUids,
  contextTaskUids,
  exportCheckboxStates,
  onToggleExportTask,
  checkboxPurpose,
}: {
  tasks: ScheduleTask[];
  contractors: Project['contractors'];
  selectedUid: string | null;
  onSelect: (uid: string | null) => void;
  onEditTask: (task: ScheduleTask) => void;
  collapsedSummaryUids: Set<string>;
  onToggleSummary: (uid: string) => void;
  onSetCollapsedSummaries: (uids: string[]) => void;
  matchTaskUids: Set<string> | null;
  contextTaskUids: Set<string> | null;
  exportCheckboxStates: Map<string, TaskSelectionCheckboxState>;
  onToggleExportTask: (uid: string) => void;
  checkboxPurpose: string;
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
  const dependencyEdges = rows.flatMap(({ node }) => node.task.predecessorUids.flatMap(pred => {
    const a = pos(pred);
    const b = pos(node.task.uid);
    const predecessor = taskByUid.get(pred);
    if (!a || !b || !predecessor) return [];
    const startX = a.x + (groupRanges.has(pred) ? groupHalfWidth : taskHalfWidth);
    const endX = b.x - (groupRanges.has(node.task.uid) ? groupHalfWidth : taskHalfWidth);
    return [{
      key: `${pred}-${node.task.uid}`,
      predecessorUid: pred,
      successorUid: node.task.uid,
      startX,
      endX,
      startY: a.y,
      endY: b.y,
      ...getDependencyPresentation(node.task, pred, predecessor),
    }];
  }));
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
      <svg className="network-edges" width={width} height={height} aria-hidden="true">{dependencyEdges.map(edge => { const mid = (edge.startX + edge.endX) / 2; return <path key={edge.key} d={`M ${edge.startX} ${edge.startY} C ${mid} ${edge.startY}, ${mid} ${edge.endY}, ${edge.endX} ${edge.endY}`} fill="none" stroke="#8eb6d0" strokeWidth="1.5" markerEnd="url(#arrow)"/>; })}<defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7z" fill="#8eb6d0"/></marker></defs></svg>
      {dependencyEdges.map(edge => <button
        key={`network-label-${edge.key}`}
        type="button"
        className="dependency-label network-dependency-label"
        style={{ left: `${(edge.startX + edge.endX) / 2}px`, top: `${(edge.startY + edge.endY) / 2}px` }}
        title={edge.description}
        aria-label={edge.description}
        data-testid={`network-dependency-${edge.key}`}
      >{edge.label}</button>)}
      {rows.map(({ node }) => {
        const task = node.task;
        const point = pos(task.uid)!;
        if (isGroup(node)) {
          const collapsed = collapsedSummaryUids.has(task.uid);
          const range = groupRanges.get(task.uid)!;
          const coordinationStatus = getTaskCoordinationStatus(task, contractors);
          return <div
            key={task.uid}
            className={cls('network-group-header', `status-${coordinationStatus}`, selectedUid === task.uid && 'selected', collapsed && 'collapsed', matchTaskUids?.has(task.uid) && 'structure-filter-match', contextTaskUids?.has(task.uid) && 'structure-filter-context')}
            style={{ left: point.x - groupHalfWidth, top: point.y - 28 }}
            title={`${coordinationStatusLabels[coordinationStatus]} · ${task.name}`}
            data-testid={`network-summary-${task.uid}`}
          >
            <button type="button" className="network-group-chevron" onClick={() => onToggleSummary(task.uid)} disabled={!!contextTaskUids?.has(task.uid)} title={contextTaskUids?.has(task.uid) ? 'Sammelvorgang bleibt geöffnet, damit gefilterte Vorgänge sichtbar sind' : undefined} aria-expanded={!collapsed} aria-label={`${collapsed ? 'Untervorgänge einblenden' : 'Untervorgänge ausblenden'}: ${task.name}`} data-testid={`button-toggle-summary-${task.uid}`}>{collapsed ? <ChevronRight size={14}/> : <ChevronDown size={14}/>}</button>
            <PlanExportCheckbox
              state={exportCheckboxStates.get(task.uid) ?? { checked: false, indeterminate: false }}
              className="network-export-checkbox"
              onChange={() => onToggleExportTask(task.uid)}
              label={`${checkboxPurpose}: Sammelvorgang ${task.name}`}
              title="Sammelvorgang auswählen; zugeordnet werden nur Vorgänge ohne Untervorgänge"
              testId={`checkbox-export-network-${task.uid}`}
            />
            <button type="button" className="network-group-copy" onClick={() => { onSelect(task.uid); onEditTask(task); }} aria-label={`${task.name}: bearbeiten`} data-testid={`network-task-${task.uid}`}><strong>{task.name}</strong><small>{range.descendantCount} Untervorgänge · {fmtShort(task.startDate)} – {fmtShort(task.finishDate)}</small></button>
            <b className="network-group-percent">{task.percentComplete}%</b>
            <i className="network-group-progress"><em style={{ width: `${task.percentComplete}%` }}/></i>
          </div>;
        }
        const coordinationStatus = getTaskCoordinationStatus(task, contractors);
        const coordinationLabel = coordinationStatusLabels[coordinationStatus];
        return <div key={task.uid} className="network-node-container" style={{ left: point.x - taskHalfWidth - 20, top: point.y - 29 }}>
          <PlanExportCheckbox
            state={exportCheckboxStates.get(task.uid) ?? { checked: false, indeterminate: false }}
            className="network-leaf-export-checkbox"
            onChange={() => onToggleExportTask(task.uid)}
            label={`${checkboxPurpose}: ${task.outlineNumber || task.id} ${task.name}`}
            title={checkboxPurpose}
            testId={`checkbox-export-network-${task.uid}`}
          />
          <button onClick={() => { onSelect(task.uid); onEditTask(task); }} className={cls('network-node', `status-${coordinationStatus}`, task.isSummary && 'network-summary-leaf', task.refinement ? 'network-imported-refinement' : false, selectedUid === task.uid && 'selected', task.isMilestone && 'network-milestone', matchTaskUids?.has(task.uid) && 'structure-filter-match', contextTaskUids?.has(task.uid) && 'structure-filter-context')} style={{ left: 20, top: 0 }} aria-label={`${task.outlineNumber || task.id} ${task.name}: ${coordinationLabel}; ${task.refinement ? 'importierte Details anzeigen' : 'bearbeiten'}`} title={coordinationLabel} data-coordination-status={coordinationStatus} data-testid={`network-task-${task.uid}`}><span>{task.isMilestone ? <FlagIcon size={12}/> : <b>{task.outlineNumber || task.id}</b>}<small>{task.percentComplete}%</small></span><strong>{task.name}</strong>{task.refinement && <small className="network-imported-badge"><LockKeyhole size={9}/> Importiert · gesperrt</small>}<i><em style={{ width: `${task.percentComplete}%` }}/></i></button>
        </div>;
      })}
      {!tasks.length && <div className="plan-empty">Noch keine Vorgänge vorhanden.</div>}
    </div></div>
  </>;
}

function ImportPanel({ projectId, scheduleRevision, open, onOpenChange }: {
  projectId: string;
  scheduleRevision: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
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
  const confirmImport = () => importMutation.mutate({ projectId, data: { ...input, expectedRevision: scheduleRevision } }, { onSuccess: () => { qc.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) }); qc.invalidateQueries({ queryKey: getListProjectsQueryKey() }); qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }); setPreview(null); setFileName(''); setXmlContent(''); }, onError: error => setLocalError(isScheduleConflict(error) ? 'Eine andere Person hat den Plan inzwischen geändert. Laden Sie den aktuellen Plan neu und prüfen Sie den Import erneut.' : 'Der Import konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.') });
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="import-dialog-content" data-testid="dialog-msproject-import">
      <DialogHeader className="import-dialog-header">
        <div className="eyebrow">ZEITPLAN IMPORTIEREN</div>
        <DialogTitle>MS Project XML</DialogTitle>
        <DialogDescription>Importieren Sie einen aktuellen Ablaufplan. Der vorhandene Plan wird erst nach Prüfung und Ihrer Bestätigung ersetzt.</DialogDescription>
      </DialogHeader>
      <section className="import-panel">
    <input ref={inputRef} type="file" accept=".xml,application/xml,text/xml" className="hidden" onChange={e => onFile(e.currentTarget.files?.[0])} data-testid="input-xml-file"/>
    <div className="upload-row"><button className={cls('upload-drop', fileName && 'has-file')} onClick={() => inputRef.current?.click()} data-testid="button-select-xml"><span className="upload-icon">{fileName ? <Check size={19}/> : <CloudUpload size={20}/>}</span><span><b>{fileName || 'XML-Datei auswählen'}</b><small>{fileName ? 'Datei ausgewählt · zum Ändern erneut klicken' : 'MS Project XML · maximal 15 MB'}</small></span><span className="browse-file">{fileName ? 'Ändern' : 'Durchsuchen'} <ArrowRight size={14}/></span></button><Button onClick={runPreview} disabled={!fileName || previewMutation.isPending} data-testid="button-preview-import">{previewMutation.isPending ? 'Wird geprüft …' : 'Datei prüfen'} <ArrowRight size={15}/></Button></div>
     {localError && <div className="inline-error" role="alert"><CircleAlert size={16}/><span>{localError}</span>{isScheduleConflict(importMutation.error) && <Button variant="outline" size="sm" onClick={reloadSchedule}>Plan neu laden</Button>}</div>}
    {preview && <div className="preview-box" data-testid="import-preview"><div className="preview-title"><div><span className="eyebrow">IMPORT-VORSCHAU</span><h3>{preview.projectName || fileName}</h3><small>{preview.sourceFileName}</small></div><div className="preview-valid"><Check size={15}/> Prüfung abgeschlossen</div></div><div className="preview-stats"><div><small>Vorgänge</small><b>{preview.taskCount}</b></div><div><small>Beginn</small><b>{fmtDate(preview.startDate)}</b></div><div><small>Abschluss</small><b>{fmtDate(preview.finishDate)}</b></div><div><small>Meilensteine</small><b>{preview.tasks.filter(t => t.isMilestone).length}</b></div></div>
      {preview.issues.length > 0 && <div className="issue-list">{preview.issues.map((issue, i) => <div key={`${issue.code}-${i}`} className={issue.severity === 'error' ? 'issue-error' : 'issue-warning'}><CircleAlert size={15}/><span><b>{issue.severity === 'error' ? 'Fehler' : 'Hinweis'}</b>{issue.message}</span></div>)}</div>}
      <div className="preview-sample"><b>Vorgänge in der Vorschau</b><div>{preview.tasks.slice(0, 5).map(t => <span key={t.uid}><i>{t.outlineNumber || t.id}</i>{t.name}</span>)}{preview.tasks.length > 5 && <small>und {preview.tasks.length - 5} weitere Vorgänge</small>}</div></div>
      <div className="preview-actions"><span><ShieldCheck size={15}/> Erst nach Ihrer Bestätigung werden Daten gespeichert.</span><Button variant="outline" onClick={() => setPreview(null)} data-testid="button-cancel-import">Vorschau schließen</Button><Button onClick={confirmImport} disabled={importMutation.isPending || preview.issues.some(issue => issue.severity === 'error')} data-testid="button-confirm-import">{importMutation.isPending ? 'Import läuft …' : 'Plan übernehmen'} <Check size={15}/></Button></div></div>}
    {importMutation.isSuccess && !preview && <div className="import-success" role="status"><Check size={16}/> Plan erfolgreich importiert. Der gespeicherte Zeitplan wurde aktualisiert.</div>}
      </section>
    </DialogContent>
  </Dialog>;
}

function collapsedTopLevelNodes(nodes: BreakdownNode[]): Set<string> {
  const parentsWithChildren = new Set<string>();
  for (const node of nodes) {
    if (node.parentId) parentsWithChildren.add(node.parentId);
  }
  return new Set(nodes
    .filter(node => node.parentId === null && parentsWithChildren.has(node.id))
    .map(node => node.id));
}

function BreakdownEditor({ projectId, projectName, scheduleRevision, tasks, wbsNodes, lbsNodes, gaebDocument, gaebSourceFileName, gaebImportedAt, editingTask, onEditTask, structureSelection, taskFilterUids, onSelectStructure, onSelectGaebEntry }: {
  projectId: string;
  projectName: string;
  scheduleRevision: string;
  tasks: ScheduleTask[];
  wbsNodes: BreakdownNode[];
  lbsNodes: BreakdownNode[];
  gaebDocument: GaebDocument | null;
  gaebSourceFileName: string | null;
  gaebImportedAt: string | null;
  editingTask: ScheduleTask | null;
  onEditTask: (task: ScheduleTask | null) => void;
  structureSelection: { kind: StructureSelectionKind; nodeId: string } | null;
  taskFilterUids: Set<string> | null;
  onSelectStructure: (kind: StructureSelectionKind, nodeId: string) => void;
  onSelectGaebEntry: (entryId: string) => void;
}) {
  const [wbs, setWbs] = useState<BreakdownNode[]>(wbsNodes);
  const [lbs, setLbs] = useState<BreakdownNode[]>(lbsNodes);
  const [wbsAssignments, setWbsAssignments] = useState<Record<string, string>>({});
  const [lbsAssignments, setLbsAssignments] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Record<StructureKind, boolean>>({ wbs: false, lbs: false });
  const [structureEditMode, setStructureEditMode] = useState<Record<StructureKind, boolean>>({ wbs: false, lbs: false });
  const [collapsedStructureNodes, setCollapsedStructureNodes] = useState<Record<StructureKind, Set<string>>>(() => ({
    wbs: collapsedTopLevelNodes(wbsNodes),
    lbs: collapsedTopLevelNodes(lbsNodes),
  }));
  const collapsedNodesBeforeTaskFilter = useRef<Record<StructureKind, Set<string>> | null>(null);
  const [adding, setAdding] = useState<{ kind: StructureKind; parentId: string | null } | null>(null);
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ kind: StructureKind; id: string } | null>(null);
  const [editName, setEditName] = useState('');
  const [editWbsAssignment, setEditWbsAssignment] = useState('');
  const [editLbsAssignment, setEditLbsAssignment] = useState('');
  const [editTaskName, setEditTaskName] = useState('');
  const [editTaskDescription, setEditTaskDescription] = useState('');
  const [editActivityStatus, setEditActivityStatus] = useState<ScheduleTask['activityStatus']>('Planned');
  const [editStartDate, setEditStartDate] = useState('');
  const [editFinishDate, setEditFinishDate] = useState('');
  const [editEarliestStart, setEditEarliestStart] = useState('');
  const [editEarliestFinish, setEditEarliestFinish] = useState('');
  const [editLatestStart, setEditLatestStart] = useState('');
  const [editLatestFinish, setEditLatestFinish] = useState('');
  const [editDurationDays, setEditDurationDays] = useState('');
  const [editPercentComplete, setEditPercentComplete] = useState('0');
  const [editIsMilestone, setEditIsMilestone] = useState(false);
  const [editGaebAllocations, setEditGaebAllocations] = useState<Array<{ splitId: string; quantity: string }>>([]);
  const [editPredecessors, setEditPredecessors] = useState<string[]>([]);
  const [editPredecessorDetails, setEditPredecessorDetails] = useState<Record<string, PredecessorRelationEdit>>({});
  const [activeTaskTab, setActiveTaskTab] = useState('general');
  const [editTaskError, setEditTaskError] = useState('');
  const [editTaskConflict, setEditTaskConflict] = useState(false);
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
    setActiveTaskTab('general');
    setEditTaskName(editingTask.name);
    setEditTaskDescription(editingTask.description ?? '');
    setEditActivityStatus(editingTask.activityStatus ?? (
      editingTask.percentComplete >= 100
        ? 'Completed'
        : editingTask.percentComplete > 0
          ? 'InProgress'
          : 'Planned'
    ));
    setEditStartDate(editingTask.startDate ?? '');
    setEditFinishDate(editingTask.finishDate ?? '');
    setEditEarliestStart(toDateTimeLocal(editingTask.earliestStart));
    setEditEarliestFinish(toDateTimeLocal(editingTask.earliestFinish));
    setEditLatestStart(toDateTimeLocal(editingTask.latestStart));
    setEditLatestFinish(toDateTimeLocal(editingTask.latestFinish));
    setEditDurationDays(editingTask.durationDays == null ? '' : String(editingTask.durationDays));
    setEditPercentComplete(String(editingTask.percentComplete));
    setEditIsMilestone(editingTask.isMilestone);
    setEditPredecessors(editingTask.predecessorUids);
    const predecessorDetails = new Map(
      (editingTask.predecessorRelationships ?? []).map((relationship) => [
        relationship.predecessorUid,
        relationship,
      ]),
    );
    setEditPredecessorDetails(Object.fromEntries(editingTask.predecessorUids.map((uid) => {
      const relationship = predecessorDetails.get(uid);
      return [uid, {
        relationshipType: relationship?.relationshipType ?? null,
        lag: relationship?.lag ?? '',
      }];
    })));
    setEditGaebAllocations((editingTask.gaebAllocations ?? []).map(allocation => ({
      splitId: allocation.splitId,
      quantity: String(allocation.quantity),
    })));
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
  const toggleAllStructureNodes = (kind: StructureKind, nodeIds: string[], allExpanded: boolean) =>
    setCollapsedStructureNodes(current => ({
      ...current,
      [kind]: allExpanded ? new Set(nodeIds) : new Set<string>(),
    }));
  const expandStructureNode = (kind: StructureKind, nodeId: string) => setCollapsedStructureNodes(current => {
    if (!current[kind].has(nodeId)) return current;
    const next = new Set(current[kind]);
    next.delete(nodeId);
    return { ...current, [kind]: next };
  });
  useEffect(() => {
    if (!taskFilterUids?.size) {
      if (collapsedNodesBeforeTaskFilter.current) {
        setCollapsedStructureNodes({
          wbs: new Set(collapsedNodesBeforeTaskFilter.current.wbs),
          lbs: new Set(collapsedNodesBeforeTaskFilter.current.lbs),
        });
        collapsedNodesBeforeTaskFilter.current = null;
      }
      return;
    }
    setCollapsedStructureNodes(current => {
      if (!collapsedNodesBeforeTaskFilter.current) {
        collapsedNodesBeforeTaskFilter.current = {
          wbs: new Set(current.wbs),
          lbs: new Set(current.lbs),
        };
      }
      const next = { ...current, wbs: new Set(current.wbs), lbs: new Set(current.lbs) };
      for (const kind of ['wbs', 'lbs'] as const) {
        const nodes = nodesFor(kind);
        const visibleIds = getAssignedNodeIds(nodes, assignmentMap(kind), taskFilterUids);
        for (const id of visibleIds) {
          if (nodes.some(node => node.parentId === id)) next[kind].delete(id);
        }
      }
      return next;
    });
  }, [taskFilterUids, wbs, lbs, wbsAssignments, lbsAssignments]);
  const getLabel = (kind: StructureKind, nodeId: string, seen = new Set<string>()): string => {
    const node = nodesFor(kind).find(item => item.id === nodeId);
    if (!node || seen.has(node.id)) return node?.name || '';
    return node.parentId ? `${getLabel(kind, node.parentId, new Set([...seen, node.id]))} / ${node.name}` : node.name;
  };
  const wbsChoices = wbs.map(node => ({ id: node.id, label: node.name, detail: getLabel('wbs', node.id) }));
  const lbsChoices = lbs.map(node => ({ id: node.id, label: node.name, detail: getLabel('lbs', node.id) }));
  const gaebSplits = (gaebDocument?.entries ?? [])
    .filter(entry => entry.kind === 'position')
    .flatMap(entry => (entry.quantitySplits ?? []).map(split => ({
      entry,
      split,
      choice: {
        id: split.id,
        label: split.label,
        detail: `${entry.ordinalNumber || 'LV'} · ${entry.label} · Splitmenge: ${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 }).format(split.quantity)} ${entry.unit || ''}${editGaebAllocations.some(allocation => allocation.splitId === split.id) ? ` · Zuordnung: ${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 }).format(Number(editGaebAllocations.find(allocation => allocation.splitId === split.id)?.quantity || 0))} ${entry.unit || ''}` : ''}`.trim(),
      },
    })));
  const predecessorChoices = tasks.filter(task => task.uid !== editingTask?.uid)
    .map(task => ({ id: task.uid, label: task.name, detail: task.outlineNumber || task.id }));
  const nested = (kind: StructureKind, parentId: string | null, depth = 0, visibleNodeIds?: Set<string>): ReactNode =>
    nodesFor(kind).filter(node => node.parentId === parentId && (!visibleNodeIds || visibleNodeIds.has(node.id))).map(node => <div className="structure-node-wrap" key={node.id}>
      {(() => {
        const hasChildren = nodesFor(kind).some(child => child.parentId === node.id);
        const collapsed = collapsedStructureNodes[kind].has(node.id);
        const displayName = displayBreakdownName(kind, node.name);
        return <>
      <div className={cls('structure-node', structureSelection?.kind === kind && structureSelection.nodeId === node.id && 'structure-node-active')} style={{ '--node-depth': depth } as CSSProperties}>
        {hasChildren
          ? <button type="button" className="structure-collapse-toggle" onClick={() => toggleStructureNode(kind, node.id)} aria-expanded={!collapsed} aria-label={`${collapsed ? 'Unterpunkte einblenden' : 'Unterpunkte ausblenden'}: ${displayName}`} title={collapsed ? 'Unterpunkte einblenden' : 'Unterpunkte ausblenden'} data-testid={`button-toggle-structure-${kind}-${node.id}`}>{collapsed ? <ChevronRight size={13}/> : <ChevronDown size={13}/>}</button>
          : <span className="structure-collapse-spacer" aria-hidden="true"/>}
        {structureEditMode[kind] && editing?.kind === kind && editing.id === node.id ? <form className="structure-rename" onSubmit={event => {
          event.preventDefault();
          const value = editName.trim();
          if (!value) return;
          setNodesFor(kind, nodesFor(kind).map(item => item.id === node.id ? { ...item, name: value.slice(0, 160) } : item));
          setEditing(null);
        }}><Input autoFocus value={editName} maxLength={160} aria-label="Bezeichnung bearbeiten" onChange={event => setEditName(event.target.value)}/><button aria-label="Änderung übernehmen" type="submit" className="icon-action"><Check size={15}/></button><button aria-label="Bearbeitung abbrechen" type="button" className="icon-action" onClick={() => setEditing(null)}><X size={15}/></button></form> : <button type="button" className="structure-node-select" onClick={() => onSelectStructure(kind, node.id)} aria-pressed={structureSelection?.kind === kind && structureSelection.nodeId === node.id} data-testid={`button-select-structure-${kind}-${node.id}`} title="Vorgänge im Bauablauf filtern">{displayName}</button>}
        {structureEditMode[kind] && <span className="structure-node-actions">
          <button className="icon-action" aria-label={`${node.name}: Unterpunkt hinzufügen`} title="Unterpunkt hinzufügen" onClick={() => { setEditing(null); expandStructureNode(kind, node.id); setAdding({ kind, parentId: node.id }); setNewName(''); }}><Plus size={14}/></button>
          <button className="icon-action" aria-label={`${displayName}: umbenennen`} title="Umbenennen" onClick={() => { setEditing({ kind, id: node.id }); setEditName(displayName); setAdding(null); }}><Pencil size={13}/></button>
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
        </span>}
      </div>
      {structureEditMode[kind] && adding?.kind === kind && adding.parentId === node.id && <form className="structure-add-child" style={{ '--node-depth': depth } as CSSProperties} onSubmit={event => {
        event.preventDefault(); const name = newName.trim(); if (!name) return;
        setNodesFor(kind, [...nodesFor(kind), { id: crypto.randomUUID(), name: name.slice(0, 160), parentId: node.id }]);
        setAdding(null); setNewName('');
      }}><Input autoFocus value={newName} maxLength={160} placeholder="Name des Unterpunkts" aria-label="Name des Unterpunkts" onChange={event => setNewName(event.target.value)}/><Button size="sm" type="submit" disabled={!newName.trim()}>Hinzufügen</Button><button type="button" className="icon-action" aria-label="Abbrechen" onClick={() => setAdding(null)}><X size={14}/></button></form>}
       {!collapsed && nested(kind, node.id, depth + 1, visibleNodeIds)}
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
    data: { expectedRevision: scheduleRevision, nodes: nodesFor(kind), assignments: Object.fromEntries(Object.entries(assignmentMap(kind)).filter(([, id]) => !!id)) },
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
          ? { ...current, project: { ...current.project, scheduleRevision: saved.scheduleRevision }, wbsNodes: saved.nodes, tasks }
          : { ...current, project: { ...current.project, scheduleRevision: saved.scheduleRevision }, lbsNodes: saved.nodes, tasks };
      });
      qc.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
  };

  const saveTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingTask) return;
    if (!editTaskName.trim()) {
      setEditTaskError('Bitte geben Sie eine Bezeichnung für den Vorgang ein.');
      setActiveTaskTab('general');
      return;
    }
    const taskPayload = buildTaskEditorPayload({
      name: editTaskName,
      description: editTaskDescription,
      activityStatus: editActivityStatus,
      startDate: editStartDate,
      finishDate: editFinishDate,
      earliestStart: editEarliestStart,
      earliestFinish: editEarliestFinish,
      latestStart: editLatestStart,
      latestFinish: editLatestFinish,
      durationDays: editDurationDays,
      percentComplete: editPercentComplete,
      isMilestone: editIsMilestone,
      isSummary: editingTask.isSummary,
      predecessorUids: editPredecessors,
      predecessorRelationships: editPredecessors.map(uid => ({
        predecessorUid: uid,
        relationshipType: editPredecessorDetails[uid]?.relationshipType ?? null,
        lag: editPredecessorDetails[uid]?.lag.trim() || null,
      })),
      wbsNodeId: editWbsAssignment,
      lbsNodeId: editLbsAssignment,
    });
    if (!taskPayload.ok) {
      setEditTaskError(taskPayload.error);
      return;
    }
    const gaebAllocations = editGaebAllocations.map(allocation => ({
      splitId: allocation.splitId,
      quantity: Number(allocation.quantity),
    }));
    if (gaebAllocations.some(allocation => !Number.isFinite(allocation.quantity) || allocation.quantity <= 0)) {
      setEditTaskError('Bitte geben Sie für jeden zugeordneten Mengensplit eine Menge größer als 0 ein.');
      return;
    }

    const nextWbs = { ...wbsAssignments };
    const nextLbs = { ...lbsAssignments };
    if (editWbsAssignment) nextWbs[editingTask.uid] = editWbsAssignment;
    else delete nextWbs[editingTask.uid];
    if (editLbsAssignment) nextLbs[editingTask.uid] = editLbsAssignment;
    else delete nextLbs[editingTask.uid];
    setEditTaskError('');
    setEditTaskConflict(false);
    try {
      const updatedPlan = await updateTaskMutation.mutateAsync({
        projectId,
        taskUid: editingTask.uid,
        data: {
          ...taskPayload.data,
          gaebAllocations,
          expectedRevision: scheduleRevision,
          ...(dirty.wbs
             ? { wbsStructure: { expectedRevision: scheduleRevision, nodes: wbs, assignments: nextWbs } }
            : {}),
          ...(dirty.lbs
             ? { lbsStructure: { expectedRevision: scheduleRevision, nodes: lbs, assignments: nextLbs } }
            : {}),
        },
      });
      qc.setQueryData(getGetProjectPlanQueryKey(projectId), updatedPlan);
      setWbs(updatedPlan.wbsNodes);
      setLbs(updatedPlan.lbsNodes);
      setWbsAssignments(Object.fromEntries(updatedPlan.tasks.flatMap(task => task.wbsNodeId ? [[task.uid, task.wbsNodeId]] : [])));
      setLbsAssignments(Object.fromEntries(updatedPlan.tasks.flatMap(task => task.lbsNodeId ? [[task.uid, task.lbsNodeId]] : [])));
      setDirty({ wbs: false, lbs: false });
      void qc.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
      void qc.invalidateQueries({ queryKey: getListProjectsQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
      onEditTask(null);
    } catch (error) {
      const conflict = isScheduleConflict(error);
      setEditTaskConflict(conflict);
      setEditTaskError(conflict
        ? 'Eine andere Person hat den Plan inzwischen geändert. Laden Sie den aktuellen Plan neu, bevor Sie Ihre Änderung erneut speichern.'
        : 'Speichern fehlgeschlagen. Bitte aktualisieren Sie den Plan und prüfen Sie den gespeicherten Stand, bevor Sie es erneut versuchen.');
    }
  };

  const structureColumn = (kind: StructureKind, title: string, icon: ReactNode) => {
    const nodes = nodesFor(kind);
    const assignments = assignmentMap(kind);
    const visibleNodeIds = taskFilterUids
      ? getAssignedNodeIds(nodes, assignments, taskFilterUids)
      : null;
    const visibleNodes = visibleNodeIds ? nodes.filter(node => visibleNodeIds.has(node.id)) : nodes;
    const editingEnabled = structureEditMode[kind];
    const activeForm = editing?.kind === kind || adding?.kind === kind;
    const expandableNodeIds = nodes
      .filter(node => nodes.some(child => child.parentId === node.id))
      .map(node => node.id);
    const allExpanded = expandableNodeIds.length > 0
      && expandableNodeIds.every(nodeId => !collapsedStructureNodes[kind].has(nodeId));
    return <section className={`structure-card structure-${kind}`} aria-label={title}>
      <div className="structure-card-head">
        <div className="structure-icon">{icon}</div>
        <div className="structure-card-head-copy"><h3>{title}</h3></div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cls('structure-edit-toggle', editingEnabled && 'is-active')}
          aria-pressed={editingEnabled}
          disabled={editingEnabled && activeForm}
          title={activeForm ? 'Schließen oder übernehmen Sie zuerst die offene Eingabe.' : editingEnabled ? 'Bearbeitung beenden' : 'Bearbeitung aktivieren'}
          onClick={() => setStructureEditMode(current => ({ ...current, [kind]: !current[kind] }))}
          data-testid={`button-toggle-edit-${kind}`}
        >
          <Pencil size={13}/>{editingEnabled ? 'Bearbeitung beenden' : 'Bearbeiten'}
        </Button>
      </div>
      {editingEnabled && <div className="structure-toolbar"><Button variant="outline" size="sm" onClick={() => { setEditing(null); setAdding({ kind, parentId: null }); setNewName(''); }} data-testid={`button-add-${kind}-root`}><Plus size={14}/> Oberpunkt</Button></div>}
      {editingEnabled && adding?.kind === kind && adding.parentId === null && <form className="structure-add-root" onSubmit={submitNewNode(kind, null)}><Input autoFocus value={newName} maxLength={160} placeholder="Name des Oberpunkts" aria-label={`Name des ${title}-Oberpunkts`} onChange={event => setNewName(event.target.value)}/><Button size="sm" type="submit" disabled={!newName.trim()}>Hinzufügen</Button><button type="button" className="icon-action" aria-label="Abbrechen" onClick={() => setAdding(null)}><X size={14}/></button></form>}
      <div className="gaeb-tree-toolbar structure-tree-toolbar" data-testid={`structure-${kind}-list-toolbar`}>
         <b>{kind === 'wbs' ? 'Hauptaufgaben' : 'Orte'} ({visibleNodeIds ? `${visibleNodes.length} von ${nodes.length}` : nodes.length} {nodes.length === 1 ? 'Eintrag' : 'Einträge'})</b>
        <button type="button" disabled={expandableNodeIds.length === 0} onClick={() => toggleAllStructureNodes(kind, expandableNodeIds, allExpanded)} data-testid={`button-toggle-all-structure-${kind}`}>
          {allExpanded ? 'Alle zuklappen' : 'Alle aufklappen'}
        </button>
      </div>
       <div className="structure-tree">{visibleNodeIds && visibleNodes.length === 0
         ? <div className="structure-empty" data-testid={`structure-${kind}-filter-empty`}><Layers3 size={17}/><span>Keine {kind === 'wbs' ? 'PSP-Einträge' : 'Orte'} den ausgewählten Vorgängen zugeordnet.</span></div>
         : nodes.length ? nested(kind, null, 0, visibleNodeIds ?? undefined) : <div className="structure-empty"><Layers3 size={17}/><span>{kind === 'wbs' ? 'Noch keine Hauptaufgaben angelegt.' : 'Noch keine Orte angelegt.'}</span></div>}</div>
      {(editingEnabled || dirty[kind]) && <>
        {dirty[kind] && <p className="structure-unsaved-note" role="status">Ungespeicherte Änderungen</p>}
        <Button className="structure-save" onClick={() => save(kind)} disabled={!dirty[kind] || saveMutation.isPending} data-testid={`button-save-${kind}`}><Save size={15}/>{saveMutation.isPending ? 'Wird gespeichert …' : `${title} speichern`}</Button>
      </>}
      {saveMutation.isError && <div className="structure-error" role="alert">{isScheduleConflict(saveMutation.error) ? <><span>Eine andere Person hat den Plan inzwischen geändert. Laden Sie den aktuellen Plan neu, bevor Sie erneut speichern.</span><Button variant="outline" size="sm" onClick={reloadSchedule}>Plan neu laden</Button></> : <span>{title} konnte nicht gespeichert werden. Bitte erneut versuchen.</span>}</div>}
    </section>;
  };

  return <section className="breakdown-section">
    <div className="schedule-title breakdown-title"><div><h2>Projekt- und Leistungsstruktur</h2></div></div>
    <div className="structure-columns">
      {structureColumn('wbs', 'Projektstrukturplan (PSP)', <Layers3 size={18}/>)}
      {structureColumn('lbs', 'Ortsstrukturplan (LBS)', <MapPin size={18}/>)}
      <GaebStructureCard
        projectId={projectId}
        scheduleRevision={scheduleRevision}
        document={gaebDocument}
        tasks={tasks}
        taskFilterUids={taskFilterUids}
        selectedEntryId={structureSelection?.kind === 'gaeb' ? structureSelection.nodeId : null}
        onSelectEntry={onSelectGaebEntry}
      />
    </div>
    <Dialog open={!!editingTask} onOpenChange={open => { if (!open && !saveMutation.isPending && !updateTaskMutation.isPending) onEditTask(null); }}>
      <DialogContent className="dialog-card task-editor-dialog" data-testid="dialog-task-editor">
        <DialogHeader>
          <div className="dialog-kicker">{editingTask?.refinement ? "IMPORTIERTE FEINTERMINIERUNG" : "VORGANG BEARBEITEN"}</div>
          <DialogTitle>{editTaskName || 'Vorgang bearbeiten'}</DialogTitle>
          <DialogDescription>{editingTask?.refinement ? `Vorgang ${editingTask.outlineNumber || editingTask.id} · schreibgeschützt` : editingTask ? `Vorgang ${editingTask.outlineNumber || editingTask.id} · UID ${editingTask.uid}${editingTask.isSummary ? ' · Sammelvorgang' : ''}` : 'Bearbeiten Sie Termine, Fortschritt, Abhängigkeiten und Zuordnungen.'}</DialogDescription>
        </DialogHeader>
        {editingTask?.refinement ? <div className="refinement-readonly" data-testid="task-refinement-readonly">
          <div className="refinement-readonly-banner"><LockKeyhole size={15}/><span>Dieser Untervorgang wurde aus einer Construct-X-Feinterminierung importiert und kann hier nicht bearbeitet werden.</span></div>
          <dl>
            <div><dt>Übergeordneter Vorgang</dt><dd>{tasks.find(task => task.uid === editingTask.refinement?.parentUid)?.name || editingTask.refinement.parentUid}</dd></div>
            <div><dt>Quelle</dt><dd>{editingTask.refinement.sourceFileName}</dd></div>
            <div><dt>Construct-X-ID</dt><dd>{editingTask.refinement.sourceActivityIri}</dd></div>
            <div><dt>Zeitraum</dt><dd>{fmtDate(editingTask.startDate)} – {fmtDate(editingTask.finishDate)}</dd></div>
            {editingTask.description && <div><dt>Beschreibung</dt><dd>{editingTask.description}</dd></div>}
            {editingTask.predecessorUids.length > 0 && <div><dt>Vorgänger</dt><dd>{editingTask.predecessorUids.map(uid => tasks.find(task => task.uid === uid)?.name || uid).join(", ")}</dd></div>}
          </dl>
          <DialogFooter><Button type="button" onClick={() => onEditTask(null)} data-testid="button-close-imported-refinement">Schließen</Button></DialogFooter>
        </div> : <form className="task-editor-form" onSubmit={saveTask}>
          <Tabs value={activeTaskTab} onValueChange={setActiveTaskTab} className="task-editor-tabs">
            <TabsList className="task-editor-tab-list" aria-label="Bereiche des Vorgangs">
              <TabsTrigger type="button" value="general" data-testid="tab-task-general">Allgemein</TabsTrigger>
              <TabsTrigger type="button" value="schedule-details" data-testid="tab-task-schedule-details">Termine</TabsTrigger>
              <TabsTrigger type="button" value="psp" data-testid="tab-task-psp">PSP</TabsTrigger>
              <TabsTrigger type="button" value="lbs" data-testid="tab-task-lbs">LBS</TabsTrigger>
              <TabsTrigger type="button" value="gaeb" data-testid="tab-task-gaeb">LV & Mengensplits{editGaebAllocations.length > 0 && <span className="task-tab-count">{editGaebAllocations.length}</span>}</TabsTrigger>
              <TabsTrigger type="button" value="predecessors" data-testid="tab-task-predecessors">Vorgänger{editPredecessors.length > 0 && <span className="task-tab-count">{editPredecessors.length}</span>}</TabsTrigger>
            </TabsList>
            <TabsContent value="general" className="task-editor-tab-content">
              <div className="task-editor-fields">
                <label className="task-editor-field task-editor-wide"><span>Bezeichnung</span><Input value={editTaskName} onChange={event => setEditTaskName(event.target.value)} maxLength={160} required data-testid="input-task-name"/></label>
                <label className="task-editor-field"><span>Beginn</span><Input type="date" value={editStartDate} onChange={event => { setEditStartDate(event.target.value); if (editIsMilestone) setEditFinishDate(event.target.value); }} data-testid="input-task-start-date"/></label>
                <label className="task-editor-field"><span>Ende</span><Input type="date" value={editFinishDate} onChange={event => setEditFinishDate(event.target.value)} data-testid="input-task-finish-date"/></label>
                <label className="task-editor-field"><span>Dauer (Tage)</span><Input type="number" min={0} step="any" value={editDurationDays} onChange={event => setEditDurationDays(event.target.value)} placeholder="Nicht angegeben" data-testid="input-task-duration"/></label>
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
              </div>
            </TabsContent>
            <TabsContent value="schedule-details" className="task-editor-tab-content">
              <div className="task-editor-assignment-heading">
                <b>Weitere Eigenschaften des Vorgangs</b>
                <p>Kurzbeschreibung, Ausführungsstand und berechnete früheste/späteste Termine nach Construct‑X.</p>
              </div>
              <div className="task-editor-fields">
                <label className="task-editor-field task-editor-wide">
                  <span>Kurzbeschreibung</span>
                  <textarea
                    value={editTaskDescription}
                    onChange={event => setEditTaskDescription(event.target.value)}
                    maxLength={2000}
                    rows={3}
                    data-testid="textarea-task-description"
                  />
                </label>
                <label className="task-editor-field">
                  <span>Ausführungsstand</span>
                  <select
                    value={editActivityStatus}
                    onChange={event => setEditActivityStatus(event.target.value as ScheduleTask['activityStatus'])}
                    data-testid="select-task-status"
                  >
                    <option value="Planned">Geplant</option>
                    <option value="InProgress">Angefangen</option>
                    <option value="Completed">Beendet</option>
                    <option value="Cancelled">Abgebrochen</option>
                  </select>
                </label>
                <label className="task-editor-field">
                  <span>Fortschritt (%)</span>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={editPercentComplete}
                    onChange={event => setEditPercentComplete(event.target.value)}
                    required
                    data-testid="input-task-progress"
                  />
                </label>
                <label className="task-editor-field">
                  <span>Frühester Beginn (FAT)</span>
                  <Input type="datetime-local" value={editEarliestStart} onChange={event => setEditEarliestStart(event.target.value)} data-testid="input-task-earliest-start"/>
                </label>
                <label className="task-editor-field">
                  <span>Frühestes Ende (FET)</span>
                  <Input type="datetime-local" value={editEarliestFinish} onChange={event => setEditEarliestFinish(event.target.value)} data-testid="input-task-earliest-finish"/>
                </label>
                <label className="task-editor-field">
                  <span>Spätester Beginn (SAT)</span>
                  <Input type="datetime-local" value={editLatestStart} onChange={event => setEditLatestStart(event.target.value)} data-testid="input-task-latest-start"/>
                </label>
                <label className="task-editor-field">
                  <span>Spätestes Ende (SET)</span>
                  <Input type="datetime-local" value={editLatestFinish} onChange={event => setEditLatestFinish(event.target.value)} data-testid="input-task-latest-finish"/>
                </label>
              </div>
            </TabsContent>
            <TabsContent value="psp" className="task-editor-tab-content">
              <div className="task-editor-assignment-heading"><b>Projektstrukturplan (PSP)</b><p>Finden Sie den passenden PSP-Eintrag über die Suche. Die vollständige Hierarchie steht unter dem Namen.</p></div>
              <SearchablePicker label="PSP-Eintrag" items={wbsChoices} selectedIds={editWbsAssignment ? [editWbsAssignment] : []} onToggle={id => setEditWbsAssignment(current => current === id ? '' : id)} placeholder="PSP-Eintrag suchen …" emptyMessage="Im PSP sind noch keine Einträge vorhanden." testId="psp"/>
            </TabsContent>
            <TabsContent value="lbs" className="task-editor-tab-content">
              <div className="task-editor-assignment-heading"><b>Ortsstrukturplan (LBS)</b><p>Finden Sie den passenden Ort über die Suche. Die vollständige Hierarchie steht unter dem Namen.</p></div>
              <SearchablePicker label="LBS-Eintrag" items={lbsChoices} selectedIds={editLbsAssignment ? [editLbsAssignment] : []} onToggle={id => setEditLbsAssignment(current => current === id ? '' : id)} placeholder="Ort oder Gebäudebereich suchen …" emptyMessage="Im LBS sind noch keine Einträge vorhanden." testId="lbs"/>
            </TabsContent>
            <TabsContent value="gaeb" className="task-editor-tab-content">
              <div className="task-editor-assignment-heading"><b>Leistungsverzeichnis · Mengensplits</b><p>Ordnen Sie die im LV definierten Mengensplits zu. Der verfügbare Anteil wird automatisch übernommen; die Menge ist hier nicht editierbar.</p></div>
              {editingTask?.isSummary || editingTask?.isMilestone
                ? <div className="task-editor-static">Mengensplits sind nur normalen Vorgängen zuordenbar.</div>
                : <>
                  <SearchablePicker
                    label="LV-Mengensplit"
                    items={gaebSplits.map(item => item.choice)}
                    selectedIds={editGaebAllocations.map(allocation => allocation.splitId)}
                    onToggle={id => setEditGaebAllocations(current => {
                      if (current.some(allocation => allocation.splitId === id)) return current.filter(allocation => allocation.splitId !== id);
                      const availableSplit = gaebSplits.find(item => item.split.id === id);
                      if (!availableSplit) return current;
                      const usedElsewhere = tasks.filter(task => task.uid !== editingTask?.uid).flatMap(task => task.gaebAllocations ?? []).filter(allocation => allocation.splitId === id).reduce((sum, allocation) => sum + allocation.quantity, 0);
                      const remaining = Math.max(0, availableSplit.split.quantity - usedElsewhere);
                      if (remaining <= 0) return current;
                      return [...current, { splitId: id, quantity: String(remaining) }];
                    })}
                    placeholder="Mengensplit, Positionsnummer oder Leistung suchen …"
                    emptyMessage="Im Leistungsverzeichnis sind noch keine Mengensplits angelegt."
                    testId="gaeb"
                  />
                </>}
            </TabsContent>
            <TabsContent value="predecessors" className="task-editor-tab-content">
              <div className="task-editor-assignment-heading"><b>Vorgänger und Anordnungsbeziehungen</b><p>Für jeden Vorgänger können Beziehungstyp und Zeitabstand festgelegt werden.</p></div>
              <SearchablePicker
                label="Vorgänger"
                items={predecessorChoices}
                selectedIds={editPredecessors}
                onToggle={id => {
                  const removing = editPredecessors.includes(id);
                  setEditPredecessors(current => removing ? current.filter(uid => uid !== id) : [...current, id]);
                  setEditPredecessorDetails(current => {
                    const next = { ...current };
                    if (removing) delete next[id];
                    else next[id] = { relationshipType: null, lag: '' };
                    return next;
                  });
                }}
                placeholder="Vorgang, Name oder Nummer suchen …"
                emptyMessage="Weitere Vorgänge sind erforderlich, um Vorgänger festzulegen."
                testId="predecessor"
              />
              {editPredecessors.length > 0 && (
                <div className="task-precedence-details" data-testid="predecessor-details-list">
                  {editPredecessors.map(uid => {
                    const predecessor = tasks.find(task => task.uid === uid);
                    const details = editPredecessorDetails[uid] ?? { relationshipType: null, lag: '' };
                    return <fieldset className="task-precedence-card" key={uid} data-testid={`predecessor-details-${uid}`}>
                      <legend>{predecessor ? `${predecessor.outlineNumber || predecessor.id} · ${predecessor.name}` : uid}</legend>
                      <label className="task-editor-field">
                        <span>Typ der Anordnungsbeziehung</span>
                        <select
                          value={details.relationshipType ?? ''}
                          onChange={event => setEditPredecessorDetails(current => ({
                            ...current,
                            [uid]: {
                              ...details,
                              relationshipType: event.target.value
                                ? event.target.value as ScheduleTask['predecessorRelationships'][number]['relationshipType']
                                : null,
                            },
                          }))}
                          data-testid={`select-predecessor-type-${uid}`}
                        >
                          <option value="">Nicht festgelegt</option>
                          <option value="FinishToStart">Ende-Anfang (EA)</option>
                          <option value="StartToStart">Anfangsfolge (AA)</option>
                          <option value="FinishToFinish">Endfolge (EE)</option>
                          <option value="StartToFinish">Sprungfolge (AE)</option>
                        </select>
                      </label>
                      <label className="task-editor-field">
                        <span>Zeitabstand</span>
                        <Input
                          value={details.lag}
                          onChange={event => setEditPredecessorDetails(current => ({
                            ...current,
                            [uid]: { ...details, lag: event.target.value },
                          }))}
                          maxLength={64}
                          placeholder="z. B. P2D oder PT8H"
                          data-testid={`input-predecessor-lag-${uid}`}
                        />
                        <small>ISO‑8601-Dauer: P2D = zwei Tage, PT8H = acht Stunden.</small>
                      </label>
                    </fieldset>;
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
          {editTaskError && <div className="structure-error" role="alert"><span>{editTaskError}</span>{editTaskConflict && <Button type="button" variant="outline" size="sm" onClick={reloadSchedule}>Plan neu laden</Button>}</div>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onEditTask(null)} disabled={saveMutation.isPending || updateTaskMutation.isPending}>Abbrechen</Button>
            <Button type="submit" disabled={saveMutation.isPending || updateTaskMutation.isPending} data-testid="button-save-task">
              <Save size={15}/>{saveMutation.isPending || updateTaskMutation.isPending ? 'Wird gespeichert …' : 'Vorgang speichern'}
            </Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  </section>;
}

function ProjectDetail() {
  const [, params] = useRoute('/projects/:projectId');
  const projectId = params?.projectId || '';
  const [editingTask, setEditingTask] = useState<ScheduleTask | null>(null);
  const [structureSelection, setStructureSelection] = useState<{ kind: StructureSelectionKind; nodeId: string } | null>(null);
  const [selectedExportTaskUids, setSelectedExportTaskUids] = useState<Set<string>>(() => new Set());
  const [filteredContractorTaskUids, setFilteredContractorTaskUids] = useState<Set<string>>(() => new Set());
  const [expandedContractorId, setExpandedContractorId] = useState<string | null>(null);
  const [contractorAssignmentError, setContractorAssignmentError] = useState('');
  const [assigningContractorId, setAssigningContractorId] = useState<string | null>(null);
  const [msProjectImportOpen, setMsProjectImportOpen] = useState(false);
  const [gaebImportOpen, setGaebImportOpen] = useState(false);
  const [refinementImportOpen, setRefinementImportOpen] = useState(false);
  const queryClient = useQueryClient();
  const updateContractorTasks = useUpdateContractorTasks();
  useEffect(() => {
    setSelectedExportTaskUids(new Set());
    setFilteredContractorTaskUids(new Set());
    setExpandedContractorId(null);
    setContractorAssignmentError('');
    setAssigningContractorId(null);
  }, [projectId]);
  const plan = useGetProjectPlan(projectId, { query: { enabled: !!projectId, queryKey: getGetProjectPlanQueryKey(projectId) } });
  const structureFilter = useMemo(() => {
    if (!plan.data || !structureSelection) return null;
    if (structureSelection.kind === 'gaeb') {
      return createGaebTaskFilter(structureSelection.nodeId, plan.data.gaebDocument?.entries ?? [], plan.data.tasks);
    }
    const nodes = structureSelection.kind === 'wbs' ? plan.data.wbsNodes : plan.data.lbsNodes;
    return createStructureTaskFilter(structureSelection.kind, structureSelection.nodeId, nodes, plan.data.tasks);
  }, [plan.data, structureSelection]);
  const contractorActivityFilter = useMemo(() => (
    plan.data
      ? createTaskUidFilter(filteredContractorTaskUids, plan.data.tasks)
      : null
  ), [filteredContractorTaskUids, plan.data]);
  if (plan.isLoading) return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Projekte</Link></div><PageHeading title="Projektplan" description="Projektinformationen und Bauablauf."/><div className="content-panel"><Skeleton rows={6}/></div></>;
  if (plan.isError || !plan.data) return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Projekte</Link></div><PageHeading title="Projekt nicht verfügbar"/><ErrorPanel onRetry={() => plan.refetch()} text="Der Projektplan ist nicht verfügbar. Das Projekt wurde möglicherweise entfernt."/></>;
  const { project, tasks, wbsNodes, lbsNodes, gaebDocument, gaebSourceFileName, gaebImportedAt } = plan.data;
  const activeTaskFilter = contractorActivityFilter ?? structureFilter;
  const activeContractorFilterUids = contractorActivityFilter?.matchTaskUids ?? null;
  const currentExportTaskUids = normalizeTaskSelection(tasks, selectedExportTaskUids);
  const leafTaskUids = getLeafTaskUids(tasks);
  const selectedLeafTaskUids = new Set([...currentExportTaskUids].filter((uid) => leafTaskUids.has(uid)));
  const toggleExportTask = (uid: string) => setSelectedExportTaskUids(current =>
    toggleTaskSelection(tasks, current, uid),
  );
  const assignSelectedTasks = async (contractorId: string) => {
    const contractor = project.contractors.find((item) => item.id === contractorId);
    if (!contractor || selectedLeafTaskUids.size === 0 || assigningContractorId) return;
    setContractorAssignmentError('');
    setAssigningContractorId(contractorId);
    const existingLeafUids = new Set((contractor.taskUids ?? []).filter((uid) => leafTaskUids.has(uid)));
    const taskUids = tasks
      .filter((task) => leafTaskUids.has(task.uid) && (existingLeafUids.has(task.uid) || selectedLeafTaskUids.has(task.uid)))
      .map((task) => task.uid);
    try {
      const updatedProject = await updateContractorTasks.mutateAsync({
        projectId,
        contractorId: contractor.id,
        data: {
          expectedTaskUids: contractor.taskUids ?? [],
          taskUids: [...taskUids],
        },
      });
      queryClient.setQueryData<ProjectPlan>(
        getGetProjectPlanQueryKey(projectId),
        (current) => current ? { ...current, project: updatedProject } : current,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
      ]);
      setSelectedExportTaskUids(new Set());
      setExpandedContractorId(contractor.id);
    } catch (cause) {
      const message = typeof cause === 'object' && cause !== null && 'data' in cause
        && typeof cause.data === 'object' && cause.data !== null && 'error' in cause.data
        && typeof cause.data.error === 'string'
        ? cause.data.error
        : 'Die Aktivitäten konnten nicht gespeichert werden.';
      setContractorAssignmentError(message);
      await queryClient.invalidateQueries({ queryKey: getGetProjectPlanQueryKey(projectId) });
    } finally {
      setAssigningContractorId(null);
    }
  };
  const toggleExpandedContractor = (contractorId: string) => {
    setExpandedContractorId((current) => current === contractorId ? null : contractorId);
  };
  const toggleContractorActivityFilter = (taskUid: string) => {
    setStructureSelection(null);
    setFilteredContractorTaskUids((current) => {
      const next = new Set(current);
      if (next.has(taskUid)) next.delete(taskUid);
      else next.add(taskUid);
      return next;
    });
  };
  const clearTaskFilters = () => {
    setStructureSelection(null);
    setFilteredContractorTaskUids(new Set());
  };
  const selectStructure = (kind: StructureSelectionKind, nodeId: string) => {
    setFilteredContractorTaskUids(new Set());
    if (structureSelection?.kind === kind && structureSelection.nodeId === nodeId) {
      setStructureSelection(null);
      return;
    }
    setStructureSelection({ kind, nodeId });
    document.querySelector('.schedule-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return <><div className="back-link"><Link href="/projects"><ArrowRight size={14}/> Alle Projekte</Link><span>/</span><b>{project.projectCode || project.name}</b></div>
    <PageHeading className="project-page-heading" eyebrow={`PROJEKT ${project.projectCode ? `· ${project.projectCode}` : ''}`} title={project.name} action={project.sourceSystem === 'rib-itwo-4.0' ? undefined : <div className="project-heading-actions"><div className="project-import-actions"><Button variant="outline" onClick={() => setMsProjectImportOpen(true)} data-testid="button-open-msproject-import"><FileCode2 size={15}/> MS Project XML importieren</Button><Button variant="outline" onClick={() => setGaebImportOpen(true)} data-testid="button-open-gaeb-import"><Layers3 size={15}/> GAEB XML importieren</Button><Button variant="outline" onClick={() => setRefinementImportOpen(true)} data-testid="button-open-refinement-import"><FileCode2 size={15}/> Feinterminierung JSON importieren</Button></div></div>}/>
    <div className="detail-meta"><span><MapPin size={15}/>{project.location || 'Standort nicht angegeben'}</span><span><CalendarDays size={15}/>{project.startDate ? `${fmtDate(project.startDate)} – ${fmtDate(project.finishDate)}` : 'Noch kein Zeitraum'}</span><span><Activity size={15}/>{tasks.length} Vorgänge</span>{project.sourceSystem === 'rib-itwo-4.0' && <span><Link2 size={15}/>RIB 4.0</span>}{project.sourceFileName && <span><FileCode2 size={15}/>{project.sourceFileName}</span>}</div>
    {project.sourceSystem !== 'rib-itwo-4.0' && <>
      <ImportPanel projectId={projectId} scheduleRevision={project.scheduleRevision} open={msProjectImportOpen} onOpenChange={setMsProjectImportOpen}/>
      <GaebImportPanel projectId={projectId} projectName={project.name} document={gaebDocument} sourceFileName={gaebSourceFileName} open={gaebImportOpen} onOpenChange={setGaebImportOpen}/>
      <TaskRefinementImportDialog projectId={projectId} scheduleRevision={project.scheduleRevision} tasks={tasks} open={refinementImportOpen} onOpenChange={setRefinementImportOpen}/>
    </>}
    <ContractorSection project={project} tasks={tasks} wbsNodes={wbsNodes} lbsNodes={lbsNodes} gaebDocument={gaebDocument} expandedContractorId={expandedContractorId} onToggleContractor={toggleExpandedContractor} selectedTaskCount={selectedLeafTaskUids.size} assigningContractorId={assigningContractorId} assignmentError={contractorAssignmentError} onAssignSelectedTasks={assignSelectedTasks} filteredTaskUids={filteredContractorTaskUids} onToggleTaskFilter={toggleContractorActivityFilter}/>
     <section className="schedule-section"><div className="schedule-title"><div><h2>Bauablaufplanung</h2></div><div className="schedule-title-actions"><ConstructXRefinementRequestDialog project={project} tasks={tasks} wbsNodes={wbsNodes} lbsNodes={lbsNodes} gaebDocument={gaebDocument} selectedTaskUids={currentExportTaskUids}/><ConstructXExportDialog key={project.id} project={project} tasks={tasks} wbsNodes={wbsNodes} lbsNodes={lbsNodes} gaebDocument={gaebDocument} selectedTaskUids={currentExportTaskUids}/></div></div>{tasks.length ? <PlanView tasks={tasks} contractors={project.contractors} onEditTask={setEditingTask} structureFilter={activeTaskFilter} onClearStructureFilter={clearTaskFilters} selectedExportTaskUids={currentExportTaskUids} onToggleExportTask={toggleExportTask} onClearExportSelection={() => setSelectedExportTaskUids(new Set())}/> : <div className="content-panel plan-first"><EmptyPanel title="Noch kein Bauablauf importiert" copy="Importieren Sie über die Projektaktionen eine MS-Project-XML-Datei. Sie sehen vor dem Speichern eine vollständige Vorschau."/></div>}</section>
    <BreakdownEditor key={projectId} projectId={projectId} projectName={project.name} scheduleRevision={project.scheduleRevision} tasks={tasks} wbsNodes={wbsNodes} lbsNodes={lbsNodes} gaebDocument={gaebDocument} gaebSourceFileName={gaebSourceFileName} gaebImportedAt={gaebImportedAt} editingTask={editingTask} onEditTask={setEditingTask} structureSelection={structureSelection} taskFilterUids={activeContractorFilterUids} onSelectStructure={selectStructure} onSelectGaebEntry={entryId => selectStructure('gaeb', entryId)}/>
  </>;
}

function SettingsPage() {
  return <><PageHeading eyebrow="ARBEITSBEREICH" title="Einstellungen" description="Hinweise zur Nutzung von Construct-X."/><section className="content-panel placeholder-panel"><div className="placeholder-icon"><Settings2 size={22}/></div><div><h2>Arbeitsbereich</h2><p>Die Einstellungen für Construct-X werden zentral verwaltet. Es sind derzeit keine individuellen Einstellungen verfügbar.</p><span className="placeholder-note"><ShieldCheck size={15}/> RUB Computing in Engineering</span></div></section></>;
}

function NotFound() {
  return <section className="not-found"><div className="eyebrow">404 · NICHT GEFUNDEN</div><h1>Dieser Ablauf ist unbekannt.</h1><p>Die angeforderte Seite ist nicht verfügbar.</p><Link href="/" className="text-link">Zur Übersicht <ArrowRight size={15}/></Link></section>;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function UserScopedCacheInvalidator() {
  const { addListener } = useClerk();
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) queryClient.clear();
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, queryClient]);
  return null;
}

function AuthLoading() {
  return <main className="auth-loading"><div className="auth-loading-panel" role="status" aria-label="Anmeldestatus wird geprüft"><div className="eyebrow">CONSTRUCT-X · RUB</div><div className="skeleton-stack">{Array.from({ length: 3 }, (_, index) => <div className="skeleton-row" key={index}><i/><span/><b/></div>)}</div><p className="auth-loading-copy">Anmeldestatus wird geprüft …</p></div></main>;
}

function AuthSessionError({ retry }: { retry: () => void }) {
  const { signOut } = useClerk();
  return <main className="auth-loading"><div className="auth-error"><ErrorPanel onRetry={retry} text="Ihre Anwendungssitzung konnte nicht bestätigt werden. Prüfen Sie die Verbindung oder melden Sie sich erneut an."/><Button variant="outline" size="sm" onClick={() => void signOut({ redirectUrl: basePath || '/' })} data-testid="button-session-logout"><LockKeyhole size={14}/> Abmelden</Button></div></main>;
}

function CompanyAssignmentPending({ user, onRefresh }: { user: SessionUser; onRefresh: () => void }) {
  return <>
    <PageHeading eyebrow="KONTOSTATUS" title="Unternehmenszuordnung ausstehend"/>
    <section className="content-panel company-pending-panel" role="status" data-testid="company-assignment-pending">
      <div className="placeholder-icon"><ShieldCheck size={22}/></div>
      <div>
        <h2>Ihr Konto ist noch keinem Unternehmen zugeordnet</h2>
        <p>Angemeldet als <strong>{user.fullName || user.email}</strong> ({user.email}). Ein Administrator muss Ihr Konto zuerst einem Unternehmen mit BPN zuweisen, bevor Sie auf Projekte und Bauablaufpläne zugreifen können.</p>
        <div className="company-pending-actions">
          <Button variant="outline" size="sm" onClick={onRefresh} data-testid="button-refresh-company-status"><RefreshCw size={14}/> Status prüfen</Button>
        </div>
      </div>
    </section>
  </>;
}

function ApplicationRouter() {
  const { isLoaded, isSignedIn } = useAuth();
  const [path] = useLocation();
  const session = useGetSessionUser({
    query: {
      enabled: isLoaded && !!isSignedIn,
      queryKey: getGetSessionUserQueryKey(),
      retry: false,
    },
  });
  if (!isLoaded) return <AuthLoading/>;
  if (!isSignedIn) return path === '/' ? <PublicLanding/> : <Redirect to="/"/>;
  if (session.isLoading) return <AuthLoading/>;
  if (session.isError || !session.data) return <AuthSessionError retry={() => void session.refetch()}/>;
  const user = session.data;
  const awaitingCompany = !user.companyId && !user.isGlobalAdmin;
  return <RoutedErrorBoundary key={user.id}><Shell user={user}><Switch>
    <Route path="/">{awaitingCompany ? <CompanyAssignmentPending user={user} onRefresh={() => void session.refetch()}/> : <Dashboard/>}</Route>
    <Route path="/projects">{awaitingCompany ? <CompanyAssignmentPending user={user} onRefresh={() => void session.refetch()}/> : <ProjectsPage/>}</Route>
    <Route path="/projects/:projectId">{awaitingCompany ? <CompanyAssignmentPending user={user} onRefresh={() => void session.refetch()}/> : <ProjectDetail/>}</Route>
    <Route path="/settings" component={SettingsPage}/>
    <Route path="/users"><AdminUsers isGlobalAdmin={user.isGlobalAdmin}/></Route>
    <Route component={NotFound}/>
  </Switch></Shell></RoutedErrorBoundary>;
}

function ClerkRoutes() {
  const [, setLocation] = useLocation();
  return <ClerkProvider
    publishableKey={clerkPubKey}
    proxyUrl={clerkProxyUrl}
    appearance={clerkAppearance}
    signInUrl={`${basePath}/sign-in`}
    signUpUrl={`${basePath}/sign-up`}
    localization={{
      ...deDE,
      formFieldInputPlaceholder__signUpPassword: 'Passwort festlegen',
      signIn: {
        ...deDE.signIn,
        start: {
          ...(deDE.signIn?.start ?? {}),
          title: 'Bei Construct-X anmelden',
          subtitle: 'Melden Sie sich an, um Ihre Projektpläne weiterzuführen.',
        },
      },
      signUp: {
        ...deDE.signUp,
        start: {
          ...(deDE.signUp?.start ?? {}),
          title: 'Konto erstellen',
          subtitle: 'Erstellen Sie Ihren Zugang für die RUB-Terminplanung.',
        },
      },
    }}
    routerPush={(to) => setLocation(stripBase(to))}
    routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
  >
    <UserScopedCacheInvalidator/>
    <Switch>
      <Route path="/sign-in/*?" component={SignInPage}/>
      <Route path="/sign-up/*?" component={SignUpPage}/>
      <Route component={ApplicationRouter}/>
    </Switch>
  </ClerkProvider>;
}

function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><WouterRouter base={basePath}><ClerkRoutes/></WouterRouter><Toaster/></TooltipProvider></QueryClientProvider>;
}

export default App;
