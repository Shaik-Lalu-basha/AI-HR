import React, { useCallback, useEffect, useState } from "react";
import {
  Activity, AlertTriangle, ArrowDownToLine, ArrowRight, ArrowUpRight,
  BarChart3, BookOpen, BriefcaseBusiness, Building2, CalendarDays, Check,
  ChevronDown, ChevronRight, ClipboardList, Clock3, FileBadge,
  FileCheck2, FilePlus2, FileText, GraduationCap, LayoutDashboard, LogOut,
  Menu, MessageSquareText, Plus, Search, Shield, ShieldCheck,
  Sparkles, Target, Upload, Users, UserRound, X, Zap,
} from "lucide-react";

const API = "/api/v1";
const ROLES = {
  SUPER_ADMIN: "Super administrator",
  HR_MANAGER: "HR manager",
  EMPLOYEE: "Employee",
  APPLICANT: "Job applicant",
};

async function request(path, options = {}) {
  const headers = { ...options.headers };
  if (options.body && !(options.body instanceof FormData) && !(options.body instanceof ArrayBuffer) && !(options.body instanceof Blob)) {
    headers["content-type"] = "application/json";
  }
  const response = await fetch(path.startsWith("/api/") ? path : `${API}${path}`, {
    credentials: "include",
    ...options,
    headers,
  });
  const type = response.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await response.json() : null;
  if (!response.ok) throw new Error(data?.error || data?.detail || `Request failed (${response.status}).`);
  return data;
}

const moneyNumber = (value) => Number(value || 0).toLocaleString();
const dateLabel = (value) => {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};
const dateTimeLabel = (value) => value ? new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const toDateInput = (date = new Date()) => {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) return date.slice(0, 10);
  date = date instanceof Date ? date : new Date(date);
  const value = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return value.toISOString().slice(0, 10);
};
const statusClass = (value = "") => String(value).toLowerCase().replaceAll("_", "-").replaceAll(" ", "-");

const navigation = [
  { section: "OVERVIEW", items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["SUPER_ADMIN", "HR_MANAGER", "EMPLOYEE", "APPLICANT"] }] },
  { section: "PEOPLE & TALENT", items: [
    { id: "employees", label: "Employees", icon: Users, roles: ["SUPER_ADMIN", "HR_MANAGER"] },
    { id: "recruitment", label: "Recruitment", icon: BriefcaseBusiness, roles: ["SUPER_ADMIN", "HR_MANAGER"] },
    { id: "my-applications", label: "Find a job", icon: Search, roles: ["APPLICANT"] },
    { id: "applications", label: "My applications", icon: FileCheck2, roles: ["APPLICANT"] },
    { id: "applicant-profile", label: "My applicant profile", icon: UserRound, roles: ["APPLICANT"] },
    { id: "learning", label: "Learning & skills", icon: GraduationCap, roles: ["SUPER_ADMIN", "HR_MANAGER", "EMPLOYEE"] },
    { id: "experience", label: "Employee experience", icon: MessageSquareText, roles: ["SUPER_ADMIN", "HR_MANAGER", "EMPLOYEE"] },
    { id: "workforce", label: "Workforce planning", icon: BarChart3, roles: ["SUPER_ADMIN", "HR_MANAGER"] },
  ] },
  { section: "AI & RESEARCH", items: [
    { id: "governance", label: "AI governance", icon: Shield, roles: ["SUPER_ADMIN", "HR_MANAGER"] },
    { id: "research", label: "Model research", icon: Activity, roles: ["SUPER_ADMIN", "HR_MANAGER"] },
  ] },
  { section: "ADMINISTRATION", items: [
    { id: "organization", label: "Organization", icon: Building2, roles: ["SUPER_ADMIN"] },
    { id: "people", label: "Users & access", icon: UserRound, roles: ["SUPER_ADMIN"] },
    { id: "policies", label: "HR policies", icon: FileText, roles: ["SUPER_ADMIN", "HR_MANAGER"] },
  ] },
];

const errorText = (error) => error instanceof Error ? error.message : "Something went wrong.";

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [module, setModule] = useState("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [notifications, setNotifications] = useState([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  useEffect(() => {
    request("/auth/me")
      .then(({ user: current }) => {
        setUser(current);
        const requested = new URLSearchParams(location.search).get("module");
        if (requested) setModule(requested);
      })
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false));
  }, []);
  useEffect(() => {
    if (user) request("/notifications").then(setNotifications).catch(() => setNotifications([]));
  }, [user]);

  const signOut = async () => {
    try {
      await request("/auth/logout", { method: "POST" });
      setUser(null);
      setModule("dashboard");
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  if (authLoading) return <div className="boot-screen"><div className="boot-mark">N</div><span className="spinner" />Starting AI-HR Nexus</div>;
  if (!user) return <Authentication onLogin={(next) => setUser(next)} />;

  const visibleNavigation = navigation.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.includes(user.role)),
  })).filter((group) => group.items.length);
  const selectedLabel = visibleNavigation.flatMap((group) => group.items).find((item) => item.id === module)?.label || "Dashboard";
  return (
    <div className="application-shell">
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand-lockup"><div className="brand-symbol">N<span>+</span></div><div><b>AI·HR NEXUS</b><small>PEOPLE INTELLIGENCE</small></div><button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={17} /></button></div>
        <div className="organization-switcher"><div className="org-avatar">NX</div><span><b>People Operations</b><small>Workspace · FY 2026</small></span><ChevronDown size={14} /></div>
        <div className="navigation-scroll">
          {visibleNavigation.map((group) => <div className="nav-group" key={group.section}><div className="nav-section-title">{group.section}</div>{group.items.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { setModule(id); setMobileOpen(false); }} className={`nav-item ${module === id ? "nav-item-active" : ""}`}><Icon size={17} strokeWidth={1.8} /><span>{label}</span>{id === "applications" && <span className="nav-pulse" />}</button>)}</div>)}
        </div>
        <div className="sidebar-bottom">
          <div className="sidebar-model"><span className="model-indicator" /><span><b>AI models operational</b><small>Classical ML · human reviewed</small></span><Sparkles size={14} /></div>
          <div className="current-user"><div className="avatar">{initials(user.name)}</div><span><b>{user.name}</b><small>{ROLES[user.role]}</small></span><button className="icon-btn" onClick={signOut} aria-label="Sign out"><LogOut size={16} /></button></div>
        </div>
      </aside>
      <div className={`sidebar-overlay ${mobileOpen ? "overlay-visible" : ""}`} onClick={() => setMobileOpen(false)} />
      <main className="main-panel">
        <header className="topbar">
          <button className="icon-btn menu-toggle" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={19} /></button>
          <div className="breadcrumb"><span>AI-HR Nexus</span><ChevronRight size={14} /><b>{selectedLabel}</b></div>
          <div className="topbar-right"><span className="today-label"><CalendarDays size={15} />{new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span><div className="notification-wrap"><button className="topbar-icon" onClick={async () => { try { const rows = await request("/notifications"); setNotifications(rows); setNotificationsOpen((open) => !open); } catch (error) { setNotice(errorText(error)); } }} aria-label="Notifications"><MessageSquareText size={17} />{notifications.some((item) => !item.readAt) && <i />}</button>{notificationsOpen && <div className="notification-menu"><div className="notification-menu-heading"><b>Notifications</b><span>{notifications.filter((item) => !item.readAt).length} unread</span></div>{notifications.length ? notifications.slice(0, 8).map((item) => <button key={item.id} className={`notification-item ${!item.readAt ? "notification-unread" : ""}`} onClick={async () => { if (!item.readAt) { try { await request(`/notifications/${item.id}/read`, { method: "PATCH" }); setNotifications((rows) => rows.map((row) => row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row)); } catch (error) { setNotice(errorText(error)); } } if (item.link) { const target = new URL(item.link, location.origin); setModule(target.searchParams.get("module") || "recruitment"); } setNotificationsOpen(false); }}><b>{item.title}</b><small>{item.message}</small><time>{dateTimeLabel(item.createdAt)}</time></button>) : <div className="notification-empty">You’re all caught up.</div>}</div>}</div><div className="topbar-profile"><div className="avatar avatar-small">{initials(user.name)}</div><div><b>{user.name}</b><small>{ROLES[user.role]}</small></div><ChevronDown size={13} /></div></div>
        </header>
        <div className="page-scroll"><div className="page-content">
          {notice && <div className="toast"><Check size={16} /><span>{notice}</span><button className="icon-btn" onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button></div>}
          <ModulePage module={module} user={user} onNavigate={setModule} onNotice={setNotice} />
          <footer className="app-footer"><span>AI-HR NEXUS <i>•</i> RESPONSIBLE PEOPLE INTELLIGENCE</span><span>AI IS ADVISORY · PEOPLE MAKE THE DECISIONS</span></footer>
        </div></div>
      </main>
    </div>
  );
}

function initials(name = "") {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "NX";
}

