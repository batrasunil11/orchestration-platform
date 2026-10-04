import { useState } from 'react';
import { Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlineOutlined';

interface ModelPickerProps<T extends { key: string; name: string }> {
  label: string;
  models: T[];
  value: T;
  onChange: (model: T) => void;
  /** Small text under each entry, for example its status */
  caption?: (model: T) => string;
  /** Which entries can be deleted (a trash icon appears on them); with `onDelete` */
  deletable?: (model: T) => boolean;
  /** Called after the person confirmed; the picker closes its dialog when it returns */
  onDelete?: (model: T) => Promise<void> | void;
  /** Asked before switching to another model; when it says yes the person must confirm losing the changes */
  isDirty?: () => boolean | Promise<boolean>;
}

/** A searchable list of models (type to filter by name or key), most recent first as the caller sorts them */
export function ModelPicker<T extends { key: string; name: string }>({ label, models, value, onChange, caption, deletable, onDelete, isDirty }: ModelPickerProps<T>) {
  const [asking, setAsking] = useState<T | null>(null);
  const [switching, setSwitching] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    if (!asking || !onDelete) return;
    setBusy(true);
    try {
      await onDelete(asking);
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  return (
    <>
      <Autocomplete
        size="small"
        disableClearable
        autoHighlight
        options={models}
        value={value}
        onChange={async (_, m) => {
          if (m.key !== value.key && isDirty && (await isDirty())) setSwitching(m);
          else onChange(m);
        }}
        isOptionEqualToValue={(a, b) => a.key === b.key}
        getOptionLabel={(m) => m.name}
        filterOptions={(all, { inputValue }) => {
          const text = inputValue.trim().toLowerCase();
          // The box shows the chosen name when opened: show everything until the person types something else
          if (!text || text === value.name.toLowerCase()) return all;
          return all.filter((m) => m.name.toLowerCase().includes(text) || m.key.toLowerCase().includes(text));
        }}
        sx={{ minWidth: 300 }}
        slotProps={{ listbox: { sx: { maxHeight: 420 } } }}
        renderInput={(params) => <TextField {...params} label={label} placeholder="Type to search…" />}
        renderOption={(props, m) => {
          const { key: _unused, ...rest } = props as typeof props & { key?: string };
          return (
            <li {...rest} key={m.key} style={{ ...(rest.style ?? {}), display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Box sx={{ minWidth: 0 }}>
                {m.name}
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {[caption?.(m), m.key].filter(Boolean).join(' · ')}
                </Typography>
              </Box>
              {onDelete && deletable?.(m) && (
                <Tooltip title={`Delete ${m.name}`}>
                  <IconButton
                    size="small"
                    aria-label={`Delete ${m.name}`}
                    data-testid={`delete-model-${m.key}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setAsking(m);
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                  >
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              )}
            </li>
          );
        }}
      />
      <Dialog open={switching !== null} onClose={() => setSwitching(null)}>
        <DialogTitle>Unsaved changes</DialogTitle>
        <DialogContent>
          <DialogContentText>
            “{value.name}” has changes that are not saved. Switching to “{switching?.name}” discards them. Stay here and use Save draft to keep them.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSwitching(null)} data-testid="stay-on-model">
            Stay
          </Button>
          <Button
            color="warning"
            variant="contained"
            data-testid="discard-and-switch"
            onClick={() => {
              const target = switching;
              setSwitching(null);
              if (target) onChange(target);
            }}
          >
            Discard changes and switch
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={asking !== null} onClose={() => !busy && setAsking(null)}>
        <DialogTitle>Delete “{asking?.name}”?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Every version and the draft of <b>{asking?.key}</b> are removed from the platform. Cases that already finished keep their history; this cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsking(null)} disabled={busy}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={confirm} disabled={busy} data-testid="confirm-delete-model">
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
