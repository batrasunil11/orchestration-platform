// The example end-user application (apps/example-app, port 5175) end to end: a request started from its
// Start page with the platform's form, the case on its process dashboard, the task worked from My work
// through the embedded form, an app component rendered by the app and a "Tell the application" button
// routed to one of its own pages. Needs the engine, the example app (scripts/dev.ps1 start app) and the
// demo models deployed. Run: npm run check:example-app
import { chromium } from 'playwright';

const APP = process.env.APP_URL ?? 'http://localhost:5175';
const ENGINE = process.env.ENGINE_URL ?? 'http://localhost:8080';
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);
const failures = [];
const errors = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const api = (path, init = {}) => fetch(`${ENGINE}${path}`, { ...init, headers: { 'Content-Type': 'application/json', 'X-Project': 'demo', 'X-User': 'md', ...(init.headers ?? {}) } });
const ROWS = '.ag-grid-scrolling-container .ag-row';

// The approval form gets an app component and a "tell the application" button for this run; restored at the end
const original = await (await api('/api/forms/credit-approval')).json();
const { version: _v, ...originalDefinition } = original;
const withApp = JSON.parse(JSON.stringify(originalDefinition));
withApp.schema.properties.clientCard = { title: 'Client' };
withApp.uiSchema.clientCard = { 'ui:field': 'appComponent', 'ui:options': { component: 'ClientSummaryCard', props: { name: 'borrower', rating: 'internalRating' } } };
withApp.uiSchema['ui:layout'] = withApp.uiSchema['ui:layout'] ?? { version: 2, blocks: [] };
withApp.uiSchema['ui:layout'].blocks = [{ row: [{ field: 'clientCard', span: 8 }, { action: 'appEvent', label: 'Open client', name: 'openClient', icon: 'openInNew', span: 4 }] }, ...withApp.uiSchema['ui:layout'].blocks];
check((await api('/api/forms', { method: 'POST', body: JSON.stringify(withApp) })).ok, 'approval form republished with an app component and an app event button');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const user = async (label) => {
  await page.getByTestId('user-switcher').getByRole('combobox').click();
  await page.getByRole('option', { name: label }).click();
  await page.waitForTimeout(800);
};
let caseId = null;

try {
  // --- 1. Dana starts a credit approval from the app's Start page
  await page.goto(`${APP}/start/creditApproval`, { waitUntil: 'networkidle' });
  await user('Dana');
  await page.getByRole('tab', { name: 'Credit approvals' }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const form = page.locator('form').first();
  await form.getByLabel('Borrower').fill(`App borrower ${STAMP}`);
  await form.getByLabel(/Exposure amount|Amount/).first().fill('750000');
  const rating = form.getByRole('combobox', { name: /rating/i }).first();
  if (await rating.count()) {
    await rating.click();
    await page.getByRole('option', { name: 'A', exact: true }).click();
  }
  await form.getByRole('button', { name: 'Submit' }).click();
  await page.waitForURL(/\/processes\/creditApproval\/cases\/[0-9a-f-]{36}$/, { timeout: 20000 });
  caseId = page.url().split('/').pop();
  check(Boolean(caseId), `starting a request navigates to the case on the process page (${caseId?.slice(0, 8)})`);
  await page.getByTestId('case-detail').waitFor({ timeout: 15000 });
  check((await page.getByTestId('case-detail').textContent()).includes(`App borrower ${STAMP}`), 'the case detail drawer shows the new case');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  check(page.url().endsWith('/processes/creditApproval'), 'closing the drawer returns to the process page URL');
  check((await page.locator(`[data-testid="cases-table"] ${ROWS}`, { hasText: `App borrower ${STAMP}` }).count()) === 1, "the process page's grid lists the case");

  // --- 2. Chen works the task from My work, on the task's own page
  await user('Chen');
  await page.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await page.getByTestId('work-inbox').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  const row = page.locator(`[data-testid="tasks-table"] ${ROWS}`, { hasText: `App borrower ${STAMP}` }).first();
  check((await row.count()) === 1, 'My work shows the approval task in Chen\'s queue');
  await row.click();
  await page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/, { timeout: 15000 });
  await page.getByTestId('task-form').waitFor({ timeout: 15000 });
  check(true, 'the task opens on its own page');
  // the app component the app registered, and the button that tells the app
  check((await page.getByTestId('client-summary-card').textContent()).includes(`App borrower ${STAMP}`), "the form's app component is rendered by the application, with the case data");
  await page.getByTestId('action-Open client').click();
  await page.getByTestId('client-page').waitFor({ timeout: 10000 });
  check(page.url().includes('/clients/'), '"Tell the application" took the app to its own client page');
  await page.goBack();
  await page.getByTestId('task-form').waitFor({ timeout: 15000 });
  const taskForm = page.getByTestId('task-form');
  await taskForm.getByTestId('pick-up').click();
  await page.waitForTimeout(600);
  const radios = taskForm.getByRole('radio');
  if (await radios.count()) await radios.first().check();
  const combos = taskForm.getByRole('combobox');
  if (await combos.count()) {
    await combos.first().click();
    await page.getByRole('option').first().click();
  }
  const boxes = taskForm.locator('textarea, input[type="text"]');
  for (let i = 0; i < (await boxes.count()); i++) {
    const box = boxes.nth(i);
    if ((await box.inputValue()) === '' && (await box.isEditable())) await box.fill('Approved from the application');
  }
  await taskForm.getByRole('button', { name: 'Complete task' }).click();
  await page.waitForURL(`${APP}/`, { timeout: 15000 });
  check(true, 'completing the task returns to My work');
  const done = await (await fetch(`${ENGINE}/process-api/history/historic-process-instances/${caseId}`)).json();
  check(Boolean(done.endTime), 'the case finished in the engine');

  // --- 3. a case link of its own
  await page.goto(`${APP}/cases/${caseId}`, { waitUntil: 'networkidle' });
  await page.getByTestId('case-detail').waitFor({ timeout: 15000 });
  check((await page.getByTestId('case-detail').textContent()).includes('Completed'), 'a case URL opens the finished case on a page of its own');
  await page.screenshot({ path: 'shots/app-case.png' });
} catch (e) {
  failures.push(String(e));
  console.log(`FAIL ${e.message ?? e}`);
  await page.screenshot({ path: 'shots/app-failure.png' }).catch(() => {});
} finally {
  await api('/api/forms', { method: 'POST', body: JSON.stringify(originalDefinition) }).catch(() => {});
  if (caseId) {
    await fetch(`${ENGINE}/process-api/runtime/process-instances/${caseId}`, { method: 'DELETE' }).catch(() => {});
    await fetch(`${ENGINE}/process-api/history/historic-process-instances/${caseId}`, { method: 'DELETE' }).catch(() => {});
  }
  await browser.close();
}
console.log(`\n${failures.length} failure(s); console errors: ${errors.length}`);
errors.slice(0, 3).forEach((e) => console.log('  ', e.slice(0, 200)));
process.exit(failures.length || errors.length ? 1 : 0);
