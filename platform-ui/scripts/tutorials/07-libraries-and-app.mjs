// Tutorial 7: an end-user application built on the platform's libraries. The Credit desk app (apps/example-app,
// started with scripts\dev.ps1 start app) starts a credit approval with the platform's start form, shows it on
// its process dashboard, works the task from My work, and shows a credit assessment review with the
// application's own chart and a button that opens one of its pages. The cases are deleted afterwards.
import { Tutorial } from './lib/recorder.mjs';

const APP = process.env.APP_URL ?? 'http://localhost:5175';
const ENGINE = process.env.ENGINE_URL ?? 'http://localhost:8080';
const STAMP = Date.now().toString(36).toUpperCase().slice(-4);
const ROWS = '.ag-grid-scrolling-container .ag-row';
const created = [];

const user = async (page, t, label) => {
  await t.click(page.getByTestId('user-switcher').getByRole('combobox'));
  await t.click(page.getByRole('option', { name: label }));
  await t.pause(900);
};

export default new Tutorial('07-libraries-and-app', { title: 'An application on the platform', subtitle: 'The Credit desk: the platform’s forms and dashboards in an application of its own' })
  .step('Everything so far happened in the platform, where processes, rules and forms are designed. The people who do the work use an application of their own. This one, the Credit desk, was generated from a template and configured in one file.', async (page, t) => {
    await t.pause(1200);
    await page.goto(`${APP}/processes/creditAssessment`, { waitUntil: 'networkidle' });
    await page.getByTestId('dashboard-operations').waitFor({ timeout: 20000 });
    await t.pause(1500);
  })
  .step('Its navigation comes from that file: My work, Start a request, and a page for each process, each showing one of the dashboard views. The dashboards are the platform’s own library, with the statuses and columns set in the platform.', async (page, t) => {
    await t.click(page.getByRole('link', { name: 'Credit approvals' }));
    await page.getByTestId('dashboard-cases').waitFor({ timeout: 15000 });
    await t.pause(1500);
    await t.click(page.getByRole('link', { name: 'Client onboarding' }));
    await page.getByTestId('dashboard-team').waitFor({ timeout: 15000 });
    await t.pause(1200);
  })
  .step('Dana, a relationship manager, starts a credit approval. The form is the one designed in the platform: when an analyst publishes a new version, the application shows it on its next load.', async (page, t) => {
    await user(page, t, 'Dana');
    await t.click(page.getByRole('link', { name: 'Start a request' }));
    await t.click(page.getByRole('tab', { name: 'Credit approvals' }));
    await t.pause(700);
    const form = page.locator('form').first();
    await t.type(form.getByLabel('Borrower'), `Harbour Logistics ${STAMP}`);
    await t.type(form.getByLabel(/Exposure amount|Amount/).first(), '750000');
    const rating = form.getByRole('combobox', { name: /rating/i }).first();
    if (await rating.count()) await t.pick(rating, /^A$/);
    await t.pause(500);
  })
  .step('Submitting starts the case in the engine and opens it on the process page: its progress on the diagram, the timeline, its data. The address names the case, so it can be sent in an e-mail.', async (page, t) => {
    await t.click(page.locator('form').first().getByRole('button', { name: 'Submit' }));
    await page.waitForURL(/\/cases\/[0-9a-f-]{36}$/, { timeout: 20000 });
    created.push(page.url().split('/').pop());
    await page.getByTestId('case-detail').waitFor({ timeout: 15000 });
    await t.pause(2500);
    await page.keyboard.press('Escape');
    await t.pause(600);
  })
  .step('Chen, a credit director, finds the task in My work. It opens on a page of its own, with the platform’s form, the case data and Pick up.', async (page, t) => {
    await user(page, t, 'Chen');
    await t.click(page.getByRole('link', { name: 'My work' }));
    await page.getByTestId('work-inbox').waitFor({ timeout: 15000 });
    await t.pause(1200);
    await t.click(page.locator(`[data-testid="tasks-table"] ${ROWS}`, { hasText: `Harbour Logistics ${STAMP}` }).first());
    await page.getByTestId('task-form').waitFor({ timeout: 15000 });
    await t.pause(800);
    await t.click(page.getByTestId('pick-up'));
    await t.pause(800);
  })
  .step('He decides, and completes the task. The case moves on in the engine exactly as it would from the platform’s inbox.', async (page, t) => {
    const form = page.getByTestId('task-form');
    const radios = form.getByRole('radio');
    if (await radios.count()) await t.click(radios.first());
    const combos = form.getByRole('combobox');
    if (await combos.count()) {
      await t.click(combos.first());
      await t.click(page.getByRole('option').first(), 250);
    }
    const boxes = form.locator('textarea, input[type="text"]');
    for (let i = 0; i < (await boxes.count()); i++) {
      const box = boxes.nth(i);
      if ((await box.inputValue()) === '' && (await box.isEditable())) await t.type(box, 'Within appetite, approved.', 25);
    }
    await t.click(form.getByRole('button', { name: 'Complete task' }));
    await page.waitForURL(`${APP}/`, { timeout: 15000 });
    await t.pause(1200);
  })
  .step('Forms can also hold pieces of the application. In the credit assessment review, the exposure chart is the Credit desk’s own component, placed by name in the platform’s form designer.', async (page, t) => {
    // a case at the review step: the AI agent drafts the sections first
    const started = await (await fetch(`${ENGINE}/api/cases/start`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Project': 'demo', 'X-User': 'rm' }, body: JSON.stringify({ processKey: 'creditAssessment', variables: { clientId: 'CL-100003', legalName: `Thames Asset Management (${STAMP})`, sector: 'FINANCIALS', currentExposure: 8000000, requestedExposure: 3000000, facilityType: 'TERM', tenorMonths: 36 } }) })).json();
    created.push(started.id);
    let task = null;
    for (let i = 0; i < 40 && !task; i++) {
      await t.pause(1000);
      task = (await (await fetch(`${ENGINE}/process-api/runtime/tasks?processInstanceId=${started.id}`)).json()).data.find((x) => x.taskDefinitionKey === 'review');
    }
    await user(page, t, 'Omar');
    await page.goto(`${APP}/tasks/${task.id}`, { waitUntil: 'networkidle' });
    await page.getByTestId('exposure-chart').waitFor({ timeout: 15000 });
    await t.moveTo(page.getByTestId('exposure-chart'), 2500);
  })
  .step('And a button can tell the application to act. Open the client file raises an event; the Credit desk opens its own client page with the form’s values. The platform’s forms never need to know the application’s pages.', async (page, t) => {
    await t.click(page.getByTestId('action-Open the client file'));
    await page.getByTestId('client-page').waitFor({ timeout: 10000 });
    await t.pause(2500);
  })
  .step('The look is the application’s own theme: replacing it with the bank’s design system restyles every page, the platform’s forms and dashboards included. When login arrives, the user comes from the sign-in instead of this menu.', async (page, t) => {
    await t.moveTo(page.getByTestId('user-switcher'), 1500);
    await t.pause(1500);
  });

export const cleanup = async () => {
  for (const id of created.filter(Boolean)) {
    await fetch(`${ENGINE}/process-api/runtime/process-instances/${id}`, { method: 'DELETE' }).catch(() => {});
    await fetch(`${ENGINE}/process-api/history/historic-process-instances/${id}`, { method: 'DELETE' }).catch(() => {});
  }
};
