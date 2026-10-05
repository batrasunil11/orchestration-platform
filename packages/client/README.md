# @orchestration/client

The API client of the orchestration platform. One object knows where the engine is, who is using it and
which project they work in; every call carries the user (`X-User`) and the project (`X-Project`), and the
engine's own queries are limited to the project's tenant when you ask for that.

```ts
import { createClient } from '@orchestration/client';

const client = createClient({
  baseUrl: 'https://engine.example.com', // '' (default) = the page's own origin, e.g. behind a dev proxy
  project: 'demo',                        // the project (tenant); default 'demo'
  user: 'credit-analyst',                 // who is using the screens
  headers: async () => ({ Authorization: `Bearer ${await getToken()}` }), // optional, once login exists
  scopeCasesToProject: true               // tasks, cases and definitions of this project only
});

const tasks = await client.tasks.inbox(['CREDIT_ANALYST']);
const values = await client.tasks.variables(tasks[0].id);
await client.tasks.complete(tasks[0].id, { decision: 'APPROVE' });

const instance = await client.cases.start('creditAssessment', { clientId: 'CL-100003', requestedExposure: 3_000_000 });
```

## What is in it

| Namespace           | For                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------- |
| `client.tasks`      | inbox queries, one task, its variables and queues, pick up / put back, complete, update |
| `client.cases`      | start, running / finished / all cases with their data, activities, definitions, suspend, cancel, move, messages |
| `client.forms`      | published forms: list, one by key, publish                                             |
| `client.models`     | registry: deploy, drafts, working copy, sources, start forms, observed variables       |
| `client.lookups`    | data sources: list (cached), search, definitions, preview                             |
| `client.connectors` | HTTP connectors and the catalogue of connectors and agents                             |
| `client.files`      | upload with progress, URLs for a stored file                                          |
| `client.directory`  | people and groups (cached), the current user                                          |
| `client.projects`   | projects                                                                              |

`client.get / post / put / del` reach any other endpoint with the same headers. Every failure is an
`ApiError` with the engine's message, the HTTP status and, for a rules table, the cells it refused.

`setUser`, `setProject` and `setScopeCasesToProject` change the client in place, so a persona or project
switcher needs no new client.

## No React, no dependencies

The package is plain TypeScript over `fetch`; it runs in the browser and in Node (pass `fetch` in the
options to use another implementation). The React libraries (`@orchestration/forms`,
`@orchestration/dashboard`) take a client through their provider.

## Building

`npm run build` writes `dist/index.js` (ESM) and the type declarations; `npm pack` makes the tarball an
application installs until a package registry is set up.
