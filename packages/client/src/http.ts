// The transport every API module uses: a base URL, the current user and project on every request, and
// one way of turning a failed response into an error with the engine's message.

/** A cell the engine refused when a rules table was deployed */
export interface CellError {
  decisionId: string;
  rule: number;
  column: string;
  cell: string;
  reason: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly errors: CellError[] = []
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type HeaderSource = Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);

export interface ClientOptions {
  /** Where the engine is. Empty (the default) means the same origin, for example behind a dev-server proxy. */
  baseUrl?: string;
  /** The project (a Flowable tenant) the calls are scoped to. Default: demo. */
  project?: string;
  /** Who is using the screens: sent as X-User, so the engine records who started a case or picked a task up */
  user?: string | null;
  /** Extra headers on every call, for example an Authorization header once login exists */
  headers?: HeaderSource;
  /** A fetch to use instead of the global one (tests, Node, custom agents) */
  fetch?: typeof fetch;
  /**
   * Whether engine queries (tasks, cases, definitions) are limited to the project's tenant. Off against an
   * engine that does not know projects yet; the platform turns it on.
   */
  scopeCasesToProject?: boolean;
}

export const DEFAULT_PROJECT = 'demo';

export class Transport {
  readonly baseUrl: string;
  project: string;
  user: string | null;
  scopeCasesToProject: boolean;
  private readonly extraHeaders: HeaderSource | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
    this.project = options.project ?? DEFAULT_PROJECT;
    this.user = options.user ?? null;
    this.scopeCasesToProject = options.scopeCasesToProject ?? false;
    this.extraHeaders = options.headers;
    // Bind lazily so a fetch mocked after the client was made is still picked up (tests do that)
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  /** The tenant engine queries are limited to, or undefined when cases are not scoped */
  get tenant(): string | undefined {
    return this.scopeCasesToProject ? this.project : undefined;
  }

  /** `true` when task and case queries are limited to the project (sent as scoped=true), else undefined */
  get scoped(): true | undefined {
    return this.scopeCasesToProject ? true : undefined;
  }

  /** An absolute URL for a path such as /api/forms */
  url(path: string): string {
    return path.startsWith('http') ? path : `${this.baseUrl}${path}`;
  }

  async headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
    const configured = typeof this.extraHeaders === 'function' ? await this.extraHeaders() : (this.extraHeaders ?? {});
    const headers: Record<string, string> = { ...configured, ...extra, 'X-Project': this.project };
    if (this.user) headers['X-User'] = this.user;
    return headers;
  }

  /** The raw response, headers added; throws ApiError when the status is not 2xx */
  async request(method: string, path: string, body?: unknown, init: RequestInit = {}): Promise<Response> {
    const headers = await this.headers(body === undefined || body instanceof FormData ? {} : { 'Content-Type': 'application/json' });
    const res = await this.fetchImpl(this.url(path), {
      ...init,
      method,
      headers: { ...headers, ...((init.headers as Record<string, string> | undefined) ?? {}) },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
    });
    if (!res.ok) throw await errorOf(res, path);
    return res;
  }

  async get<T>(path: string): Promise<T> {
    return (await this.request('GET', path)).json() as Promise<T>;
  }

  /** The engine answers some actions (completing a task) with 200 and an empty body */
  async post<T>(path: string, body?: unknown): Promise<T> {
    return parseBody<T>(await this.request('POST', path, body ?? {}));
  }

  async put<T>(path: string, body: unknown): Promise<T> {
    return parseBody<T>(await this.request('PUT', path, body));
  }

  async del(path: string): Promise<void> {
    await this.request('DELETE', path);
  }

  async text(path: string): Promise<string> {
    return (await this.request('GET', path)).text();
  }

  /** GET that answers null on 404 or 204 instead of throwing */
  async optional<T>(path: string): Promise<T | null> {
    try {
      const res = await this.request('GET', path);
      if (res.status === 204) return null;
      const text = await res.text();
      return text ? (JSON.parse(text) as T) : null;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
}

async function parseBody<T>(res: Response): Promise<T> {
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** The engine's message when it sent one (and its cell errors for a rules table), else the status text */
export async function errorOf(res: Response, path: string): Promise<ApiError> {
  let message = `${res.status} ${res.statusText || 'error'} for ${path}`;
  let errors: CellError[] = [];
  try {
    const payload = (await res.json()) as { message?: string; errors?: CellError[] };
    if (payload?.message) message = payload.message;
    errors = payload?.errors ?? [];
  } catch {
    // not JSON: keep the status text
  }
  return new ApiError(message, res.status, errors);
}

/** Builds a query string from defined values; arrays repeat the key */
export function query(params: Record<string, string | number | boolean | string[] | undefined | null>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    if (Array.isArray(value)) value.forEach((v) => search.append(key, v));
    else search.set(key, String(value));
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}
