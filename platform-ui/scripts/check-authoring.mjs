// Drives authoring in a headless browser: create a process from a template, configure it in the panel,
// save a draft, reopen it after a reload, deploy it, start a case with it; create and deploy a rules
// table; export and import files; upload files on the Models page. Needs the engine (8080) and the UI
// dev server (5173). Run: npm run check:authoring
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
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
const usecases = resolve(import.meta.dirname, '../../usecases');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message.slice(0, 300)));
process.on('uncaughtException', async (e) => {
  console.log('FAIL', e.message.split('\n')[0]);
  errors.forEach((err) => console.log(' console:', err));
  await page.screenshot({ path: `${OUT}/authoring-failure.png` }).catch(() => {});
  await cleanupStamp(BASE, STAMP);
  await browser.close();
  process.exit(1);
});

const el = (id) => page.locator(`.djs-element[data-element-id="${id}"]`);
const panel = () => page.getByTestId('properties-panel');
const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
const chooseOption = async (combobox, option) => {
  await combobox.click();
  await page.getByRole('option', { name: option }).click();
  await page.waitForTimeout(300);
};
const select = async (id, expectText) => {
  const box = await page.locator('.djs-container').boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + 20);
  await page.waitForTimeout(150);
  await el(id).click();
  await panel().getByText(expectText, { exact: false }).first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(250);
};
const fillAndTab = async (locator, value) => {
  await locator.fill(value);
  await locator.press('Tab');
  await page.waitForTimeout(250);
};
const fileMenu = async (item) => {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: item }).click();
};
const statusChip = async () => (await page.locator('.MuiChip-root', { hasText: /Draft|Deployed|Not saved|Demo file/ }).first().textContent()) ?? '';

await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await tab('Process');
await el('determineAuthority').waitFor({ timeout: 15000 });

// --- 1. create a process from the "rules then route" template
const processName = `Limit breach ${STAMP}`;
const dialog = () => page.getByRole('dialog');
await page.getByRole('button', { name: 'New' }).click();
await dialog().getByLabel('Name', { exact: true }).fill(processName);
const processKey = await dialog().getByLabel('Key', { exact: true }).inputValue();
check(/^limitBreach/.test(processKey), `key derived from the name (${processKey})`);
await dialog().getByLabel(/Rules then route/).check();
await page.getByRole('button', { name: 'Create' }).click();
await el('decide').waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
const title = () => page.getByTestId('editor-title').textContent();
const deployedMessage = () => page.locator('.MuiAlert-message', { hasText: /Deployed version 1/ });
check((await title()) === processName, 'editor shows the new process');
check((await statusChip()).includes('Not saved yet'), `status is "Not saved yet" (${await statusChip()})`);
check((await page.getByTestId('problems').textContent()).includes('choose the rules table'), 'problems list guides the configuration');

// --- 2. configure every step from the panel
await select('start', 'Start');
await chooseOption(panel().getByRole('combobox', { name: /^Start form/ }), /New credit request/);
await select('decide', 'Rules task');
await chooseOption(panel().getByRole('combobox', { name: /^Rules table/ }), 'Approval Authority');
await panel().getByText('approverLevel').waitFor({ timeout: 10000 });
await select('taskA', 'Human task');
await chooseOption(panel().getByRole('combobox', { name: /^Form/ }), /Credit request approval/);
await fillAndTab(panel().getByLabel('Queue (group)'), 'DIRECTOR');
await select('taskB', 'Human task');
await chooseOption(panel().getByRole('combobox', { name: /^Form/ }), /Credit request approval/);
await fillAndTab(panel().getByLabel('Queue (group)'), 'MANAGING_DIRECTOR');
await select('f_a_label', 'Path');
await fillAndTab(panel().getByLabel('Case data field'), 'approverLevel');
await fillAndTab(panel().getByLabel('Value', { exact: true }), 'DIRECTOR');
check((await panel().textContent()).includes('approverLevel equals DIRECTOR'), 'path condition built from the panel');
await page.getByRole('button', { name: 'Check' }).click();
await page.waitForTimeout(500);
check((await page.getByTestId('problems').textContent()).includes('No problems found'), 'configured process validates clean');
await page.screenshot({ path: `${OUT}/authoring-new-process.png` });

