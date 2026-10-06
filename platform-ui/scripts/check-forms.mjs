// Drives the form designer in a headless browser: publish the demo forms, build a form by clicking and
// dragging controls onto the canvas (two fields on one row, a conditional field with a FEEL rule, a
// rich text field, a table, a section, tabs), resize a cell, test it, save a draft, publish, attach it
// to a process step from the panel, jump back with "Open form", start a case whose variables pre-fill
// the task form, complete it from the inbox; then change a demo task form and show an already-running
// case using the new version. Restores the demo models at the end.
// Needs the engine (8080) and the UI dev server (5173). Run: npm run check:forms
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { cleanupStamp } from './lib/cleanup.mjs';

// The UI under test; UI_URL points at another dev server (one proxying to a second engine, for example)
const BASE = process.env.UI_URL ?? 'http://localhost:5173';

const OUT = process.env.SHOTS ?? 'shots';
mkdirSync(OUT, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
const errors = [];
// 404s are handled by the screens (for example an engine without the observed-variables endpoint)
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource.*404/.test(m.text()) && errors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message.slice(0, 300)));
process.on('uncaughtException', async (e) => {
  console.log('FAIL', e.message.split('\n')[0]);
  errors.forEach((err) => console.log(' console:', err));
  await page.screenshot({ path: `${OUT}/forms-failure.png` }).catch(() => {});
  await cleanupStamp(BASE, STAMP);
  await browser.close();
  process.exit(1);
});

const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
const dialog = () => page.getByRole('dialog');
const editor = () => page.getByTestId('field-editor');
const palette = () => page.getByTestId('field-palette');
const canvas = () => page.getByTestId('canvas');
const preview = () => page.getByTestId('form-preview');
const drawer = () => page.locator('.MuiDrawer-paper');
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
  await palette().getByRole('button', { name: type, exact: true }).click();
  await page.waitForTimeout(300);
};
const editorTab = (name) => editor().getByRole('tab', { name, exact: true }).click();
const canvasMode = (name) => page.getByRole('group', { name: 'canvas mode' }).getByRole('button', { name }).click();
/** HTML5 drag and drop needs several mouse moves after the button goes down; Playwright's dragTo does one */
const drag = async (source, target, offset = { x: 0.5, y: 0.5 }) => {
  const src = await source.boundingBox();
  const dst = await target.boundingBox();
  const to = { x: dst.x + dst.width * offset.x, y: dst.y + dst.height * offset.y };
  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(src.x + src.width / 2 + ((to.x - src.x - src.width / 2) * i) / 8, src.y + src.height / 2 + ((to.y - src.y - src.height / 2) * i) / 8);
    await page.waitForTimeout(40);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
};
/** Names of the data fields on the canvas, in reading order */
const cellNames = async () => (await canvas().locator('.design-cell[data-field]').evaluateAll((els) => els.map((e) => e.getAttribute('data-field'))));
const cell = (name) => page.getByTestId(`cell-${name}`);
const sameRow = async (a, b) => {
  const ba = await cell(a).boundingBox();
  const bb = await cell(b).boundingBox();
  return ba && bb && Math.abs(ba.y - bb.y) < 5 && bb.x > ba.x + ba.width - 5;
};
/** Publishes and returns the new version number */
const publish = async () => {
  await page.getByRole('button', { name: 'Publish' }).click();
  const message = page.locator('.MuiAlert-message', { hasText: /Published version \d+/ });
  await message.waitFor({ timeout: 15000 });
  const version = Number(/Published version (\d+)/.exec((await message.textContent()) ?? '')?.[1]);
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Close' }).click().catch(() => {});
  return version;
};
const openFormInBuilder = async (name) => {
  await tab('Forms');
  await preview().waitFor({ timeout: 15000 });
  await chooseOption(page.getByRole('combobox', { name: /^Form/ }), name);
  await page.waitForTimeout(800);
};
/** Deselects first so a repeated click on the same element is never read as a double-click */
const selectElement = async (id, expectText) => {
  const box = await page.locator('.djs-container').boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + 20);
  await page.waitForTimeout(200);
  await page.locator(`.djs-element[data-element-id="${id}"]`).click();
  await page.getByTestId('properties-panel').getByText(expectText, { exact: false }).first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(300);
};
const persona = async (name) => {
  await page.getByTestId('persona-switcher').getByRole('combobox').click();
  await page.getByRole('option', { name }).click();
  await page.waitForTimeout(600);
};
const setTaskForm = async (formName) => {
  await tab('Process');
  await page.locator('.djs-element[data-element-id="approve"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await selectElement('approve', 'Human task');
  await chooseOption(page.getByTestId('properties-panel').getByRole('combobox', { name: /^Form/ }), formName);
  await page.getByRole('button', { name: 'Deploy' }).click();
  await page.locator('.MuiAlert-message', { hasText: /Deployed version/ }).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Close' }).click().catch(() => {});
  await page.waitForTimeout(800);
};
const startCredit = async (subject, extra = {}) => {
  const res = await page.request.post(`${BASE}/process-api/runtime/process-instances`, {
    data: {
      processDefinitionKey: 'creditApproval',
      tenantId: 'demo',
      variables: Object.entries({ clientName: subject, exposureAmount: 1000000, internalRating: 'A', ...extra }).map(([name, value]) => ({
        name,
        value,
        type: typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'double') : 'string'
      }))
    }
  });
  return res.ok() ? (await res.json()).id : null;
};
const openInboxTask = async (caseId) => {
  await tab('Inbox');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'refresh' }).click();
  await page.waitForTimeout(800);
  const tasks = await (await page.request.get(`${BASE}/process-api/runtime/tasks?processInstanceId=${caseId}`)).json();
  const taskId = tasks.data[0]?.id;
  const item = page.locator('[data-testid="tasks-table"] .ag-grid-scrolling-container .ag-row', { hasText: 'Review and approve credit request' }).first();
  await item.click();
  await drawer().waitFor();
  await page.waitForTimeout(1000);
  return taskId;
};

await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await persona('All queues');

