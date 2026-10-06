// The case detail in a drawer at the right, as the Dashboard shows it.
import { Drawer } from '@mui/material';
import type { DirectoryUser, FormDefinition } from '@orchestration/client';
import { CaseDetail } from './CaseDetail';
import type { CaseRow } from './caseModel';
import type { Viewer } from './viewer';

export interface CaseDetailDrawerProps {
  row: CaseRow | null;
  viewer: Viewer;
  people?: DirectoryUser[];
  fallbackForms?: FormDefinition[];
  onChanged: () => Promise<void> | void;
  onClose: () => void;
  width?: number;
}

export function CaseDetailDrawer({ row, viewer, people, fallbackForms, onChanged, onClose, width = 760 }: CaseDetailDrawerProps) {
  return (
    <Drawer anchor="right" open={row !== null} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: '100%', md: width }, p: 2 } } }}>
      {row && <CaseDetail row={row} viewer={viewer} people={people} fallbackForms={fallbackForms} onChanged={onChanged} onClose={onClose} />}
    </Drawer>
  );
}
