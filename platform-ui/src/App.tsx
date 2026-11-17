import { useCallback, useEffect, useState } from 'react';
import { AppBar, Box, MenuItem, Paper, Snackbar, Stack, Tab, Tabs, TextField, Toolbar, Typography } from '@mui/material';
import { BrowserRouter, Link as RouterLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router';
import { DEFAULT_PROJECT, groupLabel } from '@orchestration/client';
import { PlatformProvider, type FormEvent } from '@orchestration/forms';
import { InboxPage } from './tasks/InboxPage';
import { StartCase } from './tasks/StartCase';
import { ProcessEditor } from './modeler/ProcessEditor';
import { RulesEditor } from './modeler/RulesEditor';
import { FormsPage } from './forms/FormsPage';
import { DashboardPage } from './dashboard/DashboardPage';
import { DashboardSettingsPage } from './dashboard/DashboardSettingsPage';
import { ModelsPage } from './models/ModelsPage';
import { DataPage } from './data/DataPage';
import { PoliciesPage } from './policies/PoliciesPage';
import { PERSONAS, type Persona } from './personas';
import { client } from './client';
import { loadDirectory, personasFrom } from './directory';
import { APP_COMPONENTS } from './appComponents';
import { ProjectProvider, ROLE_LABELS, useProject, useProjectPath } from './project/ProjectContext';
import { ProjectSwitcher } from './project/ProjectSwitcher';
import { ProjectsPage } from './project/ProjectsPage';

/** The tabs: label, first path segment under /p/:project, and whether the page needs the full height */
const TABS: { label: string; path: string; editor?: boolean }[] = [
  { label: 'Inbox', path: 'inbox' },
  { label: 'Start', path: 'start' },
  { label: 'Process', path: 'process', editor: true },
  { label: 'Rules', path: 'rules', editor: true },
  { label: 'Forms', path: 'forms', editor: true },
  { label: 'Data', path: 'data', editor: true },
  { label: 'Policies', path: 'policies' },
  { label: 'Dashboard', path: 'dashboard' },
  { label: 'Models', path: 'models' }
];

const PERSONA_KEY = 'platform.persona';
/** The persona is per browser tab (sessionStorage), like the project is per URL: two tabs, two people */
const rememberedPersona = () => {
  try {
    return window.sessionStorage.getItem(PERSONA_KEY) ?? PERSONAS[0].id;
  } catch {
    return PERSONAS[0].id;
  }
};

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to={`/p/${DEFAULT_PROJECT}/inbox`} replace />} />
        <Route path="/p/:project" element={<Shell />}>
          <Route index element={<Navigate to="inbox" replace />} />
          <Route path="inbox/:taskId?" element={<InboxPage />} />
          <Route path="start/:processKey?" element={<StartCase />} />
          <Route path="process/:key?" element={<ProcessRoute />} />
          <Route path="rules/:key?" element={<RulesRoute />} />
          <Route path="forms/:key?" element={<FormsRoute />} />
          <Route path="data/:tab?" element={<DataRoute />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="dashboard/:processKey" element={<DashboardPage />} />
          <Route path="dashboard/:processKey/settings" element={<DashboardSettingsPage />} />
          <Route path="dashboard/:processKey/cases/:caseId" element={<DashboardPage />} />
          <Route path="dashboard/cases/:caseId" element={<DashboardPage />} />
          <Route path="policies/:policyKey?/:versionId?" element={<PoliciesPage />} />
          <Route path="models" element={<ModelsRoute />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="*" element={<Navigate to="inbox" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

/** The frame of every page: header with tabs, project and persona; the page itself in the outlet */
function Shell() {
  const [personas, setPersonas] = useState<Persona[]>(PERSONAS);
  const [personaId, setPersonaId] = useState(rememberedPersona);
  // People come from the engine's directory; the bundled list is the fallback until it answers
  useEffect(() => {
    loadDirectory().then((d) => d.users.length && setPersonas(personasFrom(d.users)));
  }, []);
  const persona = personas.find((p) => p.id === personaId) ?? personas[0];
  const choosePersona = (id: string) => {
    setPersonaId(id);
    try {
      window.sessionStorage.setItem(PERSONA_KEY, id);
    } catch {
      // private mode: the choice lasts for this page only
    }
  };
  // What forms tell the application: here, the platform just shows it (an application would act on it)
  const [formEvent, setFormEvent] = useState<string | null>(null);
  const onFormEvent = useCallback((e: FormEvent) => {
    if (e.type === 'action') setFormEvent(`The form says "${e.name}" with ${Object.keys(e.values).length} value(s). An application embedding this form would act on it.`);
    if (e.type === 'component') setFormEvent(`Component ${e.name} says: ${JSON.stringify(e.payload)}`);
  }, []);

  return (
    <ProjectProvider persona={persona}>
      <PlatformProvider client={client} components={APP_COMPONENTS} onEvent={onFormEvent}>
        <Snackbar open={formEvent !== null} autoHideDuration={6000} onClose={() => setFormEvent(null)} message={formEvent} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} slotProps={{ content: { 'data-testid': 'form-event' } as Record<string, unknown> }} />
        <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
          <Header personas={personas} personaId={persona.id} onPersona={choosePersona} />
          <Page />
        </Box>
      </PlatformProvider>
    </ProjectProvider>
  );
}

function Header({ personas, personaId, onPersona }: { personas: Persona[]; personaId: string; onPersona: (id: string) => void }) {
  const location = useLocation();
  const path = useProjectPath();
  const { me } = useProject();
  const section = location.pathname.split('/')[3] ?? 'inbox';
  const current = TABS.findIndex((t) => t.path === section);
  return (
    <AppBar position="static">
      <Toolbar variant="dense" sx={{ gap: 2 }}>
        <Typography variant="h6" sx={{ mr: 1, whiteSpace: 'nowrap' }}>
          Orchestration Platform
        </Typography>
        <ProjectSwitcher />
        <Tabs value={current === -1 ? false : current} textColor="inherit" indicatorColor="secondary" sx={{ flexGrow: 1 }}>
          {TABS.map((t) => (
            <Tab key={t.path} label={t.label} component={RouterLink} to={path(t.path)} />
          ))}
        </Tabs>
        <TextField
          select
          size="small"
          value={personaId}
          onChange={(e) => onPersona(e.target.value)}
          variant="outlined"
          sx={{
            minWidth: 230,
            '& .MuiInputBase-root': { color: 'inherit', bgcolor: 'rgba(255,255,255,0.12)' },
            '& .MuiSvgIcon-root': { color: 'inherit' },
            '& fieldset': { border: 0 }
          }}
          data-testid="persona-switcher"
          slotProps={{ select: { renderValue: (v) => `${personas.find((p) => p.id === v)?.name ?? v} · ${personas.find((p) => p.id === v)?.role ?? ''}` } }}
        >
          {personas.map((p) => (
            <MenuItem key={p.id} value={p.id}>
              <Stack sx={{ minWidth: 0 }}>
                <span>
                  {p.name} · {p.role}
                </span>
                <Typography variant="caption" color="text.secondary">
                  {p.id === me.id || (p.id === 'everyone' && me.id === null) ? `${ROLE_LABELS[me.role]} · ` : p.authoring ? `${ROLE_LABELS[p.authoring]} · ` : ''}
                  {p.groups.length ? p.groups.map((g) => groupLabel(g)).join(', ') : 'every queue'}
                </Typography>
              </Stack>
            </MenuItem>
          ))}
        </TextField>
      </Toolbar>
    </AppBar>
  );
}

function Page() {
  const location = useLocation();
  const { project } = useProject();
  const section = location.pathname.split('/')[3] ?? 'inbox';
  const editor = TABS.find((t) => t.path === section)?.editor ?? false;
  return (
    <Box sx={{ flexGrow: 1, minHeight: 0, p: 2, overflow: editor ? 'hidden' : 'auto' }}>
      {/* keyed by project: every page starts afresh in another project, nothing fetched for one lingers in the next */}
      <Outlet key={project.key} />
    </Box>
  );
}

/* ------------------------------ pages bound to their URL ------------------------------ */

function ProcessRoute() {
  const { key } = useParams();
  const navigate = useNavigate();
  const path = useProjectPath();
  return (
    <ProcessEditor
      initialKey={key}
      onModelChange={(k) => k !== key && navigate(path(`process/${encodeURIComponent(k)}`), { replace: true })}
      onOpenDecision={(k) => navigate(path(`rules/${encodeURIComponent(k)}`))}
      onOpenForm={(k) => navigate(path(`forms/${encodeURIComponent(k)}`))}
    />
  );
}

function RulesRoute() {
  const { key } = useParams();
  const navigate = useNavigate();
  const path = useProjectPath();
  return <RulesEditor initialKey={key} onModelChange={(k) => k !== key && navigate(path(`rules/${encodeURIComponent(k)}`), { replace: true })} />;
}

function FormsRoute() {
  const { key } = useParams();
  const navigate = useNavigate();
  const path = useProjectPath();
  return <FormsPage initialKey={key} onModelChange={(k) => k !== key && navigate(path(`forms/${encodeURIComponent(k)}`), { replace: true })} />;
}

function DataRoute() {
  const { tab } = useParams();
  const navigate = useNavigate();
  const path = useProjectPath();
  return (
    <Paper variant="outlined" sx={{ height: '100%', overflow: 'hidden' }}>
      <DataPage tab={tab === 'connectors' ? 'connectors' : 'sources'} onTab={(t) => navigate(path(`data/${t}`), { replace: true })} />
    </Paper>
  );
}

function ModelsRoute() {
  const navigate = useNavigate();
  const path = useProjectPath();
  return <ModelsPage onOpen={(type, key) => navigate(path(`${type === 'DMN' ? 'rules' : type === 'FORM' ? 'forms' : 'process'}/${encodeURIComponent(key)}`))} />;
}