function Authentication({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user } = await request(`/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      onLogin(user);
    } catch (exception) {
      setError(errorText(exception));
    } finally {
      setBusy(false);
    }
  };

  return <main className="auth-page">
    <div className="auth-decoration auth-decoration-a" /><div className="auth-decoration auth-decoration-b" />
    <section className="auth-card">
      <div className="brand-lockup auth-brand"><div className="brand-symbol">N<span>+</span></div><div><b>AI·HR NEXUS</b><small>PEOPLE INTELLIGENCE</small></div></div>
      <div className="auth-kicker"><span className="status-dot" /> SECURE ORGANIZATION ACCESS</div>
      <h1>{mode === "login" ? "People make the difference." : "Create your applicant account."}</h1>
      <p className="auth-intro">{mode === "login" ? "A considered workspace for better, more human people decisions." : "Join organizations using responsible, transparent HR technology."}</p>
      <form className="auth-form" onSubmit={submit}>
        {mode === "register" && <label>Full name<input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Your full name" autoComplete="name" /></label>}
        <label>Work email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@organization.com" autoComplete="email" /></label>
        <label>Password<input required minLength={mode === "register" ? 10 : 1} type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "register" ? "At least 10 characters" : "Enter your password"} autoComplete={mode === "register" ? "new-password" : "current-password"} /></label>
        {error && <div className="alert-error" role="alert"><AlertTriangle size={15} />{error}</div>}
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in to your workspace" : "Create applicant account"}<ArrowRight size={16} /></button>
      </form>
      <div className="auth-change">{mode === "login" ? "Applying for a job?" : "Already have an account?"}<button onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>{mode === "login" ? "Create an applicant account" : "Sign in"}</button></div>
      {import.meta.env.DEV && mode === "login" && <div className="demo-logins"><span>DEVELOPMENT DEMO ACCOUNTS</span><div><button type="button" onClick={() => { setEmail("admin@example.com"); setPassword("ChangeMe123!"); }}>Super admin</button><button type="button" onClick={() => { setEmail("hr@example.com"); setPassword("ChangeMe123!"); }}>HR manager</button><button type="button" onClick={() => { setEmail("employee@example.com"); setPassword("ChangeMe123!"); }}>Employee</button><button type="button" onClick={() => { setEmail("applicant@example.com"); setPassword("ChangeMe123!"); }}>Applicant</button></div></div>}
      <div className="auth-footnote"><ShieldCheck size={14} />AI supports decisions. Account access is protected by role-based permissions.</div>
    </section>
    <div className="auth-side-note"><span>THE HUMAN SIDE<br />OF INTELLIGENCE.</span><i>01 — 06</i></div>
  </main>;
}

function useRemote(url, refreshKey = 0) {
  const [state, setState] = useState({ rows: [], loading: true, error: "" });
  const load = useCallback(async () => {
    if (!url) return;
    setState((current) => ({ ...current, loading: true, error: "" }));
    try {
      const rows = await request(url);
      setState({ rows: Array.isArray(rows) ? rows : rows?.rows || [], data: rows, loading: false, error: "" });
    } catch (error) {
      setState((current) => ({ ...current, loading: false, error: errorText(error) }));
    }
  }, [url, refreshKey]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

function ModulePage({ module, user, onNavigate, onNotice }) {
  const [refresh, setRefresh] = useState(0);
  const [modal, setModal] = useState(null);
  const [search, setSearch] = useState("");
  const [pageError, setPageError] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = () => setRefresh((value) => value + 1);
  const perform = async (path, method, body, successMessage) => {
    setBusy(true);
    setPageError("");
    try {
      const result = await request(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      setModal(null);
      onNotice(successMessage || "Changes saved.");
      reload();
      return result;
    } catch (error) {
      setPageError(errorText(error));
      throw error;
    } finally {
      setBusy(false);
    }
  };
  const configuration = {
    employees: { title: "Employee directory", subtitle: "Profiles, departments and employment status.", endpoint: "/employees", action: "Add employee" },
    recruitment: { title: "Talent acquisition", subtitle: "Open roles, applicants and accountable human review.", endpoint: "/applications", action: "Create vacancy" },
    applications: { title: "My applications", subtitle: "Track job applications and interview updates.", endpoint: "/applications" },
    "applicant-profile": { title: "Applicant profile", subtitle: "Keep your career details current before applying for vacancies.", endpoint: "/applicants/me" },
    "my-applications": { title: "Explore open roles", subtitle: "Find opportunities and apply with your resume.", endpoint: "/jobs" },
    learning: { title: "Learning & development", subtitle: "Build skills against role expectations and follow training progress.", endpoint: "/training/courses" },
    experience: { title: "Employee experience", subtitle: "Respectful feedback, surveys and workplace issues.", endpoint: user.role === "EMPLOYEE" ? "/issues" : "/feedback" },
    workforce: { title: "Workforce intelligence", subtitle: "Historical staffing and transparent, testable forecasts.", endpoint: "/workforce/records", action: "Record headcount" },
    governance: { title: "AI governance", subtitle: "Model registry, documented predictions and human oversight.", endpoint: "/ai/models" },
    research: { title: "Research laboratory", subtitle: "Reproducible experiments, metrics and honest limitations.", endpoint: "/ai/experiments" },
    organization: { title: "Organization settings", subtitle: "Organization profile, reporting structure and data governance.", endpoint: "/organizations", action: "Add department" },
    people: { title: "Users & permissions", subtitle: "Manage accounts and least-privilege role assignments.", endpoint: "/users", action: "Create account" },
    policies: { title: "HR policy library", subtitle: "Link teams to current organization policy documents.", endpoint: "/policies", action: "Add policy" },
    dashboard: { title: "Organization overview", subtitle: "A human-centred view of people, hiring and development.", endpoint: "/analytics/dashboard" },
  }[module] || { title: "Organization overview", subtitle: "People, talent and workforce intelligence.", endpoint: "/analytics/dashboard" };

  const remote = useRemote(configuration.endpoint, refresh);
  const departmentRemote = useRemote(module === "employees" ? "/departments" : null, refresh);
  const modalModules = { employees: ["employee", "Add employee"], recruitment: ["job", "Create vacancy"], organization: ["department", "Add department"], people: ["user", "Create account"], policies: ["policy", "Add policy"], workforce: ["workforce", "Record headcount"], learning: ["course", "Add course"] };
  const actionModule = modalModules[module];
  const headingActions = actionModule
    ? <button className="btn btn-primary" onClick={() => setModal({ module: actionModule[0] })}><Plus size={16} />{actionModule[1]}</button>
    : null;

  return <>
    <PageHeader kicker={moduleKicker(module)} title={configuration.title} subtitle={configuration.subtitle} actions={headingActions} />
    {pageError && <div className="alert-error page-alert"><AlertTriangle size={16} />{pageError}<button onClick={() => setPageError("")} aria-label="Dismiss"><X size={15} /></button></div>}
    {remote.error && module !== "dashboard" && <div className="alert-error page-alert"><AlertTriangle size={16} />{remote.error}<button className="btn btn-small btn-outline" onClick={remote.reload}>Retry</button></div>}
    {remote.loading && !remote.data && <LoadingState />}
    {!remote.loading && (module === "dashboard" ? <DashboardPage data={remote.data} role={user.role} onNavigate={onNavigate} onNotice={onNotice} />
      : module === "employees" ? <EmployeesPage rows={remote.rows} departmentsState={departmentRemote} search={search} setSearch={setSearch} onEdit={(row) => setModal({ module: "employeeEdit", row })} />
        : module === "recruitment" ? <RecruitmentPage rows={remote.rows} refreshKey={refresh} onRun={async (row) => { try { const result = await perform(`/applications/${row.id}/match`, "POST", {}, "Explainable match generated; a human must decide."); setModal({ result, title: "Candidate–role match" }); } catch {} }} onStatus={(row, status, notes) => perform(`/applications/${row.id}/status`, "PATCH", { status, notes }, "Human review decision recorded.")} onJobStatus={(row, status) => perform(`/jobs/${row.id}`, "PATCH", { status }, "Vacancy status updated.")} onInterview={(row) => setModal({ module: "interview", row })} search={search} setSearch={setSearch} />
          : module === "my-applications" ? <JobsPage rows={remote.rows} user={user} onApply={(row) => setModal({ module: "apply", row })} search={search} setSearch={setSearch} />
              : module === "applications" ? <ApplicationsPage rows={remote.rows} search={search} setSearch={setSearch} />
                : module === "applicant-profile" ? <ApplicantProfilePage profile={remote.data} onSave={perform} />
                : module === "learning" ? <LearningPage user={user} courses={remote.rows} onNotice={onNotice} onChange={reload} onAddCourse={() => setModal({ module: "course" })} />
                  : module === "experience" ? <ExperiencePage rows={remote.rows} user={user} refreshKey={refresh} onChange={reload} onAnalyze={(row) => perform(`/feedback/${row.id}/analyze`, "POST", {}, "Feedback language analyzed. View results in the AI research area.")} onNotice={onNotice} onCreateSurvey={() => setModal({ module: "survey" })} />
                    : module === "workforce" ? <WorkforcePage records={remote.rows} onAdd={() => setModal({ module: "workforce" })} onForecast={(result) => setModal({ result, title: "Department workforce forecast" })} onNotice={onNotice} />
                      : module === "governance" ? <GovernancePage models={remote.rows} role={user.role} onNotice={onNotice} onResult={(result, title) => setModal({ result, title })} />
                        : module === "research" ? <ResearchPage experiments={remote.rows} onNotice={onNotice} />
                          : module === "organization" ? <OrganizationPage organizations={remote.rows} onNotice={onNotice} onAddDepartment={() => setModal({ module: "department" })} />
                            : module === "people" ? <UsersPage rows={remote.rows} search={search} setSearch={setSearch} onStatus={(row, accountStatus) => perform(`/users/${row.id}/status`, "PATCH", { accountStatus }, `User account ${accountStatus.toLowerCase()}.`)} />
                              : module === "policies" ? <PoliciesPage rows={remote.rows} />
                                : <EmptyState title="Module unavailable" text="Select a module from the navigation." />)}
    {remote.loading && remote.data && <div className="refresh-indicator"><span className="spinner" />Refreshing records</div>}
    {modal && <ModuleModal modal={modal} user={user} onClose={() => setModal(null)} onSubmit={perform} busy={busy} onNotice={onNotice} />}
  </>;
}

function moduleKicker(module) {
  const map = { dashboard: "EXECUTIVE SUMMARY", employees: "PEOPLE OPERATIONS", recruitment: "TALENT ACQUISITION", "my-applications": "CAREER OPPORTUNITIES", applications: "CANDIDATE PORTAL", learning: "LEARNING & DEVELOPMENT", experience: "EMPLOYEE EXPERIENCE", workforce: "WORKFORCE INTELLIGENCE", governance: "RESPONSIBLE AI", research: "MODEL EVALUATION", organization: "ORGANIZATION ADMIN", people: "ACCESS MANAGEMENT", policies: "POLICY & DOCUMENTS" };
  return map[module] || "AI·HR NEXUS";
}

function PageHeader({ kicker, title, subtitle, actions }) {
  return <div className="page-heading"><div><div className="page-kicker"><span />{kicker}</div><h1>{title}</h1><p>{subtitle}</p></div><div className="page-heading-actions">{actions}</div></div>;
}

function DashboardPage({ data, role, onNavigate, onNotice }) {
  if (!data) return <EmptyState title="No dashboard data" text="The system API did not return dashboard information." />;
  if (role === "APPLICANT") return <ApplicantDashboard data={data} onNavigate={onNavigate} />;
  if (role === "EMPLOYEE") return <EmployeeDashboard data={data} onNavigate={onNavigate} />;
  const employees = data.employees || {};
  const recruitment = data.recruitment || {};
  const applications = data.applications || {};
  const learning = data.learning || {};
  return <>
    <div className="welcome-strip"><div><span className="welcome-emblem"><Sparkles size={18} /></span><span><b>{new Date().getHours() < 12 ? "Good morning" : "Good afternoon"}, {data.role === "SUPER_ADMIN" ? "Administrator" : "HR team"}</b><small>A connected, evidence-led view of your people operations.</small></span></div><span className="welcome-date"><CalendarDays size={14} /> PEOPLE FIRST · ALWAYS</span></div>
    <div className="metrics-grid">
      <Metric icon={Users} label="Active employees" value={employees.active || 0} foot={`${employees.total || 0} employee profiles`} tone="blue" />
      <Metric icon={BriefcaseBusiness} label="Open positions" value={recruitment.openRoles || 0} foot={`${recruitment.applicants || 0} applications received`} tone="gold" />
      <Metric icon={FileCheck2} label="Applications" value={applications.total || 0} foot={`${applications.newApplications || 0} awaiting a first review`} tone="red" />
      <Metric icon={GraduationCap} label="Learning activity" value={learning.enrollments || 0} foot={`${learning.completions || 0} courses completed`} tone="green" />
    </div>
    <div className="dashboard-grid">
      <section className="panel trend-panel"><div className="panel-title"><span><small>PEOPLE OPERATIONS</small><b>Workforce overview</b></span><button className="btn btn-small btn-outline" onClick={() => onNavigate("workforce")}>Workforce plan <ArrowRight size={13} /></button></div>
        <div className="chart-caption"><span><i className="legend-dot legend-blue" />Employees</span><span><i className="legend-dot legend-gold" />Required</span></div>
        {data.workforceTrend?.length ? <WorkforceChart data={data.workforceTrend} /> : <EmptyState title="Add workforce history" text="Historical headcount records unlock the model-comparison forecast." />}
        <div className="chart-footer">{(data.departments || []).slice(0, 4).map((department, index) => <span key={department.id}><i className={`department-dot dot-${index + 1}`} />{department.name}<b>{department.employees}</b></span>)}</div>
      </section>
      <section className="panel pipeline-panel"><div className="panel-title"><span><small>TALENT PIPELINE</small><b>Hiring at a glance</b></span><span className="live-tag"><i />LIVE DATA</span></div>
        <div className="pipeline-counts"><div><b>{applications.total || 0}</b><small>Total applications</small></div><div><b>{applications.inPipeline || 0}</b><small>Shortlisted & interview</small></div></div>
        <div className="pipeline-divider" /><div className="pipeline-row"><span><i className="pipeline-dot dot-submitted" />New applications</span><b>{applications.newApplications || 0}</b></div><div className="pipeline-row"><span><i className="pipeline-dot dot-open" />Open job vacancies</span><b>{recruitment.openRoles || 0}</b></div>
        <button className="pipeline-link" onClick={() => onNavigate("recruitment")}>Open recruitment workspace <ArrowRight size={14} /></button>
      </section>
    </div>
    <section className="module-grid">
      <ModuleShortcut icon={UserRound} title="People directory" note="Profiles, skills & teams" onClick={() => onNavigate("employees")} tone="blue" />
      <ModuleShortcut icon={Target} title="Learning & development" note="Skill gaps & training" onClick={() => onNavigate("learning")} tone="green" />
      <ModuleShortcut icon={ShieldCheck} title="AI governance" note="Models, reviews & audits" onClick={() => onNavigate("governance")} tone="gold" />
      <ModuleShortcut icon={Activity} title="Research experiments" note="Compare evaluation metrics" onClick={() => onNavigate("research")} tone="purple" />
    </section>
    <div className="dashboard-disclaimer"><ShieldCheck size={14} /><span>AI similarity and forecasts are advisory research outputs—not employment decisions. Human reviewers remain accountable.</span><button onClick={() => onNavigate("governance")}>Governance framework <ArrowRight size={13} /></button></div>
  </>;
}

function ApplicantDashboard({ data, onNavigate }) {
  return <>
    <div className="welcome-strip"><div><span className="welcome-emblem"><BriefcaseBusiness size={18} /></span><span><b>Welcome to your career workspace</b><small>Discover opportunities and keep track of your applications.</small></span></div><button className="btn btn-primary btn-small" onClick={() => onNavigate("my-applications")}>Explore roles <ArrowRight size={13} /></button></div>
    <div className="metrics-grid metrics-two"><Metric icon={FileCheck2} label="Your applications" value={data.applications?.applications || 0} foot={`${data.applications?.interviews || 0} interviews scheduled`} tone="blue" /><Metric icon={BriefcaseBusiness} label="Open opportunities" value={data.openJobs || 0} foot="Positions accepting applications" tone="gold" /></div>
    <section className="panel simple-empty-panel"><EmptyState title="Your next opportunity starts here" text="Upload your resume, review the open roles and apply. You will be able to follow status changes in My applications." /><button className="btn btn-primary" onClick={() => onNavigate("my-applications")}>View open positions <ArrowRight size={15} /></button></section>
  </>;
}

function WorkforceChart({ data }) {
  const width = 720;
  const height = 220;
  const margin = { top: 12, right: 12, bottom: 30, left: 34 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxValue = Math.max(5, ...data.map((row) => Math.max(Number(row.employees), Number(row.required))));
  const step = Math.max(1, Math.ceil(maxValue / 4));
  const top = step * 4;
  const points = (key) => data.map((row, index) => {
    const x = margin.left + (data.length < 2 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth);
    const y = margin.top + plotHeight - (Number(row[key]) / top) * plotHeight;
    return { x, y, value: Number(row[key]) };
  });
  const path = (pointsList) => pointsList.map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`).join(" ");
  const employees = points("employees");
  const required = points("required");
  const areaPath = (series) => `${path(series)} L${series[series.length - 1].x},${margin.top + plotHeight} L${series[0].x},${margin.top + plotHeight} Z`;
  return <div className="chart-wrap"><svg className="workforce-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Recorded employee headcount compared to required workforce over time">
    {Array.from({ length: 5 }, (_, index) => {
      const value = top - step * index;
      const y = margin.top + (plotHeight / 4) * index;
      return <g key={value}><line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="#edf0f2" strokeDasharray="3 4" /><text x={margin.left - 10} y={y + 3} textAnchor="end" fill="#858f9b" fontSize="10">{value}</text></g>;
    })}
    {data.map((row, index) => {
      const x = margin.left + (data.length < 2 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth);
      const label = new Date(`${row.period}-01`).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
      return <text key={row.period} x={x} y={height - 6} textAnchor="middle" fill="#858f9b" fontSize="9">{label}</text>;
    })}
    <path d={areaPath(required)} fill="#c5a75f" fillOpacity=".08" />
    <path d={areaPath(employees)} fill="#284f77" fillOpacity=".08" />
    <path d={path(required)} fill="none" stroke="#c5a75f" strokeWidth="2" />
    <path d={path(employees)} fill="none" stroke="#284f77" strokeWidth="2.2" />
    {required.map((point, index) => <g key={`r-${index}`}><circle cx={point.x} cy={point.y} r="3" fill="#fff" stroke="#c5a75f" strokeWidth="2" /><title>{data[index].period}: {point.value} required</title></g>)}
    {employees.map((point, index) => <g key={`e-${index}`}><circle cx={point.x} cy={point.y} r="3" fill="#fff" stroke="#284f77" strokeWidth="2" /><title>{data[index].period}: {point.value} active</title></g>)}
  </svg></div>;
}

