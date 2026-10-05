// Tutorial 3: building a process in the modeller. Creates a throwaway process from a template, configures the
// steps from the panel, adds a connector, a parallel gather and a timer, checks, deploys, then deletes it.
import { Tutorial } from './lib/recorder.mjs';

const STAMP = Date.now().toString(36).toUpperCase().slice(-4);
const name = `Facility approval ${STAMP}`;
const panel = (page) => page.getByTestId('properties-panel');
const el = (page, id) => page.locator(`.djs-element[data-element-id="${id}"]`);

export default new Tutorial('03-process', { title: 'Building a process', subtitle: 'Steps, the panel, rules, connectors, gateways, timers and Check' })
  .step('Processes are drawn on the Process tab. New gives you a starting point: one human task, or rules then a decision with two paths.', async (page, t) => {
    await t.tab('Process');
    await page.getByRole('combobox', { name: 'Process' }).waitFor({ timeout: 15000 });
    await t.pause(500);
    await t.click(page.getByRole('button', { name: 'New' }));
    await t.type(page.getByRole('dialog').getByLabel('Name', { exact: true }), name);
    await t.click(page.getByRole('dialog').getByLabel(/Rules then route/));
    await t.pause(500);
    await t.click(page.getByRole('button', { name: 'Create' }));
    await el(page, 'decide').waitFor({ timeout: 10000 });
    await t.pause(800);
  })
  .step('Check runs at once and lists what is still to configure, in plain language. Clicking a problem selects the step.', async (page, t) => {
    await t.pause(2500);
  })
  .step('The start event names the start form. Pick one of the published forms.', async (page, t) => {
    await t.click(el(page, 'start'));
    await t.pick(panel(page).getByRole('combobox', { name: /^Start form/ }), /New credit request/);
    await t.pause(600);
  })
  .step('A rules task runs a rules table. The panel shows what the table reads and what it writes into the case.', async (page, t) => {
    await t.click(el(page, 'decide'));
    await t.pick(panel(page).getByRole('combobox', { name: /^Rules table/ }), 'Approval Authority');
    await panel(page).getByText('approverLevel').waitFor({ timeout: 10000 });
    await t.pause(1200);
  })
  .step('Each human task gets a form and a queue. The queue is a group from the directory: the panel shows who is in it. A due date and a priority are optional.', async (page, t) => {
    await t.click(el(page, 'taskA'));
    await t.pick(panel(page).getByRole('combobox', { name: /^Form/ }), /Credit request approval/);
    await t.type(panel(page).getByLabel('Queue (group)'), 'DIRECTOR');
    await page.keyboard.press('Tab');
    await t.pause(900);
    await t.click(el(page, 'taskB'));
    await t.pick(panel(page).getByRole('combobox', { name: /^Form/ }), /Credit request approval/);
    await t.type(panel(page).getByLabel('Queue (group)'), 'MANAGING_DIRECTOR');
    await page.keyboard.press('Tab');
    await t.pause(600);
  })
  .step('A path out of a decision carries a condition, built from a field, an operator and a value. The field is picked from the data the process has; the other path is the otherwise path.', async (page, t) => {
    await t.click(el(page, 'f_a_label'));
    const field = panel(page).getByRole('combobox', { name: 'Case data field' });
    await t.type(field, 'approverLevel');
    await page.keyboard.press('Escape');
    await t.type(panel(page).getByLabel('Value', { exact: true }), 'DIRECTOR');
    await page.keyboard.press('Tab');
    await t.pause(1200);
  })
  .step('The Data button lists every field of the case: who sets it, who reads it, and whether it exists yet at the selected step.', async (page, t) => {
    await t.click(page.getByTestId('toggle-data-panel'));
    await t.pause(2800);
    await t.click(page.getByTestId('toggle-data-panel'));
  })
  .step('Connectors call other systems. This one, defined without code on the Data tab, fetches the client record from the CRM and writes its fields into the case.', async (page, t) => {
    await page.evaluate(() => {
      const m = window.__bpmnModeler;
      const registry = m.get('elementRegistry');
      m.get('modeling').moveElements([registry.get('decide'), registry.get('which'), registry.get('taskA'), registry.get('taskB'), registry.get('endA'), registry.get('endB')].filter(Boolean), { x: 180, y: 0 });
      const flow = registry.filter((e) => e.type === 'bpmn:SequenceFlow' && e.source?.id === 'start')[0];
      const businessObject = m.get('bpmnFactory').create('bpmn:ServiceTask', { name: 'Fetch the client record', 'flowable:delegateExpression': '${connector}' });
      const shape = m.get('elementFactory').createShape({ type: 'bpmn:ServiceTask', businessObject });
      const mid = { x: (flow.waypoints[0].x + flow.waypoints[flow.waypoints.length - 1].x) / 2, y: flow.waypoints[0].y };
      const created = m.get('modeling').createShape(shape, mid, flow);
      m.get('selection').select(created);
    });
    await t.pause(800);
    await t.pick(panel(page).getByRole('combobox', { name: /^Connector/ }), /Fetch the client record from the CRM/);
    await t.pause(1500);
  })
  .step('A timer on a human task escalates: after the due time, keep the step and also follow this path to a chase task. Drag the double circle onto the border of a step and choose Timer.', async (page, t) => {
    await page.evaluate(() => {
      const m = window.__bpmnModeler;
      const registry = m.get('elementRegistry');
      const task = registry.get('taskA');
      const bo = m.get('bpmnFactory').create('bpmn:BoundaryEvent', { name: 'Overdue', cancelActivity: false });
      const def = m.get('bpmnFactory').create('bpmn:TimerEventDefinition');
      def.timeDuration = m.get('bpmnFactory').create('bpmn:FormalExpression', { body: 'PT2M' });
      bo.eventDefinitions = [def];
      const shape = m.get('elementFactory').createShape({ type: 'bpmn:BoundaryEvent', businessObject: bo });
      const created = m.get('modeling').createShape(shape, { x: task.x + task.width - 20, y: task.y + task.height }, task, { attach: true });
      m.get('selection').select(created);
    });
    await t.pause(2500);
  })
  .step('Check again: the timer leads nowhere yet, so Check says so. Everything else is configured.', async (page, t) => {
    await t.click(page.getByRole('button', { name: 'Check', exact: true }));
    await t.pause(2500);
    await page.evaluate(() => {
      const m = window.__bpmnModeler;
      const registry = m.get('elementRegistry');
      const timer = registry.filter((e) => e.type === 'bpmn:BoundaryEvent')[0];
      const end = registry.get('endA');
      if (timer && end) m.get('modeling').connect(timer, end);
    });
    await t.pause(600);
    await t.click(page.getByRole('button', { name: 'Check', exact: true }));
    await t.pause(1200);
  })
  .step('Deploy. New cases use the new version at once; running cases finish on theirs. Everything deployed is versioned on the Models tab.', async (page, t) => {
    await t.click(page.getByRole('button', { name: 'Deploy' }));
    await page.locator('.MuiAlert-message', { hasText: /Deployed version/ }).waitFor({ timeout: 15000 });
    await t.pause(2500);
  });

export const cleanup = async () => {
  const { BASE } = await import('./lib/recorder.mjs');
  const models = await (await fetch(`${BASE}/api/models`)).json();
  const mine = models.find((m) => m.type === 'BPMN' && m.name === name);
  if (mine) await fetch(`${BASE}/api/models/BPMN/${encodeURIComponent(mine.key)}?cascade=true`, { method: 'DELETE' });
};
