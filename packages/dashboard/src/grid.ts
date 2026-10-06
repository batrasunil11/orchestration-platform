// AG Grid (community) set up once for the dashboards, with a theme that follows the MUI theme of the host.
import { AllCommunityModule, ModuleRegistry, themeQuartz, type Theme } from 'ag-grid-community';
import type { Theme as MuiTheme } from '@mui/material/styles';

ModuleRegistry.registerModules([AllCommunityModule]);

const cache = new WeakMap<MuiTheme, Theme>();

/** The grid theme bound to the application's MUI theme: its primary colour, font and dark/light mode */
export function gridTheme(theme: MuiTheme): Theme {
  let t = cache.get(theme);
  if (!t) {
    const dark = theme.palette.mode === 'dark';
    t = themeQuartz.withParams({
      accentColor: theme.palette.primary.main,
      backgroundColor: theme.palette.background.paper,
      foregroundColor: theme.palette.text.primary,
      borderColor: theme.palette.divider,
      headerBackgroundColor: dark ? theme.palette.background.default : theme.palette.grey[50],
      fontFamily: 'inherit',
      fontSize: 13,
      headerFontSize: 12,
      rowHeight: 38,
      headerHeight: 36,
      spacing: 6,
      wrapperBorderRadius: 4
    });
    cache.set(theme, t);
  }
  return t;
}

/** A readable date for a cell: today's time, otherwise the date */
export const when = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date().toDateString() === d.toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString();
};

export const relative = (iso: string): string => {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (Math.abs(minutes) < 1) return 'just now';
  if (Math.abs(minutes) < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
};

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '';
  if (ms < 60000) return `${Math.round(ms / 1000)} s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)} min`;
  if (ms < 86400000) return `${(ms / 3600000).toFixed(1)} h`;
  return `${(ms / 86400000).toFixed(1)} d`;
}

/** A case data value as text for a cell */
export function cellText(value: unknown, type?: string): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return type === 'amount' ? value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : value.toLocaleString();
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? '' : 's'}`;
    return String(record.label ?? record.name ?? record.value ?? JSON.stringify(value));
  }
  if ((type === 'date' || type === 'dateTime') && typeof value === 'string') return type === 'date' ? new Date(value).toLocaleDateString() : new Date(value).toLocaleString();
  return String(value);
}
