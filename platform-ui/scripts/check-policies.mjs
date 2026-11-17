// Drives the policy workflow in a headless browser, on Camunda: a policy PDF is added, read into linked
// rules tables, shown as a graph and as tables beside the document, its examples are run, the maker
// submits, a second person approves, and the rules are deployed. Then version 2 of another policy goes
// through the same case with a return to the maker on the way, and the changes against version 1 are shown.
//
// Needs Camunda (8088), the engine service on Camunda (.\scripts\dev.ps1 restart engine -Engine camunda)
// and the UI dev server (5173). Run: npm run check:policies
// The sample documents are in usecases/policy-to-rules/policies. A policy that is already in the catalogue
// is not added again (the engine knows a rules table by its id), so a second run checks the screens only.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const CAMUNDA = process.env.CAMUNDA_URL ?? 'http://localhost:8088';
const DOCS = resolve(import.meta.dirname, '../../usecases/policy-to-rules/policies');
const OUT = process.env.SHOTS ?? 'shots';
mkdirSync(OUT, { recursive: true });
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1700, height: 1050 } });
const errors = [];
// a 400 is an answer the page shows (a refused decision is one of the checks), not a fault of the page
page.on('console', (m) => m.type() === 'error' && !m.text().includes('400 (Bad Request)') && errors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message.slice(0, 300)));
process.on('uncaughtException', async (e) => {
  console.log('FAIL', e.message.split('\n')[0]);
  await page.screenshot({ path: `${OUT}/policies-failure.png` }).catch(() => {});
  await browser.close();
  process.exit(1);
});

const persona = async (name) => {
  await page.getByTestId('persona-switcher').getByRole('combobox').click();
  await page.getByRole('option', { name }).click();
  await page.waitForTimeout(800);
};
const status = (code) => page.getByTestId('policy-decision-bar').getByTestId(`policy-status-${code}`);
const waitStatus = (code) => status(code).waitFor({ timeout: 45000 });
const api = async (path) => (await page.request.get(`${BASE}${path}`, { headers: { 'X-Project': 'demo' } })).json();
const evaluate = async (decision, variables) =>
  (await (await page.request.post(`${CAMUNDA}/v2/decision-definitions/evaluation`, { data: { decisionDefinitionId: decision, variables } })).json()).output;

const engine = await api('/api/engine');
check(engine.engine === 'camunda', `the platform runs on Camunda (${engine.engine} ${engine.version})`);

/* ---------- a new policy: leveraged lending ---------- */

await page.goto(`${BASE}/p/demo/policies`);
await page.getByTestId('policy-catalogue').waitFor({ timeout: 20000 });
await persona(/^Omar/);
const known = (await api('/api/policies')).map((p) => p.policy.key);

