// @orchestration/client: one object that knows where the engine is, who is using it and which project
// they work in, with the platform's APIs grouped by subject.
//
//   const client = createClient({ baseUrl: 'http://localhost:8080', project: 'demo', user: 'credit-analyst' });
//   const tasks = await client.tasks.inbox(['CREDIT_ANALYST']);
//   await client.tasks.complete(tasks[0].id, { decision: 'APPROVE' });
import { casesApi, type CasesApi } from './cases';
import { connectorsApi, type ConnectorsApi } from './connectors';
import { directoryApi, projectsApi, type DirectoryApi, type ProjectsApi } from './directory';
import { filesApi, type FilesApi } from './files';
import { formsApi, type FormsApi } from './forms';
import { Transport, type ClientOptions } from './http';
import { lookupsApi, type LookupsApi } from './lookups';
import { modelsApi, type ModelsApi } from './models';
import { tasksApi, type TasksApi } from './tasks';
import { dashboardsApi, type DashboardsApi } from './dashboards';
import { policiesApi, type PoliciesApi } from './policies';

export interface PlatformClient {
  readonly baseUrl: string;
  /** The project (tenant) in use; change it with setProject */
  readonly project: string;
  /** The user the calls are made as; change it with setUser */
  readonly user: string | null;
  setProject(project: string): void;
  setUser(user: string | null): void;
  /** Whether engine queries are limited to the project's tenant */
  setScopeCasesToProject(scoped: boolean): void;
  /** An absolute URL for a path on the engine */
  url(path: string): string;
  /** Low-level calls with the user and project headers, for endpoints not wrapped here */
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body: unknown): Promise<T>;
  del(path: string): Promise<void>;
  tasks: TasksApi;
  cases: CasesApi;
  forms: FormsApi;
  models: ModelsApi;
  lookups: LookupsApi;
  connectors: ConnectorsApi;
  files: FilesApi;
  directory: DirectoryApi;
  projects: ProjectsApi;
  dashboards: DashboardsApi;
  policies: PoliciesApi;
}

export function createClient(options: ClientOptions = {}): PlatformClient {
  const t = new Transport(options);
  return {
    baseUrl: t.baseUrl,
    get project() {
      return t.project;
    },
    get user() {
      return t.user;
    },
    setProject: (project) => {
      t.project = project;
    },
    setUser: (user) => {
      t.user = user;
    },
    setScopeCasesToProject: (scoped) => {
      t.scopeCasesToProject = scoped;
    },
    url: (path) => t.url(path),
    get: (path) => t.get(path),
    post: (path, body) => t.post(path, body),
    put: (path, body) => t.put(path, body),
    del: (path) => t.del(path),
    tasks: tasksApi(t),
    cases: casesApi(t),
    forms: formsApi(t),
    models: modelsApi(t),
    lookups: lookupsApi(t),
    connectors: connectorsApi(t),
    files: filesApi(t),
    directory: directoryApi(t),
    projects: projectsApi(t),
    dashboards: dashboardsApi(t),
    policies: policiesApi(t)
  };
}

export { ApiError, DEFAULT_PROJECT, query, type ClientOptions, type CellError, type HeaderSource } from './http';
export { toVariables } from './tasks';
export { connectorReads, replyPaths } from './connectors';
export { formatSize, isStoredFile } from './files';
export { EMPTY_DIRECTORY, groupLabel } from './directory';
export * from './types';
export type * from './policies';
