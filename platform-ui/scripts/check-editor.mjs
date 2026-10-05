// Drives the process editor in a headless browser: opens each demo process, clicks elements and checks
// the properties panel, the palette, badges, validation and a real edit-deploy round trip.
// Needs the engine (8080) and the UI dev server (5173) running. Run: npm run check:editor
import { mkdirSync, writeFileSync } from 'node:fs';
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
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message.slice(0, 300)));

const el = (id) => page.locator(`.djs-element[data-element-id="${id}"]`);
const panel = () => page.getByTestId('properties-panel');
const panelText = async () => (await panel().textContent()) ?? '';
/** Deselects first so a repeated click on the same element is never read as a double-click (label editing) */
const chooseOption = async (combobox, option) => {
  await combobox.click();
  await page.getByRole('option', { name: option }).click();
  await page.waitForTimeout(300);
};
const select = async (id, expectText) => {
  const box = await page.locator('.djs-container').boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + 20);
  await page.waitForTimeout(200);
  await el(id).click();
  await panel().getByText(expectText, { exact: false }).first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(300);
};
process.on('uncaughtException', async (e) => {
  console.log('FAIL', e.message.split('\n')[0]);
  console.log('panel:', (await panelText().catch(() => '?')).slice(0, 400));
  await page.screenshot({ path: `${OUT}/editor-failure.png` }).catch(() => {});
  await browser.close();
  process.exit(1);
});
// A drop-down shows its value as text; a long list is a searchable box whose value is in the input
const selectText = async (label) => (await panel().getByRole('combobox', { name: new RegExp(`^${label}`) }).evaluate((el) => (el.value ?? '') + (el.textContent ?? ''))) ?? '';
const pickProcess = async (name) => {
  await page.getByRole('combobox', { name: 'Process' }).click();
  await page.getByRole('option', { name }).click();
  // leaving a diagram with unsaved changes asks first
  await page.getByTestId('discard-and-switch').click({ timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(1500);
};

await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.getByRole('tab', { name: 'Process', exact: true }).click();
await el('determineAuthority').waitFor({ timeout: 15000 });
await page.waitForTimeout(800);

// --- credit approval: rules task, human task, badges, validation
check((await panelText()).includes('Process'), 'panel shows the process when nothing is selected');
await el('determineAuthority').click();
await page.waitForTimeout(600);
let text = await panelText();
check(text.includes('Rules task'), 'rules task recognised');
check((await selectText('Rules table')).includes('Approval Authority'), 'rules table drop-down shows Approval Authority');
check(text.includes('approverLevel'), 'panel shows what the table writes (approverLevel)');
check(text.includes('Open table'), 'open table button present');
const badges = await page.locator('.platform-badge').allTextContents();
check(badges.includes('Rules'), `badge "Rules" on the diagram (badges: ${badges.join(', ')})`);
await page.screenshot({ path: `${OUT}/editor-rules-task.png` });

await el('approve').click();
await page.waitForTimeout(500);
text = await panelText();
check(text.includes('Human task'), 'human task recognised');
check((await selectText('Form')).length > 0, 'form drop-down has a value');
const queue = await panel().getByLabel('Queue (group)').inputValue();
check(queue === '${approverLevel}', `queue shows the expression (${queue})`);
const dueIn = await panel().getByLabel('Due in').inputValue();
check(dueIn === '2', `due in shows 2 (${dueIn})`);
await page.screenshot({ path: `${OUT}/editor-human-task.png` });

await page.getByRole('button', { name: 'Check' }).click();
await page.waitForTimeout(500);
check((await page.getByTestId('problems').textContent()).includes('No problems found'), 'credit approval validates clean');

// --- repeat for each item: switch on, the badge and Check follow, switch off again (nothing deployed)
await panel().getByLabel('Repeat for each item of a list').check();
await page.waitForTimeout(400);
check((await page.locator('.platform-badge').allTextContents()).some((b) => b.startsWith('for each item')), 'a repeated step shows it on the diagram');
await page.getByRole('button', { name: 'Check' }).click();
await page.waitForTimeout(600);
check((await page.getByTestId('problems').textContent()).includes('the list (case data field) is not chosen'), 'Check asks for the list');
await panel().getByLabel('List (case data field)').fill('facilities');
await panel().getByLabel('List (case data field)').press('Tab');
await panel().getByLabel('Each item is called').fill('facility');
await panel().getByLabel('Each item is called').press('Tab');
await page.waitForTimeout(400);
check((await page.locator('.platform-badge').allTextContents()).some((b) => b.startsWith('for each facility')), 'the badge names the item');
await page.getByRole('button', { name: 'Check' }).click();
await page.waitForTimeout(1200);
check((await page.getByTestId('problems').textContent()).includes('nothing earlier in this process provides that list'), 'Check warns when nothing provides the list');
await panel().getByLabel('Repeat for each item of a list').uncheck();
await page.waitForTimeout(400);
check(!(await page.locator('.platform-badge').allTextContents()).some((b) => b.startsWith('for each')), 'switching it off removes the repetition');

// --- edit and deploy round trip: due in 2 -> 5 minutes, then back
const setDue = async (minutes) => {
  const input = panel().getByLabel('Due in');
  await input.fill(String(minutes));
  await input.press('Tab');
  await page.waitForTimeout(300);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/models/processes'), { timeout: 15000 }),
    page.getByRole('button', { name: 'Deploy' }).click()
  ]);
  if (!response.ok()) {
    const sent = JSON.parse(response.request().postData() ?? '{}');
    writeFileSync(`${OUT}/deploy-failed.xml`, sent.xml ?? '');
    console.log(`deploy answered ${response.status()}: ${(await response.text()).slice(0, 500)}`);
    console.log(`the XML sent is in ${OUT}/deploy-failed.xml`);
  }
  await page.getByText(/Deployed version/).waitFor({ timeout: 5000 });
  const res = await page.request.get(`${BASE}/api/models/BPMN/creditApproval/latest-source`);
  return res.text();
};
await select('approve', 'Human task');
let xml = await setDue(5);
check(xml.includes('flowable:dueDate="PT5M"'), 'deployed XML carries the new due date PT5M');
check(xml.includes('flowable:type="dmn"') && xml.includes('approvalAuthority'), 'rules task settings survived the edit');
await page.getByRole('button', { name: 'Close' }).click().catch(() => {});
await select('approve', 'Human task');
xml = await setDue(2);
check(xml.includes('flowable:dueDate="PT2M"'), 'restored due date PT2M');
await page.getByRole('button', { name: 'Close' }).click().catch(() => {});

