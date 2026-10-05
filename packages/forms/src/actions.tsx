// Links and action buttons on a form. Neither submits the form: a link opens another screen or system, an
// action button opens a link, calls a data source and writes the reply into form fields, or downloads a file.
import { useState, type ReactElement } from 'react';
import { Button, CircularProgress, Link, Tooltip, Typography } from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import DownloadIcon from '@mui/icons-material/Download';
import SearchIcon from '@mui/icons-material/Search';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LinkIcon from '@mui/icons-material/Link';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { isStoredFile } from '@orchestration/client';
import { formatValue } from './display';
import { useClient } from './provider';
import type { ActionCell, ActionIcon, LinkCell } from './layout';
import { pathValue } from './widgets/options';
import { fromEntry } from './widgets/options';

export const ACTION_ICONS: { value: ActionIcon; label: string }[] = [
  { value: 'openInNew', label: 'Open in new window' },
  { value: 'link', label: 'Link' },
  { value: 'refresh', label: 'Refresh' },
  { value: 'search', label: 'Search' },
  { value: 'download', label: 'Download' },
  { value: 'upload', label: 'Upload' },
  { value: 'play', label: 'Run' },
  { value: 'check', label: 'Tick' },
  { value: 'close', label: 'Cross' },
  { value: 'info', label: 'Information' }
];

export function actionIcon(icon: ActionIcon | undefined): ReactElement | undefined {
  switch (icon) {
    case 'openInNew':
      return <OpenInNewIcon fontSize="small" />;
    case 'refresh':
      return <RefreshIcon fontSize="small" />;
    case 'download':
      return <DownloadIcon fontSize="small" />;
    case 'search':
      return <SearchIcon fontSize="small" />;
    case 'check':
      return <CheckIcon fontSize="small" />;
    case 'close':
      return <CloseIcon fontSize="small" />;
    case 'info':
      return <InfoOutlinedIcon fontSize="small" />;
    case 'link':
      return <LinkIcon fontSize="small" />;
    case 'upload':
      return <UploadFileIcon fontSize="small" />;
    case 'play':
      return <PlayArrowIcon fontSize="small" />;
    default:
      return undefined;
  }
}

/** Fills {{variable}} in a URL with the raw value, URL-encoded; empty when a variable it needs is missing */
export function fillUrl(template: string, scope: Record<string, unknown>): string | null {
  let missing = false;
  const out = template.replace(/\{\{\s*([A-Za-z_][\w.]*)\s*\}\}/g, (_, name: string) => {
    const v = pathValue(scope, name);
    if (v === undefined || v === null || v === '') {
      missing = true;
      return '';
    }
    return encodeURIComponent(typeof v === 'object' ? JSON.stringify(v) : String(v));
  });
  return missing ? null : out;
}

/** Only http(s), mailto and relative links are followed; anything else (javascript:) is dropped */
const safeHref = (href: string | null) => (href && /^(https?:|mailto:|\/|\.\/|#)/i.test(href.trim()) ? href : null);

export function LinkBlock({ cell, scope, designer }: { cell: LinkCell; scope: Record<string, unknown>; designer?: boolean }) {
  const href = safeHref(fillUrl(cell.href ?? '', scope));
  const label = cell.link.replace(/\{\{\s*([A-Za-z_][\w.]*)\s*\}\}/g, (_, name: string) => formatValue(pathValue(scope, name)));
  const icon = actionIcon(cell.icon ?? 'openInNew');
  if (cell.button) {
    return (
      <Button variant="outlined" size="small" component="a" href={href ?? undefined} target="_blank" rel="noreferrer" disabled={!href && !designer} startIcon={icon} data-testid="link-button">
        {label || cell.href}
      </Button>
    );
  }
  if (!href) {
    return (
      <Typography variant="body2" color="text.disabled" data-testid="link-missing">
        {label || cell.href}
      </Typography>
    );
  }
  return (
    <Link href={href} target="_blank" rel="noreferrer" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }} data-testid="link">
      {label || href}
      {icon}
    </Link>
  );
}

