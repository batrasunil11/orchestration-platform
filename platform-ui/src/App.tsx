import { useState } from 'react';
import { AppBar, Box, Tab, Tabs, Toolbar, Typography } from '@mui/material';
import { ProcessEditor } from './modeler/ProcessEditor';
import { RulesEditor } from './modeler/RulesEditor';
import { WorkQueue } from './tasks/WorkQueue';

const TABS = ['Process', 'Rules', 'Work queue'];

export function App() {
  const [tab, setTab] = useState(0);

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="static">
        <Toolbar variant="dense">
          <Typography variant="h6" sx={{ mr: 4 }}>
            Orchestration Platform
          </Typography>
          <Tabs value={tab} onChange={(_, value) => setTab(value)} textColor="inherit" indicatorColor="secondary">
            {TABS.map((label) => (
              <Tab key={label} label={label} />
            ))}
          </Tabs>
        </Toolbar>
      </AppBar>
      <Box sx={{ flexGrow: 1, minHeight: 0, p: 2 }}>
        {tab === 0 && <ProcessEditor />}
        {tab === 1 && <RulesEditor />}
        {tab === 2 && <WorkQueue />}
      </Box>
    </Box>
  );
}
