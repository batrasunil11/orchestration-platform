// The Data tab: data sources (what form controls pick from) and connectors (what process steps call).
import { useState } from 'react';
import { Box, Tab, Tabs } from '@mui/material';
import { LookupsPage } from './LookupsPage';
import { ConnectorsPage } from './ConnectorsPage';

export function DataPage() {
  const [tab, setTab] = useState(0);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', px: 1 }} data-testid="data-tabs">
        <Tab label="Data sources" />
        <Tab label="Connectors" />
      </Tabs>
      <Box sx={{ flex: 1, minHeight: 0 }}>{tab === 0 ? <LookupsPage /> : <ConnectorsPage />}</Box>
    </Box>
  );
}