function EmployeeDashboard({ data, onNavigate }) {
  return <>
    <div className="welcome-strip"><div><span className="welcome-emblem"><GraduationCap size={18} /></span><span><b>Your development workspace</b><small>Build skills, follow learning progress and share feedback safely.</small></span></div><span className="welcome-date">{data.employee?.designation || "EMPLOYEE"}</span></div>
    <div className="metrics-grid"><Metric icon={BookOpen} label="Assigned training" value={data.learning?.assignedCourses || 0} foot={`${data.learning?.completedCourses || 0} completed`} tone="blue" /><Metric icon={BarChart3} label="Learning progress" value={`${data.learning?.averageProgress || 0}%`} foot={`${data.skills?.totalSkills || 0} skills in your profile`} tone="gold" /><Metric icon={Target} label="Average proficiency" value={`${data.skills?.averageProficiency || 0}/5`} foot="Based on recorded skill assessments" tone="green" /><Metric icon={ShieldCheck} label="Privacy controls" value="Active" foot="Feedback supports anonymous submission" tone="purple" /></div>
    <section className="module-grid"><ModuleShortcut icon={GraduationCap} title="My learning plan" note="Courses & skill recommendations" onClick={() => onNavigate("learning")} tone="green" /><ModuleShortcut icon={MessageSquareText} title="Share feedback" note="Anonymous option available" onClick={() => onNavigate("experience")} tone="blue" /></section>
  </>;
}

function Metric({ icon: Icon, label, value, foot, tone }) {
  return <article className="metric-card"><span className={`metric-icon metric-${tone}`}><Icon size={18} strokeWidth={1.8} /></span><span className="metric-text"><small>{label}</small><b>{value}</b><span>{foot}</span></span><ArrowUpRight className="metric-arrow" size={14} /></article>;
}

function ModuleShortcut({ icon: Icon, title, note, onClick, tone }) {
  return <button className="module-shortcut" onClick={onClick}><span className={`shortcut-icon shortcut-${tone}`}><Icon size={18} /></span><span><b>{title}</b><small>{note}</small></span><ArrowRight size={15} /></button>;
}

function EmployeesPage({ rows, departmentsState, search, setSearch, onEdit }) {
  const departments = departmentsState.rows;
  const filtered = searchRows(rows, search, ["name", "email", "designation", "department", "employeeCode"]);
  return <section className="panel data-panel"><TableToolbar count={filtered.length} placeholder="Search employees…" value={search} onChange={setSearch} /><DataTable headers={["EMPLOYEE", "ROLE & DEPARTMENT", "EMPLOYEE ID", "JOINED", "STATUS", ""]} rows={filtered} loading={departmentsState.loading} empty="No employee profiles yet. Add a person to start building your team directory." render={(row) => <tr key={row.id}><td><Identity name={row.name} secondary={row.email} /></td><td><b className="table-main">{row.designation}</b><small className="table-sub">{row.department || "Unassigned"}</small></td><td className="mono">{row.employeeCode}</td><td>{dateLabel(row.joiningDate)}</td><td><Status value={row.employmentStatus} /></td><td><button className="btn btn-small btn-outline" onClick={() => onEdit(row)}>Update</button></td></tr>} /></section>;
}

