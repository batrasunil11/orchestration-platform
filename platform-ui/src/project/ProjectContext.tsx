// The project a page works in comes from its URL (/p/<project>/...), never from shared state, so two tabs
// on two projects cannot mix. The same provider tells the screens who the current persona is and what
// their role allows, from the engine's directory.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { Link as RouterLink, useParams } from 'react-router';
import { DEFAULT_PROJECT, type Project } from '@orchestration/client';
import { client } from '../client';
import type { Persona } from '../personas';

export type PermissionName = 'EDIT_RULES' | 'EDIT_PROCESSES' | 'EDIT_FORMS' | 'EDIT_DATA' | 'EDIT_DASHBOARDS' | 'DELETE_MODELS' | 'MANAGE_PROJECTS';

export interface Me {
  id: string | null;
  name: string;
  role: 'viewer' | 'rules' | 'author' | 'admin';
  permissions: PermissionName[];
}

const EVERYONE: Me = { id: null, name: 'Everyone', role: 'admin', permissions: ['EDIT_RULES', 'EDIT_PROCESSES', 'EDIT_FORMS', 'EDIT_DATA', 'EDIT_DASHBOARDS', 'DELETE_MODELS', 'MANAGE_PROJECTS'] };

interface ProjectContextValue {
  project: Project;
  projects: Project[];
  refreshProjects: () => Promise<void>;
  persona: Persona;
  me: Me;
  /** Whether the persona's role allows this */
  can: (permission: PermissionName) => boolean;
}

const Context = createContext<ProjectContextValue | null>(null);

export const useProject = (): ProjectContextValue => {
  const value = useContext(Context);
  if (!value) throw new Error('useProject outside a ProjectProvider');
  return value;
};

/** Whether the current persona may do something; the engine enforces the same rule */
export const useCan = () => useProject().can;

/** The URL of a page in the current project */
export const useProjectPath = () => {
  const { project } = useProject();
  return useCallback((path: string) => `/p/${project.key}/${path.replace(/^\//, '')}`, [project.key]);
};

export const ROLE_LABELS: Record<Me['role'], string> = { viewer: 'Viewer', rules: 'Rules editor', author: 'Author', admin: 'Administrator' };

interface ProviderProps {
  persona: Persona;
  children: ReactNode;
}

/**
 * Reads :project from the route, points the shared client at it (before any child fetches) and loads the
 * persona's role. An unknown project shows a message instead of empty screens.
 */
export function ProjectProvider({ persona, children }: ProviderProps) {
  const { project: key = DEFAULT_PROJECT } = useParams();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [me, setMe] = useState<Me>(EVERYONE);

  // Set synchronously: children fetch in their effects, which run after this render
  if (client.project !== key) client.setProject(key);
  const user = persona.id === 'everyone' ? null : persona.id;
  if (client.user !== user) client.setUser(user);

  const refreshProjects = useCallback(async () => {
    setProjects(await client.projects.list().catch(() => [{ key: DEFAULT_PROJECT, name: 'Demo project' }]));
  }, []);
  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  useEffect(() => {
    let cancelled = false;
    client.directory
      .me()
      .then((m) => !cancelled && setMe(m ? { id: m.id ?? null, name: m.name, role: (m.role as Me['role']) ?? 'viewer', permissions: (m.permissions ?? []) as PermissionName[] } : EVERYONE))
      .catch(() => !cancelled && setMe(user ? { id: user, name: persona.name, role: 'viewer', permissions: [] } : EVERYONE));
    return () => {
      cancelled = true;
    };
  }, [user, persona.name]);

  const project = useMemo(() => projects?.find((p) => p.key === key) ?? null, [projects, key]);
  const value = useMemo<ProjectContextValue | null>(
    () => (project ? { project, projects: projects ?? [], refreshProjects, persona, me, can: (p) => me.permissions.includes(p) } : null),
    [project, projects, refreshProjects, persona, me]
  );

  if (projects === null) return null;
  if (!value) {
    return (
      <Stack spacing={2} sx={{ p: 3, maxWidth: 560 }}>
        <Alert severity="warning">There is no project called “{key}”.</Alert>
        <Typography variant="body2" color="text.secondary">
          Projects that exist: {projects.map((p) => p.name).join(', ') || 'none'}.
        </Typography>
        <Button component={RouterLink} to={`/p/${DEFAULT_PROJECT}/inbox`} variant="outlined" sx={{ alignSelf: 'flex-start' }}>
          Go to the demo project
        </Button>
      </Stack>
    );
  }
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
