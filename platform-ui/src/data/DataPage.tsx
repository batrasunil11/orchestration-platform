// The Data tab: data sources (what form controls pick from) and connectors (what process steps call).
import { Box, Tab, Tabs } from '@mui/material';
import { LookupsPage } from './LookupsPage';
import { ConnectorsPage } from './ConnectorsPage';

export type DataTab = 'sources' | 'connectors';

export function DataPage({ tab, onTab }: { tab: DataTab; onTab: (tab: DataTab) => void }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Tabs value={tab} onChange={(_, v) => onTab(v as DataTab)} sx={{ borderBottom: 1, borderColor: 'divider', px: 1 }} data-testid="data-tabs">
        <Tab label="Data sources" value="sources" />
        <Tab label="Connectors" value="connectors" />
      </Tabs>
      <Box sx={{ flex: 1, minHeight: 0 }}>{tab === 'sources' ? <LookupsPage /> : <ConnectorsPage />}</Box>
    </Box>
  );
}
