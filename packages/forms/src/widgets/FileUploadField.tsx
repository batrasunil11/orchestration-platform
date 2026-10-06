// Attach one or several files. The bytes go to the engine at once (POST /api/files); the field keeps the
// file record ({ fileId, name, size, contentType, url }), which is what the case variable will hold.
import { useRef, useState } from 'react';
import { Box, Button, IconButton, LinearProgress, Link, List, ListItem, ListItemIcon, ListItemText, Typography } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import type { FieldProps } from '@rjsf/utils';
import { formatSize, isStoredFile, type StoredFile } from '@orchestration/client';
import { useClient } from '../provider';
import type { PlatformFormContext } from '../formContext';

interface Options {
  multiple?: boolean;
  /** Accepted types, as the file dialog takes them: ".pdf,.xlsx" or "application/pdf,image/*" */
  accept?: string;
  maxSizeMb?: number;
  /** Shown under the drop zone */
  hint?: string;
}

export function FileUploadField({ schema, uiSchema, formData, onChange, required, disabled, readonly, fieldPathId, registry, rawErrors }: FieldProps) {
  const ctx = registry.formContext as PlatformFormContext | undefined;
  const client = useClient();
  const options = ((uiSchema?.['ui:options'] as Record<string, unknown> | undefined) ?? {}) as Options;
  const multiple = schema.type === 'array' || options.multiple === true;
  const files: StoredFile[] = multiple ? (Array.isArray(formData) ? (formData as unknown[]).filter(isStoredFile) : []) : isStoredFile(formData) ? [formData] : [];
  const label = typeof schema.title === 'string' ? schema.title : fieldPathId.$id;
  const locked = disabled || readonly || Boolean(ctx?.designer);
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const commit = (next: StoredFile[]) => onChange(multiple ? next : next[0], fieldPathId.path);

  const add = async (list: FileList | File[]) => {
    const picked = Array.from(list);
    if (!picked.length) return;
    setError(null);
    const limit = (options.maxSizeMb ?? 25) * 1024 * 1024;
    const tooBig = picked.find((f) => f.size > limit);
    if (tooBig) {
      setError(`${tooBig.name} is larger than ${options.maxSizeMb ?? 25} MB.`);
      return;
    }
    const next = multiple ? [...files] : [];
    try {
      for (const [i, file] of picked.entries()) {
        const stored = await client.files.upload(file, (fraction) => setProgress((i + fraction) / picked.length));
        next.push(stored);
        if (!multiple) break;
      }
      commit(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  };

  const remove = (fileId: string) => commit(files.filter((f) => f.fileId !== fileId));

  return (
    <Box id={fieldPathId.$id} data-testid={`upload-${fieldPathId.$id}`}>
      <Typography variant="body2" color={rawErrors?.length ? 'error' : 'text.secondary'} sx={{ mb: 0.5 }}>
        {label}
        {required ? ' *' : ''}
      </Typography>
      {!locked && (
        <Box
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void add(e.dataTransfer.files);
          }}
          sx={{ border: '1px dashed', borderColor: over ? 'primary.main' : rawErrors?.length ? 'error.main' : 'divider', borderRadius: 1, p: 1.5, display: 'flex', alignItems: 'center', gap: 1.5, bgcolor: over ? 'action.hover' : 'transparent' }}
        >
          <Button variant="outlined" size="small" startIcon={<UploadFileIcon />} onClick={() => input.current?.click()} disabled={progress !== null}>
            {multiple ? 'Add files' : files.length ? 'Replace file' : 'Choose file'}
          </Button>
          <Typography variant="caption" color="text.secondary">
            {/* the field's help text already shows under the field: the drop zone then says what it accepts */}
            {(options.hint !== uiSchema?.['ui:help'] && options.hint) || `or drop ${multiple ? 'files' : 'a file'} here${options.accept ? ` (${options.accept.replace(/,/g, ', ')})` : ''}`}
          </Typography>
          <input ref={input} type="file" hidden multiple={multiple} accept={options.accept} onChange={(e) => e.target.files && void add(e.target.files)} />
        </Box>
      )}
      {progress !== null && <LinearProgress variant="determinate" value={Math.round(progress * 100)} sx={{ mt: 1 }} />}
      {files.length > 0 && (
        <List dense disablePadding sx={{ mt: 0.5 }}>
          {files.map((f) => (
            <ListItem
              key={f.fileId}
              disableGutters
              secondaryAction={
                !locked && (
                  <IconButton edge="end" size="small" aria-label={`Remove ${f.name}`} onClick={() => remove(f.fileId)}>
                    <DeleteOutlineOutlinedIcon fontSize="small" />
                  </IconButton>
                )
              }
            >
              <ListItemIcon sx={{ minWidth: 32 }}>
                <InsertDriveFileOutlinedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={
                  <Link href={client.files.url(f)} target="_blank" rel="noreferrer">
                    {f.name}
                  </Link>
                }
                secondary={`${formatSize(f.size)} · ${f.contentType}`}
              />
            </ListItem>
          ))}
        </List>
      )}
      {locked && files.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          {ctx?.designer ? (multiple ? 'People attach one or more files here.' : 'People attach a file here.') : '—'}
        </Typography>
      )}
      {(error || rawErrors?.[0]) && (
        <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
          {error ?? rawErrors?.[0]}
        </Typography>
      )}
    </Box>
  );
}
