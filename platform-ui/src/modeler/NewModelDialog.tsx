// "New process" / "New rules table": a name, a derived key and (for processes) a starting template
import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography
} from '@mui/material';
import { isValidKey, PROCESS_TEMPLATES, toKey, type ProcessTemplate } from './templates';

interface NewModelDialogProps {
  open: boolean;
  kind: 'process' | 'rules' | 'form';
  existingKeys: string[];
  onClose: () => void;
  onCreate: (name: string, key: string, template: ProcessTemplate) => void;
}

export function NewModelDialog({ open, kind, existingKeys, onClose, onCreate }: NewModelDialogProps) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [keyEdited, setKeyEdited] = useState(false);
  const [template, setTemplate] = useState<ProcessTemplate>('human');

  useEffect(() => {
    if (open) {
      setName('');
      setKey('');
      setKeyEdited(false);
      setTemplate('human');
    }
  }, [open]);

  const effectiveKey = keyEdited ? key : toKey(name);
  const keyProblem = !effectiveKey
    ? ''
    : !isValidKey(effectiveKey)
      ? 'Letters, digits, underscores; must start with a letter'
      : existingKeys.includes(effectiveKey)
        ? 'A model with this key already exists'
        : '';
  const canCreate = name.trim().length > 0 && effectiveKey.length > 0 && !keyProblem;
  const noun = kind === 'process' ? 'process' : kind === 'rules' ? 'rules table' : 'form';

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>New {noun}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField autoFocus label="Name" value={name} onChange={(e) => setName(e.target.value)} fullWidth placeholder={kind === 'process' ? 'Limit breach escalation' : kind === 'rules' ? 'Limit band' : 'Waiver request'} />
          <TextField
            label="Key"
            value={effectiveKey}
            onChange={(e) => {
              setKeyEdited(true);
              setKey(e.target.value);
            }}
            error={Boolean(keyProblem)}
            helperText={keyProblem || 'Technical name, derived from the name; used to start the process and in other models.'}
            fullWidth
            slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
          />
          {kind === 'process' && (
            <div>
              <Typography variant="subtitle2" gutterBottom>
                Start from
              </Typography>
              <RadioGroup value={template} onChange={(e) => setTemplate(e.target.value as ProcessTemplate)}>
                {PROCESS_TEMPLATES.map((t) => (
                  <FormControlLabel
                    key={t.value}
                    value={t.value}
                    control={<Radio size="small" />}
                    label={
                      <span>
                        {t.label}
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {t.description}
                        </Typography>
                      </span>
                    }
                    sx={{ alignItems: 'flex-start', mb: 0.5 }}
                  />
                ))}
              </RadioGroup>
            </div>
          )}
          {kind === 'rules' && (
            <Typography variant="body2" color="text.secondary">
              The table starts with one input, one output and one row. Rename them in the editor, add rows, then save a draft or deploy.
            </Typography>
          )}
          {kind === 'form' && (
            <Typography variant="body2" color="text.secondary">
              The form starts empty. Add fields, watch the preview, then save a draft or publish. Its key is what a process step refers to.
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!canCreate} onClick={() => onCreate(name.trim(), effectiveKey, template)}>
          Create
        </Button>
      </DialogActions>
    </Dialog>
  );
}
