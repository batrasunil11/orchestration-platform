import { describe, expect, it, vi } from 'vitest';
import { ApiError, connectorReads, createClient, query, replyPaths, toVariables } from './index';

/** A fetch that records calls and answers with the given body */
function fakeFetch(body: unknown = [], status = 200) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

describe('createClient', () => {
  it('prefixes paths with the base URL and sends the user and project on every call', async () => {
    const { fetch, calls } = fakeFetch([]);
    const client = createClient({ baseUrl: 'http://engine:8080/', project: 'alpha', user: 'omar', fetch });
    await client.forms.list();
    expect(calls[0].url).toBe('http://engine:8080/api/forms');
    expect(calls[0].init.headers).toMatchObject({ 'X-User': 'omar', 'X-Project': 'alpha' });
  });

  it('leaves the user header out when nobody is logged in, and follows setUser / setProject', async () => {
    const { fetch, calls } = fakeFetch([]);
    const client = createClient({ fetch });
    await client.forms.list();
    expect(calls[0].init.headers).not.toHaveProperty('X-User');
    expect(calls[0].init.headers).toMatchObject({ 'X-Project': 'demo' });
    client.setUser('dana');
    client.setProject('beta');
    await client.forms.list();
    expect(calls[1].init.headers).toMatchObject({ 'X-User': 'dana', 'X-Project': 'beta' });
    expect(client.user).toBe('dana');
    expect(client.project).toBe('beta');
  });

  it('adds configured headers, also from a function (a token provider)', async () => {
    const { fetch, calls } = fakeFetch([]);
    const client = createClient({ fetch, headers: async () => ({ Authorization: 'Bearer t' }) });
    await client.forms.list();
    expect(calls[0].init.headers).toMatchObject({ Authorization: 'Bearer t' });
  });

  it('limits engine queries to the project only when cases are scoped', async () => {
    const { fetch, calls } = fakeFetch([]);
    const client = createClient({ fetch, project: 'alpha' });
    await client.tasks.all();
    expect(calls[0].url).not.toContain('scoped');
    client.setScopeCasesToProject(true);
    await client.tasks.all();
    expect(calls[1].url).toContain('scoped=true');
    expect(calls[1].init.headers).toMatchObject({ 'X-Project': 'alpha' });
    await client.cases.list();
    expect(calls[2].url).toContain('/api/cases?size=500&scoped=true');
  });

  it('reaches tasks and cases only through the platform API, never an engine’s own REST API', async () => {
    const { fetch, calls } = fakeFetch([]);
    const client = createClient({ fetch, user: 'omar' });
    await client.tasks.inbox(['CREDIT_ANALYST']);
    await client.tasks.complete('t1', { decision: 'APPROVE', skipped: undefined, memo: { rating: 'A' } });
    await client.tasks.finished('creditApproval');
    await client.cases.running();
    await client.cases.openActivities();
    await client.cases.definitions();
    await client.cases.suspend('c1', true);
    await client.cases.cancel('c1', 'duplicate');
    await client.cases.move('c1', ['review'], 'approve');
    expect(calls.every((call) => new URL(call.url, 'http://x').pathname.startsWith('/api/'))).toBe(true);
    const complete = calls.find((call) => call.url.endsWith('/api/tasks/t1/complete'));
    expect(JSON.parse(complete!.init.body as string)).toEqual({ decision: 'APPROVE', memo: { rating: 'A' } });
    expect(JSON.parse(calls.at(-1)!.init.body as string)).toEqual({ from: ['review'], to: 'approve' });
  });

  it('turns a failed response into an ApiError with the engine message and cell errors', async () => {
    const { fetch } = fakeFetch({ message: 'Cell B2 is not FEEL', errors: [{ decisionId: 'd', rule: 1, column: 'x', cell: '>>', reason: 'bad' }] }, 400);
    const client = createClient({ fetch });
    const error = await client.models.deployDecision('a.dmn', '<xml/>').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe('Cell B2 is not FEEL');
    expect(error.status).toBe(400);
    expect(error.errors).toHaveLength(1);
  });

  it('answers null from optional lookups on 404', async () => {
    const { fetch } = fakeFetch({ message: 'no such form' }, 404);
    const client = createClient({ fetch });
    expect(await client.forms.get('missing')).toBeNull();
  });

  it('merges the inbox queries without duplicates, newest first', async () => {
    const task = (id: string, createTime: string) => ({ id, createTime, name: id });
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const data = url.includes('assignee=omar') ? [task('b', '2026-01-02')] : url.includes('ignoreAssignee') ? [task('a', '2026-01-01'), task('b', '2026-01-02')] : [task('a', '2026-01-01')];
      return new Response(JSON.stringify(data), { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    const client = createClient({ fetch, user: 'omar' });
    const tasks = await client.tasks.inbox(['CREDIT_ANALYST']);
    expect(tasks.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('types variables for the engine', () => {
    expect(toVariables({ n: 3, big: 2 ** 40, f: 1.5, b: true, s: 'x', o: { a: 1 }, nil: null, skip: undefined })).toEqual([
      { name: 'n', type: 'integer', value: 3 },
      { name: 'big', type: 'double', value: 2 ** 40 },
      { name: 'f', type: 'double', value: 1.5 },
      { name: 'b', type: 'boolean', value: true },
      { name: 's', type: 'string', value: 'x' },
      { name: 'o', type: 'json', value: { a: 1 } },
      { name: 'nil', type: 'string', value: null }
    ]);
  });
});

describe('helpers', () => {
  it('builds query strings from defined values only, repeating arrays', () => {
    expect(query({ a: 1, b: undefined, c: '', d: ['x', 'y'], e: true })).toBe('?a=1&d=x&d=y&e=true');
    expect(query({})).toBe('');
  });

  it('finds what a connector reads and the paths of a reply', () => {
    expect(connectorReads({ url: '{self}/x/{clientId}?k={env:KEY}', body: '{"n":"{counterparty.label}"}', headers: { A: '{token}' } })).toEqual(['clientId', 'counterparty', 'token']);
    expect(replyPaths({ a: 1, b: { c: [{ d: 2 }] } })).toEqual(['a', 'b.c[0].d']);
  });
});
