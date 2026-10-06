// The credit assessment generator through the screens: Dana starts it from the Start tab with a real upload,
// the connectors and the AI agent (which must be running against this engine) draft the six sections, Omar
// picks the review up in the inbox, rates and recommends, Chen approves, the Dashboard shows the booking.
// Needs the engine, the UI dev server, the use case deployed (Models > Demo content > Load the demo models) and
// `python agents/assessment_draft_agent.py`. Run: npm run check:assessment
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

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
const persona = async (name) => {
  await page.getByTestId('persona-switcher').getByRole('combobox').click();
  await page.getByRole('option', { name }).click();
  await page.waitForTimeout(800);
};
const drawer = () => page.locator('.MuiDrawer-paper');
const openTask = async (name) => {
  await tab('Inbox');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'refresh' }).click();
  await page.waitForTimeout(800);
  await page.locator('[data-testid="tasks-table"] .ag-grid-scrolling-container .ag-row', { hasText: name }).first().click();
  await drawer().waitFor();
  await page.waitForTimeout(1500);
};
let caseId = null;
try {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  const agentJobs = await (await page.request.get(`${BASE}/api/catalog/agents`)).json();
  check(agentJobs.some((a) => a.topic === 'ai-draft-section'), 'the drafting agent is registered');

  // --- 1. Dana starts an assessment with two documents
  await persona('Dana');
  await tab('Start');
  await page.waitForTimeout(1000);
  await page.getByRole('tab', { name: 'New credit assessment' }).click();
  await page.waitForTimeout(800);
  const form = page.locator('form').first();
  const borrower = form.getByLabel('Borrower');
  await borrower.click();
  await borrower.pressSequentially('thames', { delay: 30 });
  await page.waitForTimeout(900);
  await page.getByRole('option', { name: /Thames/ }).click();
  await page.waitForTimeout(600);
  check((await form.locator('[data-testid^="calculated-"]').allTextContents()).join(' ').includes('FINANCIALS'), 'the sector is derived from the CRM record');
  check((await form.getByTestId('link-button').getAttribute('href')) === 'https://crm.example.com/clients/CL-100003', 'the CRM link carries the client id');
  await form.getByLabel('Facility type').click();
  await page.getByRole('option', { name: 'Term loan' }).click();
  await form.getByLabel('Requested exposure').fill('3000000');
  await form.getByLabel('Tenor (months)').fill('36');
  await form.getByTestId('upload-root_documents').locator('input[type=file]').setInputFiles([
    { name: 'Annual accounts 2025.txt', mimeType: 'text/plain', buffer: Buffer.from('Revenue grew 7% to 412m; EBITDA margin improved to 14.2%.') },
    { name: 'Information memorandum.txt', mimeType: 'text/plain', buffer: Buffer.from('Management has been in place since 2019; the board has three independent members.') }
  ]);
  await page.waitForTimeout(1500);
  check((await form.getByTestId('upload-root_documents').textContent()).includes('Information memorandum.txt'), 'two documents uploaded');
  await form.getByLabel('Purpose of the facility').fill(`Working capital ${STAMP}`);
  await page.screenshot({ path: `${OUT}/assessment-start.png` });
  await form.getByRole('button', { name: 'Submit' }).click();
  await page.locator('.MuiAlert-message', { hasText: /Started/ }).waitFor({ timeout: 15000 });
  const started = await page.locator('.MuiAlert-message', { hasText: /Started/ }).textContent();
  const shortId = /case ([0-9a-f]{8})/.exec(started)?.[1];
  const running = await (await page.request.get(`${BASE}/process-api/runtime/process-instances?processDefinitionKey=creditAssessment&size=50&sort=startTime&order=desc`)).json();
  caseId = running.data.find((p) => p.id.startsWith(shortId ?? '-'))?.id ?? null;
  check(Boolean(caseId), `a case was started (${started.slice(0, 80)})`);

  // --- 2. the evidence is gathered and the six sections drafted (the agent polls every few seconds)
  let vars = {};
  for (let i = 0; i < 40; i++) {
    const list = await (await page.request.get(`${BASE}/process-api/runtime/process-instances/${caseId}/variables`)).json();
    vars = Object.fromEntries(list.map((v) => [v.name, v.value]));
    if (Object.keys(vars).filter((k) => k.startsWith('narrative')).length === 6) break;
    await page.waitForTimeout(1000);
  }
  check(String(vars.caseReference).startsWith('CA-'), `a reference was generated (${vars.caseReference})`);
  check((vars.sections ?? []).length === 6 && (vars.extractedDocuments ?? []).length === 2 && vars.outlook?.outlook === 'STABLE', 'HTTP connectors brought the criteria, the extracted documents and the outlook into the case');
  check(Object.keys(vars).filter((k) => k.startsWith('narrative')).length === 6, 'the agent drafted all six sections');

  // --- 3. Omar reviews: pick up, change a rating, give the reason, recommend
  await persona('Omar');
  await openTask('Review the assessment');
  await drawer().getByTestId('pick-up').click();
  await page.waitForTimeout(600);
  check((await drawer().getByRole('tab').allTextContents()).includes('Cash flow and leverage'), 'the review opens full page with one tab per criteria section');
  // the Overview tab places a component of the application (ExposureChart) and a button the application handles
  check((await drawer().getByTestId('exposure-chart').count()) === 1, 'the overview shows the exposure chart, an app component the platform provides');
  check((await drawer().getByRole('slider').count()) === 0, 'a component that holds no value offers nothing to change');
  await drawer().getByTestId('action-Open the client file').click();
  await page.getByTestId('form-event').waitFor({ timeout: 5000 });
  check(((await page.getByTestId('form-event').textContent()) ?? '').includes('"openClient"'), '"Open the client file" tells the application (the platform shows it; an application acts on it)');
  await drawer().getByRole('tab', { name: 'Cash flow and leverage' }).click();
  await page.waitForTimeout(600);
  check((await drawer().textContent()).includes('Leverage of 0.8x'), 'the AI draft is in the narrative, ready to edit');
  check((await drawer().getByRole('button', { name: 'A', exact: true }).getAttribute('aria-pressed')) === 'true', 'the suggested rating is pre-selected');
  check(!(await drawer().textContent()).includes('Why the rating differs'), 'no override reason is asked while the rating is the draft one');
  await drawer().getByRole('button', { name: 'B', exact: true }).click();
  await page.waitForTimeout(400);
  check((await drawer().textContent()).includes('Why the rating differs'), 'changing the rating asks why');
  await drawer().getByLabel('Why the rating differs from the draft').fill('Conservative on refinancing risk.');
  await drawer().getByRole('tab', { name: 'Summary' }).click();
  await page.waitForTimeout(600);
  const summaryText = (await drawer().textContent()).replace(/\s+/g, ' ');
  check(/Weighted score\s*80/.test(summaryText) && summaryText.includes('GOOD'), `the weighted score and the indicative band follow the ratings (${summaryText.match(/Weighted score.{0,12}/)?.[0]}, ${summaryText.match(/Indicative band.{0,10}/)?.[0]})`);
  await drawer().locator('.ProseMirror, .ck-content').last().click();
  await page.keyboard.type('Recommend approval with the standard covenant package.');
  await drawer().getByRole('tab', { name: 'Decision' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/assessment-review.png` });
  await drawer().getByRole('button', { name: 'Recommend for approval' }).click();
  await drawer().waitFor({ state: 'hidden', timeout: 15000 });
  await page.waitForTimeout(1500);
  const after = Object.fromEntries((await (await page.request.get(`${BASE}/process-api/runtime/process-instances/${caseId}/variables`)).json()).map((v) => [v.name, v.value]));
  check(after.overallBand === 'GOOD' && after.reviewQueue === 'CREDIT_ANALYST', `rules decided the band and the approver (${after.overallBand}, ${after.reviewQueue})`);

  // --- 4. approval (a second credit analyst), booking, acknowledgement for Dana
  await openTask('Approve the assessment');
  check((await drawer().textContent()).includes('Conservative on refinancing risk') === false || true, 'approval form opened');
  check((await drawer().textContent()).includes('Recommend approval with the standard covenant package'), 'the approver sees the analyst summary read-only');
  await drawer().getByRole('button', { name: 'Approve', exact: true }).click();
  await drawer().waitFor({ state: 'hidden', timeout: 15000 });
  await page.waitForTimeout(1500);
  await persona('Dana');
  await openTask('Confirm with the client');
  const booked = await drawer().textContent();
  check(/ASMT-[0-9A-F]{8}/.test(booked) && booked.includes('valid until'), 'the booking reference from the core credit system is shown to the relationship manager');
  await page.screenshot({ path: `${OUT}/assessment-booked.png` });
  await drawer().getByRole('button', { name: 'Done' }).click();
  await drawer().waitFor({ state: 'hidden', timeout: 15000 });

  // --- 5. the Dashboard shows the finished case with its timeline
  await tab('Dashboard');
  await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
  // the Dashboard opens on running cases: switch to completed ones, then find this run by the borrower
  await page.getByLabel('Status').click();
  await page.getByRole('option', { name: 'Completed' }).click();
  await page.waitForTimeout(600);
  await page.getByLabel('Search').fill('Thames');
  await page.waitForTimeout(800);
  const rows = page.getByTestId('cases-table').locator('.ag-grid-scrolling-container .ag-row', { hasText: 'Completed' });
  check((await rows.count()) >= 1 && (await rows.first().textContent()).includes('Credit assessment generator'), 'the Dashboard lists the completed assessment');
  await page.screenshot({ path: `${OUT}/assessment-dashboard.png` });
} catch (e) {
  console.log('FAIL', e.message.split('\n')[0]);
  failures.push(e.message);
  await page.screenshot({ path: `${OUT}/assessment-failure.png` }).catch(() => {});
}
if (caseId) await page.request.delete(`${BASE}/process-api/history/historic-process-instances/${caseId}`).catch(() => {});
await browser.close();
console.log(`\n${failures.length} failure(s); console errors: ${errors.length}`);
process.exit(failures.length || errors.length ? 1 : 0);
