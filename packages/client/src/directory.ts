// People and groups: the engine's stand-in for a corporate directory until login arrives. Groups are the
// queues tasks go to; users belong to one or several. Cached per client; `force` reloads.
import { query, type Transport } from './http';
import type { Directory, DirectoryGroup, DirectoryUser, Project } from './types';

export const EMPTY_DIRECTORY: Directory = { groups: [], users: [] };

export function directoryApi(t: Transport) {
  let cache: Promise<Directory> | null = null;

  return {
    /** Every group and user; an unreachable engine answers an empty directory (callers keep their fallback) */
    load(force = false): Promise<Directory> {
      if (force) cache = null;
      cache ??= Promise.all([t.get<DirectoryGroup[]>('/api/directory/groups').catch(() => []), t.get<DirectoryUser[]>('/api/directory/users').catch(() => [])]).then(([groups, users]) => {
        if (!groups.length && !users.length) cache = null;
        return { groups, users };
      });
      return cache;
    },

    users: (q?: string, group?: string) => t.get<DirectoryUser[]>(`/api/directory/users${query({ q, group })}`),

    groups: (q?: string) => t.get<DirectoryGroup[]>(`/api/directory/groups${query({ q })}`),

    /** The current user with their role; null when the engine has no such user */
    me: () => t.optional<DirectoryUser & { permissions?: string[] }>('/api/directory/me')
  };
}

export type DirectoryApi = ReturnType<typeof directoryApi>;

export function projectsApi(t: Transport) {
  return {
    list: () => t.get<Project[]>('/api/projects'),
    get: (key: string) => t.optional<Project>(`/api/projects/${encodeURIComponent(key)}`),
    create: (project: Pick<Project, 'key' | 'name' | 'description'>) => t.post<Project>('/api/projects', project),
    update: (key: string, changes: Pick<Project, 'name' | 'description'>) => t.put<Project>(`/api/projects/${encodeURIComponent(key)}`, changes),
    delete: (key: string) => t.del(`/api/projects/${encodeURIComponent(key)}`)
  };
}

export type ProjectsApi = ReturnType<typeof projectsApi>;

/** A readable label for a queue id: CREDIT_ANALYST -> Credit Analyst */
export const groupLabel = (group: string) =>
  group
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
