// Tutorial 4: rules tables. Reads the shipped Assessment band table, runs its tests, edits a cell, and shows
// the translation that happens on deploy. Nothing is deployed; the change is discarded.
import { Tutorial } from './lib/recorder.mjs';

const picker = (page) => page.getByRole('combobox', { name: /^Rules table/ });

export default new Tutorial('04-rules', { title: 'Rules tables', subtitle: 'Decisions in a table: inputs, outputs, first match wins, tests' })
  .step('Routing and scoring decisions live in rules tables on the Rules tab, not in the diagram. Analysts own them; the process just runs them.', async (page, t) => {
    await t.tab('Rules');
    await picker(page).waitFor({ timeout: 15000 });
    await t.pause(600);
    await t.click(picker(page));
    await picker(page).pressSequentially('assessment band', { delay: 40 });
    await t.pause(500);
    await t.click(page.getByRole('option').first());
    await page.getByTestId('discard-and-switch').click({ timeout: 1500 }).catch(() => {});
    await page.locator('.tjs-container, .dmn-decision-table-container').first().waitFor({ timeout: 15000 });
    await t.pause(1200);
  })
  .step('Each input column is a case data field: here the weighted score and the cash flow rating. Each output column becomes case data when the table runs: the overall band and whether the committee is required.', async (page, t) => {
    await t.pause(3500);
  })
  .step('Rows are read top to bottom and the first match wins. Cells use FEEL: a list of codes in quotes, a comparison, a range in brackets, or a dash for anything. An E on cash flow is weak whatever the score.', async (page, t) => {
    await t.pause(4500);
  })
  .step('Every table carries test cases: inputs and the outputs you expect. Run tests runs them against the table as it is on screen, before anything is deployed.', async (page, t) => {
    await t.click(page.getByRole('button', { name: /Run tests/ }));
    await page.getByText(/test cases pass/).first().waitFor({ timeout: 15000 });
    await t.pause(3000);
  })
  .step('Change a cell and run them again: a test that no longer passes shows what you broke, with the row that matched.', async (page, t) => {
    const cell = page.locator('.tjs-container td.input-cell, .tjs-container [data-coords]').filter({ hasText: '>= 85' }).first();
    if (await cell.count()) {
      await t.click(cell);
      await cell.dblclick();
      await page.keyboard.press('Control+A');
      await page.keyboard.type('>= 95', { delay: 60 });
      await page.keyboard.press('Tab');
      await t.pause(500);
      await t.click(page.getByRole('button', { name: /Run tests/ }));
      await page.getByText(/test cases pass/).first().waitFor({ timeout: 15000 }).catch(() => {});
    }
    await t.pause(3000);
  })
  .step('On Deploy, the FEEL in the cells is translated for the engine and the table becomes a new version; the process picks it up on its next run. We discard this change instead.', async (page, t) => {
    await t.click(page.getByRole('button', { name: 'File' }));
    await t.pause(600);
    await page.keyboard.press('Escape');
    await t.pause(500);
    await page.reload({ waitUntil: 'networkidle' });
    await t.pause(1500);
  });
