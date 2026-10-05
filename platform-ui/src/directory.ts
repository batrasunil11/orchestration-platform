// People and groups for the platform's screens: the engine's directory, with the bundled personas as the
// fallback when the engine is not running.
import { groupLabel, type Directory, type DirectoryUser } from '@orchestration/client';
import { client } from './client';
import { PERSONAS, type Persona } from './personas';

export async function loadDirectory(force = false): Promise<Directory> {
  const d = await client.directory.load(force);
  return d.groups.length || d.users.length ? d : fallback();
}

function fallback(): Directory {
  const groups = [...new Set(PERSONAS.flatMap((p) => p.groups))].map((id) => ({
    id,
    label: groupLabel(id)
  }));
  return {
    groups,
    users: PERSONAS.filter((p) => p.groups.length).map((p) => ({
      id: p.id,
      name: p.name,
      title: p.role,
      groups: p.groups,
      supervisor: p.supervisor
    }))
  };
}

/** The persona switcher's entries: directory users plus the "every queue" view */
export const personasFrom = (users: DirectoryUser[]): Persona[] => [
  ...users.map((u) => ({
    id: u.id,
    name: u.name.split(' ')[0],
    role: u.title ?? '',
    groups: u.groups,
    supervisor: u.supervisor
  })),
  PERSONAS.find((p) => p.id === 'everyone')!
];
