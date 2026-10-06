// Tutorial 6: the case monitor and the safety net: timeline, data, actions, messages, and what Check catches.
import { BASE, Tutorial } from './lib/recorder.mjs';

const el = (page, id) => page.locator(`.djs-element[data-element-id="${id}"]`);
let caseId = null;

export default new Tutorial('06-dashboard-check', { title: 'Monitoring cases, and the safety net', subtitle: 'The Dashboard, supervisor actions, messages, and what Check catches before you deploy' })
  .step('The Dashboard lists every case: its subject, the step it is on, the queue, the person who has it, and whether it is overdue. Filters narrow by status; search looks at everything in a row.', async (page, t) => {
    const started = await page.request.post(`${BASE}/api/cases/start`, { data: { processKey: 'creditAssessment', variables: { clientId: 'CL-100009', legalName: 'Delta Shipping Lines SA', sector: 'SHIPPING', requestedExposure: 4000000, facilityType: 'TERM', tenorMonths: 24 } }, headers: { 'X-User': 'rm' } });
    caseId = (await started.json()).id;
    await t.persona('Aisha');
    await t.tab('Dashboard');
    await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
    await t.type(page.getByRole('textbox', { name: 'Search' }), 'Delta Shipping');
    await t.pause(1500);
  })
  .step('Open a case: the diagram highlights where it is, the timeline shows every step with who did it and when, Data lists the case data, and Form shows what the person at the current step sees.', async (page, t) => {
    await t.click(page.getByTestId('cases-table').locator('.ag-grid-scrolling-container .ag-row').first());
    await page.getByTestId('case-detail').waitFor({ timeout: 10000 });
    await t.pause(2000);
    await t.click(page.getByTestId('case-detail').getByRole('tab', { name: /^Data/ }));
    await t.pause(2000);
  })
  .step('Messages a case is waiting for can be sent from here. This case is drafting its sections; sending cancel generation abandons the drafts and goes straight to the review. Other systems send the same message through the API.', async (page, t) => {
    await t.click(page.getByTestId('case-detail').getByRole('tab', { name: 'Actions' }));
    await page.getByTestId('case-messages').waitFor({ timeout: 10000 }).catch(() => {});
    await t.pause(1500);
    const send = page.getByTestId('send-message-cancelGeneration');
    if (await send.count()) {
      await t.click(send);
      await t.pause(1500);
    }
  })
  .step('A supervisor can reassign a task, put it back in the queue, suspend or resume the case, or cancel it with a reason. Everything is recorded in the timeline.', async (page, t) => {
    await t.pause(3000);
    await page.keyboard.press('Escape');
    await t.pause(500);
  })
  .step('Before anything runs, Check looks at the model. Open a process and remove the form from a task: Check says the task needs a form, in plain words, and Deploy refuses until it is fixed.', async (page, t) => {
    await t.tab('Process');
    const picker = page.getByRole('combobox', { name: 'Process' });
    await picker.waitFor({ timeout: 15000 });
    await t.click(picker);
    await picker.pressSequentially('credit assessment', { delay: 40 });
    await t.click(page.getByRole('option').first());
    await page.getByTestId('discard-and-switch').click({ timeout: 1500 }).catch(() => {});
    await el(page, 'review').waitFor({ timeout: 15000 });
    await t.pause(800);
    await t.click(el(page, 'review'));
    await t.pause(600);
    await page.evaluate(() => {
      const m = window.__bpmnModeler;
      m.get('modeling').updateProperties(m.get('elementRegistry').get('review'), { 'flowable:formKey': undefined });
    });
    await t.pause(600);
    await t.click(page.getByRole('button', { name: 'Check', exact: true }));
    await t.pause(2500);
  })
  .step('Check also catches what the engine would only reveal at run time: a rules table reading data nothing earlier provides, a parallel join waiting on a path that only runs when a step fails, a condition naming a field with a typo, a repeated step without its list.', async (page, t) => {
    await t.click(el(page, 'band'));
    await t.pick(page.getByTestId('properties-panel').getByRole('combobox', { name: /^Rules table/ }), 'Approval Authority');
    await t.pause(600);
    await t.click(page.getByRole('button', { name: 'Check', exact: true }));
    await t.pause(4000);
  })
  .step('Nothing was deployed: discard the changes. That is the platform: forms, rules and processes built in the browser, checked before they run, worked from an inbox, watched from the Dashboard.', async (page, t) => {
    await page.evaluate(() => window.__bpmnModeler.get('commandStack').clear());
    await t.pause(2500);
  });

export const cleanup = async () => {
  if (caseId) {
    await fetch(`${BASE}/process-api/runtime/process-instances/${caseId}`, { method: 'DELETE' }).catch(() => {});
    await fetch(`${BASE}/process-api/history/historic-process-instances/${caseId}`, { method: 'DELETE' }).catch(() => {});
  }
};
