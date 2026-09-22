import { Box, MenuItem, TextField, Typography } from '@mui/material';

interface ModelPickerProps<T extends { key: string; name: string }> {
  label: string;
  models: T[];
  value: T;
  onChange: (model: T) => void;
  /** Small text under each entry, for example its status */
  caption?: (model: T) => string;
}

export function ModelPicker<T extends { key: string; name: string }>({ label, models, value, onChange, caption }: ModelPickerProps<T>) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value.key}
      onChange={(e) => onChange(models.find((m) => m.key === e.target.value)!)}
      sx={{ minWidth: 260 }}
      slotProps={{ select: { renderValue: (key) => models.find((m) => m.key === key)?.name ?? String(key) } }}
    >
      {models.map((m) => (
        <MenuItem key={m.key} value={m.key}>
          <Box>
            {m.name}
            {caption && (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                {caption(m)}
              </Typography>
            )}
          </Box>
        </MenuItem>
      ))}
    </TextField>
  );
}