// --- palette: add a rules task, see the problem, then discard by reloading the model
await page.locator('.djs-palette [data-action="platform-rules-task"]').click();
const canvasBox = await page.locator('.djs-container').boundingBox();
await page.mouse.click(canvasBox.x + canvasBox.width * 0.55, canvasBox.y + canvasBox.height * 0.8);
await page.waitForTimeout(900);
text = await panelText();
check(text.includes('Rules task'), 'palette created a rules task');
const problems = (await page.getByTestId('problems').textContent()) ?? '';
check(problems.includes('choose the rules table to run'), 'validation asks for the rules table');
check(problems.includes('leads nowhere'), 'validation flags the unconnected step');
check((await page.locator('.platform-badge').allTextContents()).filter((b) => b === 'Rules').length === 2, 'new task got a Rules badge');
check((await page.locator('.djs-palette .entry.bpmn-icon-gateway-parallel').count()) === 1 && (await page.locator('.djs-palette .entry.bpmn-icon-gateway-xor').count()) === 1, 'palette offers a Parallel gateway and a Decision');
await page.screenshot({ path: `${OUT}/editor-palette-problem.png` });

// --- Set case data kinds: the new step becomes "Generate a reference", then "Text with case values", read back each time
await chooseOption(panel().getByRole('combobox', { name: /^What this step does/ }), 'Set case data');
await page.waitForTimeout(400);
await chooseOption(panel().getByRole('combobox', { name: /^How the value is made/ }), 'Generate a reference');
const nameBox = panel().getByRole('combobox', { name: 'Set case data field' });
await nameBox.fill('caseReference');
await nameBox.press('Tab');
await panel().getByLabel('Prefix').fill('CR-');
await panel().getByLabel('Prefix').press('Tab');
await page.waitForTimeout(400);
check((await panel().getByTestId('set-data-summary').textContent()).includes('reference like CR-3F2A9C1B'), 'a generated reference is described in plain words');
await chooseOption(panel().getByRole('combobox', { name: /^How the value is made/ }), 'Text with case values in it');
await panel().getByLabel('Text', { exact: true }).fill('Credit {{requestedAmount}} for {{legalName}}');
await panel().getByLabel('Text', { exact: true }).press('Tab');
await page.waitForTimeout(400);
check((await panel().getByTestId('set-data-summary').textContent()).includes('Credit {{requestedAmount}} for {{legalName}}'), 'a text with placeholders is kept as typed');
await chooseOption(panel().getByRole('combobox', { name: /^How the value is made/ }), 'An expression (advanced)');
await page.waitForTimeout(300);
const rawExpression = await panel().getByLabel('Expression', { exact: true }).first().inputValue();
check(rawExpression.includes("text.fill('Credit {{requestedAmount}} for {{legalName}}', execution)"), `the advanced view shows the engine expression behind it (${rawExpression.slice(0, 70)}…)`);

