// Tutorial 5: a case end to end, on the credit assessment generator: Dana starts it with documents, the
// connectors and the AI agent (which must be running) do their work, Omar reviews, a second analyst approves,
// Dana is told the booking reference. The case is deleted afterwards.
import { BASE, Tutorial } from './lib/recorder.mjs';

const STAMP = Date.now().toString(36).toUpperCase().slice(-4);
let caseId = null;
const drawer = (page) => page.locator('.MuiDrawer-paper');
// A persona's inbox opens on their queues; the task names below are unique to this case's process
const openTask = async (page, t, name) => {
  await t.tab('Inbox');
  await t.pause(600);
  await page.getByRole('button', { name: 'refresh' }).click();
  await t.pause(800);
  await t.click(page.locator('[data-testid="tasks-table"] .ag-grid-scrolling-container .ag-row', { hasText: name }).first());
  await drawer(page).waitFor();
  await t.pause(1200);
};

export default new Tutorial('05-run-case', { title: 'A case from start to finish', subtitle: 'The credit assessment generator: documents in, AI drafts, analyst review, approval, booking' })
  .step('Dana, a relationship manager, starts a credit assessment. The form derives the sector and the exposure from the CRM record and takes the financial documents.', async (page, t) => {
    await t.persona('Dana');
    await t.tab('Start');
    await t.pause(800);
    await t.click(page.getByRole('tab', { name: 'New credit assessment' }));
    await t.pause(800);
    const form = page.locator('form').first();
    const borrower = form.getByLabel('Borrower');
    await t.click(borrower);
    await borrower.pressSequentially('thames', { delay: 60 });
    await page.getByRole('option', { name: /Thames/ }).waitFor({ timeout: 10000 });
    await t.click(page.getByRole('option', { name: /Thames/ }));
    await t.pause(800);
    await t.pick(form.getByLabel('Facility type'), 'Term loan');
    await t.type(form.getByLabel('Requested exposure'), '3000000');
    await t.type(form.getByLabel('Tenor (months)'), '36');
    await form.getByTestId('upload-root_documents').locator('input[type=file]').setInputFiles([
      { name: 'Annual accounts 2025.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic annual accounts') },
      { name: 'Information memorandum.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic information memorandum') }
    ]);
    await t.pause(1500);
    await t.type(form.getByLabel('Purpose of the facility'), `Working capital facility ${STAMP}`);
  })
  .step('Submit. The process gives the case a reference, extracts the documents, pulls the sector outlook and the ratios through connectors, and hands one section each to the AI agent, all at once.', async (page, t) => {
    await t.click(page.locator('form').first().getByRole('button', { name: 'Submit' }));
    const alert = page.locator('.MuiAlert-message', { hasText: /Started/ });
    await alert.waitFor({ timeout: 15000 });
    const shortId = /case ([0-9a-f]{8})/.exec(await alert.textContent())?.[1];
    const running = await (await page.request.get(`${BASE}/process-api/runtime/process-instances?processDefinitionKey=creditAssessment&size=50&sort=startTime&order=desc`)).json();
    caseId = running.data.find((p) => p.id.startsWith(shortId ?? '-'))?.id ?? null;
    await t.pause(1500);
  })
  .step('On the Dashboard the case shows the parallel gather and then six copies of the drafting step; a few seconds later the review task is waiting for a credit analyst.', async (page, t) => {
    await t.tab('Dashboard');
    await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
    await t.type(page.getByRole('textbox', { name: 'Search' }), 'Thames');
    await t.pause(800);
    await t.click(page.getByTestId('cases-table').locator('.ag-grid-scrolling-container .ag-row').first());
    await page.getByTestId('case-detail').waitFor({ timeout: 10000 });
    for (let i = 0; i < 30 && caseId; i++) {
      const vars = await (await page.request.get(`${BASE}/process-api/runtime/process-instances/${caseId}/variables`)).json();
      if (vars.filter((v) => v.name.startsWith('narrative')).length === 6) break;
      await t.pause(1000);
    }
    await t.pause(1500);
    await page.keyboard.press('Escape');
    await t.pause(500);
  })
  .step('Omar picks the review up. One tab per criterion: the draft narrative with its citations, the suggested rating, and the evidence behind each marker.', async (page, t) => {
    await t.persona('Omar');
    await openTask(page, t, 'Review the assessment');
    await t.click(drawer(page).getByTestId('pick-up'));
    await t.pause(600);
    await t.click(drawer(page).getByRole('tab', { name: 'Cash flow and leverage' }));
    await t.pause(3000);
  })
  .step('He disagrees with one rating. Changing it asks why; the weighted score and the indicative band on the Summary tab follow at once.', async (page, t) => {
    await t.click(drawer(page).getByRole('button', { name: 'B', exact: true }));
    await t.pause(600);
    await t.type(drawer(page).getByLabel('Why the rating differs from the draft'), 'Conservative view on refinancing risk.');
    await t.click(drawer(page).getByRole('tab', { name: 'Summary' }));
    await t.pause(1500);
    await t.click(drawer(page).locator('.ProseMirror, .ck-content').last());
    await page.keyboard.type('Recommend approval with the standard covenant package.', { delay: 20 });
    await t.pause(600);
  })
  .step('Recommend. Two rules tables run: the band, and who approves it, with a due date. This case is good and small, so a second analyst approves.', async (page, t) => {
    await t.click(drawer(page).getByRole('tab', { name: 'Decision' }));
    await t.pause(500);
    await t.click(drawer(page).getByRole('button', { name: 'Recommend for approval' }));
    await drawer(page).waitFor({ state: 'hidden', timeout: 15000 });
    await t.pause(1500);
  })
  .step('The approver sees the summary, the ratings and the narratives read-only, and approves.', async (page, t) => {
    await openTask(page, t, 'Approve the assessment');
    await t.pause(2000);
    await t.click(drawer(page).getByRole('button', { name: 'Approve', exact: true }));
    await drawer(page).waitFor({ state: 'hidden', timeout: 15000 });
    await t.pause(1000);
  })
  .step('A connector books the assessment in the core credit system, and Dana, who started the case, is asked to confirm with the client: the booking reference is right there.', async (page, t) => {
    await t.persona('Dana');
    await openTask(page, t, 'Confirm with the client');
    await t.pause(2500);
    await t.click(drawer(page).getByRole('button', { name: 'Done' }));
    await drawer(page).waitFor({ state: 'hidden', timeout: 15000 });
  })
  .step('The Dashboard keeps the finished case: its data, every step with who did what and when, the connector calls and the rules that fired.', async (page, t) => {
    await t.tab('Dashboard');
    await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
    await t.pick(page.getByRole('combobox', { name: 'Status' }), 'Completed');
    await t.type(page.getByRole('textbox', { name: 'Search' }), 'Thames');
    await t.pause(800);
    await t.click(page.getByTestId('cases-table').locator('.ag-grid-scrolling-container .ag-row').first());
    await page.getByTestId('case-detail').waitFor({ timeout: 10000 });
    await t.pause(3500);
  });

export const cleanup = async () => {
  if (caseId) await fetch(`${BASE}/process-api/history/historic-process-instances/${caseId}`, { method: 'DELETE' }).catch(() => {});
};
