// A rules task whose table reads data nothing earlier provides is flagged by Check (the mistake of picking
// "Approval Authority" for the third rules task of the credit limit request). Nothing is saved or deployed.
// Needs the engine with the credit limit request deployed (usecases/credit-limit-request). Run: npm run check:rules-inputs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
try {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.getByRole('tab', { name: 'Process', exact: true }).click();
  const picker = page.getByRole('combobox', { name: 'Process' });
  await picker.waitFor({ timeout: 15000 });
  await picker.click();
  await picker.pressSequentially('credit limit', { delay: 30 });
  await page.getByRole('option').first().click();
  await page.getByTestId('discard-and-switch').click({ timeout: 1500 }).catch(() => {});
  await page.locator('.djs-element[data-element-id="Activity_1k468o5"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);

  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await page.getByTestId('problems').waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
  check((await page.getByTestId('problems').textContent()).includes('No problems found'), 'the finished credit limit request has no problems');

  await page.locator('.djs-element[data-element-id="Activity_1k468o5"]').click();
  const panel = page.getByTestId('properties-panel');
  const table = panel.getByRole('combobox', { name: /^Rules table/ });
  await table.click();
  await page.getByRole('option', { name: /Approval Authority/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await page.waitForTimeout(1500);
  const problems = await page.getByTestId('problems').textContent();
  check(problems.includes('exposureAmount') && problems.includes('nothing earlier'), `the wrong table is flagged (${problems.slice(0, 120)})`);
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  failures.push(e.message);
  await page.screenshot({ path: 'shots/rules-inputs-failure.png' }).catch(() => {});
}
await browser.close();
console.log(`\n${failures.length} failure(s)`);
process.exit(failures.length ? 1 : 0);