function RecruitmentPage({ rows, refreshKey, onRun, onStatus, onJobStatus, onInterview, search, setSearch }) {
  const [jobs, setJobs] = useState([]);
  const [section, setSection] = useState("Applications");
  useEffect(() => { request("/jobs").then(setJobs).catch(() => setJobs([])); }, [refreshKey]);
  const filtered = searchRows(rows, search, ["jobTitle", "applicantName", "applicantEmail", "status"]);
  return <><div className="metrics-grid metrics-three"><Metric icon={BriefcaseBusiness} label="Open vacancies" value={jobs.filter((job) => job.status === "OPEN").length} foot={`${jobs.length} total roles`} tone="blue" /><Metric icon={Users} label="Applicants in review" value={rows.filter((row) => ["UNDER_REVIEW", "SHORTLISTED", "INTERVIEW"].includes(row.status)).length} foot={`${rows.length} applications`} tone="gold" /><Metric icon={Sparkles} label="AI matching" value="Advisory" foot="Explainable similarity only" tone="purple" /></div>
    <div className="module-tabs">{["Applications", "Vacancies"].map((tab) => <button key={tab} onClick={() => setSection(tab)} className={section === tab ? "tab-active" : ""}>{tab}{tab === "Applications" ? ` (${rows.length})` : ` (${jobs.length})`}</button>)}</div>
    {section === "Applications" && <><section className="panel data-panel"><TableToolbar count={filtered.length} placeholder="Search applicants or roles…" value={search} onChange={setSearch} /><DataTable headers={["CANDIDATE", "POSITION", "STATUS", "MATCH", "APPLIED", "REVIEW"]} rows={filtered} empty="Applications will appear here when candidates apply to an open position." render={(row) => <tr key={row.id}><td><Identity name={row.applicantName} secondary={row.applicantEmail} /></td><td><b className="table-main">{row.jobTitle}</b></td><td><select className={`status-select status-${statusClass(row.status)}`} value={row.status} aria-label={`Set application status for ${row.applicantName}`} onChange={(event) => onStatus(row, event.target.value, "")}>{["RECEIVED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "OFFERED", "HIRED", "DECLINED", "WITHDRAWN"].map((item) => <option value={item} key={item}>{humanize(item)}</option>)}</select></td><td>{row.matchScore === null ? <button className="ai-text-btn" onClick={() => onRun(row)}><Sparkles size={13} />Generate match</button> : <span className="match-value">{Math.round(Number(row.matchScore) * 100)}% <small>text similarity</small></span>}</td><td>{dateLabel(row.appliedAt)}</td><td><button className="btn btn-small btn-outline" onClick={() => onInterview(row)}>Interview</button></td></tr>} /></section><p className="table-note"><ShieldCheck size={14} />Match scores are advisory text similarity, not hiring probabilities or automated decisions. Review the evidence and decide as a person.</p></>}
    {section === "Vacancies" && <section className="panel data-panel"><DataTable headers={["POSITION", "DEPARTMENT", "STATUS", "REQUIRED SKILLS", "OPENINGS", "APPLICATIONS", "CLOSES"]} rows={jobs} empty="Create a vacancy to make a role available to applicants." render={(job) => <tr key={job.id}><td><b className="table-main">{job.title}</b><small className="table-sub">{job.minimumExperience} years minimum experience</small></td><td>{job.department || "—"}</td><td><select className={`status-select status-${statusClass(job.status)}`} value={job.status} aria-label={`Set vacancy status for ${job.title}`} onChange={(event) => onJobStatus(job, event.target.value)}>{["OPEN", "PAUSED", "CLOSED"].map((item) => <option value={item} key={item}>{humanize(item)}</option>)}</select></td><td>{job.requiredSkills}</td><td>{job.vacancies}</td><td>{job.applicantCount}</td><td>{dateLabel(job.closingDate)}</td></tr>} /></section>}
  </>;
}

function JobsPage({ rows, user, onApply, search, setSearch }) {
  const [resumes, setResumes] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploaded, setUploaded] = useState("");
  useEffect(() => { request("/resumes").then(setResumes).catch(() => setResumes([])); }, []);
  const uploadResume = async (file) => {
    if (!file) return;
    setUploading(true);
    setUploadError("");
    setUploaded("");
    try {
      const mimeType = file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const response = await fetch(`${API}/resumes/upload`, { method: "POST", credentials: "include", headers: { "content-type": mimeType, "x-file-name": encodeURIComponent(file.name) }, body: await file.arrayBuffer() });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || result.detail || "Resume upload failed.");
      setResumes((current) => [{ id: result.id, fileName: result.fileName, uploadedAt: new Date().toISOString(), ...result.profile, education: result.profile.education.join(", ") }, ...current]);
      setUploaded(`${result.fileName} parsed. Review the extracted information below before applying.`);
    } catch (error) { setUploadError(errorText(error)); }
    finally { setUploading(false); }
  };
  const filtered = searchRows(rows, search, ["title", "department", "description", "requiredSkills"]);
  const recentResume = resumes[0];
  return <>
    <div className="resume-upload-panel"><div className="upload-emblem"><FileBadge size={19} /></div><div><b>Your resume, securely stored</b><p>Upload a PDF or DOCX (maximum 5 MB). Parsing extracts basic contact details and skills for you to review.</p>{resumes.length > 0 && <small>{resumes.length} resume{resumes.length === 1 ? "" : "s"} on your account</small>}</div><label className={`btn btn-outline ${uploading ? "btn-disabled" : ""}`}><Upload size={15} />{uploading ? "Parsing…" : "Upload resume"}<input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={uploading} onChange={(event) => uploadResume(event.target.files?.[0])} hidden /></label></div>
    {uploadError && <div className="alert-error page-alert"><AlertTriangle size={15} />{uploadError}</div>}{uploaded && <div className="success-alert"><Check size={15} />{uploaded}</div>}
    {recentResume && <section className="panel parsed-resume"><div className="panel-title"><span><small>RULE-BASED EXTRACTION · VERIFY BEFORE APPLYING</small><b>{recentResume.fileName}</b></span><FileCheck2 size={17} /></div><div className="parsed-resume-grid"><span><small>Detected email</small><b>{recentResume.email || "Not detected"}</b></span><span><small>Detected phone</small><b>{recentResume.phone || "Not detected"}</b></span><span><small>Experience</small><b>{recentResume.experienceYears === null || recentResume.experienceYears === undefined ? "Not detected — verify manually" : `${recentResume.experienceYears} years`}</b></span><span><small>Education keywords</small><b>{recentResume.education || "Not detected"}</b></span></div><div className="parsed-skills"><small>DETECTED SKILLS</small>{recentResume.skills?.length ? recentResume.skills.map((skill) => <span key={skill}>{skill}</span>) : <i>No skills detected — confirm manually.</i>}</div></section>}
    <div className="jobs-grid">{filtered.map((job) => <article className="job-card" key={job.id}><div className="job-card-top"><span className="job-department">{job.department || "GENERAL"}</span><span className="job-open"><i />OPEN</span></div><h2>{job.title}</h2><p>{job.description}</p><div className="job-skill-list">{String(job.requiredSkills).split(",").slice(0, 5).map((skill) => <span key={skill}>{skill.trim()}</span>)}</div><div className="job-meta"><span><Users size={14} />{job.vacancies || 1} position{Number(job.vacancies || 1) === 1 ? "" : "s"}</span><span><Clock3 size={14} />{job.minimumExperience || 0}+ years</span><span>Closes {dateLabel(job.closingDate)}</span></div><button className="btn btn-primary btn-full" onClick={() => onApply({ ...job, resumes })} disabled={!resumes.length}><FilePlus2 size={15} />{resumes.length ? "Apply for this role" : "Upload a resume to apply"}</button></article>)}{filtered.length === 0 && <div className="panel jobs-empty"><EmptyState title="No open positions" text="There are no active vacancies at the moment. Please check back later." /></div>}</div>
  </>;
}

function ApplicationsPage({ rows, search, setSearch }) {
  const [interviews, setInterviews] = useState([]);
  useEffect(() => { request("/interviews").then(setInterviews).catch(() => setInterviews([])); }, []);
  const filtered = searchRows(rows, search, ["jobTitle", "status"]);
  return <section className="panel data-panel"><TableToolbar count={filtered.length} placeholder="Search applications…" value={search} onChange={setSearch} /><DataTable headers={["POSITION", "STATUS", "INTERVIEW", "MATCH", "APPLIED", "UPDATED"]} rows={filtered} empty="You have not applied for any roles. Explore opportunities to get started." render={(row) => { const interview = interviews.find((item) => Number(item.applicationId) === Number(row.id) && item.status === "SCHEDULED"); return <tr key={row.id}><td><b className="table-main">{row.jobTitle}</b><small className="table-sub">Application #{row.id}</small></td><td><Status value={row.status} /></td><td>{interview ? <span className="table-main">{dateTimeLabel(interview.interviewDate)}<small className="table-sub">{humanize(interview.mode)}</small></span> : <span className="muted">—</span>}</td><td>{row.matchScore === null ? <span className="muted">Under review</span> : <span className="match-value">{Math.round(Number(row.matchScore) * 100)}%<small> text similarity</small></span>}</td><td>{dateLabel(row.appliedAt)}</td><td>{dateLabel(row.updatedAt)}</td></tr>; }} /></section>;
}

function ApplicantProfilePage({ profile, onSave }) {
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (profile) setForm({
      name: profile.name || "",
      phone: profile.phone || "",
      education: profile.education || "",
      experienceYears: profile.experienceYears || 0,
    });
  }, [profile]);
  if (!form) return <LoadingState />;
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    try { await onSave("/applicants/me", "PATCH", { ...form, experienceYears: Number(form.experienceYears) }, "Applicant profile updated."); setSaved(true); }
    catch (exception) { setSaved(false); setError(errorText(exception)); }
  };
  return <section className="panel form-panel"><div className="panel-title"><span><small>CANDIDATE PROFILE</small><b>Your application details</b></span><UserRound size={17} /></div><form className="inline-form" onSubmit={submit}><label>Full name<input required minLength={2} maxLength={120} value={form.name} onChange={(event) => update("name", event.target.value)} /></label><label>Account email<input disabled value={profile.email || ""} /></label><label>Phone<input maxLength={40} value={form.phone} onChange={(event) => update("phone", event.target.value)} /></label><label>Education<input maxLength={255} value={form.education} onChange={(event) => update("education", event.target.value)} placeholder="Qualification or field of study" /></label><label>Years of professional experience<input type="number" min="0" max="60" step=".5" value={form.experienceYears} onChange={(event) => update("experienceYears", event.target.value)} /></label>{error && <div className="alert-error"><AlertTriangle size={14} />{error}</div>}{saved && <div className="success-alert"><Check size={14} />Profile saved.</div>}<button className="btn btn-primary">Save profile <ArrowRight size={14} /></button></form></section>;
}

function LearningPage({ user, courses, onNotice, onChange, onAddCourse }) {
  const [skills, setSkills] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [gaps, setGaps] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(user.employeeId || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [assessment, setAssessment] = useState({ skillId: "", score: "3" });
  const [section, setSection] = useState("My learning");
  const isHr = ["SUPER_ADMIN", "HR_MANAGER"].includes(user.role);
  const canAssess = user.role === "EMPLOYEE" || isHr;
  useEffect(() => {
    if (isHr) request("/employees").then((rows) => {
      setEmployees(rows);
      setSelectedEmployeeId((current) => current || rows[0]?.id || "");
    }).catch((exception) => setError(errorText(exception)));
  }, [isHr]);
  useEffect(() => {
    const employeeId = isHr ? selectedEmployeeId : user.employeeId;
    if (!employeeId) return;
    const enrollmentQuery = isHr ? `?employeeId=${encodeURIComponent(employeeId)}` : "";
    Promise.all([request(`/employees/${employeeId}/skills`).catch(() => ({ skills: [] })), request(`/training/enrollments${enrollmentQuery}`).catch(() => [])])
      .then(([skillData, enrollmentData]) => { setSkills(skillData.skills || []); setEnrollments(enrollmentData); });
    setGaps([]);
    setRecommendations([]);
  }, [isHr, selectedEmployeeId, user.employeeId]);
  const skillGap = async () => {
    setBusy(true); setError("");
    try {
      const result = await request("/skills/gap-analysis", { method: "POST", body: JSON.stringify(isHr ? { employeeId: Number(selectedEmployeeId) } : {}) });
      setGaps(result.gaps || []);
    } catch (exception) { setError(errorText(exception)); } finally { setBusy(false); }
  };
  const recommend = async () => {
    setBusy(true); setError("");
    try {
      const result = await request("/training/recommendations", { method: "POST", body: JSON.stringify(isHr ? { employeeId: Number(selectedEmployeeId) } : {}) });
      setRecommendations(result.recommendations || []);
    } catch (exception) { setError(errorText(exception)); } finally { setBusy(false); }
  };
  const assess = async (event) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await request("/skill-assessments", { method: "POST", body: JSON.stringify({ employeeId: isHr ? Number(selectedEmployeeId) : user.employeeId, skillId: Number(assessment.skillId), score: Number(assessment.score), assessmentType: isHr ? "MANAGER_ASSESSMENT" : "SELF_ASSESSMENT" }) });
      onNotice(isHr ? "Manager skill assessment recorded." : "Your skill self-assessment has been recorded.");
      const result = await request(`/employees/${isHr ? selectedEmployeeId : user.employeeId}/skills`);
      setSkills(result.skills || []);
    } catch (exception) { setError(errorText(exception)); } finally { setBusy(false); }
  };
  const enroll = async (courseId) => {
    try { await request("/training/enroll", { method: "POST", body: JSON.stringify({ employeeId: isHr ? Number(selectedEmployeeId) : user.employeeId, courseId }) }); onNotice(isHr ? "Course added to the employee’s learning plan." : "Course added to your learning plan."); onChange(); const query = isHr ? `?employeeId=${encodeURIComponent(selectedEmployeeId)}` : ""; setEnrollments(await request(`/training/enrollments${query}`)); }
    catch (exception) { setError(errorText(exception)); }
  };
  const updateProgress = async (enrollment, value) => {
    try { await request(`/training/enrollments/${enrollment.id}`, { method: "PATCH", body: JSON.stringify({ progressPercentage: Number(value) }) }); const query = isHr ? `?employeeId=${encodeURIComponent(selectedEmployeeId)}` : ""; setEnrollments(await request(`/training/enrollments${query}`)); }
    catch (exception) { setError(errorText(exception)); }
  };
  const tabs = ["My learning", "Skill profile", "Course catalogue"];
  const selectedEmployee = isHr && !selectedEmployeeId;
  return <>
    {error && <div className="alert-error page-alert"><AlertTriangle size={15} />{error}<button onClick={() => setError("")}>Dismiss</button></div>}
    {isHr && <label className="employee-scope">TEAM MEMBER<select value={selectedEmployeeId} onChange={(event) => setSelectedEmployeeId(event.target.value)}><option value="">Select an employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name} · {employee.designation}</option>)}</select></label>}
    <div className="module-tabs">{tabs.map((tab) => <button key={tab} onClick={() => setSection(tab)} className={section === tab ? "tab-active" : ""}>{tab}</button>)}{canAssess && <button className="tab-tool" onClick={skillGap} disabled={busy || selectedEmployee}><Target size={14} />Identify skill gaps</button>}<button className="tab-tool" onClick={recommend} disabled={busy || selectedEmployee}><Sparkles size={14} />Recommend learning</button>{["SUPER_ADMIN", "HR_MANAGER"].includes(user.role) && <button className="tab-tool" onClick={onAddCourse}><Plus size={14} />Add course</button>}</div>
    {gaps.length > 0 && <section className="panel learning-insight"><div className="panel-title"><span><small>TRANSPARENT SKILL GAP ANALYSIS</small><b>Development priorities</b></span><span className="live-tag">RULE-BASED · EXPLAINABLE</span></div><div className="gap-list">{gaps.map((gap) => <div key={gap.skill}><span>{gap.skill}</span><span className="gap-levels">{gap.currentLevel}/5 current → {gap.requiredLevel}/5 required</span><b className={gap.gap ? "gap-warning" : "gap-ok"}>{gap.gap ? `+${gap.gap} to develop` : "On track"}</b></div>)}</div></section>}
    {recommendations.length > 0 && <section className="panel learning-insight"><div className="panel-title"><span><small>CONTENT-BASED RECOMMENDATIONS</small><b>Suggested learning</b></span><Sparkles size={16} /></div><div className="recommendation-list">{recommendations.map((item) => <div key={item.course.id}><span className="course-icon"><GraduationCap size={17} /></span><span><b>{item.course.title}</b><small>{item.reason}</small></span><b className="recommend-score">{Math.round(item.score * 100)}%</b><button className="btn btn-small btn-outline" onClick={() => enroll(item.course.id)} disabled={selectedEmployee}>Enroll</button></div>)}</div></section>}
    {section === "My learning" && <div className="learning-layout"><div className="panel data-panel"><div className="panel-title panel-title-pad"><span><small>{isHr ? "TEAM LEARNING PLAN" : "LEARNING PLAN"}</small><b>Assigned training</b></span><span className="table-count">{enrollments.length} courses</span></div><div className="training-list">{enrollments.map((enrollment) => <div className="training-row" key={enrollment.id}><span className="course-icon"><BookOpen size={16} /></span><span className="training-info"><b>{enrollment.courseTitle}</b><small>{enrollment.skill} · {enrollment.url ? <a href={enrollment.url} target="_blank" rel="noreferrer">Open learning resource <ArrowUpRight size={11} /></a> : "Nexus learning programme"}</small></span><Status value={enrollment.status} /><label className="progress-edit">{enrollment.progressPercentage}%<input aria-label={`Update progress for ${enrollment.courseTitle}`} type="range" min="0" max="100" step="5" value={enrollment.progressPercentage} onChange={(event) => updateProgress(enrollment, event.target.value)} /></label></div>)}{enrollments.length === 0 && <EmptyState title={isHr ? "No assigned training yet" : "Your learning plan is ready"} text={isHr ? "Enroll this employee in a course or review learning recommendations." : "Choose a course from the catalogue or ask for a personalized recommendation based on assessed skills."} />}</div></div>
      {canAssess && <section className="panel assessment-panel"><div className="panel-title"><span><small>{isHr ? "MANAGER REVIEW" : "YOUR DEVELOPMENT"}</small><b>{isHr ? "Assess an employee skill" : "Self-assess a skill"}</b></span><Target size={17} /></div><p>Rate current proficiency from 1 (learning) to 5 (can mentor others). Discuss the assessment with the employee.</p><form onSubmit={assess}><label>Skill<select required value={assessment.skillId} onChange={(event) => setAssessment({ ...assessment, skillId: event.target.value })}><option value="">Select skill</option>{skills.map((item) => <option key={item.skillId} value={item.skillId}>{item.name} · current {item.proficiency}/5</option>)}</select></label><label>Proficiency <strong>{assessment.score} / 5</strong><input type="range" min="1" max="5" value={assessment.score} onChange={(event) => setAssessment({ ...assessment, score: event.target.value })} /></label><button className="btn btn-primary btn-full" disabled={busy || !skills.length || selectedEmployee}>{isHr ? "Record manager assessment" : "Record self-assessment"} <ArrowRight size={14} /></button></form></section>}</div>}
    {section === "Skill profile" && <section className="panel data-panel"><div className="panel-title panel-title-pad"><span><small>EMPLOYEE SKILL INVENTORY</small><b>Proficiency by skill</b></span></div><div className="skill-profile-list">{skills.map((skill) => <div key={skill.skillId}><span><b>{skill.name}</b><small>{skill.category}</small></span><div className="proficiency-bar"><i style={{ width: `${skill.proficiency * 20}%` }} /></div><span className="proficiency-number">{skill.proficiency}<small>/5</small></span></div>)}{skills.length === 0 && <EmptyState title="No assessed skills" text="Your HR team will populate skill expectations, or add a self-assessment from My learning." />}</div></section>}
    {section === "Course catalogue" && <div className="course-grid">{courses.filter((course) => course.status === "ACTIVE").map((course) => <article className="course-card" key={course.id}><div className="course-card-icon"><GraduationCap size={18} /></div><span className="course-difficulty">{humanize(course.difficulty)}</span><h3>{course.title}</h3><p>{course.description}</p><div className="course-meta"><span>{course.skill}</span><span>{course.durationHours} hours</span></div><button className="btn btn-outline btn-full" onClick={() => enroll(course.id)} disabled={selectedEmployee}>Add to {isHr ? "their" : "my"} learning plan <ArrowRight size={14} /></button></article>)}</div>}
  </>;
}