// --- 3. save a draft, reload, reopen, deploy
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft of .* saved/).waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
check((await statusChip()).includes('Draft, never deployed'), `status after save (${await statusChip()})`);
await page.reload({ waitUntil: 'networkidle' });
await tab('Process');
await el('determineAuthority').waitFor({ timeout: 15000 });
await chooseOption(page.getByRole('combobox', { name: 'Process' }), new RegExp(processName));
await el('decide').waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
await select('decide', 'Rules task');
check((await panel().getByRole('combobox', { name: /^Rules table/ }).evaluate((el) => (el.value ?? '') + el.textContent)).includes('Approval Authority'), 'draft reopened with its configuration after a reload');
check((await statusChip()).includes('Draft'), 'reopened as a draft');
await page.screenshot({ path: `${OUT}/authoring-draft-reopened.png` });
await page.getByRole('button', { name: 'Deploy' }).click();
await deployedMessage().waitFor({ timeout: 15000 });
await page.waitForTimeout(800);
check((await statusChip()).includes('Deployed version 1'), `status after deploy (${await statusChip()})`);
await page.getByRole('button', { name: 'Close' }).click().catch(() => {});

// --- 4. the registry and the Start tab know the new process
await tab('Models');
await page.getByTestId('registry-table').waitFor();
await page.waitForTimeout(800);
const registryRow = page.getByTestId('registry-table').locator('tbody tr', { hasText: processKey });
check((await registryRow.count()) === 1 && (await registryRow.first().textContent()).includes('Deployed'), 'registry lists the new process as deployed, no draft left');
await page.screenshot({ path: `${OUT}/authoring-registry.png` });
await tab('Start');
await page.waitForTimeout(1000);
const startTabs = await page.getByRole('tab').allTextContents();
check(startTabs.filter((t) => /New credit request/i.test(t)).length >= 2, `Start tab lists the new process through its start form (${startTabs.join(' | ')})`);

// --- 5. run a case through it: a DIRECTOR-level request follows path A
const tests = JSON.parse(readFileSync(join(usecases, 'credit-approval-routing/tests/approval-authority.tests.json'), 'utf8'));
const director = tests.find((t) => t.expected.approverLevel === 'DIRECTOR') ?? tests[0];
const subject = `Authoring check ${STAMP}`;
const variables = Object.entries({ clientName: subject, ...director.inputs }).map(([name, value]) => ({
  name,
  value,
  type: typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'double') : 'string'
}));
const started = await page.request.post(`${BASE}/process-api/runtime/process-instances`, { data: { processDefinitionKey: processKey, variables } });
check(started.ok(), `started a case of the new process (${started.status()})`);
await tab('Dashboard');
await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
await page.getByLabel('Search').fill(subject);
const row = page.getByTestId('cases-table').locator('tbody tr', { hasText: subject });
await row.waitFor({ timeout: 15000 });
const rowText = await row.textContent();
check(rowText.includes(processName) && rowText.includes('Handle path A') && rowText.includes('Director'), `case routed by the new process (${rowText.slice(0, 120)})`);
await page.screenshot({ path: `${OUT}/authoring-case.png` });

// --- 6. a new rules table: create, save draft, deploy
await tab('Rules');
await page.waitForTimeout(1500);
const tableName = `Limit band ${STAMP}`;
await page.getByRole('button', { name: 'New' }).click();
await dialog().getByLabel('Name', { exact: true }).fill(tableName);
const tableKey = await dialog().getByLabel('Key', { exact: true }).inputValue();
await page.getByRole('button', { name: 'Create' }).click();
await page.getByText('Input 1').first().waitFor({ timeout: 10000 });
await page.waitForTimeout(500);
check((await title()) === tableName, 'rules editor shows the new table');
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft of .* saved/).waitFor({ timeout: 10000 });
await page.waitForTimeout(500);
check((await statusChip()).includes('Draft'), 'rules table saved as draft');
await page.screenshot({ path: `${OUT}/authoring-new-table.png` });
await page.getByRole('button', { name: 'Deploy' }).click();
await deployedMessage().waitFor({ timeout: 15000 });
await page.waitForTimeout(500);
check((await statusChip()).includes('Deployed version 1'), 'rules table deployed');
await page.getByRole('button', { name: 'Close' }).click().catch(() => {});

