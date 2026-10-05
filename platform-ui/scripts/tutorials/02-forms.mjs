// Tutorial 2: building a form in the designer. Creates a throwaway form, shows controls, rows, a rule, a data
// source, Test mode and publishing, then deletes the form again.
import { Tutorial } from './lib/recorder.mjs';

const STAMP = Date.now().toString(36).toUpperCase().slice(-4);
const name = `Facility request ${STAMP}`;

export default new Tutorial('02-forms', { title: 'Designing a form', subtitle: 'Controls, rows, rules, data sources, Test mode and publishing' })
  .step('Forms are designed in the browser, on the Forms tab. The live form is the canvas: what you see here is what people will see in their inbox.', async (page, t) => {
    await t.tab('Forms');
    await page.getByTestId('form-preview').waitFor({ timeout: 15000 });
    await t.pause(1500);
  })
  .step('Press New, give the form a name, and the technical key is derived for you.', async (page, t) => {
    await t.click(page.getByRole('button', { name: 'New' }));
    await t.type(page.getByRole('dialog').getByLabel('Name', { exact: true }), name);
    await t.pause(600);
    await t.click(page.getByRole('button', { name: 'Create' }));
    await t.pause(800);
  })
  .step('The controls on the left cover everything a bank form needs: inputs, choices, rich controls like tables and file uploads, and display blocks. Click a control to add it at the end of the form.', async (page, t) => {
    await t.click(page.getByTestId('field-palette').getByRole('button', { name: 'Amount', exact: true }));
    await t.pause(600);
  })
  .step('Every control has business settings on the right. Give it a label; the field name follows the label.', async (page, t) => {
    await t.type(page.getByTestId('field-editor').getByLabel('Label'), 'Requested amount');
    await page.keyboard.press('Tab');
    await t.pause(600);
  })
  .step('Drag a control onto the right half of a field to put two fields on one row. Rows are a twelve-unit grid, and you can resize by dragging the edge.', async (page, t) => {
    await t.drag(page.getByTestId('field-palette').getByRole('button', { name: 'Choice', exact: true }), page.getByTestId('cell-requestedAmount'), { x: 0.85, y: 0.5 });
    await t.type(page.getByTestId('field-editor').getByLabel('Label'), 'Facility type');
    await page.keyboard.press('Tab');
    await t.pause(400);
  })
  .step('Options go one per line: a code, a bar, and the label people see.', async (page, t) => {
    const options = page.getByTestId('field-editor').getByLabel('Options, one per line');
    await t.click(options);
    await options.press('Control+A');
    await options.pressSequentially('REVOLVER | Revolving credit', { delay: 25 });
    await options.press('Enter');
    await options.pressSequentially('TERM | Term loan', { delay: 25 });
    await options.press('Enter');
    await options.pressSequentially('GUARANTEE | Guarantee', { delay: 25 });
    await options.press('Tab');
    await t.pause(500);
  })
  .step('A choice can also come from a data source: master data from an API or a list defined once under Data. Here the counterparty is searched in the CRM, and the whole record is kept, so later steps can read its country or its rating.', async (page, t) => {
    await t.click(page.getByTestId('field-palette').getByRole('button', { name: 'Autocomplete', exact: true }));
    await t.type(page.getByTestId('field-editor').getByLabel('Label'), 'Counterparty');
    await page.keyboard.press('Tab');
    await t.pick(page.getByTestId('field-editor').getByRole('combobox', { name: /^Options come from/ }), 'A data source');
    await t.pick(page.getByTestId('field-editor').getByRole('combobox', { name: /^Data source/ }), 'CRM clients');
    await t.click(page.getByTestId('field-editor').getByLabel('Store the whole record'));
    await t.pause(600);
  })
  .step('Rules decide when a field is visible, required, read-only or disabled. A long text for the reason, required only when the amount is large: built from a field, an operator and a value, no code.', async (page, t) => {
    await t.click(page.getByTestId('field-palette').getByRole('button', { name: 'Long text', exact: true }));
    await t.type(page.getByTestId('field-editor').getByLabel('Label'), 'Reason for the size');
    await page.keyboard.press('Tab');
    await t.click(page.getByTestId('field-editor').getByRole('tab', { name: 'Rules', exact: true }));
    await t.pause(500);
    await t.pick(page.getByTestId('rule-visible').getByRole('combobox'), 'When a condition holds');
    await t.pause(400);
    const builder = page.getByTestId('rule-visible');
    const field = builder.getByRole('combobox', { name: 'Variable' });
    await t.click(field);
    await field.pressSequentially('requestedAmount', { delay: 30 });
    await page.keyboard.press('Escape');
    await t.pick(builder.getByRole('combobox', { name: 'operator' }), 'is greater than');
    await t.type(builder.getByLabel('value', { exact: true }), '10000000');
    await page.keyboard.press('Tab');
    await t.pause(800);
  })
  .step('Test mode fills the form in exactly as the inbox would. Type a small amount: the reason stays hidden. Type a large one: it appears.', async (page, t) => {
    await t.click(page.getByRole('group', { name: 'canvas mode' }).getByRole('button', { name: 'Test' }));
    await t.pause(800);
    await t.type(page.getByTestId('canvas').getByLabel('Requested amount'), '5000000');
    await page.keyboard.press('Tab');
    await t.pause(1200);
    await t.type(page.getByTestId('canvas').getByLabel('Requested amount'), '25000000');
    await page.keyboard.press('Tab');
    await t.pause(1500);
  })
  .step('The counterparty is searched in the CRM as you type.', async (page, t) => {
    const cp = page.getByTestId('canvas').getByLabel('Counterparty');
    await t.click(cp);
    await cp.pressSequentially('alpen', { delay: 70 });
    await page.getByRole('option', { name: /Alpenbank/ }).waitFor({ timeout: 10000 });
    await t.pause(800);
    await t.click(page.getByRole('option', { name: /Alpenbank/ }));
    await t.pause(1000);
  })
  .step('Publish makes the form available to processes: pick it on a start event or a human task. Published forms are versioned; running cases follow the latest version.', async (page, t) => {
    await t.click(page.getByRole('group', { name: 'canvas mode' }).getByRole('button', { name: 'Design' }));
    await t.pause(500);
    await t.click(page.getByRole('button', { name: 'Publish' }));
    await page.locator('.MuiAlert-message', { hasText: /Published version/ }).waitFor({ timeout: 15000 });
    await t.pause(1800);
  })
  .step('That is a form. The Variables panel at the bottom shows which case data exists at the step that shows it, and the data sources behind the drop-downs are defined on the Data tab. Next: processes.', async (page, t) => {
    await t.click(page.getByRole('button', { name: /toggle Variables/ }));
    await t.pause(2200);
  });

export const cleanup = async () => {
  const { BASE } = await import('./lib/recorder.mjs');
  const models = await (await fetch(`${BASE}/api/models`)).json();
  const mine = models.find((m) => m.type === 'FORM' && m.name === name);
  if (mine) await fetch(`${BASE}/api/models/FORM/${encodeURIComponent(mine.key)}?cascade=true`, { method: 'DELETE' });
};