function ExperiencePage({ rows, user, refreshKey, onChange, onAnalyze, onNotice, onCreateSurvey }) {
  const [section, setSection] = useState("Feedback");
  const [issues, setIssues] = useState([]);
  const [surveys, setSurveys] = useState([]);
  const [departments, setDepartments] = useState([]);
  useEffect(() => { request("/issues").then(setIssues).catch(() => setIssues([])); request("/surveys").then(setSurveys).catch(() => setSurveys([])); if (user.role !== "EMPLOYEE") request("/departments").then(setDepartments).catch(() => setDepartments([])); }, [user.role, refreshKey]);
  const isHr = user.role !== "EMPLOYEE";
  return <>
    <div className="module-tabs">{["Feedback", "Workplace issues", "Surveys"].map((tab) => <button key={tab} onClick={() => setSection(tab)} className={section === tab ? "tab-active" : ""}>{tab}</button>)}{isHr ? <button className="tab-tool" onClick={onCreateSurvey}><Plus size={14} />Create survey</button> : <button className="tab-tool" onClick={() => onNotice("Feedback supports aggregate workplace improvements. You can submit anonymously.")}><ShieldCheck size={14} />Privacy</button>}</div>
    {section === "Feedback" && <><div className="experience-banner"><ShieldCheck size={17} /><span><b>Language analysis is optional and is not an employee assessment.</b><small>Authorized HR staff can read submitted comments. Anonymous submission removes the account link, but details in the comment itself may identify you. Department sentiment summaries suppress groups smaller than five.</small></span></div>{isHr ? <section className="panel data-panel"><DataTable headers={["CATEGORY", "DEPARTMENT", "SUBMISSION", "FEEDBACK", "ANALYSIS", "SUBMITTED"]} rows={rows} empty="No feedback has been submitted." render={(row) => <tr key={row.id}><td><Status value={row.category} /></td><td>{row.department}</td><td><span className={`privacy-label ${row.anonymous ? "privacy-anonymous" : ""}`}>{row.anonymous ? "Anonymous" : "Identified"}</span></td><td className="feedback-cell">{row.text}</td><td>{row.sentiment ? <span className={`sentiment sentiment-${statusClass(row.sentiment)}`}>{humanize(row.sentiment)} · {Math.round(Number(row.confidence || 0) * 100)}%</span> : <button className="ai-text-btn" onClick={() => onAnalyze(row)}><Sparkles size={13} />Analyze language</button>}</td><td>{dateLabel(row.submittedAt)}</td></tr>} /></section> : <FeedbackForm departments={departments} onNotice={onNotice} />}
    </>}
    {section === "Workplace issues" && <section className="panel data-panel"><DataTable headers={["CATEGORY", ...(isHr ? ["EMPLOYEE"] : []), "DESCRIPTION", "STATUS", "REPORTED"]} rows={issues} empty="No workplace issues have been reported." render={(row) => <tr key={row.id}><td>{row.category}</td>{isHr && <td>{row.employeeName}</td>}<td className="feedback-cell">{row.description}</td><td>{isHr ? <select className={`status-select status-${statusClass(row.status)}`} value={row.status} onChange={async (event) => { try { await request(`/issues/${row.id}/status`, { method: "PATCH", body: JSON.stringify({ status: event.target.value }) }); onNotice("Workplace issue status updated."); onChange(); } catch (exception) { onNotice(errorText(exception)); } }}>{["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((item) => <option key={item}>{item}</option>)}</select> : <Status value={row.status} />}</td><td>{dateLabel(row.createdAt)}</td></tr>} /></section>}{!isHr && <IssueForm onNotice={onNotice} onChange={onChange} />}
    {section === "Surveys" && <section className="panel data-panel"><DataTable headers={["SURVEY", "STATUS", "PERIOD", "RESPONSES", ...(isHr ? ["OWNER"] : ["ACTION"])]} rows={surveys} empty="There are no surveys available." render={(row) => <tr key={row.id}><td><b className="table-main">{row.title}</b><small className="table-sub">{row.description}</small></td><td><Status value={row.status} /></td><td>{dateLabel(row.startDate)} — {dateLabel(row.endDate)}</td><td>{row.responseCount}</td>{isHr ? <td>{row.createdBy}</td> : <td><SurveyResponse survey={row} onNotice={onNotice} onChange={onChange} /></td>}</tr>} /></section>}
  </>;
}

function SurveyResponse({ survey, onNotice, onChange }) {
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [anonymous, setAnonymous] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    try {
      await request(`/surveys/${survey.id}/responses`, {
        method: "POST",
        body: JSON.stringify({ anonymous, responses: [{ questionKey: "employee-feedback", value }] }),
      });
      setValue("");
      setOpen(false);
      onNotice("Your survey response has been submitted.");
      onChange();
    } catch (exception) { setError(errorText(exception)); }
  };
  if (survey.status !== "OPEN") return <span className="muted">Closed</span>;
  if (!open) return <button className="btn btn-small btn-outline" onClick={() => setOpen(true)}>Respond</button>;
  return <form className="survey-response" onSubmit={submit}><textarea required minLength={3} maxLength={2000} aria-label={`Response to ${survey.title}`} value={value} onChange={(event) => setValue(event.target.value)} placeholder="Share your response…" /><label className="checkbox-label"><input type="checkbox" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} />Anonymous</label>{error && <small className="survey-error">{error}</small>}<div><button className="btn btn-small btn-primary">Send</button><button type="button" className="btn btn-small btn-outline" onClick={() => setOpen(false)}>Cancel</button></div></form>;
}

function FeedbackForm({ departments, onNotice }) {
  const [form, setForm] = useState({ category: "Workplace", text: "", anonymous: true, departmentId: "" });
  const [error, setError] = useState("");
  const submit = async (event) => {
    event.preventDefault(); setError("");
    try { await request("/feedback", { method: "POST", body: JSON.stringify(form) }); setForm({ ...form, text: "" }); onNotice("Feedback submitted. Thank you."); }
    catch (exception) { setError(errorText(exception)); }
  };
  return <section className="panel form-panel"><div className="panel-title"><span><small>EMPLOYEE VOICE</small><b>Share workplace feedback</b></span><MessageSquareText size={17} /></div><form className="inline-form" onSubmit={submit}><label>Topic<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{["Workplace", "Learning", "Management", "Inclusion", "Communication", "Workload", "Other"].map((category) => <option key={category}>{category}</option>)}</select></label><label>What would you like the organization to know?<textarea minLength={10} maxLength={5000} required rows={4} value={form.text} onChange={(event) => setForm({ ...form, text: event.target.value })} placeholder="Share an experience, suggestion or workplace concern. Please do not include sensitive personal information." /></label><label className="checkbox-label"><input type="checkbox" checked={form.anonymous} onChange={(event) => setForm({ ...form, anonymous: event.target.checked })} />Submit anonymously</label><p className="field-note">Authorized HR staff can read your comment. Anonymous submissions remove your account link, but do not hide identifying information in the text. HR analyzes language only when requested; this is not a diagnosis or performance measure.</p>{error && <div className="alert-error">{error}</div>}<button className="btn btn-primary">Submit feedback <ArrowRight size={14} /></button></form></section>;
}

function IssueForm({ onNotice, onChange }) {
  const [category, setCategory] = useState("Workplace support");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const submit = async (event) => { event.preventDefault(); try { await request("/issues", { method: "POST", body: JSON.stringify({ category, description }) }); setDescription(""); onNotice("Your workplace issue has been shared with HR."); onChange(); } catch (exception) { setError(errorText(exception)); } };
  return <section className="panel form-panel"><div className="panel-title"><span><small>CONFIDENTIAL CHANNEL</small><b>Report a workplace issue</b></span><Shield size={17} /></div><form className="inline-form" onSubmit={submit}><label>Issue category<select value={category} onChange={(event) => setCategory(event.target.value)}>{["Workplace support", "Accessibility", "Conduct", "Inclusion", "Workload", "Safety", "Other"].map((option) => <option key={option}>{option}</option>)}</select></label><label>Description<textarea required minLength={15} maxLength={5000} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the issue and any support you need." /></label>{error && <div className="alert-error">{error}</div>}<button className="btn btn-primary">Submit confidential report <ArrowRight size={14} /></button></form></section>;
}

function WorkforcePage({ records, onAdd, onForecast, onNotice }) {
  const [departments, setDepartments] = useState([]);
  const [forecasts, setForecasts] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { request("/departments").then(setDepartments).catch(() => setDepartments([])); request("/workforce/forecasts").then(setForecasts).catch(() => setForecasts([])); }, [records.length]);
  const forecast = async (departmentId) => {
    setBusyId(departmentId); setError("");
    const history = records.filter((row) => Number(row.departmentId) === Number(departmentId));
    if (history.length < 3) { setError("Add at least three historical records for this department before forecasting."); setBusyId(null); return; }
    const latest = history.reduce((current, row) => new Date(row.reportingPeriod) > new Date(current.reportingPeriod) ? row : current);
    const forecastPeriod = new Date(latest.reportingPeriod);
    forecastPeriod.setUTCDate(1);
    forecastPeriod.setUTCMonth(forecastPeriod.getUTCMonth() + 3);
    const forecastDate = forecastPeriod.toISOString().slice(0, 10);
    try { const result = await request("/workforce/forecast", { method: "POST", body: JSON.stringify({ departmentId: Number(departmentId), forecastPeriod: forecastDate }) }); setForecasts((current) => [result, ...current]); onForecast(result); }
    catch (exception) { setError(errorText(exception)); }
    finally { setBusyId(null); }
  };
  return <>
    {error && <div className="alert-error page-alert"><AlertTriangle size={15} />{error}</div>}
    <div className="forecast-callout"><span className="forecast-icon"><Activity size={19} /></span><span><b>Chronological model comparison</b><small>Linear regression is tested against a historical last-value baseline using expanding-window validation. The better-supported model is selected.</small></span><a className="btn btn-outline btn-small" href={`${API}/reports/workforce.csv`} target="_blank" rel="noreferrer"><ArrowDownToLine size={14} />Export CSV</a></div>
    <div className="department-forecasts">{departments.map((department, index) => { const historyCount = records.filter((row) => Number(row.departmentId) === Number(department.id)).length; const ready = historyCount >= 3; return <article className="panel forecast-card" key={department.id}><div className="forecast-card-header"><span className={`department-icon dept-icon-${index % 4}`}><Building2 size={16} /></span><span><b>{department.name}</b><small>{department.employeeCount} current profiles</small></span><button className="icon-btn" title={ready ? "Run demand forecast" : "Add at least three historical records first"} onClick={() => forecast(department.id)} disabled={!ready || busyId === department.id}>{busyId === department.id ? <span className="spinner" /> : <ArrowUpRight size={16} />}</button></div><div className="forecast-quick"><div><small>RECORDED PERIODS</small><b>{historyCount}</b></div><div><small>HISTORY STATUS</small><b className={ready ? "forecast-ready" : "forecast-needed"}>{ready ? "Ready" : "Add 3+"}</b></div></div><button className="btn btn-primary btn-full" onClick={() => forecast(department.id)} disabled={!ready || busyId === department.id}>{busyId === department.id ? "Evaluating forecast…" : "Forecast staffing needs"} <ArrowRight size={14} /></button></article>; })}</div>
    <section className="panel data-panel workforce-history"><div className="panel-title panel-title-pad"><span><small>VERIFIED HISTORICAL INPUTS</small><b>Workforce records</b></span><button className="btn btn-primary btn-small" onClick={onAdd}><Plus size={14} />Record headcount</button></div><DataTable headers={["DEPARTMENT", "PERIOD", "EMPLOYEES", "REQUIRED", "GAP"]} rows={records} empty="Add at least three dated workforce records per department to run an evaluated forecast." render={(row) => <tr key={row.id}><td>{row.department}</td><td>{dateLabel(row.reportingPeriod)}</td><td>{row.employeeCount}</td><td>{row.requiredCount}</td><td><span className={Number(row.requiredCount) > Number(row.employeeCount) ? "gap-warning" : "gap-ok"}>{Number(row.requiredCount) - Number(row.employeeCount) > 0 ? `+${Number(row.requiredCount) - Number(row.employeeCount)} needed` : "At capacity"}</span></td></tr>} /></section>
    {forecasts.length > 0 && <section className="panel data-panel"><div className="panel-title panel-title-pad"><span><small>MODEL OUTPUTS · REVIEW BEFORE USE</small><b>Saved forecasts</b></span></div><DataTable headers={["DEPARTMENT", "PERIOD", "ESTIMATE", "INTERVAL", "MODEL"]} rows={forecasts} render={(row) => <tr key={row.id || `${row.departmentId}-${row.forecastPeriod}`}><td>{row.department || row.departmentName || "—"}</td><td>{dateLabel(row.forecastPeriod)}</td><td><b>{row.predictedEmployeeCount}</b></td><td>{row.lowerConfidenceBound}—{row.upperConfidenceBound}</td><td><Status value={row.selectedModel || row.modelVersion || "Historical baseline"} /></td></tr>} /></section>}
  </>;
}

function GovernancePage({ models, role, onResult }) {
  const canAudit = role === "SUPER_ADMIN";
  const [predictions, setPredictions] = useState([]);
  const [audits, setAudits] = useState([]);
  const [section, setSection] = useState("Registered models");
  const [error, setError] = useState("");
  useEffect(() => {
    request("/ai/predictions").then(setPredictions).catch(() => setPredictions([]));
    if (canAudit) request("/ai/fairness-audits").then(setAudits).catch(() => setAudits([]));
  }, [canAudit, models.length]);
  const review = async (prediction, status) => {
    try { await request(`/ai/predictions/${prediction.id}/review`, { method: "POST", body: JSON.stringify({ status, comments: "Reviewed by authorized HR reviewer." }) }); setPredictions((rows) => rows.filter((item) => item.id !== prediction.id)); }
    catch (exception) { setError(errorText(exception)); }
  };
  return <>
    <div className="governance-principles">{[["01", "People decide", "AI outputs are advisory. A qualified human reviews every employment-related recommendation."], ["02", "Explain the evidence", "Every prediction is versioned, logged and accompanied by its method and limitations."], ["03", "Protect individuals", "Sensitive group data is used only for separately governed fairness audits—not candidate ranking."]].map(([number, title, description]) => <article className="panel principle-card" key={number}><span>{number}</span><b>{title}</b><p>{description}</p></article>)}</div>
    {error && <div className="alert-error page-alert">{error}</div>}
    <div className="module-tabs">{["Registered models", "Prediction log", ...(canAudit ? ["Fairness audits"] : [])].map((tab) => <button key={tab} className={section === tab ? "tab-active" : ""} onClick={() => setSection(tab)}>{tab}</button>)}{canAudit && <button className="tab-tool" onClick={() => onResult(null, "New fairness audit")}><ShieldCheck size={14} />Run group-metric audit</button>}</div>
    {section === "Registered models" && <section className="panel data-panel"><DataTable headers={["MODEL", "TYPE", "METHOD", "VERSION", "STATUS"]} rows={models} empty="Registered AI models will appear after the database has been initialized." render={(model) => <tr key={model.id}><td><Identity name={model.name} secondary={`Registered ${dateLabel(model.createdAt)}`} /></td><td>{model.type}</td><td className="model-method">{model.algorithm}</td><td className="mono">{model.version}</td><td><Status value={model.status} /></td></tr>} /></section>}
    {section === "Prediction log" && <section className="panel data-panel"><DataTable headers={["MODEL", "WORKFLOW", "ENTITY", "CONFIDENCE", "REQUESTED BY", "HUMAN REVIEW"]} rows={predictions} empty="No prediction records yet. AI requests and model versions are logged here." render={(row) => <tr key={row.id}><td>{row.model}<small className="table-sub mono">{row.modelVersion}</small></td><td>{humanize(row.entityType)}</td><td>#{row.entityId}</td><td>{row.confidence === null ? "—" : `${Math.round(Number(row.confidence) * 100)}%`}</td><td>{row.requestedBy || "System"}</td><td><div className="review-actions"><button className="btn btn-small btn-outline" onClick={() => review(row, "AGREED")}>Agree</button><button className="btn btn-small btn-outline" onClick={() => review(row, "NEEDS_INVESTIGATION")}>Investigate</button></div></td></tr>} /></section>}
    {section === "Fairness audits" && canAudit && <><section className="panel data-panel"><DataTable headers={["AUDIT", "METHOD", "FINDINGS", "CREATED"]} rows={audits} empty="No audit results yet. Enter an approved, de-identified audit dataset to calculate group metrics." render={(row) => <tr key={row.id}><td>{row.name}</td><td>{row.method}</td><td>{row.findings}</td><td>{dateLabel(row.createdAt)}</td></tr>} /></section><button className="btn btn-outline audit-run-btn" onClick={() => onResult(null, "New fairness audit")}><Plus size={14} />Configure audit data</button></>}
    <p className="table-note"><ShieldCheck size={14} />Fairness metrics are screening signals, not proof of fairness or discrimination. Audit data must be lawfully collected, de-identified where possible, and access restricted.</p>
  </>;
}

function ResearchPage({ experiments, onNotice }) {
  const [report, setReport] = useState(null);
  const [recordsText, setRecordsText] = useState(JSON.stringify([
    { text: "The team welcomes ideas and supports useful training.", label: "POSITIVE" },
    { text: "My manager listens and gives clear feedback.", label: "POSITIVE" },
    { text: "I feel valued by my colleagues at work.", label: "POSITIVE" },
    { text: "Learning opportunities are helpful and accessible.", label: "POSITIVE" },
    { text: "My workload is too high and deadlines are difficult.", label: "NEGATIVE" },
    { text: "Concerns are ignored and communication is poor.", label: "NEGATIVE" },
    { text: "There is little opportunity for professional growth.", label: "NEGATIVE" },
    { text: "Work expectations change without clear explanation.", label: "NEGATIVE" },
    { text: "I attended the scheduled quarterly team meeting.", label: "NEUTRAL" },
    { text: "The department has a new monthly reporting process.", label: "NEUTRAL" },
    { text: "The training course takes approximately four hours.", label: "NEUTRAL" },
    { text: "We reviewed the updated employee handbook today.", label: "NEUTRAL" },
  ], null, 2));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setError(""); setReport(null);
    try {
      const records = JSON.parse(recordsText);
      const result = await request("/ai/experiments/sentiment", { method: "POST", body: JSON.stringify({ records, datasetVersion: "student-lab-v1", testSize: 0.25 }) });
      setReport(result); onNotice("Experiment completed. Metrics were saved in the research registry.");
    } catch (exception) { setError(errorText(exception)); }
    finally { setBusy(false); }
  };
  return <>
    <div className="research-cards"><ResearchStat label="Evaluation protocol" value="Stratified holdout" note="Fixed seed · no training/test leakage" /><ResearchStat label="Compared models" value="3 classical models" note="Logistic Regression · Naive Bayes · Linear SVM" /><ResearchStat label="Dataset" value="Uploaded / student" note="Dataset source and license must be documented" /></div>
    <section className="panel experiment-form"><div className="panel-title"><span><small>CONTROLLED EXPERIMENT</small><b>Compare feedback sentiment classifiers</b></span><Activity size={17} /></div><p>Run a reproducible TF-IDF comparison over labeled text. Replace the included classroom-scale example data with appropriately licensed, consented research data before drawing conclusions.</p><label>JSON array of labeled text records<textarea value={recordsText} onChange={(event) => setRecordsText(event.target.value)} rows={11} spellCheck="false" /></label>{error && <div className="alert-error">{error}</div>}<button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? "Training & evaluating…" : "Run experiment"} <Zap size={14} /></button></section>
    {report && <section className="panel experiment-results"><div className="panel-title"><span><small>HOLDOUT EVALUATION · {report.datasetRows} ROWS</small><b>Algorithm comparison</b></span><span className="live-tag">EXPERIMENTAL</span></div><p className="experiment-warning">{report.limitations}</p><div className="experiment-metrics">{Object.entries(report.metrics || {}).map(([name, metrics]) => <article key={name}><span>{humanize(name)}</span><div className="metric-mini-grid">{[["Accuracy", metrics.accuracy], ["Precision", metrics.precisionMacro], ["Recall", metrics.recallMacro], ["F1 score", metrics.f1Macro]].map(([label, value]) => <div key={label}><small>{label}</small><b>{(Number(value) * 100).toFixed(1)}%</b></div>)}</div></article>)}</div></section>}
    <section className="panel data-panel"><div className="panel-title panel-title-pad"><span><small>REPRODUCIBLE RESULTS</small><b>Saved model experiments</b></span><span className="table-count">{experiments.length} experiments</span></div><DataTable headers={["EXPERIMENT", "DATASET", "ALGORITHM", "ACCURACY", "PRECISION", "RECALL", "F1"]} rows={experiments} empty="Run an experiment to persist algorithms, dataset versions and evaluation metrics." render={(row) => <tr key={row.id}><td>{row.name}</td><td>{row.datasetVersion}</td><td>{humanize(row.algorithm)}</td><td>{percent(row.accuracy)}</td><td>{percent(row.precisionScore)}</td><td>{percent(row.recallScore)}</td><td><b>{percent(row.f1Score)}</b></td></tr>} /></section>
  </>;
}

function ResearchStat({ label, value, note }) {
  return <article className="panel research-stat"><span>{label}</span><b>{value}</b><small>{note}</small></article>;
}

function OrganizationPage({ organizations, onNotice, onAddDepartment }) {
  const [departments, setDepartments] = useState([]);
  const [organization, setOrganization] = useState(organizations[0] || null);
  const [industry, setIndustry] = useState(organization?.industry || "");
  const [error, setError] = useState("");
  useEffect(() => { if (!organization && organizations.length) setOrganization(organizations[0]); }, [organization, organizations]);
  useEffect(() => { if (organization) setIndustry(organization.industry || ""); }, [organization]);
  useEffect(() => { request("/departments").then(setDepartments).catch(() => setDepartments([])); }, []);
  const saveOrganization = async (event) => {
    event.preventDefault();
    if (!organization) return;
    setError("");
    try { await request(`/organizations/${organization.id}`, { method: "PATCH", body: JSON.stringify({ industry, address: organization.address || "", contactEmail: organization.contactEmail || "" }) }); setOrganization({ ...organization, industry }); onNotice("Organization profile saved."); }
    catch (exception) { setError(errorText(exception)); }
  };
  return <><div className="organization-cards"><section className="panel org-profile"><div className="panel-title"><span><small>ORGANIZATION PROFILE</small><b>{organization?.name || "Organization not configured"}</b></span><Building2 size={17} /></div>{organization && <div className="org-identity"><span className="org-avatar org-avatar-large">{initials(organization.name)}</span><span><b>{organization.industry || "Industry not set"}</b><small>{organization.contactEmail || "No contact email"}</small><small>{organization.address || "Organization address not set"}</small></span></div>}<form onSubmit={saveOrganization} className="mini-edit-form"><label>Industry<input maxLength={120} value={industry} onChange={(event) => setIndustry(event.target.value)} placeholder="Organization sector" /></label>{error && <div className="alert-error">{error}</div>}<button className="btn btn-outline" disabled={!organization}>Update profile</button></form></section>
    <section className="panel data-panel"><div className="panel-title panel-title-pad"><span><small>ORGANIZATIONAL STRUCTURE</small><b>Departments</b></span><button className="btn btn-primary btn-small" onClick={onAddDepartment}><Plus size={14} />New department</button></div><DataTable headers={["DEPARTMENT", "DESCRIPTION", "EMPLOYEES"]} rows={departments} empty="Create departments to organize employee profiles and workforce reporting." render={(row) => <tr key={row.id}><td><b>{row.name}</b></td><td>{row.description}</td><td>{row.employeeCount}</td></tr>} /></section></div>
  </>;
}

function UsersPage({ rows, search, setSearch, onStatus }) {
  const filtered = searchRows(rows, search, ["name", "email", "role", "accountStatus"]);
  return <section className="panel data-panel"><TableToolbar count={filtered.length} placeholder="Search people and roles…" value={search} onChange={setSearch} /><DataTable headers={["ACCOUNT", "ACCESS ROLE", "STATUS", "CREATED", "ACCESS"]} rows={filtered} empty="No user accounts have been created." render={(row) => <tr key={row.id}><td><Identity name={row.name} secondary={row.email} /></td><td>{ROLES[row.role] || humanize(row.role)}</td><td><Status value={row.accountStatus} /></td><td>{dateLabel(row.createdAt)}</td><td><select className={`status-select status-${statusClass(row.accountStatus)}`} value={row.accountStatus} onChange={(event) => onStatus(row, event.target.value)} aria-label={`Set account access for ${row.name}`}><option value="ACTIVE">Active</option><option value="DISABLED">Disabled</option></select></td></tr>} /></section>;
}

function PoliciesPage({ rows }) {
  return <><div className="policy-notice"><ShieldCheck size={15} />Store approved policy documents in a managed, access-controlled location; this module stores secure HTTPS references only.</div><section className="panel data-panel"><DataTable headers={["POLICY", "CATEGORY", "LINK", "ADDED BY", "UPDATED"]} rows={rows} empty="No policy documents have been added to the organization library." render={(row) => <tr key={row.id}><td><b>{row.title}</b></td><td>{row.category}</td><td><a className="external-link" href={row.url} target="_blank" rel="noreferrer">Open document <ArrowUpRight size={13} /></a></td><td>{row.uploadedBy}</td><td>{dateLabel(row.uploadedAt)}</td></tr>} /></section></>;
}

function TableToolbar({ count, placeholder, value, onChange }) {
  return <div className="table-toolbar"><span className="table-count"><b>{count}</b> records</span><label className="search-control"><Search size={15} /><input placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} /></label></div>;
}

function DataTable({ headers, rows, render, empty, loading = false }) {
  if (loading) return <LoadingState />;
  if (!rows.length) return <EmptyState title="Nothing to show yet" text={empty || "New records will appear here as your organization uses the system."} />;
  return <div className="table-scroll"><table className="data-table"><thead><tr>{headers.map((header, index) => <th key={`${header}-${index}`}>{header}</th>)}</tr></thead><tbody>{rows.map(render)}</tbody></table></div>;
}

function Identity({ name, secondary }) {
  return <div className="identity-cell"><span className="avatar avatar-table">{initials(name)}</span><span><b>{name}</b><small>{secondary}</small></span></div>;
}

function Status({ value }) {
  return <span className={`status-chip status-${statusClass(value)}`}><i />{humanize(value)}</span>;
}

function humanize(value = "") {
  return String(value).toLowerCase().replaceAll("_", " ").replace(/\b[a-z]/g, (character) => character.toUpperCase());
}

function percent(value) {
  return value === null || value === undefined ? "—" : `${(Number(value) * 100).toFixed(1)}%`;
}

function searchRows(rows, query, fields) {
  const normalized = query.trim().toLowerCase();
  return normalized ? rows.filter((row) => fields.some((field) => String(row[field] ?? "").toLowerCase().includes(normalized))) : rows;
}

function LoadingState() {
  return <div className="loading-state"><span className="spinner" />Loading organization data…</div>;
}

function EmptyState({ title, text }) {
  return <div className="empty-state"><span><ClipboardList size={20} /></span><b>{title}</b><p>{text}</p></div>;
}

function ModuleModal({ modal, user, onClose, onSubmit, busy, onNotice }) {
  const [departments, setDepartments] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [skills, setSkills] = useState([]);
  const [resumes, setResumes] = useState(modal.row?.resumes || []);
  const [error, setError] = useState("");
  const [jsonText, setJsonText] = useState("");
  const [form, setForm] = useState(initialForm(modal));
  useEffect(() => {
    if (["employee", "employeeEdit", "job", "workforce", "department", "course", "feedback", "apply"].includes(modal.module)) request("/departments").then(setDepartments).catch(() => {});
    if (modal.module === "department") request("/organizations").then(setOrganizations).catch(() => {});
    if (["course", "assessment"].includes(modal.module)) request("/skills").then(setSkills).catch(() => {});
    if (modal.module === "apply") request("/resumes").then(setResumes).catch(() => {});
  }, [modal.module]);
  if (modal.result !== undefined && modal.title) {
    if (modal.title === "New fairness audit") return <FairnessAuditDialog onClose={onClose} onNotice={onNotice} />;
    return <Dialog title={modal.title} onClose={onClose} wide><div className="result-json"><pre>{JSON.stringify(modal.result, null, 2)}</pre></div><div className="modal-actions"><button className="btn btn-primary" onClick={onClose}>Close report</button></div></Dialog>;
  }
  const fields = formFields(modal, departments, organizations, skills, resumes, user);
  const submit = async (event) => {
    event.preventDefault(); setError("");
    try {
      if (modal.module === "apply") {
        if (!form.resumeId) throw new Error("Choose one of your uploaded resumes.");
        await onSubmit("/applications", "POST", { jobId: modal.row.id, resumeId: Number(form.resumeId) }, "Job application submitted successfully.");
        return;
      }
      if (modal.module === "interview") {
        await onSubmit("/interviews", "POST", { ...form, applicationId: modal.row.id }, "Interview scheduled and candidate notified.");
        return;
      }
      if (modal.module === "workforce") {
        await onSubmit("/workforce/records", "POST", { ...form, departmentId: Number(form.departmentId), employeeCount: Number(form.employeeCount), requiredCount: Number(form.requiredCount) }, "Workforce record saved.");
        return;
      }
      if (modal.module === "employee") {
        await onSubmit("/employees", "POST", { ...form, departmentId: Number(form.departmentId) || null }, "Employee account and profile created.");
        return;
      }
      if (modal.module === "employeeEdit") {
        await onSubmit(`/employees/${modal.row.id}`, "PATCH", form, "Employee profile updated.");
        return;
      }
      if (modal.module === "department") {
        await onSubmit("/departments", "POST", { ...form, organizationId: Number(form.organizationId) }, "Department added to the organization.");
        return;
      }
      if (modal.module === "course") {
        await onSubmit("/training/courses", "POST", { ...form, skillId: Number(form.skillId), durationHours: Number(form.durationHours) }, "Training course added.");
        return;
      }
      if (modal.module === "user") {
        await onSubmit("/users", "POST", { ...form, departmentId: Number(form.departmentId) || null }, "Account created with role-based access.");
        return;
      }
      if (modal.module === "job") {
        await onSubmit("/jobs", "POST", { ...form, departmentId: Number(form.departmentId) || null, minimumExperience: Number(form.minimumExperience), vacancies: Number(form.vacancies) }, "Job vacancy published.");
        return;
      }
      if (modal.module === "policy") {
        await onSubmit("/policies", "POST", form, "Policy document reference added.");
        return;
      }
      if (modal.module === "survey") {
        await onSubmit("/surveys", "POST", form, "Employee survey created.");
        return;
      }
      if (modal.module === "feedback") {
        await onSubmit("/feedback", "POST", { ...form, departmentId: Number(form.departmentId) }, "Feedback submitted.");
      }
    } catch (exception) { setError(errorText(exception)); }
  };
  const title = modal.module === "employee" ? "Add employee profile" : modal.module === "job" ? "Create vacancy" : modal.module === "workforce" ? "Record workforce history" : modal.module === "department" ? "Add department" : modal.module === "course" ? "Create learning course" : modal.module === "user" ? "Create account" : modal.module === "policy" ? "Add policy document" : modal.module === "survey" ? "Create employee survey" : modal.module === "interview" ? "Schedule interview" : modal.module === "apply" ? `Apply · ${modal.row.title}` : modal.module === "employeeEdit" ? `Update · ${modal.row.name}` : "Share employee feedback";
  return <Dialog title={title} onClose={onClose}>
    {modal.module === "apply" && <div className="match-advisory"><ShieldCheck size={15} />AI similarity is advisory, explainable text comparison only. HR makes application decisions.</div>}
    <form className="modal-form" onSubmit={submit}>{fields.map((field) => <Field key={field.name} field={field} value={form[field.name] ?? ""} setValue={(value) => setForm((current) => ({ ...current, [field.name]: value }))} />)}
      {error && <div className="alert-error"><AlertTriangle size={14} />{error}</div>}
      <div className="modal-actions"><button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : modal.module === "apply" ? "Submit application" : modal.module === "interview" ? "Schedule interview" : "Save record"}<ArrowRight size={14} /></button></div>
    </form>
  </Dialog>;
}

