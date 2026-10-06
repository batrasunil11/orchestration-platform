// Drives the case monitor in a headless browser: starts a case through the engine, finds it in the
// table, opens it, checks the diagram, timeline, data, permissions, supervisor actions and completes
// the task from the drawer. Needs the engine (8080) and the UI dev server (5173). Run: npm run check:cases
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

// The UI under test; UI_URL points at another dev server (one proxying to a second engine, for example)
const BASE = process.env.UI_URL ?? 'http://localhost:5173';

const OUT = process.env.SHOTS ?? 'shots';
mkdirSync(OUT, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message.slice(0, 300)));
process.on('uncaughtException', async (e) => {
  console.log('FAIL', e.message.split('\n')[0]);
  await page.screenshot({ path: `${OUT}/cases-failure.png` }).catch(() => {});
  await browser.close();
  process.exit(1);
});

// A credit approval case with a subject we can find; inputs come from the saved rules test cases
const tests = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../usecases/credit-approval-routing/tests/approval-authority.tests.json'), 'utf8'));
const subject = `Case Check ${Date.now().toString(36).toUpperCase().slice(-5)}`;
const variables = Object.entries({ clientName: subject, ...tests[0].inputs }).map(([name, value]) => ({
  name,
  value,
  type: typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'double') : typeof value === 'boolean' ? 'boolean' : 'string'
}));
const started = await page.request.post(`${BASE}/process-api/runtime/process-instances`, {
  data: { processDefinitionKey: 'creditApproval', tenantId: 'demo', variables }
});
check(started.ok(), `started a credit approval case (${started.status()})`);
const caseId = (await started.json()).id;

const persona = async (name) => {
  await page.getByTestId('persona-switcher').getByRole('combobox').click();
  await page.getByRole('option', { name }).click();
  await page.waitForTimeout(800);
};
const closeDrawer = async () => {
  await page.keyboard.press('Escape');
  await detail().waitFor({ state: 'hidden', timeout: 10000 });
  await page.waitForTimeout(400);
};
const detail = () => page.getByTestId('case-detail');
// CSS locators on purpose: while the drawer is open MUI hides the page from the accessibility tree
const caseRow = () => page.getByTestId('cases-table').locator('.ag-grid-scrolling-container .ag-row', { hasText: subject });
const openCase = async () => {
  await page.getByRole('button', { name: 'refresh cases' }).click();
  await caseRow().waitFor({ timeout: 15000 });
  const text = await caseRow().textContent();
  await caseRow().click();
  await detail().waitFor();
  await page.waitForTimeout(800);
  return text;
};

await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: 'Dashboard', exact: true }).click();
await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
await page.waitForTimeout(1500);

const rowText = await openCase();
check(rowText.includes('Waiting on a person'), 'row shows Waiting on a person');
check(rowText.includes('Review and approve credit request'), 'row shows the current step');
let text = await detail().textContent();
check(text.includes(subject), 'drawer shows the subject');
await page.locator('[data-testid="case-diagram"] svg').first().waitFor({ timeout: 10000 });
const markers = await page.locator('[data-testid="case-diagram"] .step-current').count();
check(markers === 1, `diagram highlights the current step (${markers})`);
check((await page.locator('[data-testid="case-diagram"] .step-done').count()) >= 2, 'diagram marks the finished steps');
const timeline = await page.getByTestId('case-timeline').textContent();
check(timeline.includes('Determine approval authority') && timeline.includes('in progress'), 'timeline lists the steps with the current one in progress');
await page.screenshot({ path: `${OUT}/cases-overview.png` });

await detail().getByRole('tab', { name: /^Data/ }).click();
await page.waitForTimeout(300);
check((await page.getByTestId('case-data').textContent()).includes('approverLevel'), 'data tab shows the rules outcome (approverLevel)');

// Dana (relationship manager) is not in the approver queue: the form is withheld with an explanation
await detail().getByRole('tab', { name: /^Form/ }).click();
await page.waitForTimeout(500);
text = await detail().textContent();
check(text.includes('Someone in that queue works it'), 'form withheld for a persona outside the queue');
check(text.includes('Reassigning, suspending') === false, 'no supervisor text on the form tab');
await detail().getByRole('tab', { name: 'Actions' }).click();
await page.waitForTimeout(300);
check((await detail().textContent()).includes('need a supervisor'), 'actions need a supervisor persona');
await page.screenshot({ path: `${OUT}/cases-no-permission.png` });

