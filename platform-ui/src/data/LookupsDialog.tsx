// The Data sources screen in a dialog, opened from a field's settings in the form designer
import { Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { LookupsPage } from './LookupsPage';

interface LookupsDialogProps {
  open: boolean;
  initialName?: string;
  /** Closed; `chosen` is the source the person pressed "Use this source" on */
  onClose: (chosen?: string) => void;
}

export function LookupsDialog({ open, initialName, onClose }: LookupsDialogProps) {
  return (
    <Dialog open={open} onClose={() => onClose()} maxWidth="xl" fullWidth slotProps={{ paper: { sx: { height: '85vh' } } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', py: 1 }}>
        <span style={{ flexGrow: 1 }}>Data sources</span>
        <IconButton onClick={() => onClose()} aria-label="close data sources">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ p: 0, borderTop: 1, borderColor: 'divider' }}>
        <LookupsPage initialName={initialName} onUse={(name) => onClose(name)} compact />
      </DialogContent>
    </Dialog>
  );
}