function initialForm(modal) {
  const defaults = {
    employee: { name: "", email: "", phone: "", password: "", departmentId: "", designation: "", employeeCode: "", joiningDate: toDateInput(new Date()) },
    employeeEdit: { departmentId: "", designation: "", employmentStatus: "ACTIVE", joiningDate: "" },
    job: { title: "", description: "", requiredSkills: "", minimumExperience: "0", educationRequirement: "", vacancies: "1", departmentId: "", closingDate: "" },
    workforce: { departmentId: "", reportingPeriod: toDateInput(new Date()), employeeCount: "", requiredCount: "" },
    department: { organizationId: "", name: "", description: "" },
    course: { title: "", description: "", skillId: "", difficulty: "BEGINNER", durationHours: "4", url: "" },
    user: { name: "", email: "", phone: "", password: "", role: "HR_MANAGER", departmentId: "", designation: "" },
    policy: { title: "", category: "HR policy", url: "" },
    survey: { title: "", description: "", startDate: toDateInput(new Date()), endDate: toDateInput(new Date(Date.now() + 14 * 86400000)), status: "OPEN" },
    interview: { interviewDate: "", mode: "ONLINE", reviewerNotes: "" },
    apply: { resumeId: "" },
    feedback: { category: "Workplace", text: "", anonymous: false, departmentId: "" },
  };
  const form = { ...(defaults[modal.module] || {}), ...(modal.row || {}) };
  if (modal.module === "employeeEdit" && modal.row?.joiningDate) form.joiningDate = toDateInput(modal.row.joiningDate);
  return form;
}