interface ActionProps {
  cell: ActionCell;
  scope: Record<string, unknown>;
  patch?: (values: Record<string, unknown>) => void;
  /** Raises an 'action' event to the application (kind appEvent) */
  emit?: (type: 'action' | 'component', name: string, payload?: unknown) => void;
  designer?: boolean;
}

export function ActionButton({ cell, scope, patch, emit, designer }: ActionProps) {
  const client = useClient();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const icon = actionIcon(cell.icon ?? (cell.action === 'download' ? 'download' : cell.action === 'callSource' ? 'refresh' : cell.action === 'appEvent' ? 'play' : 'openInNew'));

  const run = async () => {
    setNote(null);
    if (cell.action === 'appEvent') {
      if (emit) emit('action', cell.name || cell.label, scope);
      else setNote('The application embedding this form has no handler for it.');
      return;
    }
    if (cell.action === 'openLink') {
      const href = safeHref(fillUrl(cell.href ?? '', scope));
      if (href) window.open(href, '_blank', 'noreferrer');
      else setNote('Some of the data the link needs is not filled in yet.');
      return;
    }
    if (cell.action === 'download') {
      const value = cell.variable ? pathValue(scope, cell.variable) : undefined;
      const files = Array.isArray(value) ? value.filter(isStoredFile) : isStoredFile(value) ? [value] : [];
      if (!files.length) {
        setNote('There is no file to download.');
        return;
      }
      files.forEach((f) => window.open(client.files.downloadUrl(f), '_blank', 'noreferrer'));
      return;
    }
    if (!cell.lookup) {
      setNote('No data source chosen.');
      return;
    }
    setBusy(true);
    try {
      const params: Record<string, string> = {};
      let missing: string | null = null;
      Object.entries(cell.params ?? {}).forEach(([param, source]) => {
        const v = pathValue(scope, source);
        if (v === undefined || v === null || v === '') missing = source;
        else params[param] = typeof v === 'object' ? JSON.stringify(v) : String(v);
      });
      if (missing) {
        setNote(`Fill in ${missing} first.`);
        return;
      }
      const q = cell.query ? pathValue(scope, cell.query) : undefined;
      const entries = await client.lookups.search(cell.lookup, { q: q === undefined || q === null ? undefined : String(q), limit: 1, params });
      const first = entries[0];
      if (!first) {
        setNote('Nothing came back.');
        return;
      }
      const record = fromEntry(first).record ?? { value: first.value, label: first.label };
      const values: Record<string, unknown> = {};
      Object.entries(cell.writes ?? {}).forEach(([field, from]) => {
        values[field] = pathValue(record, from);
      });
      if (Object.keys(values).length) patch?.(values);
      setNote(`Updated ${Object.keys(values).length} field${Object.keys(values).length === 1 ? '' : 's'}.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const button = (
    <Button variant="outlined" size="small" onClick={() => void run()} disabled={busy || designer} startIcon={busy ? <CircularProgress size={14} /> : icon} data-testid={`action-${cell.label}`}>
      {cell.label}
    </Button>
  );
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      {designer ? <Tooltip title={describe(cell)}>{button}</Tooltip> : button}
      {note && (
        <Typography variant="caption" color="text.secondary">
          {note}
        </Typography>
      )}
    </span>
  );
}

export function describe(cell: ActionCell): string {
  switch (cell.action) {
    case 'openLink':
      return `Opens ${cell.href || 'a link'} in a new window.`;
    case 'download':
      return `Downloads the file in ${cell.variable || '…'}.`;
    case 'appEvent':
      return `Tells the application: "${cell.name || cell.label}" with the form's values.`;
    default:
      return `Calls the data source ${cell.lookup || '…'} and fills ${Object.keys(cell.writes ?? {}).join(', ') || 'no fields yet'}.`;
  }
}
