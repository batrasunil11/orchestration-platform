// Drives the form builder in a headless browser: create a form, add fields of several types with a
// conditional one, watch the preview, save a draft, publish, attach the form to a process step, deploy,
// start a case and complete the task with the new form from the inbox. Then restores the demo process.
// Needs the engine (8080) and the UI dev server (5173). Run: npm run check:forms
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const OUT = process.env.SHOTS ?? 'shots';
mkdirSync(OUT, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message.slice(0, 300)));
process.on('uncaughtException', async (e) => {
  console.log('FAIL', e.message.split('\n')[0]);
  errors.forEach((err) => console.log(' console:', err));
  await page.screenshot({ path: `${OUT}/forms-failure.png` }).catch(() => {});
  await browser.close();
  process.exit(1);
});

const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
const dialog = () => page.getByRole('dialog');
const editor = () => page.getByTestId('field-editor');
const preview = () => page.getByTestId('form-preview');
const title = () => page.getByTestId('editor-title').textContent();
const statusChip = async () => (await page.locator('.MuiChip-root', { hasText: /Draft|Published|Not saved|Demo file/ }).first().textContent()) ?? '';
const fillAndTab = async (locator, value) => {
  await locator.fill(value);
  await locator.press('Tab');
  await page.waitForTimeout(250);
};
const chooseOption = async (combobox, option) => {
  await combobox.click();
  await page.getByRole('option', { name: option }).click();
  await page.waitForTimeout(300);
};
const addField = async (type) => {
  await page.getByRole('button', { name: 'Add field' }).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${type}`) }).click();
  await page.waitForTimeout(300);
};

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await tab('Forms');
await preview().waitFor({ timeout: 15000 });
await page.waitForTimeout(1000);
check((await title()).length > 0, `forms tab opens a demo form (${await title()})`);
check((await page.getByTestId('field-list').textContent()).includes('exposureAmount'), 'demo form read into builder fields');

// --- 1. a new form with several field types and a conditional field
const formTitle = `Waiver request ${STAMP}`;
await page.getByRole('button', { name: 'New' }).click();
await dialog().getByLabel('Name', { exact: true }).fill(formTitle);
const formKey = await dialog().getByLabel('Key', { exact: true }).inputValue();
await page.getByRole('button', { name: 'Create' }).click();
await page.waitForTimeout(800);
check((await title()) === formTitle, 'new empty form opens');
check((await statusChip()).includes('Not saved yet'), 'status not saved yet');

await addField('Number');
await fillAndTab(editor().getByLabel('Label'), 'Amount (USD)');
check((await editor().getByLabel('Field name').inputValue()) === 'amountUsd', 'field name derived from the label');
await editor().getByLabel('Required').check();
await fillAndTab(editor().getByLabel('Minimum'), '0');

await addField('Choice');
await fillAndTab(editor().getByLabel('Label'), 'Decision');
await editor().getByLabel('Options, one per line').fill('APPROVE | Approve\nREJECT | Reject');
await editor().getByLabel('Options, one per line').press('Tab');
await editor().getByLabel('Required').check();
await editor().getByLabel('Radio buttons instead of a drop-down').check();
await page.waitForTimeout(300);

await addField('Long text');
await fillAndTab(editor().getByLabel('Label'), 'Reason for rejection');
await chooseOption(editor().getByRole('combobox', { name: /^Field/ }), 'Decision');
await fillAndTab(editor().getByLabel('equals'), 'REJECT');

const listText = await page.getByTestId('field-list').textContent();
check(listText.includes('amountUsd') && listText.includes('decision') && listText.includes('reasonForRejection'), 'three fields listed');
check(listText.includes('only when decision = REJECT'), 'conditional field described in the list');

// The preview reacts: the reason appears only when Reject is chosen
check((await preview().textContent()).includes('Amount (USD)'), 'preview shows the amount field');
check(!(await preview().textContent()).includes('Reason for rejection'), 'conditional field hidden by default');
await preview().getByLabel('Reject').check();
await page.waitForTimeout(400);
check((await preview().textContent()).includes('Reason for rejection'), 'conditional field appears when Reject is chosen');
await preview().getByLabel('Amount (USD)').fill('250000');
await preview().getByLabel('Reason for rejection').fill('Outside policy');
await preview().getByRole('button', { name: 'Submit (preview)' }).click();
await page.waitForTimeout(400);
const values = (await page.getByTestId('preview-values').textContent()) ?? '';
check(values.includes('"amountUsd": 250000') && values.includes('"decision": "REJECT"') && values.includes('Outside policy'), `preview submit shows the case data (${values.replace(/\s+/g, ' ').slice(0, 100)})`);
await page.screenshot({ path: `${OUT}/forms-builder.png` });

// --- 2. save a draft, reload, publish
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft of .* saved/).waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
check((await statusChip()).includes('Draft'), `status after save (${await statusChip()})`);
await page.reload({ waitUntil: 'networkidle' });
await tab('Forms');
await preview().waitFor({ timeout: 15000 });
await chooseOption(page.getByRole('combobox', { name: /^Form/ }), new RegExp(formTitle));
await page.waitForTimeout(800);
check((await page.getByTestId('field-list').textContent()).includes('reasonForRejection'), 'draft reopened with its fields after a reload');
await page.getByRole('button', { name: 'Publish' }).click();
await page.locator('.MuiAlert-message', { hasText: /Published version 1/ }).waitFor({ timeout: 15000 });
await page.waitForTimeout(600);
check((await statusChip()).includes('Published version 1'), `status after publish (${await statusChip()})`);
await page.getByRole('button', { name: 'Close' }).click().catch(() => {});

// JSON view shows the generated schema
await page.getByRole('button', { name: 'JSON' }).click();
await page.waitForTimeout(300);
const json = await page.getByTestId('form-json').locator('textarea').first().inputValue();
check(json.includes('"allOf"') && json.includes('"const": "REJECT"'), 'JSON view shows the if/then rule');
await page.getByRole('button', { name: 'Fields' }).click();

// --- 3. the form is offered to process steps; attach it to the credit approval task and deploy
await tab('Process');
await page.locator('.djs-element[data-element-id="approve"]').waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
await page.locator('.djs-element[data-element-id="approve"]').click();
await page.getByTestId('properties-panel').getByText('Human task').waitFor();
const formSelect = page.getByTestId('properties-panel').getByRole('combobox', { name: /^Form/ });
await chooseOption(formSelect, new RegExp(formTitle));
check((await formSelect.textContent()).includes(formTitle), 'new form selectable on a human task');
await page.getByRole('button', { name: 'Deploy' }).click();
await page.locator('.MuiAlert-message', { hasText: /Deployed version/ }).waitFor({ timeout: 15000 });
await page.getByRole('button', { name: 'Close' }).click().catch(() => {});

// --- 4. a case reaches the task; the inbox renders the new form; complete it
const subject = `Form check ${STAMP}`;
const started = await page.request.post('http://localhost:5173/process-api/runtime/process-instances', {
  data: {
    processDefinitionKey: 'creditApproval',
    variables: [
      { name: 'clientName', value: subject, type: 'string' },
      { name: 'exposureAmount', value: 1000000, type: 'integer' },
      { name: 'internalRating', value: 'A', type: 'string' }
    ]
  }
});
check(started.ok(), `started a credit approval case (${started.status()})`);
await tab('Inbox');
await page.locator('header').getByRole('combobox').click();
await page.getByRole('option', { name: 'All queues' }).click();
await page.waitForTimeout(1200);
await page.getByRole('button', { name: 'refresh' }).click();
await page.waitForTimeout(800);
const item = page.locator('.MuiListItemButton-root', { hasText: 'Review and approve credit request' }).first();
await item.click();
await page.getByRole('dialog').getByText('Amount (USD)').waitFor({ timeout: 10000 }).catch(() => {});
const drawer = page.locator('.MuiDrawer-paper');
check((await drawer.textContent()).includes('Amount (USD)'), 'inbox renders the new form on the task');
await drawer.getByLabel('Amount (USD)').fill('500000');
await drawer.getByLabel('Approve').check();
await page.screenshot({ path: `${OUT}/forms-inbox.png` });
await drawer.getByRole('button', { name: 'Complete task' }).click();
await drawer.waitFor({ state: 'hidden', timeout: 10000 });
check(true, 'task completed with the new form');

// --- 5. Models page lists the form; restore the demo process to its original form
await tab('Models');
await page.getByTestId('registry-table').waitFor();
await page.waitForTimeout(600);
const row = page.getByTestId('registry-table').locator('tbody tr', { hasText: formKey });
check((await row.count()) >= 1 && (await row.first().textContent()).includes('FORM'), 'registry lists the published form');
await page.screenshot({ path: `${OUT}/forms-registry.png` });
await tab('Process');
await page.locator('.djs-element[data-element-id="approve"]').waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
await page.locator('.djs-element[data-element-id="approve"]').click();
await page.getByTestId('properties-panel').getByText('Human task').waitFor();
await chooseOption(page.getByTestId('properties-panel').getByRole('combobox', { name: /^Form/ }), /Credit request approval/);
await page.getByRole('button', { name: 'Deploy' }).click();
await page.locator('.MuiAlert-message', { hasText: /Deployed version/ }).waitFor({ timeout: 15000 });
check(true, 'demo process restored to its original form');

console.log(`\n${failures.length} failure(s); console errors: ${errors.length}; form ${formKey}`);
errors.forEach((e) => console.log(' -', e));
await browser.close();
process.exit(failures.length || errors.length ? 1 : 0);
