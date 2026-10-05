// Display blocks of a form: text, notes, dividers, read-only values and case details. They show case
// data and never produce any.
import { Fragment, type ReactNode } from 'react';
import { Alert, AlertTitle, Box, Divider, Link, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import type { DisplayFormat } from './layout';
import { formatSize, isStoredFile } from '@orchestration/client';
import { useClient } from './provider';

/** "legalName" -> "Legal name" */
export const labelOf = (name: string) => name.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim();

export function formatValue(value: unknown, format: DisplayFormat = 'text'): string {
  if (value === null || value === undefined || value === '') return '—';
  switch (format) {
    case 'amount':
      return typeof value === 'number' ? value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(value);
    case 'percent':
      return typeof value === 'number' ? `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} %` : String(value);
    case 'date': {
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString();
    }
    case 'dateTime': {
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
    }
    case 'yesNo':
      return value === true || value === 'true' ? 'Yes' : value === false || value === 'false' ? 'No' : String(value);
    case 'json':
      return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    default:
      if (typeof value === 'boolean') return value ? 'Yes' : 'No';
      if (typeof value === 'number') return value.toLocaleString();
      if (Array.isArray(value)) return value.map((v) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v))).join(', ');
      if (typeof value === 'object') return JSON.stringify(value);
      return String(value);
  }
}

/** A stored file (or a list of them) shown as links; anything else goes through formatValue */
export function ValueView({ value, format }: { value: unknown; format?: DisplayFormat }): ReactNode {
  const client = useClient();
  const files = Array.isArray(value) ? value.filter(isStoredFile) : isStoredFile(value) ? [value] : [];
  if (files.length && files.length === (Array.isArray(value) ? value.length : 1)) {
    return (
      <>
        {files.map((f, i) => (
          <Fragment key={f.fileId}>
            {i > 0 && <br />}
            <Link href={client.files.url(f)} target="_blank" rel="noreferrer">
              {f.name}
            </Link>{' '}
            <Typography component="span" variant="caption" color="text.secondary">
              ({formatSize(f.size)})
            </Typography>
          </Fragment>
        ))}
      </>
    );
  }
  return formatValue(value, format);
}

/** Replaces {{name}} with the formatted case value */
export const substitute = (text: string, scope: Record<string, unknown>) => text.replace(/\{\{\s*([A-Za-z_][\w.]*)\s*\}\}/g, (_, name: string) => formatValue(name.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), scope)));

// A small Markdown subset rendered as React elements (no HTML injection): headings, bullet lists,
// paragraphs, **bold**, *italic*, `code` and [links](url).
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={i++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={i++}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t)!;
      out.push(
        <Link key={i++} href={href} target="_blank" rel="noreferrer">
          {label}
        </Link>
      );
    } else out.push(<em key={i++}>{t.slice(1, -1)}</em>);
    last = m.index! + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, b) => {
        const lines = block.split('\n').filter((l) => l.trim() !== '');
        if (!lines.length) return null;
        const heading = /^(#{1,3})\s+(.*)$/.exec(lines[0]);
        if (heading) {
          // A heading, with any lines under it as its paragraph
          const variant = heading[1].length === 1 ? 'h6' : heading[1].length === 2 ? 'subtitle1' : 'subtitle2';
          return (
            <Fragment key={b}>
              <Typography variant={variant} gutterBottom>
                {inline(heading[2])}
              </Typography>
              {lines.length > 1 && (
                <Typography variant="body2" sx={{ mb: 1 }}>
                  {lines.slice(1).map((l, i) => (
                    <Fragment key={i}>
                      {i > 0 && <br />}
                      {inline(l)}
                    </Fragment>
                  ))}
                </Typography>
              )}
            </Fragment>
          );
        }
        if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
          return (
            <Box key={b} component="ul" sx={{ my: 0.5, pl: 3 }}>
              {lines.map((l, i) => (
                <Typography key={i} component="li" variant="body2">
                  {inline(l.replace(/^\s*[-*]\s+/, ''))}
                </Typography>
              ))}
            </Box>
          );
        }
        return (
          <Typography key={b} variant="body2" sx={{ mb: 1 }}>
            {lines.map((l, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </Typography>
        );
      })}
    </>
  );
}

export function TextBlock({ text, scope }: { text: string; scope: Record<string, unknown> }) {
  return (
    <Box className="form-text" sx={{ '& p:last-child': { mb: 0 } }}>
      <Markdown text={substitute(text, scope)} />
    </Box>
  );
}

export function Callout({ text, title, severity = 'info', scope }: { text: string; title?: string; severity?: 'info' | 'success' | 'warning' | 'error'; scope: Record<string, unknown> }) {
  return (
    <Alert severity={severity} sx={{ '& .MuiAlert-message': { width: '100%' } }}>
      {title && <AlertTitle>{substitute(title, scope)}</AlertTitle>}
      <Markdown text={substitute(text, scope)} />
    </Alert>
  );
}

export function DisplayValue({ variable, label, format, scope }: { variable: string; label?: string; format?: DisplayFormat; scope: Record<string, unknown> }) {
  // "counterparty.country" reads into a stored record
  const value = variable.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), scope);
  const isFile = isStoredFile(value) || (Array.isArray(value) && value.length > 0 && value.every(isStoredFile));
  const long = !isFile && (format === 'json' || (typeof value === 'object' && value !== null && !Array.isArray(value)));
  return (
    <Box data-testid={`display-${variable}`}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {label || labelOf(variable.split('.').pop() ?? variable)}
      </Typography>
      <Typography variant="body1" component={long ? 'pre' : 'div'} sx={{ m: 0, fontFamily: long ? 'monospace' : undefined, fontSize: long ? 12.5 : undefined, whiteSpace: long ? 'pre-wrap' : undefined, wordBreak: 'break-word', minHeight: 24 }}>
        <ValueView value={value} format={format} />
      </Typography>
    </Box>
  );
}

export function CaseDetails({ variables, title, scope }: { variables: string[]; title?: string; scope: Record<string, unknown> }) {
  const rows = variables.filter((name) => name in scope);
  if (!rows.length) return null;
  return (
    <Box>
      {title !== '' && (
        <Typography variant="subtitle2" gutterBottom>
          {title ?? 'Case details'}
        </Typography>
      )}
      <Table size="small">
        <TableBody>
          {rows.map((name) => (
            <TableRow key={name}>
              <TableCell sx={{ color: 'text.secondary', width: '40%', border: 0, py: 0.25 }}>{labelOf(name)}</TableCell>
              <TableCell sx={{ border: 0, py: 0.25, wordBreak: 'break-word' }}>
                <ValueView value={scope[name]} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Box>
  );
}

export function FormDivider() {
  return <Divider sx={{ my: 1 }} />;
}