function formFields(modal, departments, organizations, skills, resumes, user) {
  const options = (rows, key = "name", label = "name") => rows.map((row) => [row[key], row[label]]);
  const fields = {
    employee: [
      text("name", "Full name", { required: true }),
      text("email", "Work email", { type: "email", required: true }),
      text("password", "Temporary password", { type: "password", required: true, hint: "At least 10 characters" }),
      text("phone", "Phone number"),
      select("departmentId", "Department", options(departments)),
      text("designation", "Job title", { required: true }),
      text("employeeCode", "Employee ID", { hint: "Leave blank to auto-generate" }),
      text("joiningDate", "Start date", { type: "date" }),
    ],
    employeeEdit: [
      select("departmentId", "Department", options(departments)),
      text("designation", "Job title", { required: true }),
      select("employmentStatus", "Employment status", [["ACTIVE", "Active"], ["ON_LEAVE", "On leave"], ["INACTIVE", "Inactive"]], true),
      text("joiningDate", "Start date", { type: "date" }),
    ],
    job: [
      text("title", "Job title", { required: true }),
      select("departmentId", "Department", options(departments)),
      textarea("description", "Role description", { required: true, hint: "At least 20 characters" }),
      textarea("requiredSkills", "Required skills", { required: true, hint: "Separate skills with commas" }),
      text("minimumExperience", "Minimum years of experience", { type: "number", min: 0, max: 999.9 }),
      text("educationRequirement", "Education requirement"),
      text("vacancies", "Number of positions", { type: "number", min: 1, max: 1000 }),
      text("closingDate", "Closing date", { type: "date" }),
    ],
    workforce: [select("departmentId", "Department", options(departments), true), text("reportingPeriod", "Reporting period", { type: "date", required: true }), text("employeeCount", "Employees at this period", { type: "number", min: 0, required: true }), text("requiredCount", "Required workforce", { type: "number", min: 0, required: true })],
    department: [select("organizationId", "Organization", options(organizations), true), text("name", "Department name", { required: true }), textarea("description", "Description")],
    course: [text("title", "Course title", { required: true }), textarea("description", "Course description", { required: true }), select("skillId", "Skill addressed", skills.map((row) => [row.id, row.name]), true), select("difficulty", "Difficulty", [["BEGINNER", "Beginner"], ["INTERMEDIATE", "Intermediate"], ["ADVANCED", "Advanced"]]), text("durationHours", "Duration (hours)", { type: "number", min: .5, max: 9999.9 }), text("url", "Learning resource URL", { type: "url" })],
    user: [text("name", "Full name", { required: true }), text("email", "Email address", { type: "email", required: true }), text("password", "Temporary password", { type: "password", required: true, hint: "At least 10 characters" }), text("phone", "Phone number"), select("role", "Access role", [["HR_MANAGER", "HR manager"], ["EMPLOYEE", "Employee"], ["APPLICANT", "Job applicant"]], true), select("departmentId", "Department (employees)", options(departments)), text("designation", "Job title (employees)")],
    policy: [text("title", "Policy title", { required: true }), text("category", "Category", { required: true }), text("url", "Document URL", { type: "url", required: true, hint: "HTTPS only" })],
    survey: [text("title", "Survey title", { required: true }), textarea("description", "Description"), text("startDate", "Opening date", { type: "date", required: true }), text("endDate", "Closing date", { type: "date", required: true }), select("status", "Status", [["DRAFT", "Draft"], ["OPEN", "Open"], ["CLOSED", "Closed"]])],
    interview: [text("interviewDate", "Interview date and time", { type: "datetime-local", required: true }), select("mode", "Interview mode", [["ONLINE", "Online"], ["IN_PERSON", "In person"], ["PHONE", "Phone"]]), textarea("reviewerNotes", "Candidate information")],
    apply: [select("resumeId", "Choose a resume", resumes.map((row) => [row.id, `${row.fileName} · ${dateLabel(row.uploadedAt)}`]), true)],
    feedback: [select("category", "Feedback topic", [["Workplace", "Workplace"], ["Learning", "Learning"], ["Management", "Management"], ["Inclusion", "Inclusion"], ["Workload", "Workload"], ["Other", "Other"]]), select("departmentId", "Department", options(departments), true), textarea("text", "Feedback", { required: true }), { name: "anonymous", label: "Submit anonymously", type: "checkbox" }],
  };
  return fields[modal.module] || [];
}