// --- 7. export and import files
await tab('Process');
await el('determineAuthority').waitFor({ timeout: 15000 });
const [download] = await Promise.all([page.waitForEvent('download'), fileMenu('Export as file')]);
check(download.suggestedFilename() === 'credit-approval.bpmn20.xml', `export downloads the file (${download.suggestedFilename()})`);
const importedKey = `imported${STAMP}`;
const importedName = `Imported process ${STAMP}`;
const importedXml = readFileSync(join(usecases, 'credit-approval-routing/bpmn/credit-approval.bpmn20.xml'), 'utf8')
  .replace('id="creditApproval"', `id="${importedKey}"`)
  .replace('name="Credit Approval Routing"', `name="${importedName}"`)
  .replaceAll('bpmnElement="creditApproval"', `bpmnElement="${importedKey}"`);
const importPath = join(tmpdir(), `${importedKey}.bpmn20.xml`);
writeFileSync(importPath, importedXml);
await page.getByRole('button', { name: 'File' }).click();
await page.getByRole('menuitem', { name: /Import a BPMN file/ }).click().catch(() => {});
await page.getByTestId('import-bpmn').setInputFiles(importPath);
await page.getByText(/opened as/).waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
check((await title()) === importedName, 'imported file opens as a new process');
await page.getByRole('button', { name: 'Save draft' }).click();
await page.getByText(/Draft of .* saved/).waitFor({ timeout: 10000 });
await page.waitForTimeout(500);
check((await statusChip()).includes('Draft, never deployed'), 'imported process saved as draft');
await fileMenu('Discard draft');
await page.getByText(/Draft discarded/).waitFor({ timeout: 10000 });
await page.waitForTimeout(500);
check((await statusChip()).includes('Not saved yet'), `draft discarded (${await statusChip()})`);
await page.screenshot({ path: `${OUT}/authoring-import.png` });

// --- 8. upload on the Models page, then open from there
const uploadedKey = `uploadedRisk${STAMP}`;
const uploadPath = join(tmpdir(), `${uploadedKey}.dmn`);
writeFileSync(
  uploadPath,
  readFileSync(join(usecases, 'client-onboarding/dmn/country-risk.dmn'), 'utf8')
    .replace('id="countryRisk"', `id="${uploadedKey}"`)
    .replace(/(<decision id="[^"]+" name=")[^"]*/, `$1Uploaded risk ${STAMP}`)
);
await tab('Models');
await page.getByTestId('registry-table').waitFor();
await page.getByTestId('upload-models').setInputFiles(uploadPath);
await page.getByText(/saved as draft of DMN/).waitFor({ timeout: 10000 });
await page.waitForTimeout(800);
const uploadedRow = page.getByTestId('registry-table').locator('tbody tr', { hasText: uploadedKey });
check((await uploadedRow.count()) === 1 && (await uploadedRow.textContent()).includes('Draft'), 'uploaded DMN file appears as a draft in the registry');
await page.screenshot({ path: `${OUT}/authoring-upload.png` });
await uploadedRow.getByRole('button', { name: `open ${uploadedKey}` }).click();
await page.getByText('Country of incorporation').first().waitFor({ timeout: 10000 }).catch(() => {});
await page.waitForTimeout(800);
check((await title()).includes(`Uploaded risk ${STAMP}`), 'registry opens the uploaded table in the rules editor');
check((await statusChip()).includes('Draft'), 'opened as a draft');

console.log(`\n${failures.length} failure(s); console errors: ${errors.length}; process ${processKey}, table ${tableKey}`);
errors.forEach((e) => console.log(' -', e));
await cleanupStamp(BASE, STAMP);
await browser.close();
process.exit(failures.length || errors.length ? 1 : 0);
