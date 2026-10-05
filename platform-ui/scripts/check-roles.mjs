// Roles: what a persona may change follows their role in the directory, in the screens and in the engine.
// Omar (viewer) sees the editors read-only; Priya (rules editor) deploys a table but not a process; Aisha
// (administrator) creates projects and deletes models. Creates a throwaway rules table, removes it.
// Needs the engine and the UI dev server. Run: npm run check:roles
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cleanupStamp } from './lib/cleanup.mjs';

const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const persona = async (name) => {
  await page.getByTestId('persona-switcher').getByRole('combobox').click();
  await page.getByRole('option', { name }).click();
  await page.waitForTimeout(900);
};
const deployButton = () => page.getByRole('button', { name: /^(Deploy|Publish)$/ });
const dmn = readFileSync(new URL('../../usecases/credit-limit-request/dmn/creditAuthority.dmn', import.meta.url), 'utf8').replaceAll('creditAuthority', `rolesTable${STAMP}`).replaceAll('name="Credit authority"', `name="Roles table ${STAMP}"`);

try {
  // --- 1. the engine refuses what the role does not allow, whoever calls
  const as = (user) => ({ 'Content-Type': 'application/json', ...(user ? { 'X-User': user } : {}) });
  const body = JSON.stringify({ fileName: `rolesTable${STAMP}.dmn`, xml: dmn });
  check((await fetch(`${BASE}/api/models/decisions`, { method: 'POST', headers: as('credit-analyst'), body })).status === 403, 'a viewer may not deploy a rules table (403)');
  const asRules = await fetch(`${BASE}/api/models/decisions`, { method: 'POST', headers: as('analyst'), body });
  check(asRules.status === 200 && (await asRules.json()).model.author === 'analyst', 'a rules editor may, and is recorded as the author');
  const processBody = JSON.stringify({ fileName: 'x.bpmn20.xml', xml: readFileSync(new URL('../../usecases/credit-approval-routing/bpmn/credit-approval.bpmn20.xml', import.meta.url), 'utf8') });
  const refused = await fetch(`${BASE}/api/models/processes`, { method: 'POST', headers: as('analyst'), body: processBody });
  check(refused.status === 403 && (await refused.json()).message.includes('Priya Nair'), 'a rules editor may not deploy a process, and the message says who and why');
  check((await fetch(`${BASE}/api/models/DMN/rolesTable${STAMP}`, { method: 'DELETE', headers: as('rm') })).status === 403, 'an author may not delete models');
  check((await fetch(`${BASE}/api/projects`, { method: 'POST', headers: as('rm'), body: JSON.stringify({ key: `nope-${STAMP.toLowerCase()}`, name: 'Nope' }) })).status === 403, 'an author may not create projects');
  const me = await (await fetch(`${BASE}/api/directory/me`, { headers: as('md') })).json();
  check(me.role === 'admin' && me.permissions.includes('MANAGE_PROJECTS'), `/api/directory/me tells the screens the role and permissions (${me.role})`);

  // --- 2. the screens: a viewer sees everything read-only
  await page.goto(`${BASE}/p/demo/process/creditApproval`, { waitUntil: 'networkidle' });
  await page.locator('.djs-element[data-element-id="approve"]').waitFor({ timeout: 15000 });
  await persona('Omar');
  await page.waitForTimeout(800);
  check((await page.getByTestId('read-only-chip').textContent()).includes('viewer'), 'the process editor says it is read-only for a viewer');
  check(await deployButton().isDisabled(), 'Deploy is off for a viewer');
  check(await page.getByRole('button', { name: 'New' }).isDisabled(), 'New is off for a viewer');
  check(await page.getByRole('button', { name: 'Save draft' }).isDisabled(), 'Save draft is off for a viewer');
  await page.getByRole('tab', { name: 'Forms', exact: true }).click();
  await page.getByRole('combobox', { name: /^Form/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  check(await deployButton().isDisabled(), 'Publish is off for a viewer in the form designer');
  await page.getByRole('tab', { name: 'Data', exact: true }).click();
  await page.getByTestId('lookups-page').waitFor({ timeout: 15000 });
  check(await page.getByTestId('new-lookup').isDisabled(), 'a viewer cannot add data sources');
  await page.getByRole('tab', { name: 'Models', exact: true }).click();
  await page.getByTestId('registry-table').waitFor({ timeout: 15000 });
  check(await page.getByTestId('deploy-demo').isDisabled(), 'loading the demo content is for administrators');

  // --- 3. a rules editor: tables yes, processes no
  await persona('Priya');
  await page.getByRole('tab', { name: 'Rules', exact: true }).click();
  await page.getByRole('combobox', { name: /^Rules table/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  check((await page.getByTestId('read-only-chip').count()) === 0 && !(await deployButton().isDisabled()), 'the rules editor is editable for a rules editor');
  await page.getByRole('tab', { name: 'Process', exact: true }).click();
  await page.locator('.djs-element[data-element-id="approve"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  check((await page.getByTestId('read-only-chip').textContent()).includes('rules editor') && (await deployButton().isDisabled()), 'the process editor is read-only for a rules editor');
  const picker = page.getByRole('combobox', { name: 'Process' });
  await picker.click();
  check((await page.locator('[data-testid^="delete-model-"]').count()) === 0, 'no delete icons for a rules editor');
  await page.keyboard.press('Escape');

  // --- 4. an administrator: delete icons, project creation, demo content
  await persona('Aisha');
  await page.getByRole('tab', { name: 'Rules', exact: true }).click();
  await page.getByRole('combobox', { name: /^Rules table/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const rulesPicker = page.getByRole('combobox', { name: /^Rules table/ });
  await rulesPicker.click();
  await rulesPicker.pressSequentially(`roles table ${STAMP}`, { delay: 30 });
  await page.waitForTimeout(400);
  check((await page.getByTestId(`delete-model-rolesTable${STAMP}`).count()) === 1, 'an administrator sees the delete icon on a table made in the platform');
  await page.keyboard.press('Escape');
  await page.getByTestId('project-switcher').getByRole('combobox').click();
  check((await page.getByTestId('project-new').count()) === 1, 'an administrator is offered "New project" in the header');
  await page.keyboard.press('Escape');
  await persona('Omar');
  await page.getByTestId('project-switcher').getByRole('combobox').click();
  check((await page.getByTestId('project-new').count()) === 0, 'a viewer is not');
  await page.keyboard.press('Escape');
} catch (e) {
  failures.push(String(e));
  console.log(`FAIL ${e.message ?? e}`);
  await page.screenshot({ path: 'shots/roles-failure.png' }).catch(() => {});
} finally {
  await cleanupStamp(BASE, STAMP);
  await browser.close();
}
console.log(`\n${failures.length} failure(s)`);
process.exit(failures.length ? 1 : 0);
