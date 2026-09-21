import { MenuItem, TextField } from '@mui/material';

interface ModelPickerProps<T extends { key: string; name: string }> {
  label: string;
  models: T[];
  value: T;
  onChange: (model: T) => void;
}

export function ModelPicker<T extends { key: string; name: string }>({ label, models, value, onChange }: ModelPickerProps<T>) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value.key}
      onChange={(e) => onChange(models.find((m) => m.key === e.target.value)!)}
      sx={{ minWidth: 260 }}
    >
      {models.map((m) => (
        <MenuItem key={m.key} value={m.key}>
          {m.name}
        </MenuItem>
      ))}
    </TextField>
  );
}
