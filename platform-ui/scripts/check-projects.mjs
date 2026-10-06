// Projects and page URLs: a project is created from the header, gets its own processes and cases, and
// another browser tab on the demo project never sees them; every page has a URL that reopens it; the
// Models page shows one row per model with its versions underneath. Creates a throwaway project and
// process, removes them. Needs the engine and the UI dev server. Run: npm run check:projects
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);
const PROJECT = `check-${STAMP.toLowerCase()}`;
const PROCESS_KEY = `isolated${STAMP}`;
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const api = (project, path, init = {}) => fetch(`${BASE}${path}`, { ...init, headers: { 'Content-Type': 'application/json', 'X-Project': project, 'X-User': 'md', ...(init.headers ?? {}) } });

const browser = await chromium.launch();
// Two "tabs": Aisha (administrator) in the first, the default persona in the second
const admin = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await admin.addInitScript(() => window.sessionStorage.setItem('platform.persona', 'md'));
const page = await admin.newPage();
const other = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
other.on('pageerror', (e) => errors.push(String(e)));

try {
  // --- 1. the Models page: one row per model, versions folded underneath, filters and search
  await page.goto(`${BASE}/p/demo/models`, { waitUntil: 'networkidle' });
  await page.getByTestId('model-row-creditApproval').waitFor({ timeout: 15000 });
  const rowsBefore = await page.locator('[data-testid^="model-row-"]').count();
  const versionsText = await page.getByTestId('model-row-creditApproval').textContent();
  check(/\d+ of \d+/.test(versionsText), `a model with many versions is one row saying which version is latest (${/\d+ of \d+/.exec(versionsText)?.[0]})`);
  await page.getByRole('button', { name: 'expand creditApproval' }).click();
  await page.waitForTimeout(500);
  const versionRows = await page.getByTestId('versions-creditApproval').locator('tr').count();
  check(versionRows >= 2, `expanding a model lists its versions (${versionRows})`);
  await page.getByTestId('models-filter').getByRole('tab', { name: /Rules tables/ }).click();
  await page.waitForTimeout(400);
  const chips = await page.locator('[data-testid^="model-row-"] .MuiChip-label').allTextContents();
  check(chips.length > 0 && chips.filter((c) => ['Process', 'Form', 'Dashboard'].includes(c)).length === 0, 'the Rules tables filter leaves only rules tables');
  await page.getByTestId('models-filter').getByRole('tab', { name: /^All/ }).click();
  await page.getByLabel('Search models').fill('assessment band');
  await page.waitForTimeout(400);
  check((await page.locator('[data-testid^="model-row-"]').count()) === 1, 'searching by name narrows the list to the match');
  await page.getByLabel('Search models').fill('');

  // --- 2. a new project from the header; the URL changes with it
  await page.getByTestId('project-switcher').getByRole('combobox').click();
  await page.getByTestId('project-new').click();
  await page.getByRole('dialog').getByLabel('Name').fill(`Check project ${STAMP}`);
  const suggestedKey = await page.getByRole('dialog').getByLabel('Key').inputValue();
  check(suggestedKey === `check-project-${STAMP.toLowerCase()}`, `the key is suggested from the name (${suggestedKey})`);
  await page.getByRole('dialog').getByLabel('Key').fill(PROJECT);
  await page.getByTestId('create-project').click();
  await page.waitForURL(`**/p/${PROJECT}/models`, { timeout: 15000 });
  check(page.url().includes(`/p/${PROJECT}/models`), `creating a project opens its Models page (${page.url()})`);
  await page.waitForTimeout(800);
  check((await page.getByText(/Nothing in this project yet/).count()) === 1, 'the new project is empty');
  check((await page.getByTestId('project-switcher').getByRole('combobox').inputValue()) === `Check project ${STAMP}`, 'the header shows the new project');

  // --- 3. a process deployed in the new project, through the API with the project header
  const bpmn = readFileSync(new URL('../../usecases/credit-approval-routing/bpmn/credit-approval.bpmn20.xml', import.meta.url), 'utf8')
    .replace('id="creditApproval"', `id="${PROCESS_KEY}"`)
    .replace('name="Credit Approval Routing"', `name="Isolated process ${STAMP}"`);
  const deployed = await api(PROJECT, '/api/models/processes', { method: 'POST', body: JSON.stringify({ fileName: `${PROCESS_KEY}.bpmn20.xml`, xml: bpmn }) });
  check(deployed.ok, `a process deploys into the project (${deployed.status})`);
  const dmn = readFileSync(new URL('../../usecases/credit-approval-routing/dmn/approval-authority.dmn', import.meta.url), 'utf8');
  check((await api(PROJECT, '/api/models/decisions', { method: 'POST', body: JSON.stringify({ fileName: 'approval-authority.dmn', xml: dmn }) })).ok, 'its rules table deploys into the project too');
  const started = await api(PROJECT, '/api/cases/start', { method: 'POST', body: JSON.stringify({ processKey: PROCESS_KEY, variables: { borrower: `Isolated borrower ${STAMP}`, exposureAmount: 500000, internalRating: 'A' } }) });
  check(started.ok, `a case starts in the project (${started.status})`);
  const caseId = (await started.json()).id;

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId(`model-row-${PROCESS_KEY}`).waitFor({ timeout: 15000 });
  check((await page.locator('[data-testid^="model-row-"]').count()) === 2, 'the project lists its own two models and nothing of the demo project');

  // --- 4. the other tab, on the demo project, sees none of it
  await other.goto(`${BASE}/p/demo/models`, { waitUntil: 'networkidle' });
  await other.getByTestId('model-row-creditApproval').waitFor({ timeout: 15000 });
  check((await other.getByTestId(`model-row-${PROCESS_KEY}`).count()) === 0 && (await other.locator('[data-testid^="model-row-"]').count()) === rowsBefore, 'the demo project in another tab does not list the new process');
  await other.goto(`${BASE}/p/demo/inbox`, { waitUntil: 'networkidle' });
  await other.waitForTimeout(1200);
  check((await other.getByText(`Isolated borrower ${STAMP}`).count()) === 0, 'nor does its inbox show the case');
  await page.goto(`${BASE}/p/${PROJECT}/inbox`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const inboxText = await page.textContent('body');
  check(inboxText.includes('Review and approve credit request') && inboxText.includes(`Isolated process ${STAMP}`), 'the project\'s inbox shows the task of the case started in it');
  // the demo project's cases do not leak into the new project either
  await page.goto(`${BASE}/p/${PROJECT}/dashboard`, { waitUntil: 'networkidle' });
  await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const casesText = await page.getByTestId('cases-table').textContent();
  check(casesText.includes(`Isolated process ${STAMP}`) && !casesText.includes('Credit Approval Routing'), `the project's Dashboard lists its case and none of the demo cases (${casesText.slice(0, 80)})`);

  // --- 5. deep links: the URL names the editor and the model; an unknown project is a message, not an empty screen
  await page.goto(`${BASE}/p/${PROJECT}/process/${PROCESS_KEY}`, { waitUntil: 'networkidle' });
  await page.locator('.djs-element[data-element-id="approve"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  check((await page.getByTestId('editor-title').textContent()) === `Isolated process ${STAMP}`, 'a process URL opens that process in the editor');
  await page.getByRole('combobox', { name: 'Process' }).click();
  const offered = await page.getByRole('option').allTextContents();
  check(offered.some((o) => o.includes(`Isolated process ${STAMP}`)) && !offered.some((o) => o.includes('Credit Approval Routing')), `the picker offers only this project's processes (${offered.length})`);
  await page.keyboard.press('Escape');
  await page.goto(`${BASE}/p/demo/rules/approvalAuthority`, { waitUntil: 'networkidle' });
  await page.getByRole('combobox', { name: /^Rules table/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  check((await page.getByRole('combobox', { name: /^Rules table/ }).inputValue()) === 'Approval Authority', 'a rules URL opens that table');
  await page.goto(`${BASE}/p/demo/data/connectors`, { waitUntil: 'networkidle' });
  check((await page.getByTestId('data-tabs').getByRole('tab', { selected: true }).textContent()) === 'Connectors', 'the Data page URL names its tab');
  await page.goto(`${BASE}/p/no-such-project/inbox`, { waitUntil: 'networkidle' });
  check((await page.getByText(/There is no project called/).count()) === 1, 'an unknown project in the URL says so and offers the demo project');
  await page.getByRole('link', { name: 'Go to the demo project' }).click();
  await page.waitForURL('**/p/demo/inbox');
  check(page.url().endsWith('/p/demo/inbox'), 'the link goes back to the demo project');

  // --- 6. switching project in the header keeps the page, drops the model key
  await page.goto(`${BASE}/p/demo/process/creditApproval`, { waitUntil: 'networkidle' });
  await page.getByTestId('project-switcher').getByRole('combobox').click();
  await page.getByTestId(`project-option-${PROJECT}`).click();
  await page.waitForURL(`**/p/${PROJECT}/process**`, { timeout: 15000 });
  await page.waitForTimeout(1500);
  check(page.url().includes(`/p/${PROJECT}/process/${PROCESS_KEY}`), `switching project stays on the Process page and opens that project's process (${page.url()})`);

  // --- 7. the project cannot be deleted while it has models; emptied, it can
  const refused = await api(PROJECT, `/api/projects/${PROJECT}`, { method: 'DELETE' });
  check(refused.status === 409, `a project with models is not deleted (${refused.status})`);
  await api(PROJECT, `/api/models/BPMN/${PROCESS_KEY}?cascade=true`, { method: 'DELETE' });
  await api(PROJECT, '/api/models/DMN/approvalAuthority', { method: 'DELETE' });
  const removed = await api(PROJECT, `/api/projects/${PROJECT}`, { method: 'DELETE' });
  check(removed.status === 204, `an empty project is deleted (${removed.status})`);
  check((await fetch(`${BASE}/process-api/history/historic-process-instances/${caseId}`)).status === 404, 'its case went with the process');
  // the demo table of the same key is untouched
  check((await (await fetch(`${BASE}/api/models`)).json()).some((m) => m.type === 'DMN' && m.key === 'approvalAuthority'), 'the demo project\'s table of the same key is untouched');
} catch (e) {
  failures.push(String(e));
  console.log(`FAIL ${e.message ?? e}`);
  await page.screenshot({ path: 'shots/projects-failure.png' }).catch(() => {});
} finally {
  // leftovers of a failed run
  await api(PROJECT, `/api/models/BPMN/${PROCESS_KEY}?cascade=true`, { method: 'DELETE' }).catch(() => {});
  await api(PROJECT, '/api/models/DMN/approvalAuthority', { method: 'DELETE' }).catch(() => {});
  await api(PROJECT, `/api/projects/${PROJECT}`, { method: 'DELETE' }).catch(() => {});
  await browser.close();
}
console.log(`\n${failures.length} failure(s); page errors: ${errors.length}`);
errors.slice(0, 3).forEach((e) => console.log('  ', e.slice(0, 200)));
process.exit(failures.length || errors.length ? 1 : 0);
