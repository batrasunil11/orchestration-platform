// The project switcher in the header: pick a project (the page's URL changes, the rest of the path is
// kept), and for administrators create one or open the projects page.
import { useState } from 'react';
import { Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import { useLocation, useNavigate } from 'react-router';
import { ApiError, type Project } from '@orchestration/client';
import { client } from '../client';
import { useProject } from './ProjectContext';

const NEW = '__new__';
const MANAGE = '__manage__';

/** A key from a name: "Client onboarding" -> client-onboarding */
export const keyFromName = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);

export function ProjectSwitcher() {
  const { project, projects, refreshProjects, can } = useProject();
  const navigate = useNavigate();
  const location = useLocation();
  const [creating, setCreating] = useState(false);
  const admin = can('MANAGE_PROJECTS');

  /** The same page in another project */
  const switchTo = (key: string) => navigate(location.pathname.replace(/^\/p\/[^/]+/, `/p/${key}`).replace(/\/(process|rules|forms)\/[^/]+$/, '/$1'));

  const options: (Project | { key: string; name: string })[] = [...projects, ...(admin ? [{ key: NEW, name: 'New project…' }, { key: MANAGE, name: 'Manage projects…' }] : [])];

  return (
    <>
      <Autocomplete
        size="small"
        disableClearable
        options={options}
        value={project}
        isOptionEqualToValue={(a, b) => a.key === b.key}
        getOptionLabel={(p) => p.name}
        onChange={(_, p) => {
          if (p.key === NEW) setCreating(true);
          else if (p.key === MANAGE) navigate(`/p/${project.key}/projects`);
          else if (p.key !== project.key) switchTo(p.key);
        }}
        renderOption={(props, p) => {
          const { key: _unused, ...rest } = props as typeof props & { key?: string };
          const special = p.key === NEW || p.key === MANAGE;
          return (
            <li {...rest} key={p.key} style={{ ...(rest.style ?? {}), fontStyle: special ? 'italic' : undefined, borderTop: p.key === NEW ? '1px solid rgba(0,0,0,0.12)' : undefined }} data-testid={special ? `project-${p.key.replace(/_/g, '')}` : `project-option-${p.key}`}>
              <Box sx={{ minWidth: 0 }}>
                {p.name}
                {!special && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {p.key}
                    {'description' in p && p.description ? ` · ${p.description}` : ''}
                  </Typography>
                )}
              </Box>
            </li>
          );
        }}
        sx={{
          minWidth: 220,
          '& .MuiInputBase-root': { color: 'inherit', bgcolor: 'rgba(255,255,255,0.12)' },
          '& .MuiSvgIcon-root': { color: 'inherit' },
          '& fieldset': { border: 0 },
          '& input': { color: 'inherit' }
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder="Project"
            slotProps={{
              ...params.slotProps,
              htmlInput: { ...params.slotProps.htmlInput, 'aria-label': 'Project' },
              input: { ...params.slotProps.input, startAdornment: <FolderOutlinedIcon fontSize="small" sx={{ ml: 0.5, mr: 0.5, opacity: 0.8 }} /> }
            }}
          />
        )}
        data-testid="project-switcher"
      />
      <NewProjectDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={async (p) => {
          setCreating(false);
          await refreshProjects();
          navigate(`/p/${p.key}/models`);
        }}
      />
    </>
  );
}

export function NewProjectDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (p: Project) => void }) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => {
    setName('');
    setKey('');
    setKeyTouched(false);
    setDescription('');
    setError(null);
  };
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const created = await client.projects.create({ key, name: name.trim(), description: description.trim() || null });
      reset();
      onCreated(created);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle>New project</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>A project has its own processes, rules tables, forms and dashboards; its cases are kept apart from other projects&apos;. Data sources and connectors are shared.</DialogContentText>
        <Stack spacing={2}>
          <TextField
            autoFocus
            label="Name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!keyTouched) setKey(keyFromName(e.target.value));
            }}
            size="small"
            fullWidth
          />
          <TextField
            label="Key"
            value={key}
            onChange={(e) => {
              setKeyTouched(true);
              setKey(e.target.value);
            }}
            size="small"
            fullWidth
            helperText="In the page URL and on every case; lower-case letters, digits and dashes. Cannot be changed later."
            slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
          />
          <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} size="small" fullWidth multiline minRows={2} />
          {error && <Typography color="error">{error}</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={() => {
            reset();
            onClose();
          }}
        >
          Cancel
        </Button>
        <Button variant="contained" onClick={() => void create()} disabled={busy || !name.trim() || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(key)} data-testid="create-project">
          Create
        </Button>
      </DialogActions>
    </Dialog>
  );
}
