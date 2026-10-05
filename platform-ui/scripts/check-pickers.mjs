// The model pickers (Process, Rules, Forms): newest first, searchable by typing, and a trash icon on the
// models made in the platform (not on the bundled demo ones). Creates two throwaway rules tables, removes them.
// Needs the engine and the UI dev server. Run: npm run check:pickers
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

const template = readFileSync(new URL('../../usecases/credit-limit-request/dmn/creditAuthority.dmn', import.meta.url), 'utf8');
const deploy = async (key, name) => {
  const xml = template.replaceAll('creditAuthority', key).replace('name="Credit authority"', `name="${name}"`).replace('name="Credit authority"', `name="${name}"`);
  const res = await fetch(`${BASE}/api/models/decisions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: `${key}.dmn`, xml, author: 'check' }) });
  if (!res.ok) throw new Error(`deploy ${key}: ${res.status}`);
};
await deploy(`pickerOlder${STAMP}`, `Picker older ${STAMP}`);
await new Promise((r) => setTimeout(r, 1500));
await deploy(`pickerNewer${STAMP}`, `Picker newer ${STAMP}`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
// Deleting models takes an administrator: run as Aisha (the persona is per tab, in sessionStorage)
await page.addInitScript(() => window.sessionStorage.setItem('platform.persona', 'md'));
try {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.getByRole('tab', { name: 'Rules', exact: true }).click();
  await page.getByRole('combobox', { name: /^Rules table/ }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);

  const picker = page.getByRole('combobox', { name: /^Rules table/ });
  await picker.click();
  const names = await page.getByRole('option').allTextContents();
  const older = names.findIndex((n) => n.includes(`Picker older ${STAMP}`));
  const newer = names.findIndex((n) => n.includes(`Picker newer ${STAMP}`));
  check(newer === 0 && older === 1, `most recently deployed table is listed first (${names.slice(0, 3).map((n) => n.slice(0, 24)).join(' | ')})`);
  const demo = names.findIndex((n) => n.includes('Approval Authority'));
  check(demo > older, 'demo tables nobody changed come after the recent ones');

  await picker.pressSequentially(`older ${STAMP}`, { delay: 30 });
  await page.waitForTimeout(300);
  const filtered = await page.getByRole('option').allTextContents();
  check(filtered.length === 1 && filtered[0].includes(`Picker older ${STAMP}`), `typing filters the list (${filtered.length} left)`);
  check((await page.getByTestId(`delete-model-pickerOlder${STAMP}`).count()) === 1, 'a table made in the platform has a delete icon');

  await picker.press('Control+A');
  await picker.pressSequentially('approval authority', { delay: 30 });
  await page.waitForTimeout(300);
  check((await page.locator('[data-testid^="delete-model-approvalAuthority"]').count()) === 0, 'a bundled demo table has no delete icon');

  await picker.press('Control+A');
  await picker.pressSequentially(`older ${STAMP}`, { delay: 30 });
  await page.waitForTimeout(300);
  await page.getByTestId(`delete-model-pickerOlder${STAMP}`).click();
  await page.getByRole('dialog').waitFor();
  check((await page.getByRole('dialog').textContent()).includes(`pickerOlder${STAMP}`), 'delete asks first and names the model');
  await page.getByTestId('confirm-delete-model').click();
  await page.waitForTimeout(1500);
  const gone = (await (await fetch(`${BASE}/api/models`)).json()).every((m) => m.key !== `pickerOlder${STAMP}`);
  check(gone, 'the table is gone from the platform after confirming');
  await picker.click();
  await page.waitForTimeout(300);
  check(!(await page.getByRole('option').allTextContents()).some((n) => n.includes(`Picker older ${STAMP}`)), 'and from the list');

  // Switching away from a form with unsaved changes asks first
  await page.getByRole('tab', { name: 'Forms', exact: true }).click();
  await page.getByTestId('form-preview').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  const formPicker = page.getByRole('combobox', { name: /^Form/ }).first();
  const before = await formPicker.inputValue();
  await page.getByTestId('field-palette').getByRole('button', { name: 'Number', exact: true }).click();
  await page.waitForTimeout(400);
  check((await page.locator('.MuiChip-root', { hasText: 'unsaved changes' }).count()) === 1, 'adding a field marks the form as having unsaved changes');
  await formPicker.click();
  await page.getByRole('option').nth(1).click();
  await page.getByRole('dialog').waitFor({ timeout: 5000 });
  check((await page.getByRole('dialog').textContent()).includes('not saved'), 'switching to another form asks before discarding');
  await page.getByTestId('stay-on-model').click();
  await page.waitForTimeout(300);
  check((await formPicker.inputValue()) === before && (await page.locator('.MuiChip-root', { hasText: 'unsaved changes' }).count()) === 1, 'Stay keeps the form and its changes');
  await formPicker.click();
  await page.getByRole('option').nth(1).click();
  await page.getByTestId('discard-and-switch').click();
  await page.waitForTimeout(800);
  check((await formPicker.inputValue()) !== before, 'Discard changes and switch opens the other form');
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  failures.push(e.message);
  await page.screenshot({ path: 'shots/pickers-failure.png' }).catch(() => {});
}
await cleanupStamp(BASE, STAMP);
await browser.close();
console.log(`\n${failures.length} failure(s)`);
process.exit(failures.length ? 1 : 0);
