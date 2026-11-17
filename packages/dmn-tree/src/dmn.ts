// Reads a DMN file into the little this library needs: its decisions, each table's columns and rules,
// and which decision uses which. Elements are matched by local name, so DMN 1.1 to 1.5 and files written
// by Camunda, Flowable, Trisotech or by hand (with or without a "dmn:" prefix) all read the same way.

export interface DmnColumn {
  /** What a person calls the column: its label, else its expression or name */
  label: string;
  /** Input: the expression that is tested. Output: the output's name */
  expression: string;
  typeRef: string;
}

export interface DmnRule {
  /** 1-based position in the table */
  number: number;
  id: string;
  /** The rule's annotation (its description), for example the clause it comes from */
  annotation: string;
  /** One test per input column; "-" means any value */
  when: string[];
  /** One value per output column */
  then: string[];
}

export interface DmnDecision {
  id: string;
  name: string;
  description: string;
  /** table: a decision table; expression: a literal expression; other: anything else (context, invocation, ...) */
  kind: 'table' | 'expression' | 'other';
  hitPolicy: string;
  aggregation: string;
  inputs: DmnColumn[];
  outputs: DmnColumn[];
  rules: DmnRule[];
  /** Ids of the decisions whose answer this one needs */
  requires: string[];
  /** The text of a literal expression */
  expression: string;
}

export interface DmnModel {
  id: string;
  name: string;
  decisions: DmnDecision[];
  inputData: { id: string; name: string }[];
}

const children = (parent: Element, name?: string): Element[] => Array.from(parent.children).filter((child) => !name || child.localName === name);
const first = (parent: Element, name: string): Element | undefined => children(parent, name)[0];
const text = (element: Element | undefined): string => (element?.textContent ?? '').trim();

/**
 * @param xml the DMN file
 * @param parser a DOMParser; the browser's by default (pass one from jsdom or xmldom elsewhere)
 * @throws Error when the text is not XML or holds no DMN definitions
 */
export function parseDmn(xml: string, parser: { parseFromString(text: string, type: DOMParserSupportedType): Document } = new DOMParser()): DmnModel {
  const document = parser.parseFromString(xml, 'application/xml');
  const root = document.documentElement;
  if (!root || root.localName === 'parsererror' || root.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Not a readable XML file');
  }
  if (root.localName !== 'definitions') throw new Error(`Not a DMN file: the root element is <${root.localName}>`);
  const decisions = children(root, 'decision').map(decision);
  return {
    id: root.getAttribute('id') ?? '',
    name: root.getAttribute('name') ?? root.getAttribute('id') ?? '',
    decisions,
    inputData: children(root, 'inputData').map((data) => ({ id: data.getAttribute('id') ?? '', name: data.getAttribute('name') ?? data.getAttribute('id') ?? '' }))
  };
}

function decision(element: Element): DmnDecision {
  const id = element.getAttribute('id') ?? '';
  const table = first(element, 'decisionTable');
  const literal = first(element, 'literalExpression');
  const requires = children(element, 'informationRequirement')
    .flatMap((requirement) => children(requirement, 'requiredDecision'))
    .map((required) => (required.getAttribute('href') ?? '').replace(/^.*#/, ''))
    .filter(Boolean);
  const base = {
    id,
    name: element.getAttribute('name') || id,
    description: text(first(element, 'description')),
    requires,
    hitPolicy: 'UNIQUE',
    aggregation: '',
    inputs: [] as DmnColumn[],
    outputs: [] as DmnColumn[],
    rules: [] as DmnRule[],
    expression: ''
  };
  if (!table) {
    return literal ? { ...base, kind: 'expression', expression: text(first(literal, 'text')) } : { ...base, kind: 'other' };
  }
  const inputs = children(table, 'input').map((input) => {
    const expression = first(input, 'inputExpression');
    const tested = text(expression && first(expression, 'text'));
    return { label: input.getAttribute('label') || tested, expression: tested, typeRef: expression?.getAttribute('typeRef') ?? '' };
  });
  const outputs = children(table, 'output').map((output, i) => {
    const name = output.getAttribute('name') || (i === 0 ? base.name : `output${i + 1}`);
    return { label: output.getAttribute('label') || name, expression: name, typeRef: output.getAttribute('typeRef') ?? '' };
  });
  const rules = children(table, 'rule').map((rule, i) => ({
    number: i + 1,
    id: rule.getAttribute('id') ?? `rule${i + 1}`,
    annotation: text(first(rule, 'description')),
    // an empty cell means the same as "-": any value
    when: children(rule, 'inputEntry').map((entry) => text(first(entry, 'text')) || '-'),
    then: children(rule, 'outputEntry').map((entry) => text(first(entry, 'text')))
  }));
  return {
    ...base,
    kind: 'table',
    // DMN's default hit policy is UNIQUE; "RULE ORDER" and "OUTPUT ORDER" are written with a space
    hitPolicy: (table.getAttribute('hitPolicy') || 'UNIQUE').toUpperCase(),
    aggregation: (table.getAttribute('aggregation') ?? '').toUpperCase(),
    inputs,
    outputs,
    rules
  };
}

/** The decisions no other decision needs: where reading a file starts. All of them when the file has cycles */
export function topDecisions(model: DmnModel): DmnDecision[] {
  const needed = new Set(model.decisions.flatMap((d) => d.requires));
  const tops = model.decisions.filter((d) => !needed.has(d.id));
  return tops.length ? tops : model.decisions;
}

/**
 * The decision an input column takes its value from, if it is another decision's answer. Engines differ
 * in how a table names another decision (by id in Camunda, by name in the standard), with or without one
 * of its outputs after a dot, so both are tried, ignoring spaces and case.
 */
export function sourceOf(column: DmnColumn, of: DmnDecision, model: DmnModel): DmnDecision | undefined {
  const squash = (value: string) => value.replace(/[\s_]/g, '').toLowerCase();
  const root = squash(column.expression.split('.')[0]);
  if (!root) return undefined;
  return model.decisions.find((d) => d.id !== of.id && (squash(d.id) === root || squash(d.name) === root));
}