// --- 0. the demo forms are published to the registry, so the existing use cases run on the same form system
await tab('Models');
await page.getByTestId('registry-table').waitFor({ timeout: 15000 });
await page.getByTestId('deploy-demo').click();
await page.getByText(/FORM credit-request: published version/).waitFor({ timeout: 60000 });
await page.getByRole('button', { name: /Load the demo models/ }).waitFor({ timeout: 60000 });
await page.waitForTimeout(800);
// one row per model, with a Form chip; the versions are folded underneath
const formRows = await page.getByTestId('registry-table').locator('[data-testid^="model-row-"]', { hasText: 'Form' }).count();
check(formRows >= 12, `demo forms published to the registry (${formRows} form models)`);
await page.screenshot({ path: `${OUT}/forms-registry.png` });

// --- 1. a demo form opens in the designer as cells on the canvas
await openFormInBuilder('KYC analyst review');
check((await page.getByTestId('form-tabs').count()) === 1 && (await canvas().getByTestId('section-Sanctions').count()) === 1, 'demo form opens with its tabs and sections');
await page.getByTestId('form-tabs').getByRole('tab', { name: 'Decision' }).click();
await page.waitForTimeout(400);
check((await cellNames()).join(',') === 'reviewComments,kycDecision', `demo form read into the designer (${(await cellNames()).join(',')})`);
check((await statusChip()).includes('Published version'), `demo form is a published version (${await statusChip()})`);

// The variables panel: derived from the process models, seen from the step that shows this form
await page.getByRole('button', { name: /toggle Variables/ }).click();
const variables = page.getByTestId('variables-panel');
await variables.getByTestId('variable-riskRating').waitFor({ timeout: 15000 });
check((await variables.textContent()).includes('KYC analyst review · KYC Review'), 'variables panel knows which task shows the form');
check((await variables.getByTestId('variable-riskRating').textContent()).includes('Rules table'), 'rules table outputs listed with their source');
check((await variables.getByTestId('variable-sanctionsHit').textContent()).includes('Connector'), 'connector outputs listed with their source');
check((await variables.getByTestId('variable-legalName').textContent()).includes('Passed in by'), 'variables inherited from the calling process listed');
check((await variables.getByTestId('variable-kycDecision').textContent()).includes('field: Decision'), "the form's own fields are marked");
check((await variables.getByTestId('variable-seniorDecision').locator('svg[data-testid="ScheduleIcon"]').count()) === 1 && (await variables.getByTestId('variable-riskRating').locator('svg[data-testid="CheckIcon"]').count()) === 1, 'availability follows the flow: risk rating exists here, the senior decision does not yet');
check((await page.getByTestId('variable-problems').count()) === 0, 'no warnings for the demo form');
const displaysBefore = await canvas().getByTestId('display-riskRating').count();
await variables.getByRole('button', { name: 'actions for riskRating' }).click();
await page.getByRole('menuitem', { name: 'Show as a read-only value' }).click();
await page.waitForTimeout(500);
check((await canvas().getByTestId('display-riskRating').count()) === displaysBefore + 1, 'a variable can be placed as a read-only value from the panel');
await page.screenshot({ path: `${OUT}/forms-variables.png` });
await page.getByRole('button', { name: 'undo' }).click();
await page.getByRole('button', { name: /toggle Variables/ }).click();
await page.waitForTimeout(300);