// The demo "All queues" persona is a supervisor and may work every queue
await closeDrawer();
await persona('All queues');
await openCase();
await detail().getByRole('tab', { name: 'Actions' }).click();
await page.waitForTimeout(300);
await detail().getByRole('button', { name: 'Suspend' }).click();
await page.getByText('Case suspended').waitFor({ timeout: 10000 });
await page.waitForTimeout(1200);
check((await detail().textContent()).includes('Suspended'), 'case suspended from the drawer');
await detail().getByRole('button', { name: 'Resume' }).click();
await page.getByText('Case resumed').waitFor({ timeout: 10000 });
await page.waitForTimeout(1200);
check((await detail().textContent()).includes('Waiting on a person'), 'case resumed');
// the supervisor picks a person from the directory
await detail().getByLabel('Assign to').click();
await page.getByRole('option', { name: /Chen Wei/ }).click();
await detail().getByRole('button', { name: 'Assign', exact: true }).click();
await page.getByText('Assigned to Chen Wei').waitFor({ timeout: 10000 });
await page.waitForTimeout(1200);
check((await caseRow().textContent()).includes('(Chen Wei)'), 'table shows the assignee by name');
await page.screenshot({ path: `${OUT}/cases-actions.png` });

// Complete the task from the drawer
await detail().getByRole('tab', { name: /^Form/ }).click();
await page.waitForTimeout(800);
const drawerForm = detail();
const combos = drawerForm.getByRole('combobox');
if (await combos.count()) {
  await combos.first().click();
  await page.getByRole('option').first().click();
}
// A decision is never pre-selected: pick the first radio button when the form has some
const radios = drawerForm.getByRole('radio');
if (await radios.count()) await radios.first().check();
const boxes = drawerForm.locator('textarea, input[type="text"]');
for (let i = 0; i < (await boxes.count()); i++) {
  const box = boxes.nth(i);
  if ((await box.inputValue()) === '' && (await box.isEditable())) await box.fill('Checked from the case monitor');
}
await drawerForm.getByRole('button', { name: 'Complete task' }).click();
await page.getByText('Task completed').waitFor({ timeout: 15000 });
await page.waitForTimeout(1200);
check((await detail().textContent()).includes('Completed'), 'case shows Completed after the task is done from the drawer');
await page.screenshot({ path: `${OUT}/cases-completed.png` });
await closeDrawer();

// Filters: the completed case is hidden under "Open" and visible under "Completed" and by process
check((await caseRow().count()) === 0, 'open filter hides the completed case');
await page.getByRole('combobox', { name: /^Status/ }).click();
await page.getByRole('option', { name: 'Completed' }).click();
await page.waitForTimeout(500);
check((await caseRow().count()) === 1, 'completed filter shows it');
// the grid's own process filter (the page header has a process picker too, for a process's dashboard)
await page.getByTestId('case-grid').getByRole('combobox', { name: /^Process/ }).click();
await page.getByRole('option', { name: 'Credit Approval Routing' }).click();
await page.waitForTimeout(500);
const processCells = await page.getByTestId('cases-table').locator('.ag-grid-scrolling-container .ag-row .ag-cell[col-id="processName"]').allTextContents();
check(processCells.length > 0 && processCells.every((p) => p === 'Credit Approval Routing'), 'process filter narrows the table');
await page.getByLabel('Search').fill(subject);
await page.waitForTimeout(400);
check((await page.getByTestId('cases-table').locator('.ag-grid-scrolling-container .ag-row').count()) === 1, 'search narrows to the one case');
await page.screenshot({ path: `${OUT}/cases-filtered.png` });

console.log(`\n${failures.length} failure(s); console errors: ${errors.length}; case ${caseId}`);
errors.forEach((e) => console.log(' -', e));
await browser.close();
process.exit(failures.length || errors.length ? 1 : 0);
