# create-orchestration-app

Creates an end-user application on the orchestration platform: a React + MUI app with a **My work** inbox,
a **Start a request** page and one page per configured process, each showing a dashboard template. Forms
and dashboards come from `@orchestration/forms` and `@orchestration/dashboard`, so they are the forms
designed in the platform and they change when the platform publishes a new version.

```bash
npx create-orchestration-app credit-desk --name "Credit desk" --port 5175 --engine http://localhost:8080 --project demo
cd credit-desk
npm install
npm run dev            # http://localhost:5175
```

Inside this repository the generator is `node packages/create-app/bin/create.mjs <dir>`. `apps/example-app`
was made with it and is what `npm run check:example-app` tests.

## What you get

| File                     | What it is                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `src/app.config.ts`      | **The file to edit**: engine URL, project, user, the processes and their dashboard templates, app components, what to do with form events |
| `src/theme.ts`           | The MUI theme; replace it with a design system that wraps MUI and every page follows       |
| `src/App.tsx`            | Header, navigation rail, routes                                                            |
| `src/pages/*`            | My work, a task, Start, a process, a case, and a page of the app's own (Client)            |
| `src/components/*`       | App components the platform's forms may place by name                                      |
| `src/platform.tsx`       | The config type and the provider that hands the client to the libraries (rarely edited)    |
| `vite.config.ts`         | Dev server with `/engine` proxied to the engine                                            |

Routes: `/` (My work), `/tasks/:taskId`, `/start/:processKey`, `/processes/:processKey`,
`/processes/:processKey/cases/:caseId`, `/cases/:caseId`, `/clients/:clientId`.

## Configuring it

```ts
export default defineApp({
  title: 'Credit desk',
  engineUrl: '/engine',                       // proxied in dev; the engine's URL in production
  project: 'demo',                            // the platform project (tenant) the app works in
  user: () => sessionStorage.getItem('app.user') ?? 'credit-analyst',   // later: from the SSO token
  processes: [
    { key: 'creditAssessment', label: 'Credit assessments', template: 'operations' },
    { key: 'creditApproval', label: 'Credit approvals', template: 'cases' }
  ],
  components: { ClientSummaryCard },          // placed by forms through the designer's "App component"
  onFormEvent: (event, { navigate }) => { … } // "Tell the application" buttons and component events
});
```

Templates: `work`, `cases`, `operations`, `team`, `analytics` (see `@orchestration/dashboard`). Leave
`template` out and the process's dashboard settings in the platform decide.

## Production

`npm run build` writes `dist/`, a static site. Either serve it behind the same reverse proxy as the engine
(keep `engineUrl: '/engine'`), or set `engineUrl` to the engine's URL and list the app's origin under
`platform.cors.allowed-origins` in the engine's `application.yml`.

Outside this repository install the three packages from their tarballs until a registry is set up:

```bash
npm run build:packages            # in the platform repository
npm pack -w packages/client -w packages/forms -w packages/dashboard
npm install ../orchestration-platform/orchestration-*.tgz   # in the app
```

## Login

There is none yet. `user()` names a user of the platform's directory and is sent as `X-User`. When login
arrives, `user()` reads the identity from the token and `createClient` gets a `headers` function that adds
the `Authorization` header; nothing else in the app changes.
