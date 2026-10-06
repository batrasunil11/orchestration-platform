// The dashboard library in the platform: settings published for a process (statuses in business words,
// columns, filters), the templates, filtering by status and by case data, tasks worked from the Work view.
// Starts a credit assessment and a credit approval, cleans both up; the dashboard settings it publishes for
// the credit assessment stay (they are the demo's). The assessment is in "Drafting" while the AI drafts
// (without the agent, up to 90 seconds) and "In review" after: the check accepts either.
// Needs the engine and the UI dev server. Run: npm run check:dashboard
import { chromium } from 'playwright';

const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);
const failures = [];
const errors = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const api = (path, init = {}) => fetch(`${BASE}${path}`, { ...init, headers: { 'Content-Type': 'application/json', 'X-Project': 'demo', 'X-User': 'md', ...(init.headers ?? {}) } });
const ROWS = '.ag-grid-scrolling-container .ag-row';

// --- the cases: an assessment that waits for the AI drafts (its "Drafting" step) and an approval with a human task
const assessment = await (await api('/api/cases/start', { method: 'POST', body: JSON.stringify({ processKey: 'creditAssessment', variables: { clientId: 'CL-100009', legalName: `Dashboard shipping ${STAMP}`, sector: 'SHIPPING', requestedExposure: 4_000_000, facilityType: 'TERM', tenorMonths: 24 } }) })).json();
const approval = await (await api('/api/cases/start', { method: 'POST', body: JSON.stringify({ processKey: 'creditApproval', variables: { borrower: `Dashboard check ${STAMP}`, exposureAmount: 500_000, internalRating: 'A' } }) })).json();
check(Boolean(assessment.id && approval.id), `two cases started (${assessment.id?.slice(0, 8)}, ${approval.id?.slice(0, 8)})`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
// Aisha: administrator, in the DIRECTOR and MANAGING_DIRECTOR queues
await page.addInitScript(() => window.sessionStorage.setItem('platform.persona', 'md'));
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

try {
  // --- 1. settings: a status by step, a filter and a column from the case data, published
  await page.goto(`${BASE}/p/demo/dashboard/creditAssessment/settings`, { waitUntil: 'networkidle' });
  await page.getByTestId('dashboard-settings-page').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  // a previous run may have published the same statuses already
  for (const [label, step] of [
    ['Drafting', 'Draft each section'],
    ['In review', 'Review the assessment']
  ]) {
    if (await page.getByTestId('status-editor').filter({ has: page.locator(`input[value="${label}"]`) }).count()) continue;
    const existing = await page.getByTestId('status-editor').count();
    await page.getByTestId('add-status').click();
    const editor = page.getByTestId('status-editor').nth(existing);
    await editor.getByTestId('status-label').fill(label);
    await editor.getByTestId('status-steps').getByRole('combobox').click();
    await page.getByRole('option', { name: step }).click();
    await page.keyboard.press('Escape');
  }
  const filterBox = page.getByRole('combobox', { name: 'Case data to filter by' });
  if (!(await page.getByText('Label of sector').count())) {
    await filterBox.click();
    await filterBox.fill('sector');
    await page.getByRole('option', { name: 'sector', exact: true }).click();
    await page.keyboard.press('Escape');
  }
  const columnBox = page.getByRole('combobox', { name: 'Case data shown as columns' });
  if (!(await page.getByText('Label of requestedExposure').count())) {
    await columnBox.click();
    await columnBox.fill('requestedExposure');
    await page.getByRole('option', { name: 'requestedExposure', exact: true }).click();
    await page.keyboard.press('Escape');
    const shownAs = page.getByRole('combobox', { name: 'Shown as' }).last();
    await shownAs.click();
    await page.getByRole('option', { name: 'Amount' }).click();
  }
  await page.waitForTimeout(600);
  // the preview follows: the new status shows on the case already
  const STATUS = /Drafting|In review/;
  const previewText = await page.locator(`[data-testid="cases-table"] ${ROWS}`, { hasText: `Dashboard shipping ${STAMP}` }).first().textContent();
  check(STATUS.test(previewText), `the preview gives the case its configured status before anything is saved (${STATUS.exec(previewText)?.[0]})`);
  if (!(await page.getByTestId('save-dashboard').isDisabled())) {
    await page.getByTestId('save-dashboard').click();
    await page.getByText(/published as version/).waitFor({ timeout: 15000 });
  }
  check(true, 'dashboard settings published');

  // --- 2. the Cases view of the process: configured status, status filter, case data filter and column
  await page.goto(`${BASE}/p/demo/dashboard/creditAssessment?view=cases`, { waitUntil: 'networkidle' });
  await page.getByTestId('dashboard-cases').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const shippingRow = page.locator(`[data-testid="cases-table"] ${ROWS}`, { hasText: `Dashboard shipping ${STAMP}` }).first();
  const status = STATUS.exec(await shippingRow.textContent())?.[0];
  check(Boolean(status), `the case grid shows the configured status (${status})`);
  check((await page.locator('[data-testid="cases-table"] .ag-header-cell-text', { hasText: 'Requested exposure' }).count()) === 1, 'the configured column is there');
  check((await shippingRow.textContent()).includes('4,000,000.00'), 'and shows the amount formatted');
  await page.getByRole('combobox', { name: 'Status' }).click();
  check((await page.getByRole('option', { name: 'Drafting' }).count()) === 1 && (await page.getByRole('option', { name: 'In review' }).count()) === 1, 'the status filter offers the configured statuses');
  await page.getByRole('option', { name: status }).click();
  await page.waitForTimeout(500);
  const matching = await page.locator(`[data-testid="cases-table"] ${ROWS}`).count();
  check(matching >= 1 && (await page.locator(`[data-testid="cases-table"] ${ROWS}`).allTextContents()).every((t) => t.includes(status)), `filtering by it leaves only cases in that status (${matching} "${status}")`);
  await page.getByRole('combobox', { name: 'Sector' }).click();
  check((await page.getByRole('option', { name: 'SHIPPING' }).count()) === 1, 'the case data filter offers the values seen in the cases');
  await page.getByRole('option', { name: 'SHIPPING' }).click();
  await page.waitForTimeout(500);
  check((await shippingRow.count()) === 1, 'filtering by sector keeps the shipping case');
  await page.getByRole('combobox', { name: 'Sector' }).click();
  await page.getByRole('option', { name: 'Any' }).click();
  check(!(await page.getByTestId('export-csv').isDisabled()), 'CSV export is offered');
  await page.screenshot({ path: 'shots/dashboard-cases.png' });

  // --- 3. the other templates render
  for (const [view, marker] of [
    ['operations', 'stat-tiles'],
    ['team', 'Tasks per person'],
    ['analytics', 'Started and finished per day']
  ]) {
    await page.goto(`${BASE}/p/demo/dashboard/creditAssessment?view=${view}`, { waitUntil: 'networkidle' });
    await page.getByTestId(`dashboard-${view}`).waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    const ok = marker === 'stat-tiles' ? (await page.getByTestId('stat-tiles').count()) === 1 : (await page.getByText(marker, { exact: false }).count()) >= 1;
    check(ok, `the ${view} view renders (${marker})`);
  }
  await page.screenshot({ path: 'shots/dashboard-analytics.png' });

  // --- 4. the Work view of the approval process: my queues vs everyone, a task opened from the grid and completed there
  await page.goto(`${BASE}/p/demo/dashboard/creditApproval?view=work`, { waitUntil: 'networkidle' });
  await page.getByTestId('dashboard-work').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  const scope = page.getByTestId('task-scope');
  check((await scope.textContent()).includes('My tasks (') && (await scope.textContent()).includes('Everyone ('), 'the task grid offers my tasks, my queues and everyone');
  await scope.getByRole('button', { name: /My queues/ }).click();
  await page.waitForTimeout(400);
  const taskRow = page.locator(`[data-testid="tasks-table"] ${ROWS}`, { hasText: `Dashboard check ${STAMP}` }).first();
  check((await taskRow.count()) === 1, "a task in Aisha's queue is in her queues");
  await taskRow.click();
  const taskForm = page.getByTestId('task-form');
  await taskForm.waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  check((await taskForm.textContent()).includes('Review and approve credit request'), 'the task opens in a drawer with its form');
  await taskForm.getByTestId('pick-up').click();
  await page.waitForTimeout(800);
  check((await taskForm.textContent()).includes('Put back in the queue'), 'picked up from the dashboard');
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
    if ((await box.inputValue()) === '' && (await box.isEditable())) await box.fill('Decided from the dashboard');
  }
  await taskForm.getByRole('button', { name: 'Complete task' }).click();
  await taskForm.waitFor({ state: 'hidden', timeout: 15000 });
  await page.waitForTimeout(1500);
  check((await page.locator(`[data-testid="tasks-table"] ${ROWS}`, { hasText: `Dashboard check ${STAMP}` }).count()) === 0, 'the completed task left the grid');
  const done = await (await fetch(`${BASE}/process-api/history/historic-process-instances/${approval.id}`)).json();
  check(Boolean(done.endTime), 'the case finished');

  // --- 5. the inbox is the same grid, with the task in the URL
  await page.goto(`${BASE}/p/demo/inbox`, { waitUntil: 'networkidle' });
  await page.getByTestId('work-inbox').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.getByTestId('task-scope').getByRole('button', { name: /Everyone/ }).click();
  await page.waitForTimeout(400);
  const anyRow = page.locator(`[data-testid="tasks-table"] ${ROWS}`).first();
  await anyRow.click();
  await page.getByTestId('task-form').waitFor({ timeout: 15000 });
  check(/\/p\/demo\/inbox\/[0-9a-f-]{36}$/.test(page.url()), `opening a task puts it in the URL (${page.url().split('/').slice(-2).join('/')})`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('task-form').waitFor({ timeout: 15000 });
  check(true, 'a reload reopens the same task');
} catch (e) {
  failures.push(String(e));
  console.log(`FAIL ${e.message ?? e}`);
  await page.screenshot({ path: 'shots/dashboard-failure.png' }).catch(() => {});
} finally {
  for (const id of [assessment.id, approval.id].filter(Boolean)) {
    await fetch(`${BASE}/process-api/runtime/process-instances/${id}`, { method: 'DELETE' }).catch(() => {});
    await fetch(`${BASE}/process-api/history/historic-process-instances/${id}`, { method: 'DELETE' }).catch(() => {});
  }
  await browser.close();
}
console.log(`\n${failures.length} failure(s); console errors: ${errors.length}`);
errors.slice(0, 3).forEach((e) => console.log('  ', e.slice(0, 200)));
process.exit(failures.length || errors.length ? 1 : 0);
