// People and groups (the engine's stand-in for a corporate directory until login arrives). Groups are the
// queues tasks go to; users belong to one or several. Loaded once per page; the bundled personas are the
// fallback when the engine is not running.
import { PERSONAS, type Persona } from '../personas';

export interface DirectoryGroup {
  id: string;
  label: string;
  description?: string;
}

export interface DirectoryUser {
  id: string;
  name: string;
  email?: string;
  title?: string;
  groups: string[];
  supervisor?: boolean;
}

let cached: Promise<{ groups: DirectoryGroup[]; users: DirectoryUser[] }> | null = null;

export function loadDirectory(force = false): Promise<{ groups: DirectoryGroup[]; users: DirectoryUser[] }> {
  if (force) cached = null;
  cached ??= (async () => {
    try {
      const [groups, users] = await Promise.all([fetch('/api/directory/groups').then((r) => (r.ok ? (r.json() as Promise<DirectoryGroup[]>) : [])), fetch('/api/directory/users').then((r) => (r.ok ? (r.json() as Promise<DirectoryUser[]>) : []))]);
      if (groups.length || users.length) return { groups, users };
    } catch {
      // engine not running: fall back to the bundled personas
    }
    cached = null;
    return fallback();
  })();
  return cached;
}

function fallback(): { groups: DirectoryGroup[]; users: DirectoryUser[] } {
  const groups = [...new Set(PERSONAS.flatMap((p) => p.groups))].map((id) => ({ id, label: id.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') }));
  return { groups, users: PERSONAS.filter((p) => p.groups.length).map((p) => ({ id: p.id, name: p.name, title: p.role, groups: p.groups, supervisor: p.supervisor })) };
}

/** The persona switcher's entries: directory users plus the "every queue" view, with the bundled roles as labels */
export const personasFrom = (users: DirectoryUser[]): Persona[] => [
  ...users.map((u) => ({ id: u.id, name: u.name.split(' ')[0], role: u.title ?? '', groups: u.groups, supervisor: u.supervisor })),
  PERSONAS.find((p) => p.id === 'everyone')!
];
