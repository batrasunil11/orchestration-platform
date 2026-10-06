// Tutorial 1: a tour of the platform's tabs and the idea behind them. Changes nothing.
import { Tutorial } from './lib/recorder.mjs';

export default new Tutorial('01-tour', { title: 'A tour of the platform', subtitle: 'Processes, rules, forms, data and the people who work the cases' })
  .step('This is the orchestration platform: business workflows built in the browser, run by a process engine, worked by people from an inbox, with rules and connectors doing the routine parts.', async (page, t) => {
    await t.pause(1500);
  })
  .step('Work is organised in projects: each team has its own processes, rules, forms and cases. The project box at the top left switches between them, and the address of every page names the project, so two browser tabs can work in two projects.', async (page, t) => {
    await t.click(page.getByTestId('project-switcher').getByRole('combobox'));
    await t.pause(1800);
    await page.keyboard.press('Escape');
    await t.pause(400);
  })
  .step('Every screen is a tab. The Inbox is where people work: each persona sees the tasks of their queues. Switch persona at the top right to see the platform as a relationship manager, an analyst or a director; the menu also shows what each may change.', async (page, t) => {
    await t.tab('Inbox');
    await t.pause(1200);
    await t.persona('Omar');
    await t.pause(1200);
    await t.persona('Dana');
  })
  .step('Start is where a case begins: every deployed process with a start form is listed, and the form is the one designed on the Forms tab.', async (page, t) => {
    await t.tab('Start');
    await t.pause(2000);
  })
  .step('Process is the modeller. A diagram of steps; click any step and the panel on the right explains it in business language: which form, which queue, which rules table, which connector.', async (page, t) => {
    await t.tab('Process');
    await page.locator('.djs-element[data-element-id="approve"]').waitFor({ timeout: 15000 });
    await t.pause(600);
    await t.click(page.locator('.djs-element[data-element-id="approve"]'));
    await t.pause(2000);
  })
  .step('Rules holds the decision tables: who approves, which band, which queue. Rows are read top to bottom; the first match wins. Tests are saved with each table.', async (page, t) => {
    await t.tab('Rules');
    await page.locator('.dmn-decision-table-container, .tjs-container').first().waitFor({ timeout: 15000 });
    await t.pause(2500);
  })
  .step('Forms are designed on a live canvas, with every control a bank form needs and rules for when fields appear.', async (page, t) => {
    await t.tab('Forms');
    await page.getByTestId('form-preview').waitFor({ timeout: 15000 });
    await t.pause(2000);
  })
  .step('Data is where master data sources and connectors are defined from any API, tried against the real reply, and mapped field by field, without code.', async (page, t) => {
    await t.tab('Data');
    await page.getByTestId('lookups-page').waitFor({ timeout: 15000 });
    await t.pause(1500);
    await t.click(page.getByTestId('data-tabs').getByRole('tab', { name: 'Connectors' }));
    await t.pause(1500);
  })
  .step('The Dashboard shows every case, where it is and who has it, in five views: my work, cases, operations, team and analytics. Per process, its settings name the statuses in business words and choose the columns and filters.', async (page, t) => {
    await t.tab('Dashboard');
    await page.getByTestId('cases-table').waitFor({ timeout: 15000 });
    await t.pause(2000);
  })
  .step('Models lists every process, rules table, form and dashboard of the project, one row each with its versions folded underneath, drafts, uploads and downloads. The next tutorials build each piece: a form, a process, the rules, and then run a case end to end.', async (page, t) => {
    await t.tab('Models');
    await page.getByTestId('registry-table').waitFor({ timeout: 15000 });
    await t.pause(2500);
  });
