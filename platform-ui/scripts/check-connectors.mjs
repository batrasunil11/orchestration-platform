// HTTP connectors defined without code: define one under Data > Connectors from the mock CRM, try it against
// the real reply, save it; put it on a step of a new process from the editor; run a case and see the fields
// it wrote. Needs the engine and the UI dev server. Run: npm run check:connectors
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { cleanupStamp } from './lib/cleanup.mjs';

const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const OUT = process.env.SHOTS ?? 'shots';
mkdirSync(OUT, { recursive: true });
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
const tab = (name) => page.getByRole('tab', { name, exact: true }).click();
const panel = () => page.getByTestId('properties-panel');
const chooseOption = async (combobox, option) => {
  await combobox.click();
  await page.getByRole('option', { name: option }).click();
  await page.waitForTimeout(300);
};
const connectorName = `crmRecord${STAMP}`;
const processName = `Connector check ${STAMP}`;
try {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });

  // --- 1. define the connector from the API's reply
  await tab('Data');
  await page.getByTestId('data-tabs').getByRole('tab', { name: 'Connectors' }).click();
  await page.getByTestId('connectors-page').waitFor({ timeout: 10000 });
  await page.waitForTimeout(500);
  check((await page.getByTestId('connector-crmClientRecord').count()) === 1, 'the configured example connector is listed');
  await page.getByTestId('new-connector').click();
  await page.waitForTimeout(300);
  await page.getByLabel('Name', { exact: true }).fill(connectorName);
  await page.getByLabel('Label', { exact: true }).fill(`CRM record ${STAMP}`);
  await page.getByLabel('URL', { exact: true }).fill('{self}/mock/crm/clients?q={clientId}');
  await page.waitForTimeout(300);
  check((await page.getByTestId('connector-try').getByLabel('clientId').count()) === 1, 'the Try it box asks for the case data the URL needs');
  await page.getByTestId('connector-try').getByLabel('clientId').fill('CL-100003');
  await page.getByTestId('try-connector').click();
  await page.getByTestId('connector-reply').waitFor({ timeout: 10000 });
  const reply = await page.getByTestId('connector-reply').textContent();
  check(reply.includes('Thames Asset Management Ltd') && reply.includes('"internalRating": "AA"'), 'Try it shows the real reply');
  await page.getByRole('button', { name: '[0].sector', exact: true }).click();
  await page.getByRole('button', { name: '[0].currentExposure', exact: true }).click();
  await page.waitForTimeout(300);
  const writesBox = page.getByLabel('Write into case data, one per line');
  const writesValue = await writesBox.inputValue();
  check(writesValue.includes('sector = [0].sector') && writesValue.includes('currentExposure = [0].currentExposure'), 'clicking reply fields builds the mapping');
  await writesBox.fill('crmSector = [0].sector\ncrmExposure = [0].currentExposure');
  await page.getByTestId('try-connector').click();
  await page.getByTestId('connector-writes').waitFor({ timeout: 10000 });
  const writesPreview = await page.getByTestId('connector-writes').textContent();
  check(writesPreview.includes('FINANCIALS') && writesPreview.includes('8000000'), 'the mapping preview shows what would be written');
  await page.getByTestId('save-connector').click();
  await page.waitForTimeout(800);
  check((await page.getByTestId(`connector-${connectorName}`).count()) === 1, 'the connector is saved and listed');
  await page.screenshot({ path: `${OUT}/connectors-define.png` });

  // --- 2. use it on a step of a new process (one human task, plus a connector dropped on the first arrow)
  await tab('Process');
  await page.getByRole('combobox', { name: 'Process' }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'New' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill(processName);
  const processKey = await dialog.getByLabel('Key', { exact: true }).inputValue();
  await dialog.getByLabel(/One human task/).check();
  await page.getByRole('button', { name: 'Create' }).click();
  await page.waitForTimeout(1200);
  // splice a connector step into the first arrow (what dragging the palette entry onto the arrow does)
  await page.evaluate(() => {
    const m = window.__bpmnModeler;
    const registry = m.get('elementRegistry');
    // make room: the template's first arrow is short, so push the task and the end to the right first
    m.get('modeling').moveElements([registry.get('task1'), registry.get('end')], { x: 180, y: 0 });
    const flow = registry.get('f1');
    const businessObject = m.get('bpmnFactory').create('bpmn:ServiceTask', { name: 'Fetch the client record', 'flowable:delegateExpression': '${connector}' });
    const shape = m.get('elementFactory').createShape({ type: 'bpmn:ServiceTask', businessObject });
    const mid = { x: (flow.waypoints[0].x + flow.waypoints[flow.waypoints.length - 1].x) / 2, y: flow.waypoints[0].y };
    const created = m.get('modeling').createShape(shape, mid, flow);
    m.get('selection').select(created);
  });
  await page.waitForTimeout(600);
  check((await panel().textContent()).includes('Connector'), 'a connector step was added');
  await chooseOption(panel().getByRole('combobox', { name: /^Connector/ }), new RegExp(`CRM record ${STAMP}`));
  await page.waitForTimeout(400);
  const panelText = await panel().textContent();
  check(panelText.includes('clientId') && panelText.includes('crmSector'), 'the panel shows what the HTTP connector reads and writes');
  await page.locator('.djs-shape[data-element-id="task1"]').click();
  await page.waitForTimeout(400);
  await chooseOption(panel().getByRole('combobox', { name: /^Form/ }), /Credit request approval/);
  await panel().getByLabel('Queue (group)').fill('DIRECTOR');
  await panel().getByLabel('Queue (group)').press('Tab');
  await page.locator('.djs-shape[data-element-id="start"]').click();
  await page.waitForTimeout(300);
  await chooseOption(panel().getByRole('combobox', { name: /^Start form/ }), /New credit request/);
  await page.getByRole('button', { name: 'Check' }).click();
  await page.waitForTimeout(1500);
  const problems = await page.getByTestId('problems').textContent();
  check(problems.includes('No problems found'), `the process with an HTTP connector validates clean (${problems.slice(0, 100)})`);
  await page.getByRole('button', { name: 'Deploy' }).click();
  await page.locator('.MuiAlert-message', { hasText: /Deployed version 1/ }).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Close' }).click().catch(() => {});

  // --- 3. a case runs through it and gets the CRM fields
  const started = await page.request.post(`${BASE}/process-api/runtime/process-instances`, {
    data: { processDefinitionKey: processKey, tenantId: 'demo', variables: [{ name: 'clientId', type: 'string', value: 'CL-100002' }, { name: 'clientName', type: 'string', value: `Connector case ${STAMP}` }] }
  });
  check(started.ok(), `a case started (${started.status()})`);
  const id = (await started.json()).id;
  await page.waitForTimeout(1000);
  const vars = await (await page.request.get(`${BASE}/process-api/runtime/process-instances/${id}/variables`)).json();
  const byName = Object.fromEntries(vars.map((v) => [v.name, v.value]));
  check(byName.crmSector === 'FINANCIALS' && byName.crmExposure === 45000000, `the step wrote the CRM fields into the case (${byName.crmSector}, ${byName.crmExposure})`);
  await page.request.delete(`${BASE}/process-api/runtime/process-instances/${id}`);
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  failures.push(e.message);
  await page.screenshot({ path: `${OUT}/connectors-failure.png` }).catch(() => {});
}
await page.request.delete(`${BASE}/api/connectors/${connectorName}`).catch(() => {});
await cleanupStamp(BASE, STAMP);
await browser.close();
console.log(`\n${failures.length} failure(s); console errors: ${errors.length}`);
process.exit(failures.length || errors.length ? 1 : 0);
