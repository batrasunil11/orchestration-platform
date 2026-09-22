// Drives the form builder in a headless browser: publish the demo forms, create a form by clicking and
// dragging controls (with a conditional field, a rich text field and a table), preview it, save a
// draft, publish, attach it to a process step from the panel, jump back with "Open form", start a
// case whose variables pre-fill the task form, complete it from the inbox; then change a demo task
// form and show an already-running case using the new version. Restores the demo models at the end.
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
const palette = () => page.getByTestId('field-palette');
const fieldList = () => page.getByTestId('field-list');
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
/** HTML5 drag and drop needs several mouse moves after the button goes down; Playwright's dragTo does one */
const drag = async (source, target, targetOffsetY = 0.5) => {
  const src = await source.boundingBox();
  const dst = await target.boundingBox();
  const to = { x: dst.x + dst.width / 2, y: dst.y + dst.height * targetOffsetY };
  await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(src.x + src.width / 2 + ((to.x - src.x - src.width / 2) * i) / 8, src.y + src.height / 2 + ((to.y - src.y - src.height / 2) * i) / 8);
    await page.waitForTimeout(40);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
};
const fieldNames = async () => (await fieldList().locator('.MuiListItemText-secondary').allTextContents()).map((t) => t.split(' · ')[0]);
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
  await page.locator('header').getByRole('combobox').click();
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
  const res = await page.request.post('http://localhost:5173/process-api/runtime/process-instances', {
    data: {
      processDefinitionKey: 'creditApproval',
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
  const tasks = await (await page.request.get(`http://localhost:5173/process-api/runtime/tasks?processInstanceId=${caseId}`)).json();
  const taskId = tasks.data[0]?.id;
  // The inbox lists tasks newest first; find ours by name and open the first with matching id via the API order
  const item = page.locator('.MuiListItemButton-root', { hasText: 'Review and approve credit request' }).first();
  await item.click();
  await drawer().waitFor();
  await page.waitForTimeout(1000);
  return taskId;
};

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await persona('All queues');

// --- 0. the demo forms are published to the registry, so the existing use cases run on the same form system
await tab('Models');
await page.getByTestId('registry-table').waitFor({ timeout: 15000 });
await page.getByRole('button', { name: 'Deploy all demo models' }).click();
await page.getByText(/FORM credit-request: published version/).waitFor({ timeout: 60000 });
await page.getByRole('button', { name: /Deploy all demo models/ }).waitFor({ timeout: 60000 });
await page.waitForTimeout(800);
const formRows = await page.getByTestId('registry-table').locator('tbody tr', { hasText: 'FORM' }).count();
check(formRows >= 12, `demo forms published to the registry (${formRows} FORM rows)`);
await page.screenshot({ path: `${OUT}/forms-registry.png` });

// --- 1. a demo form opens in the builder as fields
await openFormInBuilder('KYC analyst review');
check((await fieldNames()).join(',') === 'kycDecision,reviewComments', `demo form read into builder fields (${(await fieldNames()).join(',')})`);
check((await statusChip()).includes('Published version'), `demo form is a published version (${await statusChip()})`);

// --- 2. a new form built by clicking and dragging controls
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

// Drag a control from the palette into the list, then drag it to the top, then remove it
await drag(palette().getByRole('button', { name: 'Date', exact: true }), fieldList(), 0.95);
check((await fieldNames()).includes('date4'), `dragged a Date control into the list (${(await fieldNames()).join(',')})`);
const items = fieldList().locator('.MuiListItemButton-root');
const dateIndex = (await fieldNames()).indexOf('date4');
await drag(items.nth(dateIndex), items.nth(0), 0.2);
check((await fieldNames())[0] === 'date4', `dragged the field to the top (${(await fieldNames()).join(',')})`);
await fieldList().getByRole('button', { name: 'remove date4', exact: true }).click();
await page.waitForTimeout(300);

// Rich controls: a rich text field and a table
await addField('Rich text');
await fillAndTab(editor().getByLabel('Label'), 'Narrative');
await addField('Table');
await fillAndTab(editor().getByLabel('Label'), 'Facilities');
await editor().getByLabel('Columns, one per line').fill('facility | Facility\nlimit | Limit (USD) | number');
await editor().getByLabel('Columns, one per line').press('Tab');
await page.waitForTimeout(400);
const names = await fieldNames();
check(names.join(',') === 'amountUsd,decision,reasonForRejection,narrative,facilities', `five fields in order (${names.join(',')})`);
check(names.length === 5 && (await fieldList().textContent()).includes('only when decision = REJECT'), 'conditional field described in the list');

// Layout: two columns on large screens, a section heading before the narrative, widths per field
await chooseOption(page.getByRole('combobox', { name: /^Columns on large screens/ }), '2 columns');
await addField('Section heading');
await fillAndTab(editor().getByLabel('Heading'), 'Facility details');
await fieldList().getByRole('button', { name: /^move section\d+ up/ }).click();
await fieldList().getByRole('button', { name: /^move section\d+ up/ }).click();
await page.waitForTimeout(300);
const ordered = await fieldNames();
check(ordered.join(',') === 'amountUsd,decision,reasonForRejection,section,narrative,facilities', `section placed before the narrative (${ordered.join(',')})`);
check((await fieldList().textContent()).includes('1 of 2 columns') && (await fieldList().textContent()).includes('full width'), 'list shows each field width');
const sideBySide = async () => {
  const a = await preview().getByLabel('Amount (USD)').boundingBox();
  const d = await preview().getByText('Decision', { exact: false }).first().boundingBox();
  return a && d && Math.abs(a.y - d.y) < 60 && d.x > a.x + a.width - 5;
};
check(await sideBySide(), 'desktop preview shows amount and decision side by side');
await preview().getByRole('button', { name: 'Phone' }).click();
await page.waitForTimeout(500);
check(!(await sideBySide()), 'phone preview stacks them in one column');
await page.screenshot({ path: `${OUT}/forms-layout-phone.png` });
await preview().getByRole('button', { name: 'Desktop' }).click();
await page.waitForTimeout(500);
check((await preview().textContent()).includes('Facility details'), 'section heading rendered in the preview');

// The preview reacts: the reason appears only when Reject is chosen; the table stand-in takes rows
check(!(await preview().textContent()).includes('Reason for rejection'), 'conditional field hidden by default');
await preview().getByLabel('Reject').check();
await page.waitForTimeout(400);
check((await preview().textContent()).includes('Reason for rejection'), 'conditional field appears when Reject is chosen');
await preview().getByLabel('Amount (USD)').fill('250000');
await preview().getByLabel('Reason for rejection').fill('Outside policy');
await preview().getByLabel('Narrative').fill('Client asked for a temporary limit increase.');
await preview().getByRole('button', { name: 'Add row' }).click();
await preview().getByLabel('Facility row 1').fill('Revolver');
await preview().getByLabel('Limit (USD) row 1').fill('5000000');
await preview().getByRole('button', { name: 'Submit (preview)' }).click();
await page.waitForTimeout(400);
const values = (await page.getByTestId('preview-values').textContent()) ?? '';
check(values.includes('"amountUsd": 250000') && values.includes('"decision": "REJECT"') && values.includes('Outside policy'), 'preview submit shows the case data');
check(values.includes('"facility": "Revolver"') && values.includes('"limit": 5000000'), `table rows become case data (${values.replace(/\s+/g, ' ').slice(0, 160)})`);
await page.screenshot({ path: `${OUT}/forms-builder.png` });

// --- 3. draft, reload, publish
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft of .* saved/).waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
check((await statusChip()).includes('Draft'), `status after save (${await statusChip()})`);
await page.reload({ waitUntil: 'networkidle' });
await persona('All queues');
await openFormInBuilder(new RegExp(formTitle));
check((await fieldNames()).join(',') === 'amountUsd,decision,reasonForRejection,section,narrative,facilities', 'draft reopened with its fields and layout after a reload');
check((await page.getByRole('combobox', { name: /^Columns on large screens/ }).textContent()).includes('2 columns'), 'column count kept');
check((await publish()) === 1, 'published as version 1');
check((await statusChip()).includes('Published version 1'), `status after publish (${await statusChip()})`);

// --- 4. attach it to a task from the panel, jump to it with "Open form", start a case whose data pre-fills it
await setTaskForm(new RegExp(formTitle));
await selectElement('approve', 'Human task');
await page.getByTestId('properties-panel').getByRole('button', { name: 'Open form' }).click();
await preview().waitFor({ timeout: 10000 });
await page.waitForTimeout(600);
check((await title()) === formTitle, 'Open form on the task jumps to that form in the builder');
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
check(drawerBox.width >= 800 && decisionBox.x > amountBox.x + amountBox.width - 5, `inbox drawer widened for the two-column form (${Math.round(drawerBox.width)}px) and lays it out side by side`);
check((await drawer().textContent()).includes('Facility details'), 'section heading shown in the inbox');
await drawer().getByLabel('Approve').check();
await page.screenshot({ path: `${OUT}/forms-inbox.png` });
await drawer().getByRole('button', { name: 'Complete task' }).click();
await drawer().waitFor({ state: 'hidden', timeout: 10000 });
check(true, 'task completed with the new form');

// --- 5. existing cases follow a demo form when it changes: add a field to the demo task form, publish, look at an open task
await setTaskForm(/Credit request approval/);
const existingCase = await startCredit(`Existing case ${STAMP}`);
await openFormInBuilder('Credit request approval');
const before = await fieldNames();
await addField('Text');
await fillAndTab(editor().getByLabel('Label'), `Approver note ${STAMP}`);
const changed = await publish();
check(changed >= 2, `demo form republished as version ${changed}`);
await openInboxTask(existingCase);
check((await drawer().textContent()).includes(`Approver note ${STAMP}`), 'a task created before the change shows the new field of the published demo form');
await page.screenshot({ path: `${OUT}/forms-existing-case.png` });
await page.keyboard.press('Escape');
await drawer().waitFor({ state: 'hidden', timeout: 10000 });

// Restore the demo form: remove the added field and publish version 3
await openFormInBuilder('Credit request approval');
await fieldList().getByRole('button', { name: /^remove approverNote/ }).click();
await page.waitForTimeout(300);
check((await fieldNames()).join(',') === before.join(','), 'demo form restored in the builder');
const restored = await publish();
check(restored === changed + 1 && (await statusChip()).includes(`Published version ${restored}`), `demo form republished without the extra field (version ${restored})`);

console.log(`\n${failures.length} failure(s); console errors: ${errors.length}; form ${formKey}`);
errors.forEach((e) => console.log(' -', e));
await browser.close();
process.exit(failures.length || errors.length ? 1 : 0);