// --- KYC review: paths, gateway, agent, timer, priority
await pickProcess('KYC Review');
await el('aiReview').waitFor();
await page.waitForTimeout(1500);

// the Data panel: every case data field, who sets and reads it, what exists at the selected step
await page.getByTestId('toggle-data-panel').click();
await page.waitForTimeout(800);
const dataRows = await page.locator('[data-testid^="data-row-"]').count();
check(dataRows >= 25, `the Data panel lists the process's fields (${dataRows})`);
check((await page.getByTestId('data-row-riskRating').textContent()).includes('KYC risk rating'), 'a field names the step that sets it');
await el('analystReview').click();
await page.waitForTimeout(500);
await page.getByRole('checkbox', { name: /Only what exists/ }).check();
await page.waitForTimeout(300);
const hereRows = await page.locator('[data-testid^="data-row-"]').count();
check(hereRows > 0 && hereRows < dataRows, `filtering to what exists at the selected step narrows the list (${hereRows} of ${dataRows})`);
await page.getByTestId('toggle-data-panel').click();

await el('f_to_auto_label').click();
await page.waitForTimeout(500);
text = await panelText();
check(text.includes('Path'), 'sequence flow recognised via its label');
check(text.includes('reviewLevel equals AUTO'), 'condition shown as reviewLevel equals AUTO');
// the condition's field is a picker over the catalogue, warning when a field does not exist yet
const fieldPicker = panel().getByRole('combobox', { name: 'Case data field' });
check((await fieldPicker.inputValue()) === 'reviewLevel', 'the condition field shows the current variable');
await fieldPicker.click();
await page.waitForTimeout(300);
check((await page.getByRole('option').allTextContents()).some((o) => o.startsWith('riskRating')), 'the picker offers the catalogue of fields');
await page.keyboard.press('Escape');
await page.screenshot({ path: `${OUT}/editor-path-condition.png` });

await el('reviewLevelGw').click();
await page.waitForTimeout(500);
text = await panelText();
check(text.includes('Decision (one path)'), 'exclusive gateway recognised');
check(text.includes('otherwise'), 'gateway lists the otherwise path');

await el('aiReview').click();
await page.waitForTimeout(500);
text = await panelText();
check(text.includes('AI agent task'), 'agent task recognised');
check((await selectText('AI agent')).includes('AI document review'), 'agent drop-down shows AI document review (catalogue API)');
check(text.includes('docConfidence'), 'agent outputs shown');

await el('aiTimeout').click();
await page.waitForTimeout(500);
text = await panelText();
check(text.includes('Timer on a step'), 'timer recognised');
check((await panel().getByLabel('After').inputValue()) === '90', 'timer shows 90');

await el('analystReview').click();
await page.waitForTimeout(500);
const priority = await panel().getByLabel('Priority', { exact: true }).inputValue();
check(priority.includes('riskRating'), `priority expression shown (${priority})`);
await el('sanctions').click();
await page.waitForTimeout(500);
check((await selectText('Connector')).includes('Sanctions screening'), 'connector drop-down shows Sanctions screening (catalogue API)');
check((await panelText()).includes('sanctionsHit'), 'connector outputs shown');
await page.screenshot({ path: `${OUT}/editor-connector.png` });

// --- client onboarding: call activity
await pickProcess('Corporate Client Onboarding');
await el('kyc').waitFor();
await el('kyc').click();
await page.waitForTimeout(500);
text = await panelText();
check(text.includes('Call another process'), 'call activity recognised');
check((await selectText('Process to call')).includes('KYC Review'), 'called process shown');
check(text.includes('riskRating') && text.includes('docReviewSummary'), 'out mappings listed');
await page.screenshot({ path: `${OUT}/editor-call-activity.png` });

console.log(`\n${failures.length} failure(s); console errors: ${errors.length}`);
errors.forEach((e) => console.log(' -', e));
await browser.close();
process.exit(failures.length || errors.length ? 1 : 0);