// --- 1b. every control type renders and submits typed data (lookups mocked when the engine has none)
const lookupsReal = (await page.request.get(`${BASE}/api/lookups`)).ok();
if (!lookupsReal) {
  console.log('note: engine without /api/lookups, mocking it for this check');
  const COUNTRIES = [{ value: 'US', label: 'United States', parent: null, data: {} }, { value: 'GB', label: 'United Kingdom', parent: null, data: {} }, { value: 'DE', label: 'Germany', parent: null, data: {} }];
  await page.route('**/api/lookups', (route) => route.fulfill({ json: [{ name: 'countries', label: 'Countries', description: 'ISO', hierarchical: false }, { name: 'books', label: 'Books', description: '', hierarchical: true }] }));
  await page.route('**/api/lookups/countries**', (route) => {
    const url = new URL(route.request().url());
    const q = (url.searchParams.get('q') ?? '').toLowerCase();
    const values = url.searchParams.getAll('values');
    route.fulfill({ json: COUNTRIES.filter((c) => (values.length ? values.includes(c.value) : c.label.toLowerCase().includes(q) || c.value.toLowerCase().includes(q))) });
  });
  await page.route('**/api/lookups/books**', (route) => route.fulfill({ json: [{ value: 'EQ-CASH', label: 'Cash equities', parent: 'DESK-EQ', data: {} }, { value: 'FI-GOVT', label: 'Government bonds', parent: 'DESK-FI', data: {} }] }));
}
await page.getByRole('button', { name: 'New' }).click();
await dialog().getByLabel('Name', { exact: true }).fill(`Controls ${STAMP}`);
await page.getByRole('button', { name: 'Create' }).click();
await page.waitForTimeout(800);
await page.getByRole('group').filter({ has: page.getByRole('button', { name: 'JSON' }) }).getByRole('button', { name: 'JSON' }).click();
await page.waitForTimeout(300);
const controlsDef = {
  key: `controls${STAMP}`,
  title: `Controls ${STAMP}`,
  context: [],
  schema: {
    type: 'object',
    properties: {
      notional: { type: 'number', title: 'Notional' },
      haircut: { type: 'number', title: 'Haircut' },
      valueDate: { type: 'string', format: 'date-time', title: 'Value date' },
      side: { type: 'string', title: 'Side', oneOf: [{ const: 'BUY', title: 'Buy' }, { const: 'SELL', title: 'Sell' }] },
      urgent: { type: 'boolean', title: 'Urgent' },
      score: { type: 'number', title: 'Score', minimum: 0, maximum: 100 },
      country: { type: 'string', title: 'Country' },
      tags: { type: 'array', title: 'Tags', uniqueItems: true, items: { type: 'string' } },
      allocations: { type: 'array', title: 'Allocations', items: { type: 'object', properties: { book: { type: 'string', title: 'Book' }, amount: { type: 'number', title: 'Amount' }, confirmed: { type: 'boolean', title: 'Confirmed' } } } },
      total: { type: 'number', title: 'Total allocated' },
      owners: { type: 'array', title: 'Beneficial owners', items: { type: 'object', properties: { name: { type: 'string', title: 'Name' }, share: { type: 'number', title: 'Share (%)' } } } },
      documents: { type: 'array', title: 'Supporting documents', items: { type: 'object', properties: { fileId: { type: 'string' }, name: { type: 'string' }, size: { type: 'number' }, contentType: { type: 'string' }, url: { type: 'string' } }, required: ['fileId', 'name'] } }
    }
  },
  uiSchema: {
    notional: { 'ui:widget': 'amount', 'ui:options': { currency: 'USD' } },
    haircut: { 'ui:widget': 'percent' },
    valueDate: { 'ui:widget': 'dateTime' },
    side: { 'ui:widget': 'toggleButtons' },
    urgent: { 'ui:widget': 'switch' },
    score: { 'ui:widget': 'range', 'ui:options': { step: 5 } },
    country: { 'ui:field': 'autocomplete', 'ui:options': { source: 'lookup', lookup: 'countries' } },
    tags: { 'ui:field': 'autocomplete', 'ui:options': { source: 'options', multiple: true, freeSolo: true } },
    allocations: { 'ui:field': 'grid', 'ui:options': { columns: { book: { lookup: 'books' }, amount: { type: 'amount' } }, totals: ['amount'] } },
    total: { 'ui:widget': 'calculated', 'ui:readonly': true, 'ui:options': { expression: 'sum(allocations.amount)', format: 'amount' } },
    owners: { 'ui:field': 'repeating', 'ui:options': { itemLabel: 'Beneficial owner' } },
    documents: { 'ui:field': 'fileUpload', 'ui:options': { multiple: true, accept: '.pdf,.txt' } },
    'ui:layout': {
      version: 2,
      blocks: [
        { row: [{ field: 'notional', span: 4 }, { field: 'haircut', span: 4 }, { field: 'valueDate', span: 4 }] },
        { row: [{ field: 'side', span: 4 }, { field: 'urgent', span: 4 }, { field: 'score', span: 4 }] },
        { row: [{ field: 'country', span: 6 }, { field: 'tags', span: 6 }] },
        { row: [{ field: 'allocations', span: 12 }] },
        { row: [{ field: 'total', span: 6 }] },
        { row: [{ field: 'owners', span: 12 }] },
        { row: [{ field: 'documents', span: 12 }] }
      ]
    }
  }
};
const jsonArea = page.getByTestId('form-json').locator('textarea').first();
await jsonArea.fill(JSON.stringify(controlsDef, null, 2));
await jsonArea.press('Tab');
await page.waitForTimeout(400);
await page.getByRole('group').filter({ has: page.getByRole('button', { name: 'JSON' }) }).getByRole('button', { name: 'Design' }).click();
await page.waitForTimeout(600);
check((await cellNames()).length === 12, `the designer reads all twelve control types (${(await cellNames()).length})`);
await cell('allocations').click();
check((await editor().getByLabel('Columns, one per line').inputValue()).includes('book | Book | lookup:books') && (await editor().getByLabel('Columns, one per line').inputValue()).includes('amount | Amount | amount'), 'typed table columns shown as text in the properties');
await canvasMode('Test');
await page.waitForTimeout(600);
await canvas().getByLabel('Notional').fill('1250000.5');
await canvas().getByLabel('Notional').press('Tab');
await page.waitForTimeout(300);
check((await canvas().getByLabel('Notional').inputValue()) === '1,250,000.50', `amount formatted with thousands and two decimals (${await canvas().getByLabel('Notional').inputValue()})`);
await canvas().getByRole('button', { name: 'Sell' }).click();
await canvas().getByLabel('Urgent').check();
await canvas().getByLabel('Country').fill('ger');
await page.waitForTimeout(700);
await page.getByRole('option', { name: /Germany/ }).click();
await page.waitForTimeout(300);
check((await canvas().getByLabel('Country').inputValue()) === 'Germany', 'autocomplete searches a lookup and shows the label');
await canvas().getByLabel('Tags').fill('urgent-review');
await canvas().getByLabel('Tags').press('Enter');
await canvas().getByRole('button', { name: 'Add row' }).click();
await canvas().getByRole('button', { name: 'Add row' }).click();
await page.waitForTimeout(400);
await canvas().getByLabel('Amount row 1').fill('1000');
await canvas().getByLabel('Amount row 1').press('Tab');
await canvas().getByLabel('Amount row 2').fill('250.5');
await canvas().getByLabel('Amount row 2').press('Tab');
await page.waitForTimeout(400);
check((await canvas().getByTestId('total-amount').textContent()) === '1,250.50', `table totals its amount column (${await canvas().getByTestId('total-amount').textContent()})`);
check((await canvas().locator('[data-testid^="calculated-"]').textContent()).includes('1,250.50'), 'calculated field sums the table rows as they are typed');
await canvas().getByLabel('Book row 1').click();
await page.getByRole('option', { name: 'Government bonds' }).click();
await canvas().getByLabel('Confirmed row 1').check();
await canvas().getByRole('button', { name: 'Add beneficial owner' }).click();
await canvas().getByLabel('Name beneficial owner 1').fill('Jane Doe');
await canvas().getByLabel('Share (%) beneficial owner 1').fill('51');
// a real upload: the bytes go to the engine, the field keeps the file record
if (lookupsReal) {
  await canvas().getByTestId('upload-root_documents').locator('input[type=file]').setInputFiles({ name: 'accounts 2025.txt', mimeType: 'text/plain', buffer: Buffer.from('revenue 12.5m; ebitda 3.1m') });
  await page.waitForTimeout(1200);
  check((await canvas().getByTestId('upload-root_documents').textContent()).includes('accounts 2025.txt') && (await canvas().getByTestId('upload-root_documents').textContent()).includes('26 B'), 'uploaded file listed with its name and size');
}
await page.screenshot({ path: `${OUT}/forms-controls.png` });
await canvas().getByRole('button', { name: 'Submit (test)' }).click();
await page.waitForTimeout(500);
const typedValues = ((await page.getByTestId('preview-values').textContent()) ?? '').replace(/\s+/g, ' ');
check(typedValues.includes('"notional": 1250000.5') && typedValues.includes('"side": "SELL"') && typedValues.includes('"urgent": true') && typedValues.includes('"country": "DE"'), 'amount, buttons, switch and lookup submit typed values');
if (lookupsReal) check(/"documents": \[ \{ "fileId": "[0-9a-f]{32}", "name": "accounts 2025.txt", "size": 26/.test(typedValues) && typedValues.includes('"url": "/api/files/'), `the file record (id, name, size, url) is what the form submits (${typedValues.slice(typedValues.indexOf('"documents"'), typedValues.indexOf('"documents"') + 120)})`);
check(typedValues.includes('"tags": [ "urgent-review" ]') && typedValues.includes('"book": "FI-GOVT"') && typedValues.includes('"confirmed": true') && typedValues.includes('"total": 1250.5') && typedValues.includes('"name": "Jane Doe"'), `free-text tags, lookup column, tick column, calculation and repeating group submit (${typedValues.slice(0, 200)})`);
await canvasMode('Design');
if (!lookupsReal) await page.unrouteAll({ behavior: 'ignoreErrors' });

// --- 1c. rich controls: rich text editor, hierarchy tree, data grid, decision buttons
if (!lookupsReal) {
  const BOOKS = [
    { value: 'DESK-EQ', label: 'Equities desk', parent: null, data: {} },
    { value: 'DESK-FI', label: 'Fixed income desk', parent: null, data: {} },
    { value: 'EQ-CASH', label: 'Cash equities', parent: 'DESK-EQ', data: {} },
    { value: 'FI-GOVT', label: 'Government bonds', parent: 'DESK-FI', data: {} }
  ];
  await page.route('**/api/lookups', (route) => route.fulfill({ json: [{ name: 'books', label: 'Books', description: '', hierarchical: true }] }));
  await page.route('**/api/lookups/books**', (route) => route.fulfill({ json: new URL(route.request().url()).searchParams.get('all') ? BOOKS : BOOKS.filter((b) => !b.parent) }));
}
await page.getByRole('button', { name: 'New' }).click();
await dialog().getByLabel('Name', { exact: true }).fill(`Rich ${STAMP}`);
await page.getByRole('button', { name: 'Create' }).click();
await page.waitForTimeout(800);
await page.getByRole('group').filter({ has: page.getByRole('button', { name: 'JSON' }) }).getByRole('button', { name: 'JSON' }).click();
await page.waitForTimeout(300);
const richDef = {
  key: `rich${STAMP}`,
  title: `Rich ${STAMP}`,
  context: [],
  schema: {
    type: 'object',
    required: ['decision'],
    properties: {
      narrative: { type: 'string', title: 'Narrative' },
      book: { type: 'string', title: 'Book' },
      trades: { type: 'array', title: 'Trades', items: { type: 'object', properties: { isin: { type: 'string', title: 'ISIN' }, side: { type: 'string', title: 'Side', enum: ['BUY', 'SELL'] }, notional: { type: 'number', title: 'Notional' }, settled: { type: 'boolean', title: 'Settled' } } } },
      decision: { type: 'string', title: 'Decision', oneOf: [{ const: 'APPROVE', title: 'Approve' }, { const: 'REJECT', title: 'Reject' }] }
    }
  },
  uiSchema: {
    narrative: { 'ui:widget': 'richText' },
    book: { 'ui:field': 'tree', 'ui:options': { source: 'lookup', lookup: 'books' } },
    trades: { 'ui:field': 'dataGrid', 'ui:options': { columns: { notional: { type: 'amount' } }, totals: ['notional'] } },
    decision: { 'ui:widget': 'decisionButtons', 'ui:options': { colours: { APPROVE: 'success', REJECT: 'error' } } },
    'ui:layout': { version: 2, blocks: [{ row: [{ field: 'narrative', span: 8 }, { field: 'book', span: 4 }] }, { row: [{ field: 'trades', span: 12 }] }, { row: [{ field: 'decision', span: 12 }] }] }
  }
};
const richArea = page.getByTestId('form-json').locator('textarea').first();
await richArea.fill(JSON.stringify(richDef, null, 2));
await richArea.press('Tab');
await page.waitForTimeout(400);
await page.getByRole('group').filter({ has: page.getByRole('button', { name: 'JSON' }) }).getByRole('button', { name: 'Design' }).click();
await page.waitForTimeout(1500);
check((await cellNames()).join(',') === 'narrative,book,trades,decision', `rich controls read into the designer (${(await cellNames()).join(',')})`);
await canvasMode('Test');
await page.waitForTimeout(1500);
await canvas().locator('[data-testid="rich-text"]').click();
await page.keyboard.type('Client asked for a ');
await page.keyboard.press('Control+b');
await page.keyboard.type('temporary');
await page.keyboard.press('Control+b');
await page.keyboard.type(' increase.');
await canvas().getByText('Government bonds').click();
await canvas().getByRole('button', { name: 'Add row' }).click();
await canvas().getByRole('button', { name: 'Add row' }).click();
await page.waitForTimeout(600);
const gridCell = (row, col) => canvas().locator(`.ag-row[row-index="${row}"] .ag-cell[col-id="${col}"]`);
await gridCell(0, 'isin').click();
await page.keyboard.type('US0378331005');
await page.keyboard.press('Enter');
await gridCell(0, 'notional').click();
await page.keyboard.type('1500000');
await page.keyboard.press('Enter');
await gridCell(1, 'notional').click();
await page.keyboard.type('250000');
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
check((await canvas().locator('.ag-row[row-index="b-0"] .ag-cell').allTextContents()).includes('1,750,000.00'), `data grid totals its amount column in a pinned row (${(await canvas().locator('.ag-row[row-index="b-0"] .ag-cell').allTextContents()).join('|')})`);
await canvas().getByText('Trades', { exact: true }).click();
await page.screenshot({ path: `${OUT}/forms-rich.png` });
await canvas().getByRole('button', { name: 'Approve' }).click();
await page.getByTestId('preview-values').waitFor({ timeout: 5000 });
const richValues = ((await page.getByTestId('preview-values').textContent()) ?? '').replace(/\s+/g, ' ');
check(richValues.includes('<strong>temporary</strong>'), 'rich text stored as HTML with its formatting');
check(richValues.includes('"book": "FI-GOVT"'), 'tree selection stored as the node value');
check(richValues.includes('"isin": "US0378331005"') && richValues.includes('"notional": 1500000'), `data grid rows become case data (${richValues.slice(0, 160)})`);
check(richValues.includes('"decision": "APPROVE"'), 'a decision button sets the decision and submits in one click');
await canvasMode('Design');
if (!lookupsReal) await page.unrouteAll({ behavior: 'ignoreErrors' });

// --- 1d. data sources: define a REST source from the API's own reply, use API-backed and dependent drop-downs
if (lookupsReal) {
  await tab('Data');
  await page.getByTestId('lookups-page').waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  check((await page.getByTestId('lookup-crmClients').count()) === 1 && (await page.getByTestId('lookup-countries').count()) === 1, 'Data tab lists configured and built-in sources');
  await page.getByTestId('lookup-clientAccounts').click();
  await page.waitForTimeout(600);
  check((await page.getByTestId('lookups-page').textContent()).includes('this URL needs: clientId'), 'a source with a placeholder says which parameter it needs');
  await page.getByTestId('new-lookup').click();
  await page.waitForTimeout(400);
  const sourceName = `analysts${STAMP}`;
  await page.getByLabel('Name', { exact: true }).fill(sourceName);
  await page.getByLabel('Label', { exact: true }).fill(`KYC analysts ${STAMP}`);
  await page.getByLabel('URL', { exact: true }).fill('{self}/mock/hr/people?role=KYC_ANALYST&q={q}');
  await page.getByTestId('try-lookup').click();
  await page.locator('[data-testid="lookup-try"] .MuiAlert-root').waitFor({ timeout: 10000 });
  check((await page.getByTestId('lookup-try').textContent()).includes('Fields in each item') && (await page.getByTestId('lookup-try').textContent()).includes('displayName'), 'Try it shows the fields of the reply before any mapping');
  await page.getByLabel('Value field').click();
  await page.getByRole('option', { name: 'userId' }).click();
  await page.getByLabel('Label field').click();
  await page.getByRole('option', { name: 'displayName' }).click();
  await page.getByTestId('try-lookup').click();
  await page.waitForTimeout(1200);
  check((await page.getByTestId('preview-entries').locator('tbody').textContent()).includes('Marco Bellini'), 'mapped entries show value and label from the real reply');
  await page.getByTestId('save-lookup').click();
  await page.waitForTimeout(1000);
  check((await page.getByTestId(`lookup-${sourceName}`).count()) === 1, 'a saved source appears under "Defined here"');
  await page.screenshot({ path: `${OUT}/forms-data-sources.png` });

  await openFormInBuilder('Trade ticket (gallery)');
  await page.getByTestId('form-tabs').getByRole('tab', { name: 'Settlement' }).click();
  await page.waitForTimeout(400);
  await cell('settlementAccount').click();
  await page.waitForTimeout(400);
  check((await editor().textContent()).includes('clientId comes from'), 'a dependent drop-down shows which field fills the parameter');
  await canvasMode('Test');
  await page.waitForTimeout(1200);
  await canvas().getByRole('tab', { name: 'Trade' }).click();
  // real keystrokes: the text must stay while typing, before and after something is selected
  await canvas().getByLabel('Counterparty').click();
  await canvas().getByLabel('Counterparty').pressSequentially('alpen', { delay: 40 });
  await page.waitForTimeout(900);
  check((await canvas().getByLabel('Counterparty').inputValue()) === 'alpen', 'text typed into the autocomplete stays while typing');
  await page.getByRole('option', { name: /Alpenbank/ }).click();
  await page.waitForTimeout(400);
  await canvas().getByLabel('Counterparty').click();
  await canvas().getByLabel('Counterparty').press('Control+A');
  await canvas().getByLabel('Counterparty').pressSequentially('nor', { delay: 40 });
  await page.waitForTimeout(900);
  check((await canvas().getByLabel('Counterparty').inputValue()) === 'nor' && (await page.getByRole('option', { name: /Northwind/ }).count()) === 1, 'after a selection the autocomplete can be typed in again and searches');
  await page.getByRole('option', { name: /Alpenbank/ }).click();
  await page.waitForTimeout(400);
  await canvas().getByRole('tab', { name: 'Settlement' }).click();
  await page.waitForTimeout(800);
  await canvas().getByLabel('Settlement account').click();
  await page.waitForTimeout(600);
  const offered = (await page.getByRole('option').allTextContents()).join('|');
  check(offered.includes('Alpenbank CHF nostro') && !offered.includes('Northwind'), `dependent drop-down offers the chosen client's accounts from the API (${offered})`);
  await page.getByRole('option', { name: /CHF nostro/ }).click();
  await canvas().getByRole('tab', { name: 'Review' }).click();
  await page.waitForTimeout(400);
  check((await canvas().getByTestId('display-counterparty.country').textContent()).includes('CH'), 'the whole CRM record is kept: counterparty.country is shown');
  await canvasMode('Design');
  await page.waitForTimeout(300);

  // --- 1e. a link that carries a case value, and an action button that calls a data source and fills fields
  await page.getByRole('button', { name: 'New' }).click();
  await dialog().getByLabel('Name', { exact: true }).fill(`Actions ${STAMP}`);
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForTimeout(800);
  await page.getByRole('group').filter({ has: page.getByRole('button', { name: 'JSON' }) }).getByRole('button', { name: 'JSON' }).click();
  await page.waitForTimeout(300);
  const actionsDef = {
    key: `actions${STAMP}`,
    title: `Actions ${STAMP}`,
    context: [],
    schema: { type: 'object', properties: { clientId: { type: 'string', title: 'Client id' }, exposure: { type: 'number', title: 'Current exposure' }, sector: { type: 'string', title: 'Sector' } } },
    uiSchema: {
      exposure: { 'ui:widget': 'amount' },
      'ui:layout': {
        version: 2,
        blocks: [
          { row: [{ field: 'clientId', span: 4 }, { link: 'Open {{clientId}} in the CRM', href: 'https://crm.example.com/clients/{{clientId}}', button: true, icon: 'openInNew', span: 4 }, { action: 'callSource', label: 'Fetch from CRM', icon: 'refresh', lookup: 'crmClients', query: 'clientId', writes: { exposure: 'currentExposure', sector: 'sector' }, span: 4 }] },
          { row: [{ field: 'exposure', span: 6 }, { field: 'sector', span: 6 }] },
          // app components: one the platform registers, one only an application would; and a button that tells the application
          { row: [{ field: 'stress', span: 6 }, { field: 'viewer', span: 3 }, { action: 'appEvent', label: 'Open the client file', name: 'openClient', icon: 'play', span: 3 }] }
        ]
      }
    }
  };
  actionsDef.schema.properties.stress = { title: 'Exposure after stress' };
  actionsDef.schema.properties.viewer = { title: 'Document viewer' };
  actionsDef.uiSchema.stress = { 'ui:field': 'appComponent', 'ui:options': { component: 'ExposureChart', holdsValue: true, props: { current: 'exposure', requested: 'exposure' } } };
  actionsDef.uiSchema.viewer = { 'ui:field': 'appComponent', 'ui:options': { component: 'PdfViewer' } };
  const actionsArea = page.getByTestId('form-json').locator('textarea').first();
  await actionsArea.fill(JSON.stringify(actionsDef, null, 2));
  await actionsArea.press('Tab');
  await page.waitForTimeout(400);
  await page.getByRole('group').filter({ has: page.getByRole('button', { name: 'JSON' }) }).getByRole('button', { name: 'Design' }).click();
  await page.waitForTimeout(600);
  check((await canvas().locator('.design-cell').count()) === 8, 'the designer shows the link, the action buttons and the app components as cells');
  check((await canvas().getByTestId('app-component-PdfViewer').textContent()).includes('provided by the application'), 'an app component the platform does not have shows a placeholder naming it');
  check((await canvas().getByTestId('exposure-chart').count()) === 1, 'an app component the platform registers (ExposureChart) renders in the designer');
  await cell('viewer').click();
  await page.waitForTimeout(400);
  check((await editor().getByRole('combobox', { name: 'Component' }).inputValue()) === 'PdfViewer' && (await editor().getByText(/Registered here: ClientSummaryCard, ExposureChart/).count()) === 1, 'the settings name the component and list the ones registered here');
  await canvasMode('Test');
  await page.waitForTimeout(600);
  await canvas().getByTestId('action-Open the client file').click();
  await page.waitForTimeout(500);
  check(((await page.getByTestId('form-event').textContent()) ?? '').includes('"openClient"'), 'a "tell the application" button raises an event the application receives (shown by the platform)');
  await canvas().getByRole('slider', { name: 'Stress factor' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  check((await canvas().getByTestId('link-button').isDisabled()), 'the link is disabled while the value it needs is empty');
  await canvas().getByLabel('Client id').fill('CL-100003');
  await canvas().getByLabel('Client id').press('Tab');
  await page.waitForTimeout(400);
  check((await canvas().getByTestId('link-button').getAttribute('href')) === 'https://crm.example.com/clients/CL-100003' && (await canvas().getByTestId('link-button').textContent()).includes('CL-100003'), 'the link carries the typed value in its URL and text');
  await canvas().getByTestId('action-Fetch from CRM').click();
  await page.waitForTimeout(1500);
  check((await canvas().getByLabel('Current exposure').inputValue()) === '8,000,000.00' && (await canvas().getByLabel('Sector').inputValue()) === 'FINANCIALS', `the action button called the CRM source and filled two fields (${await canvas().getByLabel('Current exposure').inputValue()}, ${await canvas().getByLabel('Sector').inputValue()})`);
  await canvas().getByRole('button', { name: 'Submit (test)' }).click();
  await page.waitForTimeout(400);
  const actionValues = ((await page.getByTestId('preview-values').textContent()) ?? '').replace(/\s+/g, ' ');
  check(actionValues.includes('"exposure": 8000000') && !actionValues.includes('Fetch from CRM'), 'filled fields submit; the button itself is not data');
  check(actionValues.includes('"stress": 1.05') && !actionValues.includes('"viewer"'), `an app component that holds a value submits it; one that only shows things does not (${actionValues.includes('"stress": 1.05')})`);
  await canvasMode('Design');
}

// --- 2. a new form built by clicking and dragging controls onto the canvas
const formTitle = `Waiver request ${STAMP}`;
await page.getByRole('button', { name: 'New' }).click();
await dialog().getByLabel('Name', { exact: true }).fill(formTitle);
const formKey = await dialog().getByLabel('Key', { exact: true }).inputValue();
await page.getByRole('button', { name: 'Create' }).click();
await page.waitForTimeout(800);
check((await title()) === formTitle, 'new empty form opens');

await addField('Number');
await fillAndTab(editor().getByLabel('Label'), 'Amount (USD)');
check((await editor().getByLabel('Field name').inputValue()) === 'amountUsd', 'field name derived from the label');
await editorTab('Rules');
await chooseOption(page.getByTestId('rule-required').getByRole('combobox'), 'Yes');
await editorTab('Validation');
await fillAndTab(editor().getByLabel('Minimum'), '0');
await editorTab('General');

await addField('Choice');
await fillAndTab(editor().getByLabel('Label'), 'Decision');
// typed key by key: spaces, a trailing "|" and Enter must survive while typing
const optionsBox = editor().getByLabel('Options, one per line');
await optionsBox.click();
await optionsBox.press('Control+A');
await optionsBox.pressSequentially('APPROVE | Approve now', { delay: 15 });
await optionsBox.press('Enter');
await optionsBox.pressSequentially('REJECT |', { delay: 15 });
check((await optionsBox.inputValue()) === 'APPROVE | Approve now\nREJECT |', 'options box keeps spaces, new lines and a trailing |');
// all items on one line, separated by commas (as a table in a document shows them): split into one per line on leaving
await optionsBox.fill('REVOLVER | Revolving credit, TERM | Term loan, GUARANTEE | Guarantee, TRADE_FINANCE | Trade finance');
await optionsBox.press('Tab');
check((await optionsBox.inputValue()) === 'REVOLVER | Revolving credit\nTERM | Term loan\nGUARANTEE | Guarantee\nTRADE_FINANCE | Trade finance', 'comma separated options are split one per line');
await optionsBox.fill('APPROVE | Approve\nREJECT | Reject');
await optionsBox.press('Tab');
await chooseOption(editor().getByRole('combobox', { name: /^Shown as/ }), 'Radio buttons');
await editorTab('Rules');
await chooseOption(page.getByTestId('rule-required').getByRole('combobox'), 'Yes');
await page.waitForTimeout(300);

// The reason shows only when the decision is REJECT: a rule built as variable · operator · value
await addField('Long text');
await fillAndTab(editor().getByLabel('Label'), 'Reason for rejection');
await editorTab('Rules');
await chooseOption(page.getByTestId('rule-visible').getByRole('combobox'), 'When a condition holds…');
await page.getByTestId('rule-visible').getByLabel('Variable').fill('decision');
await page.getByTestId('rule-visible').getByLabel('value', { exact: true }).fill('REJECT');
await page.waitForTimeout(300);
check((await page.getByTestId('rules-editor').textContent()).includes('now: false'), 'rule evaluated against the sample values');

// Drag a control from the palette next to the amount, then move it to the top, then delete it
await drag(palette().getByRole('button', { name: 'Date', exact: true }), cell('amountUsd'), { x: 0.8, y: 0.5 });
check((await cellNames()).includes('date4') && (await sameRow('amountUsd', 'date4')), `dragged a Date control next to the amount (${(await cellNames()).join(',')})`);
await drag(cell('date4'), canvas().getByTestId('drop-gap').first());
check((await cellNames())[0] === 'date4' && !(await sameRow('amountUsd', 'date4')), `dragged the field to a new row at the top (${(await cellNames()).join(',')})`);
await cell('date4').click();
await page.keyboard.press('Delete');
await page.waitForTimeout(300);
check(!(await cellNames()).includes('date4'), 'Delete removes the selected field');

// Decision next to the amount, then resize the amount to a third
await drag(cell('decision'), cell('amountUsd'), { x: 0.8, y: 0.5 });
check(await sameRow('amountUsd', 'decision'), 'decision dropped on the right half of the amount shares its row');
const handle = cell('amountUsd').getByTestId('resize-handle');
const hb = await handle.boundingBox();
const rowWidth = (await canvas().locator('.form-row').first().boundingBox()).width;
await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
await page.mouse.down();
await page.mouse.move(hb.x + hb.width / 2 - rowWidth / 6, hb.y + hb.height / 2, { steps: 6 });
await page.mouse.up();
await page.mouse.move(10, 500);
await page.waitForTimeout(400);
await cell('amountUsd').click({ position: { x: 20, y: 10 } });
check((await editor().getByRole('combobox', { name: /^Width/ }).textContent()).includes('(4)'), `amount resized to a third of the row (${await editor().getByRole('combobox', { name: /^Width/ }).textContent()})`);

// Rich controls: a rich text field and a table, inside a section; a tabs block with a note
await page.getByTestId('form-preview').click({ position: { x: 5, y: 5 } });
await addField('Section');
await fillAndTab(editor().getByLabel('Title'), 'Facility details');
await addField('Rich text');
await fillAndTab(editor().getByLabel('Label'), 'Narrative');
await addField('Table');
await fillAndTab(editor().getByLabel('Label'), 'Facilities');
await editor().getByLabel('Columns, one per line').fill('facility | Facility\nlimit | Limit (USD) | number');
await editor().getByLabel('Columns, one per line').press('Tab');
await page.waitForTimeout(400);
const names = await cellNames();
check(names.join(',') === 'amountUsd,decision,reasonForRejection,narrative,facilities', `five fields in order (${names.join(',')})`);
check((await canvas().getByTestId('section-Facility details').textContent()).includes('Narrative') && (await canvas().getByTestId('section-Facility details').textContent()).includes('Facilities'), 'controls added while the section is selected go inside it');
await page.getByTestId('form-preview').click({ position: { x: 5, y: 5 } });
await addField('Tabs');
await page.getByTestId('form-tabs').getByRole('tab', { name: 'Tab 2' }).click();
await addField('Note');
await fillAndTab(editor().getByLabel('Text', { exact: true }), 'Amount is {{amountUsd}}.');
check((await page.getByTestId('tab-Tab 2').textContent()).includes('Amount is'), `note placed in the second tab shows its text (${(await page.getByTestId('tab-Tab 2').textContent()).slice(0, 80)} | ${(await canvas().locator('.design-cell').count())} cells)`);
await page.screenshot({ path: `${OUT}/forms-builder.png` });

// Widths: laptop shows amount and decision side by side, phone stacks them
check(await sameRow('amountUsd', 'decision'), 'laptop canvas shows amount and decision side by side');
await page.getByRole('button', { name: 'Phone' }).click();
await page.waitForTimeout(500);
check(!(await sameRow('amountUsd', 'decision')), 'phone canvas stacks them in one column');
await page.screenshot({ path: `${OUT}/forms-layout-phone.png` });
await page.getByRole('button', { name: 'Laptop (lg)' }).click();
await page.waitForTimeout(500);

// Test mode: the form behaves like the inbox; the reason appears only when Reject is chosen
await canvasMode('Test');
await page.waitForTimeout(500);
check(!(await canvas().textContent()).includes('Reason for rejection'), 'conditional field hidden by default');
await canvas().getByLabel('Reject').check();
await page.waitForTimeout(400);
check((await canvas().textContent()).includes('Reason for rejection'), 'conditional field appears when Reject is chosen');
await canvas().getByLabel('Amount (USD)').fill('250000');
await canvas().getByLabel('Reason for rejection').fill('Outside policy');
await canvas().locator('[data-testid="rich-text"]').click();
await page.keyboard.type('Client asked for a temporary limit increase.');
await canvas().getByRole('button', { name: 'Add row' }).click();
await canvas().getByLabel('Facility row 1').fill('Revolver');
await canvas().getByLabel('Limit (USD) row 1').fill('5000000');
await canvas().getByRole('tab', { name: 'Tab 2' }).click();
check((await canvas().textContent()).includes('Amount is 250,000'), 'note substitutes the typed amount');
await canvas().getByRole('button', { name: 'Submit (test)' }).click();
await page.waitForTimeout(400);
const values = (await page.getByTestId('preview-values').textContent()) ?? '';
check(values.includes('"amountUsd": 250000') && values.includes('"decision": "REJECT"') && values.includes('Outside policy'), 'test submit shows the case data');
check(values.includes('"facility": "Revolver"') && values.includes('"limit": 5000000'), `table rows become case data (${values.replace(/\s+/g, ' ').slice(0, 160)})`);
await page.screenshot({ path: `${OUT}/forms-test.png` });
await canvasMode('Design');

// --- 3. draft, reload, publish
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft of .* saved/).waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
check((await statusChip()).includes('Draft'), `status after save (${await statusChip()})`);
await page.reload({ waitUntil: 'networkidle' });
await persona('All queues');
await openFormInBuilder(new RegExp(formTitle));
check((await cellNames()).join(',') === 'amountUsd,decision,reasonForRejection,narrative,facilities', 'draft reopened with its fields after a reload');
check((await sameRow('amountUsd', 'decision')) && (await canvas().getByTestId('section-Facility details').count()) === 1 && (await page.getByTestId('form-tabs').count()) === 1, 'layout (row, section, tabs) kept');
check((await publish()) === 1, 'published as version 1');
check((await statusChip()).includes('Published version 1'), `status after publish (${await statusChip()})`);

// --- 4. attach it to a task from the panel, jump to it with "Open form", start a case whose data pre-fills it
await setTaskForm(new RegExp(formTitle));
await selectElement('approve', 'Human task');
await page.getByTestId('properties-panel').getByRole('button', { name: 'Open form' }).click();
await preview().waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
check((await title()) === formTitle, 'Open form on the task jumps to that form in the designer');
await page.screenshot({ path: `${OUT}/forms-open-from-task.png` });

const subject = `Form check ${STAMP}`;
const caseId = await startCredit(subject, { amountUsd: 750000 });
check(Boolean(caseId), 'started a credit approval case with amountUsd already set');
await openInboxTask(caseId);
check((await drawer().textContent()).includes('Amount (USD)'), 'inbox renders the new form on the task');
check((await drawer().getByLabel('Amount (USD)').inputValue()) === '750000', `field pre-filled from the case variable (${await drawer().getByLabel('Amount (USD)').inputValue()})`);
check((await drawer().textContent()).includes('Add row'), 'table control rendered in the inbox');
const drawerBox = await drawer().boundingBox();
const amountBox = await drawer().getByLabel('Amount (USD)').boundingBox();
const decisionBox = await drawer().getByText('Decision', { exact: false }).first().boundingBox();
check(drawerBox.width >= 800 && decisionBox.x > amountBox.x + amountBox.width - 5, `inbox drawer widened for the two-cell row (${Math.round(drawerBox.width)}px) and lays it out side by side`);
check((await drawer().textContent()).includes('Facility details'), 'section heading shown in the inbox');
// pick the task up as Chen (the persona in the DIRECTOR queue), then put it back
if (lookupsReal) {
  await page.keyboard.press('Escape');
  await drawer().waitFor({ state: 'hidden', timeout: 10000 });
  await persona('Chen');
  await openInboxTask(caseId);
  await drawer().getByTestId('pick-up').click();
  await page.waitForTimeout(800);
  const task = (await (await page.request.get(`${BASE}/process-api/runtime/tasks?processInstanceId=${caseId}`)).json()).data[0];
  check(task.assignee === 'director', `Pick up assigns the task to the persona (${task.assignee})`);
  check((await page.locator('[data-testid="tasks-table"] .ag-grid-scrolling-container .ag-row', { hasText: 'Review and approve credit request' }).first().textContent()).includes('yours'), 'the inbox marks the task as yours');
  await drawer().getByTestId('put-back').click();
  await page.waitForTimeout(800);
  const back = (await (await page.request.get(`${BASE}/process-api/runtime/tasks?processInstanceId=${caseId}`)).json()).data[0];
  check(back.assignee === null, 'Put back returns it to the queue');
}
await drawer().getByLabel('Approve').check();
await page.screenshot({ path: `${OUT}/forms-inbox.png` });
await drawer().getByRole('button', { name: 'Complete task' }).click();
await drawer().waitFor({ state: 'hidden', timeout: 10000 });
check(true, 'task completed with the new form');

// --- 5. existing cases follow a demo form when it changes: add a field to the demo task form, publish, look at an open task
// (back to a persona who may deploy: Chen's role, rules editor, is read-only in the process and form designers)
await persona('All queues');
await setTaskForm(/Credit request approval/);
const existingCase = await startCredit(`Existing case ${STAMP}`);
await openFormInBuilder('Credit request approval');
const before = await cellNames();
await addField('Text');
await fillAndTab(editor().getByLabel('Label'), `Approver note ${STAMP}`);
const changed = await publish();
check(changed >= 2, `demo form republished as version ${changed}`);
await openInboxTask(existingCase);
check((await drawer().textContent()).includes(`Approver note ${STAMP}`), 'a task created before the change shows the new field of the published demo form');
await page.screenshot({ path: `${OUT}/forms-existing-case.png` });
await page.keyboard.press('Escape');
await drawer().waitFor({ state: 'hidden', timeout: 10000 });

// Restore the demo form: remove the added field and publish the next version
await openFormInBuilder('Credit request approval');
await cell(`approverNote${STAMP.charAt(0).toUpperCase()}${STAMP.slice(1).toLowerCase()}`).click();
await page.keyboard.press('Delete');
await page.waitForTimeout(300);
check((await cellNames()).join(',') === before.join(','), `demo form restored in the designer (${(await cellNames()).join(',')})`);
const restored = await publish();
check(restored === changed + 1 && (await statusChip()).includes(`Published version ${restored}`), `demo form republished without the extra field (version ${restored})`);

console.log(`\n${failures.length} failure(s); console errors: ${errors.length}; form ${formKey}`);
errors.forEach((e) => console.log(' -', e));
await cleanupStamp(BASE, STAMP);
await browser.close();
process.exit(failures.length || errors.length ? 1 : 0);