const text = (name, label, options = {}) => ({ name, label, type: options.type || "text", required: Boolean(options.required), hint: options.hint, min: options.min, max: options.max });
const textarea = (name, label, options = {}) => ({ name, label, type: "textarea", required: Boolean(options.required), hint: options.hint });
const select = (name, label, options, required = false) => ({ name, label, type: "select", options, required });

function Field({ field, value, setValue }) {
  if (field.type === "checkbox") return <label className="checkbox-label"><input type="checkbox" checked={Boolean(value)} onChange={(event) => setValue(event.target.checked)} />{field.label}</label>;
  if (field.type === "textarea") return <label className="form-field form-field-wide">{field.label}<textarea required={field.required} rows={3} value={value} onChange={(event) => setValue(event.target.value)} maxLength={10000} />{field.hint && <small>{field.hint}</small>}</label>;
  if (field.type === "select") return <label className="form-field">{field.label}<select required={field.required} value={value} onChange={(event) => setValue(event.target.value)}><option value="">Select an option</option>{field.options.map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>;
  return <label className="form-field">{field.label}<input required={field.required} type={field.type} min={field.min} max={field.max} minLength={field.type === "password" ? 10 : undefined} value={value} onChange={(event) => setValue(event.target.value)} />{field.hint && <small>{field.hint}</small>}</label>;
}

function Dialog({ title, onClose, children, wide = false }) {
  return <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className={`dialog ${wide ? "dialog-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}><div className="dialog-header"><div><span className="page-kicker"><span />AI·HR NEXUS</span><h2>{title}</h2></div><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></div>{children}</section></div>;
}

function FairnessAuditDialog({ onClose, onNotice }) {
  const defaultGroups = [
    { group: "Group A (approved audit dataset)", labels: [1, 0, 1, 0, 1, 0], predictions: [1, 0, 1, 1, 1, 0] },
    { group: "Group B (approved audit dataset)", labels: [1, 0, 1, 0, 1, 0], predictions: [1, 0, 0, 1, 1, 0] },
  ];
  const [textValue, setTextValue] = useState(JSON.stringify(defaultGroups, null, 2));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const run = async (event) => {
    event.preventDefault(); setError(""); setBusy(true);
    try { const groups = JSON.parse(textValue); const output = await request("/ai/fairness-audit", { method: "POST", body: JSON.stringify({ name: "Research group-metric audit", groups }) }); setResult(output); onNotice("Fairness audit metrics saved for authorized review."); }
    catch (exception) { setError(errorText(exception)); }
    finally { setBusy(false); }
  };
  return <Dialog title="Controlled fairness audit" onClose={onClose} wide><div className="audit-warning"><AlertTriangle size={16} /><span><b>Research use only</b><small>Use only approved, de-identified audit data. Group attributes are never used to score applicants. Differences are not conclusive proof of bias.</small></span></div><form className="modal-form" onSubmit={run}><label className="form-field form-field-wide">JSON groups with binary ground-truth labels and model predictions<textarea rows={10} spellCheck="false" value={textValue} onChange={(event) => setTextValue(event.target.value)} /></label>{error && <div className="alert-error">{error}</div>}<div className="modal-actions"><button type="button" className="btn btn-outline" onClick={onClose}>Close</button><button className="btn btn-primary" disabled={busy}>{busy ? "Calculating…" : "Calculate group metrics"}<ArrowRight size={14} /></button></div></form>{result && <div className="audit-result"><div className="audit-differences"><span>Selection-rate difference <b>{result.selectionRateDifference}</b></span><span>True-positive-rate difference <b>{result.truePositiveRateDifference ?? "N/A"}</b></span></div><pre>{JSON.stringify(result.metrics, null, 2)}</pre><p>{result.auditNotice}</p></div>}</Dialog>;
}

