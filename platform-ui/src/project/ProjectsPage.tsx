// Projects: what exists, how many models each holds, create, rename, delete (administrators).
import { useEffect, useState } from 'react';
import { Alert, Button, Chip, IconButton, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from '@mui/material';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlineOutlined';
import EditIcon from '@mui/icons-material/Edit';
import { Link as RouterLink, useNavigate } from 'react-router';
import { ApiError, type ModelVersion, type Project } from '@orchestration/client';
import { createClient } from '@orchestration/client';
import { client } from '../client';
import { NewProjectDialog } from './ProjectSwitcher';
import { ROLE_LABELS, useProject } from './ProjectContext';

interface Counts {
  processes: number;
  rules: number;
  forms: number;
}

export function ProjectsPage() {
  const { project, projects, refreshProjects, can, me } = useProject();
  const navigate = useNavigate();
  const [counts, setCounts] = useState<Record<string, Counts>>({});
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const admin = can('MANAGE_PROJECTS');

  // One registry call per project, with a client pointed at it (the shared client stays on the current one)
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      projects.map(async (p) => {
        const scoped = createClient({ baseUrl: client.baseUrl, project: p.key, user: client.user });
        const models = await scoped.models.list().catch(() => [] as ModelVersion[]);
        const latest = new Set(models.filter((m) => m.status === 'DEPLOYED').map((m) => `${m.type}:${m.key}`));
        const count = (type: ModelVersion['type']) => [...latest].filter((k) => k.startsWith(`${type}:`)).length;
        return [p.key, { processes: count('BPMN'), rules: count('DMN'), forms: count('FORM') }] as const;
      })
    ).then((entries) => !cancelled && setCounts(Object.fromEntries(entries)));
    return () => {
      cancelled = true;
    };
  }, [projects]);

  const save = async () => {
    if (!editing) return;
    setError(null);
    try {
      await client.projects.update(editing.key, { name: name.trim(), description: description.trim() || null });
      setEditing(null);
      await refreshProjects();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    }
  };

  const remove = async (p: Project) => {
    if (!window.confirm(`Delete the project “${p.name}”? Only an empty project can be deleted.`)) return;
    setError(null);
    try {
      await client.projects.delete(p.key);
      await refreshProjects();
      if (p.key === project.key) navigate('/p/demo/projects');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    }
  };

  return (
    <Stack spacing={2} sx={{ maxWidth: 1100 }}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Stack sx={{ flexGrow: 1 }}>
          <Typography variant="h6">Projects</Typography>
          <Typography variant="body2" color="text.secondary">
            Each project has its own processes, rules tables, forms and dashboards, and its cases are kept apart. The project is in every page&apos;s URL, so two browser tabs can work in two projects. You are {me.name} ({ROLE_LABELS[me.role]}).
          </Typography>
        </Stack>
        {admin && (
          <Button variant="contained" onClick={() => setCreating(true)} data-testid="new-project">
            New project
          </Button>
        )}
      </Stack>
      {error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
      <Paper variant="outlined">
        <Table size="small" data-testid="projects-table">
          <TableHead>
            <TableRow>
              <TableCell>Project</TableCell>
              <TableCell>Key</TableCell>
              <TableCell align="right">Processes</TableCell>
              <TableCell align="right">Rules tables</TableCell>
              <TableCell align="right">Forms</TableCell>
              <TableCell>Created</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {projects.map((p) => (
              <TableRow key={p.key} hover selected={p.key === project.key}>
                <TableCell>
                  {editing?.key === p.key ? (
                    <Stack spacing={1} sx={{ py: 0.5 }}>
                      <TextField size="small" label="Name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
                      <TextField size="small" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
                      <Stack direction="row" spacing={1}>
                        <Button size="small" variant="contained" onClick={() => void save()} disabled={!name.trim()}>
                          Save
                        </Button>
                        <Button size="small" onClick={() => setEditing(null)}>
                          Cancel
                        </Button>
                      </Stack>
                    </Stack>
                  ) : (
                    <>
                      <Typography component={RouterLink} to={`/p/${p.key}/models`} sx={{ color: 'primary.main', textDecoration: 'none', fontWeight: 500 }}>
                        {p.name}
                      </Typography>
                      {p.key === project.key && <Chip size="small" label="current" sx={{ ml: 1 }} />}
                      {p.description && (
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                          {p.description}
                        </Typography>
                      )}
                    </>
                  )}
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace' }}>{p.key}</TableCell>
                <TableCell align="right">{counts[p.key]?.processes ?? '…'}</TableCell>
                <TableCell align="right">{counts[p.key]?.rules ?? '…'}</TableCell>
                <TableCell align="right">{counts[p.key]?.forms ?? '…'}</TableCell>
                <TableCell>{p.createdAt ? new Date(p.createdAt).toLocaleDateString() : '—'}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  {admin && (
                    <>
                      <Tooltip title="Rename">
                        <IconButton
                          size="small"
                          aria-label={`rename ${p.key}`}
                          onClick={() => {
                            setEditing(p);
                            setName(p.name);
                            setDescription(p.description ?? '');
                          }}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={p.key === 'demo' ? 'The demo project cannot be deleted' : 'Delete (only when empty)'}>
                        <span>
                          <IconButton size="small" aria-label={`delete ${p.key}`} disabled={p.key === 'demo'} onClick={() => void remove(p)}>
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
      <NewProjectDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={async (p) => {
          setCreating(false);
          await refreshProjects();
          navigate(`/p/${p.key}/models`);
        }}
      />
    </Stack>
  );
}