if (!known.includes('leveragedLendingPolicy')) {
  await page.getByTestId('policy-add').click();
  await page.getByTestId('policy-title').fill('Leveraged Lending Policy');
  await page.getByLabel('Reference').fill('NCM-CRD-031');
  await page.getByLabel('Owner').fill('Chief Credit Officer, Capital Markets');
  await page.getByTestId('policy-file').setInputFiles(resolve(DOCS, 'leveraged-lending-policy-v1.pdf'));
  await page.getByTestId('policy-add-confirm').click();
  await page.waitForURL(/policies\/leveragedLendingPolicy\//, { timeout: 20000 });
  await waitStatus('MAKER_REVIEW');
  check(true, 'the document was uploaded and read into rules: the version is with the maker');

  await page.getByTestId('policy-tab-tables').click();
  for (const table of ['leverageClassification', 'repaymentCapacity', 'riskRating', 'approvalAuthority']) {
    check(await page.getByTestId(`policy-table-${table}`).isVisible(), `table ${table} is shown`);
  }
  check((await page.getByTestId('policy-table-riskRating').textContent()).includes('uses the answer of: Leverage classification, Repayment capacity'), 'a table says which tables it depends on');
  check((await page.getByTestId('policy-rule-approvalAuthority-1').textContent()).includes('§6.1(a)'), 'each rule cites its clause');

  await page.getByTestId('policy-run-examples').click();
  await page.getByTestId('policy-examples-summary').waitFor({ timeout: 30000 });
  check((await page.getByTestId('policy-examples-summary').textContent()).includes('8 of 8'), 'all 8 examples pass on the undeployed rules');
  check((await page.getByTestId('policy-examples').textContent()).includes('Decided by: Leverage classification §3.1(a)'), 'an example names the clauses that decided it');
  await page.screenshot({ path: `${OUT}/policies-examples.png` });

  // the maker edits a rule's note in the full editor and saves: the rules file changes, and stays valid
  await page.getByTestId('policy-edit-rules').click();
  await page.getByTestId('policy-rules-editor').locator('.dmn-decision-table-container').waitFor({ timeout: 20000 });
  await page.screenshot({ path: `${OUT}/policies-editor.png` });
  await page.getByTestId('policy-rules-save').click();
  await page.getByText('Rules saved').waitFor({ timeout: 15000 });
  check(true, 'the maker opened the rules editor and saved');

  check((await page.getByTestId('policy-approve').count()) === 0, 'the maker is not offered the approval');
  await page.getByTestId('policy-submit').click();
  await waitStatus('CHECKER_REVIEW');
  check(true, 'submitted for approval');

  await persona(/^Chen/);
  await page.getByTestId('policy-approve').click();
  await waitStatus('DEPLOYED');
  check(true, 'approved by a second person and deployed');
} else {
  console.log('      (Leveraged Lending Policy is already in the catalogue: checking its screens only)');
  await page.goto(`${BASE}/p/demo/policies/leveragedLendingPolicy`);
  await waitStatus('DEPLOYED');
}

await page.getByTestId('policy-tab-graph').click();
await page.getByTestId('policy-graph').locator('g.djs-shape[data-element-id="approvalAuthority"]').waitFor({ timeout: 20000 });
const shapes = await page.getByTestId('policy-graph').locator('g.djs-shape').count();
const links = await page.getByTestId('policy-graph').locator('g.djs-connection').count();
check(shapes === 10 && links === 9, `the graph shows 4 tables, 6 facts and the 9 links between them (${shapes} shapes, ${links} links)`);
check(await page.getByTestId('policy-document').isVisible(), 'the policy document is shown beside the rules');
await page.screenshot({ path: `${OUT}/policies-graph.png` });
// the same rules as a decision tree: one outcome per rule, conditions in words, linked tables one click away
await page.getByTestId('policy-tab-tree').click();
const tree = page.getByTestId('policy-tree');
await tree.locator('[data-dmn-tree="approvalAuthority"]').waitFor({ timeout: 15000 });
check((await tree.locator('[data-dmn-tree-outcome]').count()) === 5, 'the decision tree of the final table ends in one outcome per rule');
check((await tree.textContent()).includes('above 100,000,000 to 500,000,000'), 'its branches say the conditions in words');
await page.screenshot({ path: `${OUT}/policies-tree.png` });
await tree.locator('[data-dmn-tree-source="riskRating"]').click();
await tree.locator('[data-dmn-tree="riskRating"]').waitFor({ timeout: 10000 });
check((await tree.locator('[data-dmn-tree-outcome]').count()) === 7, "a question answered by another table opens that table's tree");
// a question of its own, not one that links to another table (a click on the link goes there)
const questionId = await tree.locator('[data-dmn-tree-question]:not(:has([data-dmn-tree-source]))').first().getAttribute('data-dmn-tree-question');
const firstQuestion = tree.locator(`[data-dmn-tree-question="${questionId}"]`);
await firstQuestion.click();
check((await tree.locator('[data-dmn-tree-outcome]').count()) < 7, 'a branch folds away on a click');
await firstQuestion.click();
await page.getByTestId('policy-tab-graph').click();
await page.getByTestId('policy-graph').locator('g.djs-shape[data-element-id="riskRating"]').waitFor({ timeout: 20000 });
await page.getByTestId('policy-graph').locator('g.djs-shape[data-element-id="riskRating"]').click();
await page.getByTestId('policy-table-riskRating').waitFor({ timeout: 10000 });
check(true, 'clicking a table in the graph opens its rules');
await page.screenshot({ path: `${OUT}/policies-tables.png` });

const answer = await evaluate('approvalAuthority', { totalLeverage: 6.8, seniorLeverage: 4, sponsorBacked: true, repaymentSharePct: 18, covenantLite: false, commitmentUsd: 300000000 });
check(answer === '{"approver":"LEVERAGED_FINANCE_COMMITTEE","maxFinalHoldUsd":0}', `Camunda answers from the deployed policy (${answer})`);

/* ---------- a new document version: booking point 1.0, then 2.0 ---------- */

const addBooking = async (file, note, first) => {
  await persona(/^Omar/);
  if (first) {
    await page.goto(`${BASE}/p/demo/policies`);
    await page.getByTestId('policy-add').click();
    await page.getByTestId('policy-title').fill('Trade Booking Point Policy');
    await page.getByLabel('Reference').fill('NCM-MKT-014');
  } else {
    await page.goto(`${BASE}/p/demo/policies/tradeBookingPointPolicy`);
    await page.getByTestId('policy-new-version').click();
    await page.getByLabel('What changed in this version').fill(note);
  }
  await page.getByTestId('policy-file').setInputFiles(resolve(DOCS, file));
  await page.getByTestId('policy-add-confirm').click();
  await page.waitForURL(/policies\/tradeBookingPointPolicy\/[0-9a-f-]{36}/, { timeout: 20000 });
  await waitStatus('MAKER_REVIEW');
};
const approve = async () => {
  await page.getByTestId('policy-submit').click();
  await waitStatus('CHECKER_REVIEW');
  await persona(/^Chen/);
};

if (!known.includes('tradeBookingPointPolicy')) {
  await addBooking('booking-point-policy-v1.pdf', '', true);
  await approve();
  await page.getByTestId('policy-approve').click();
  await waitStatus('DEPLOYED');
  check(true, 'booking point policy 1.0 deployed');
}
const versions = (await api('/api/policies/tradeBookingPointPolicy')).versions;
if (!versions.some((v) => v.version === 2)) {
  await addBooking('booking-point-policy-v2.pdf', 'AE joins EMEA; centralisation threshold 150m; desk head approval from 75m and for Paris', false);
  check((await page.getByTestId('policy-version-1').textContent()).includes('In force'), 'version 1 stays in force while version 2 is in review');

  await page.getByTestId('policy-tab-tables').click();
  check((await page.getByTestId('policy-diff-summary').textContent()).includes('3 of 4 tables differ'), 'the tables are compared with version 1: 3 of 4 differ');
  const changed = await page.getByTestId('policy-tables').locator('tr[data-change="CHANGED"]').count();
  check(changed === 4, `the 4 changed rules are marked (${changed})`);
  check((await page.getByTestId('policy-rule-bookingPoint-2').getAttribute('data-change')) === 'CHANGED', 'the lowered threshold in §5.2(b) is one of them');
  await page.screenshot({ path: `${OUT}/policies-version-diff.png` });

  await approve();
  check(await page.getByTestId('policy-approve').isVisible(), 'the checker is offered the decision');
  await page.getByTestId('policy-return').click();
  await page.getByTestId('policy-error').waitFor({ timeout: 10000 });
  check((await page.getByTestId('policy-error').textContent()).includes('Say what the maker should change'), 'a return without a reason is refused');
  await page.getByTestId('policy-review-comment').fill('Confirm 6.1(d) covers Paris as well as Singapore');
  await page.getByTestId('policy-return').click();
  await waitStatus('MAKER_REVIEW');
  check((await page.getByTestId('policy-decision-bar').textContent()).includes('Confirm 6.1(d) covers Paris'), 'returned to the maker with the reason');

  await persona(/^Omar/);
  await approve();
  await page.getByTestId('policy-approve').click();
  await waitStatus('DEPLOYED');
  check(true, 'version 2 approved on the second round and deployed');
} else {
  console.log('      (Trade Booking Point Policy already has a version 2: checking its screens only)');
  await page.goto(`${BASE}/p/demo/policies/tradeBookingPointPolicy`);
  await waitStatus('DEPLOYED');
}

check((await page.getByTestId('policy-version-1').textContent()).includes('Superseded'), 'version 1 is now superseded');
check((await page.getByTestId('policy-version-2').textContent()).includes('In force'), 'version 2 is in force');
await page.getByTestId('policy-tab-history').click();
const record = await page.getByTestId('policy-record').textContent();
check(record.includes('credit-analyst') && record.includes('director') && /engine version \d/.test(record), 'the version record names maker, checker and the engine versions of the tables');
check(/[0-9a-f]{64}/.test(record), 'and the fingerprint of the document that was reviewed');
await page.screenshot({ path: `${OUT}/policies-record.png` });

const entity = await evaluate('bookingPoint', { clientCountry: 'DE', clientType: 'FINANCIAL_COUNTERPARTY', productClass: 'INTEREST_RATE_DERIVATIVE', notionalUsd: 200000000 });
check(entity.includes('NCM_LONDON'), `Camunda now applies version 2: a 200m swap for a German bank books in London (${entity})`);
const region = await evaluate('clientRegion', { clientCountry: 'AE' });
check(region === '"EMEA"', `and the Emirates are in EMEA (${region})`);

await page.goto(`${BASE}/p/demo/policies`);
await page.getByTestId('policy-catalogue').waitFor();
const catalogue = await page.getByTestId('policy-catalogue').textContent();
check(catalogue.includes('Trade Booking Point Policy') && catalogue.includes('Leveraged Lending Policy') && catalogue.includes('v2'), 'the catalogue lists both policies with the version in force');
await page.screenshot({ path: `${OUT}/policies-catalogue.png` });

console.log(`\n${failures.length} failure(s); console errors: ${errors.length}`);
errors.forEach((e) => console.log(' -', e));
await browser.close();
process.exit(failures.length || errors.length ? 1 : 0);
