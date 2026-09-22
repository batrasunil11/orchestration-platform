// Starting points for models created in the UI, and the small amount of XML inspection the editors
// need for files an analyst imports. Regex-based on purpose so it runs in the browser and in tests.

export type ProcessTemplate = 'blank' | 'human' | 'rules';

export const PROCESS_TEMPLATES: { value: ProcessTemplate; label: string; description: string }[] = [
  { value: 'human', label: 'One human task', description: 'Start, a task for a person, end. Add steps from the palette.' },
  { value: 'rules', label: 'Rules then route', description: 'Start, a rules task, a decision with two paths to two human tasks.' },
  { value: 'blank', label: 'Empty', description: 'Just a start and an end.' }
];

/** "Limit breach escalation" -> "limitBreachEscalation" */
export function toKey(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  const key = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join('');
  return /^[A-Za-z_]/.test(key) ? key : `p${key}`;
}

export const isValidKey = (key: string) => /^[A-Za-z_][\w-]*$/.test(key);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const BPMN_NS =
  'xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" ' +
  'xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" ' +
  'xmlns:di="http://www.omg.org/spec/DD/20100524/DI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
  'targetNamespace="http://orchestration.platform/bpmn"';

const shape = (id: string, x: number, y: number, w: number, h: number) =>
  `<bpmndi:BPMNShape id="s_${id}" bpmnElement="${id}"><dc:Bounds x="${x}" y="${y}" width="${w}" height="${h}" /></bpmndi:BPMNShape>`;
const edge = (id: string, points: [number, number][]) =>
  `<bpmndi:BPMNEdge id="e_${id}" bpmnElement="${id}">${points.map(([x, y]) => `<di:waypoint x="${x}" y="${y}" />`).join('')}</bpmndi:BPMNEdge>`;

export function processTemplate(template: ProcessTemplate, key: string, name: string): string {
  let elements = '';
  let di = '';
  switch (template) {
    case 'blank':
      elements = `
    <startEvent id="start" name="Started" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="end" />
    <endEvent id="end" name="Done" />`;
      di = shape('start', 160, 142, 36, 36) + shape('end', 320, 142, 36, 36) + edge('f1', [[196, 160], [320, 160]]);
      break;
    case 'human':
      elements = `
    <startEvent id="start" name="Request received" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="task1" />
    <userTask id="task1" name="Review the request" />
    <sequenceFlow id="f2" sourceRef="task1" targetRef="end" />
    <endEvent id="end" name="Done" />`;
      di =
        shape('start', 160, 142, 36, 36) +
        shape('task1', 260, 120, 120, 80) +
        shape('end', 450, 142, 36, 36) +
        edge('f1', [[196, 160], [260, 160]]) +
        edge('f2', [[380, 160], [450, 160]]);
      break;
    case 'rules':
      elements = `
    <startEvent id="start" name="Request received" />
    <sequenceFlow id="f1" sourceRef="start" targetRef="decide" />
    <serviceTask id="decide" name="Decide the route" flowable:type="dmn" />
    <sequenceFlow id="f2" sourceRef="decide" targetRef="which" />
    <exclusiveGateway id="which" name="Which way?" default="f_b" />
    <sequenceFlow id="f_a" name="Path A" sourceRef="which" targetRef="taskA">
      <conditionExpression xsi:type="tFormalExpression">\${route == 'A'}</conditionExpression>
    </sequenceFlow>
    <sequenceFlow id="f_b" name="Otherwise" sourceRef="which" targetRef="taskB" />
    <userTask id="taskA" name="Handle path A" />
    <userTask id="taskB" name="Handle path B" />
    <sequenceFlow id="f3" sourceRef="taskA" targetRef="endA" />
    <sequenceFlow id="f4" sourceRef="taskB" targetRef="endB" />
    <endEvent id="endA" name="Done (A)" />
    <endEvent id="endB" name="Done (B)" />`;
      di =
        shape('start', 160, 142, 36, 36) +
        shape('decide', 260, 120, 120, 80) +
        shape('which', 450, 135, 50, 50) +
        shape('taskA', 570, 40, 120, 80) +
        shape('taskB', 570, 200, 120, 80) +
        shape('endA', 760, 62, 36, 36) +
        shape('endB', 760, 222, 36, 36) +
        edge('f1', [[196, 160], [260, 160]]) +
        edge('f2', [[380, 160], [450, 160]]) +
        edge('f_a', [[475, 135], [475, 80], [570, 80]]) +
        edge('f_b', [[475, 185], [475, 240], [570, 240]]) +
        edge('f3', [[690, 80], [760, 80]]) +
        edge('f4', [[690, 240], [760, 240]]);
      break;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<definitions ${BPMN_NS}>
  <process id="${esc(key)}" name="${esc(name)}" isExecutable="true">${elements}
  </process>
  <bpmndi:BPMNDiagram id="d_${esc(key)}">
    <bpmndi:BPMNPlane id="p_${esc(key)}" bpmnElement="${esc(key)}">
      ${di}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</definitions>
`;
}

export function decisionTemplate(key: string, name: string): string {
  const k = esc(key);
  return `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" id="${k}Defs" name="${esc(name)}" namespace="http://orchestration.platform/dmn">
  <decision id="${k}" name="${esc(name)}">
    <decisionTable id="${k}Table" hitPolicy="FIRST">
      <input id="${k}In1" label="Input 1">
        <inputExpression id="${k}Ie1" typeRef="string">
          <text>input1</text>
        </inputExpression>
      </input>
      <output id="${k}Out1" label="Output 1" name="output1" typeRef="string" />
      <rule id="${k}R1">
        <inputEntry id="${k}R1I1"><text>-</text></inputEntry>
        <outputEntry id="${k}R1O1"><text>"VALUE"</text></outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>
`;
}

export interface ModelInfo {
  type: 'BPMN' | 'DMN';
  key: string;
  name: string;
}

/** Recognises an imported file: BPMN (first executable process) or DMN (first decision) */
export function inspectModel(xml: string): ModelInfo | null {
  const root = /<(?:\w+:)?definitions\b[^>]*>/.exec(xml);
  if (!root) return null;
  const attrs = (tag: string) => {
    const name = /\bname="([^"]*)"/.exec(tag)?.[1] ?? '';
    const id = /\bid="([^"]+)"/.exec(tag)?.[1];
    return id ? { id, name } : null;
  };
  if (/BPMN/.test(root[0])) {
    const processes = [...xml.matchAll(/<(?:\w+:)?process\b[^>]*>/g)].map((m) => m[0]);
    const chosen = processes.find((p) => !/isExecutable="false"/.test(p)) ?? processes[0];
    const a = chosen && attrs(chosen);
    return a ? { type: 'BPMN', key: a.id, name: a.name } : null;
  }
  if (/DMN/.test(root[0])) {
    const decision = /<(?:\w+:)?decision\b[^>]*>/.exec(xml);
    const a = decision && attrs(decision[0]);
    return a ? { type: 'DMN', key: a.id, name: a.name } : null;
  }
  return null;
}

/** Offers the current diagram as a file download */
export function downloadText(fileName: string, text: string, mime = 'application/xml') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
