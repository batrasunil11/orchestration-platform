import { useCallback, useEffect, useState } from 'react';
import { AppBar, Box, MenuItem, Paper, Snackbar, Tab, Tabs, TextField, Toolbar, Typography } from '@mui/material';
import { Inbox } from './tasks/Inbox';
import { StartCase } from './tasks/StartCase';
import { ProcessEditor } from './modeler/ProcessEditor';
import { RulesEditor } from './modeler/RulesEditor';
import { FormsPage } from './forms/FormsPage';
import { Dashboard } from './dashboard/Dashboard';
import { ModelsPage } from './models/ModelsPage';
import { DataPage } from './data/DataPage';
import { PERSONAS, type Persona } from './personas';
import { PlatformProvider, type FormEvent } from '@orchestration/forms';
import { client } from './client';
import { loadDirectory, personasFrom } from './directory';
import { APP_COMPONENTS } from './appComponents';

const TABS = ['Inbox', 'Start', 'Process', 'Rules', 'Forms', 'Data', 'Dashboard', 'Models'];
const EDITOR_TABS = new Set([2, 3, 4, 5]);

export function App() {
  const [tab, setTab] = useState(0);
  const [personas, setPersonas] = useState<Persona[]>(PERSONAS);
  const [personaId, setPersonaId] = useState(PERSONAS[0].id);
  // People come from the engine's directory; the bundled list is the fallback until it answers
  useEffect(() => {
    loadDirectory().then((d) => d.users.length && setPersonas(personasFrom(d.users)));
  }, []);
  // Models to show first when another screen asks to open one
  const [rulesKey, setRulesKey] = useState<string | undefined>();
  const [processKey, setProcessKey] = useState<string | undefined>();
  const [formKey, setFormKey] = useState<string | undefined>();
  const persona = personas.find((p) => p.id === personaId) ?? personas[0];
  // The current user, for the engine (who started a case, who picked a task up)
  useEffect(() => {
    client.setUser(persona.id === 'everyone' ? null : persona.id);
  }, [persona.id]);
  // What forms tell the application: here, the platform just shows it (an application would act on it)
  const [formEvent, setFormEvent] = useState<string | null>(null);
  const onFormEvent = useCallback((e: FormEvent) => {
    if (e.type === 'action') setFormEvent(`The form says "${e.name}" with ${Object.keys(e.values).length} value(s). An application embedding this form would act on it.`);
    if (e.type === 'component') setFormEvent(`Component ${e.name} says: ${JSON.stringify(e.payload)}`);
  }, []);

  return (
    <PlatformProvider client={client} components={APP_COMPONENTS} onEvent={onFormEvent}>
      <Snackbar open={formEvent !== null} autoHideDuration={6000} onClose={() => setFormEvent(null)} message={formEvent} data-testid="form-event" anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
      <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
        <AppBar position="static">
          <Toolbar variant="dense" sx={{ gap: 2 }}>
            <Typography variant="h6" sx={{ mr: 2 }}>
              Orchestration Platform
            </Typography>
            <Tabs value={tab} onChange={(_, value) => setTab(value)} textColor="inherit" indicatorColor="secondary" sx={{ flexGrow: 1 }}>
              {TABS.map((label) => (
                <Tab key={label} label={label} />
              ))}
            </Tabs>
            <TextField
              select
              size="small"
              value={personaId}
              onChange={(e) => setPersonaId(e.target.value)}
              variant="outlined"
              sx={{
                minWidth: 230,
                '& .MuiInputBase-root': {
                  color: 'inherit',
                  bgcolor: 'rgba(255,255,255,0.12)'
                },
                '& .MuiSvgIcon-root': { color: 'inherit' },
                '& fieldset': { border: 0 }
              }}
            >
              {personas.map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name} · {p.role}
                </MenuItem>
              ))}
            </TextField>
          </Toolbar>
        </AppBar>
        <Box
          sx={{
            flexGrow: 1,
            minHeight: 0,
            p: 2,
            overflow: EDITOR_TABS.has(tab) ? 'hidden' : 'auto'
          }}
        >
          {tab === 0 && <Inbox persona={persona} />}
          {tab === 1 && <StartCase />}
          {tab === 2 && (
            <ProcessEditor
              initialKey={processKey}
              onOpenDecision={(key) => {
                setRulesKey(key);
                setTab(3);
              }}
              onOpenForm={(key) => {
                setFormKey(key);
                setTab(4);
              }}
            />
          )}
          {tab === 3 && <RulesEditor initialKey={rulesKey} />}
          {tab === 4 && <FormsPage initialKey={formKey} />}
          {tab === 5 && (
            <Paper variant="outlined" sx={{ height: '100%', overflow: 'hidden' }}>
              <DataPage />
            </Paper>
          )}
          {tab === 6 && <Dashboard persona={persona} />}
          {tab === 7 && (
            <ModelsPage
              onOpen={(type, key) => {
                if (type === 'DMN') {
                  setRulesKey(key);
                  setTab(3);
                } else if (type === 'FORM') {
                  setFormKey(key);
                  setTab(4);
                } else {
                  setProcessKey(key);
                  setTab(2);
                }
              }}
            />
          )}
        </Box>
      </Box>
    </PlatformProvider>
  );
}
