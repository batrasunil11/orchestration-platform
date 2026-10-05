// The Connectors screen in a dialog, opened from a Connector step in the process editor
import { Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { ConnectorsPage } from './ConnectorsPage';

interface ConnectorsDialogProps {
  open: boolean;
  initialName?: string;
  /** Closed; `chosen` is the connector the person pressed "Use this connector" on */
  onClose: (chosen?: string) => void;
}

export function ConnectorsDialog({ open, initialName, onClose }: ConnectorsDialogProps) {
  return (
    <Dialog open={open} onClose={() => onClose()} maxWidth="xl" fullWidth slotProps={{ paper: { sx: { height: '85vh' } } }}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', py: 1 }}>
        <span style={{ flexGrow: 1 }}>Connectors</span>
        <IconButton onClick={() => onClose()} aria-label="close connectors">
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ p: 0, borderTop: 1, borderColor: 'divider' }}>
        <ConnectorsPage initialName={initialName} onUse={(name) => onClose(name)} compact />
      </DialogContent>
    </Dialog>
  );
}
