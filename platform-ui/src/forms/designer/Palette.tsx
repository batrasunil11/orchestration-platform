// The controls an analyst can place: click to add at the end, or drag onto the canvas
import { Box, Chip, Stack, Typography } from '@mui/material';
import { PALETTE, type PaletteType } from '../fieldModel';
import { PALETTE_MIME } from './DesignChrome';

interface PaletteProps {
  onAdd: (type: PaletteType) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
}

const GROUPS = ['Inputs', 'Choices', 'Rich', 'Display', 'Layout'] as const;

export function Palette({ onAdd, onDragStart, onDragEnd }: PaletteProps) {
  return (
    <Stack spacing={1.5} data-testid="field-palette">
      <Typography variant="caption" color="text.secondary">
        Click a control to add it at the end, or drag it where it should go.
      </Typography>
      {GROUPS.map((group) => (
        <Box key={group}>
          <Typography variant="overline" color="text.secondary" sx={{ display: 'block', lineHeight: 1.6 }}>
            {group}
          </Typography>
          <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {PALETTE.filter((p) => p.group === group).map((p) => (
              <Chip
                key={p.value}
                label={p.label}
                size="small"
                variant="outlined"
                clickable
                title={p.description}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(PALETTE_MIME, p.value);
                  e.dataTransfer.effectAllowed = 'copy';
                  onDragStart();
                }}
                onDragEnd={onDragEnd}
                onClick={() => onAdd(p.value)}
                sx={{ cursor: 'grab' }}
              />
            ))}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}
