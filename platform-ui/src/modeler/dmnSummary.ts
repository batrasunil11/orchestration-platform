// What a rules table reads and writes, so the process editor can show it next to a rules task

export interface DecisionSummary {
  key: string;
  name: string;
  inputs: { label: string; expression: string }[];
  outputs: { name: string; label: string }[];
  rules: number;
}

export function summariseDecision(xml: string): DecisionSummary | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  const decision = doc.getElementsByTagNameNS('*', 'decision')[0];
  const table = doc.getElementsByTagNameNS('*', 'decisionTable')[0];
  if (!decision || !table) return null;
  const inputs = Array.from(table.getElementsByTagNameNS('*', 'input')).map((input) => {
    const text = input.getElementsByTagNameNS('*', 'text')[0]?.textContent?.trim() ?? '';
    return { label: input.getAttribute('label') || text, expression: text };
  });
  const outputs = Array.from(table.getElementsByTagNameNS('*', 'output')).map((output) => ({
    name: output.getAttribute('name') ?? '',
    label: output.getAttribute('label') || output.getAttribute('name') || ''
  }));
  return {
    key: decision.getAttribute('id') ?? '',
    name: decision.getAttribute('name') ?? '',
    inputs,
    outputs,
    rules: table.getElementsByTagNameNS('*', 'rule').length
  };
}
