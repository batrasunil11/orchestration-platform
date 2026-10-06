// The application: a navigation rail with My work, Start and one page per configured process; the case
// and task pages have URLs of their own. Everything on these pages comes from the platform's libraries.
import { useState } from 'react';
import { AppBar, Box, Divider, Drawer, List, ListItemButton, ListItemIcon, ListItemText, MenuItem, TextField, Toolbar, Typography } from '@mui/material';
import InboxIcon from '@mui/icons-material/InboxOutlined';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutlineOutlined';
import DashboardIcon from '@mui/icons-material/DashboardOutlined';
import { Link as RouterLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import config from './app.config';
import { AppPlatform } from './platform';
import { CasePage } from './pages/CasePage';
import { ClientPage } from './pages/ClientPage';
import { ProcessPage } from './pages/ProcessPage';
import { StartPage } from './pages/StartPage';
import { TaskPage } from './pages/TaskPage';
import { WorkPage } from './pages/WorkPage';

const RAIL = 240;

/** Users of the demo directory to switch between until login exists */
const USERS = [
  { id: 'credit-analyst', label: 'Omar · Credit analyst' },
  { id: 'director', label: 'Chen · Credit director' },
  { id: 'md', label: 'Aisha · Managing director' },
  { id: 'rm', label: 'Dana · Relationship manager' },
  { id: 'analyst', label: 'Priya · KYC analyst' },
  { id: 'senior', label: 'Marcus · Senior KYC officer' }
];

export function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState(config.user());
  const chooseUser = (id: string) => {
    window.sessionStorage.setItem('app.user', id);
    setUser(id);
  };
  // the client is made from the config; a new user means a new client, so the config carries the current one
  const live = { ...config, user: () => user };

  return (
    <AppPlatform key={user} config={live} navigate={navigate}>
      <Box sx={{ display: 'flex', minHeight: '100vh' }}>
        <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
          <Toolbar variant="dense" sx={{ gap: 2 }}>
            <Typography variant="h6" sx={{ flexGrow: 1 }}>
              {config.title}
            </Typography>
            <TextField select size="small" value={user ?? ''} onChange={(e) => chooseUser(e.target.value)} sx={{ minWidth: 240, '& .MuiInputBase-root': { color: 'inherit', bgcolor: 'rgba(255,255,255,0.12)' }, '& .MuiSvgIcon-root': { color: 'inherit' }, '& fieldset': { border: 0 } }} data-testid="user-switcher">
              {USERS.map((u) => (
                <MenuItem key={u.id} value={u.id}>
                  {u.label}
                </MenuItem>
              ))}
            </TextField>
          </Toolbar>
        </AppBar>
        <Drawer variant="permanent" sx={{ width: RAIL, flexShrink: 0, '& .MuiDrawer-paper': { width: RAIL, boxSizing: 'border-box' } }}>
          <Toolbar variant="dense" />
          <List dense>
            <NavItem to="/" icon={<InboxIcon />} label="My work" selected={location.pathname === '/' || location.pathname.startsWith('/tasks')} />
            <NavItem to="/start" icon={<AddCircleOutlineIcon />} label="Start a request" selected={location.pathname.startsWith('/start')} />
            <Divider sx={{ my: 1 }} />
            <Typography variant="overline" color="text.secondary" sx={{ px: 2 }}>
              Processes
            </Typography>
            {config.processes.map((p) => (
              <NavItem key={p.key} to={`/processes/${p.key}`} icon={<DashboardIcon />} label={p.label} selected={location.pathname.startsWith(`/processes/${p.key}`)} />
            ))}
          </List>
        </Drawer>
        <Box component="main" sx={{ flexGrow: 1, p: 3, minWidth: 0 }}>
          <Toolbar variant="dense" />
          <Routes>
            <Route path="/" element={<WorkPage />} />
            <Route path="/tasks/:taskId" element={<TaskPage />} />
            <Route path="/start/:processKey?" element={<StartPage />} />
            <Route path="/processes/:processKey" element={<ProcessPage />} />
            <Route path="/processes/:processKey/cases/:caseId" element={<ProcessPage />} />
            <Route path="/cases/:caseId" element={<CasePage />} />
            <Route path="/clients/:clientId" element={<ClientPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Box>
      </Box>
    </AppPlatform>
  );
}

function NavItem({ to, icon, label, selected }: { to: string; icon: React.ReactNode; label: string; selected: boolean }) {
  return (
    <ListItemButton component={RouterLink} to={to} selected={selected}>
      <ListItemIcon sx={{ minWidth: 36 }}>{icon}</ListItemIcon>
      <ListItemText primary={label} />
    </ListItemButton>
  );
}
