import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseDmn, sourceOf, topDecisions, type DmnDecision } from './dmn';
import { layoutTree } from './layout';
import { buildTree, outcomes, pathTo, readable, type TreeNode } from './tree';

const dmn = (hitPolicy: string, inputs: string[], rules: [string[], string][], extra = '') => `<?xml version="1.0"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="defs" name="Defs">
  <decision id="d" name="D">${extra}
    <decisionTable hitPolicy="${hitPolicy}">
      ${inputs.map((name) => `<input label="${name}"><inputExpression typeRef="string"><text>${name}</text></inputExpression></input>`).join('')}
      <output name="out" />
      ${rules.map(([when, then], i) => `<rule id="r${i + 1}"><description>c${i + 1}</description>${when.map((t) => `<inputEntry><text>${t.replace(/</g, '&lt;')}</text></inputEntry>`).join('')}<outputEntry><text>"${then}"</text></outputEntry></rule>`).join('')}
    </decisionTable>
  </decision>
</definitions>`;

const only = (xml: string): DmnDecision => parseDmn(xml).decisions[0];
const leaves = (node: TreeNode | null) => outcomes(node).map((o) => o.rules.map((r) => r.number).join('+'));
const tests = (node: TreeNode | null) => (node?.kind === 'question' ? node.branches.map((b) => b.test) : []);
const measure = (text: string, size: number) => text.length * size * 0.56;

describe('buildTree', () => {
  it('ends in one outcome per rule, in rule order, for a first-match table', () => {
    const tree = buildTree(only(dmn('FIRST', ['a', 'b'], [[['"x"', '"p"'], 'one'], [['"x"', '"q"'], 'two'], [['"y"', ''], 'three'], [['-', '-'], 'four']])));
    expect(leaves(tree)).toEqual(['1', '2', '3', '4']);
    expect(tests(tree)).toEqual(['"x"', '"y"', '-']);
  });

  it('keeps apart rules of a first-match table that are not neighbours: branch order is rule order', () => {
    const tree = buildTree(only(dmn('FIRST', ['a'], [[['"x"'], 'one'], [['"y"'], 'two'], [['"x"'], 'three']])));
    expect(tests(tree)).toEqual(['"x"', '"y"', '"x"']);
  });

  it('marks the catch-all of a first-match table as "otherwise", but not a leading any', () => {
    const tree = buildTree(only(dmn('FIRST', ['a', 'b'], [[['"x"', '-'], 'one'], [['-', '"p"'], 'two'], [['-', '-'], 'three']])));
    const branches = tree?.kind === 'question' ? tree.branches : [];
    expect(branches.map((b) => [b.label, b.otherwise])).toEqual([['x', false], ['otherwise', true]]);
    const leading = buildTree(only(dmn('FIRST', ['a', 'b'], [[['-', '"p"'], 'one'], [['-', '"q"'], 'two']])));
    // an "any" in the middle is a rule tried in its turn, not the else: it keeps its place and its name
    const middle = buildTree(only(dmn('FIRST', ['a', 'b'], [[['"x"', '-'], 'one'], [['-', '"p"'], 'two'], [['"y"', '-'], 'three'], [['-', '-'], 'four']])));
    expect(middle?.kind === 'question' && middle.branches.map((b) => [b.label, b.otherwise])).toEqual([['x', false], ['any', false], ['y', false], ['otherwise', true]]);
    // column a is asked by no rule, so the tree starts at b
    expect(leading?.kind === 'question' && leading.column).toBe(1);
  });

  it('joins rules with the same condition wherever they stand when order does not matter, any last', () => {
    const tree = buildTree(only(dmn('UNIQUE', ['a', 'b'], [[['"x"', '"p"'], 'one'], [['-', '"z"'], 'two'], [['"y"', '-'], 'three'], [['"x"', '"q"'], 'four']])));
    expect(tests(tree)).toEqual(['"x"', '"y"', '-']);
    expect(leaves(tree)).toEqual(['1', '4', '3', '2']);
  });

  it('keeps every rule of a collecting table that ends at the same place', () => {
    const tree = buildTree(only(dmn('COLLECT', ['a'], [[['"x"'], 'one'], [['"x"'], 'two'], [['-'], 'three']])));
    expect(leaves(tree)).toEqual(['1+2', '3']);
  });

  it('gives the first rule only where a first-match table has two rules with the same conditions', () => {
    expect(leaves(buildTree(only(dmn('FIRST', ['a'], [[['"x"'], 'one'], [['"x"'], 'two']]))))).toEqual(['1']);
  });

  it('has no tree for a decision without rules or without a table', () => {
    expect(buildTree(only(dmn('FIRST', ['a'], [])))).toBeNull();
    const literal = parseDmn('<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"><decision id="x" name="X"><literalExpression><text>a + b</text></literalExpression></decision></definitions>').decisions[0];
    expect(literal.kind).toBe('expression');
    expect(buildTree(literal)).toBeNull();
  });

  it('finds the path a case took', () => {
    const tree = buildTree(only(dmn('FIRST', ['a', 'b'], [[['"x"', '"p"'], 'one'], [['"x"', '"q"'], 'two'], [['-', '-'], 'three']])));
    expect([...pathTo(tree, [2])].sort()).toEqual(['n', 'n.0', 'n.0.1']);
    expect(pathTo(tree, []).size).toBe(0);
  });
});

describe('parseDmn', () => {
  it('reads prefixed elements, older namespaces and the defaults', () => {
    const model = parseDmn(`<dmn:definitions xmlns:dmn="http://www.omg.org/spec/DMN/20151101/dmn.xsd" id="old" name="Old">
      <dmn:decision id="rate" name="Rate"><dmn:decisionTable><dmn:input><dmn:inputExpression><dmn:text>age</dmn:text></dmn:inputExpression></dmn:input><dmn:output name="rate"/>
      <dmn:rule><dmn:inputEntry><dmn:text>&lt; 18</dmn:text></dmn:inputEntry><dmn:outputEntry><dmn:text>0</dmn:text></dmn:outputEntry></dmn:rule></dmn:decisionTable></dmn:decision>
    </dmn:definitions>`);
    const rate = model.decisions[0];
    expect(rate.hitPolicy).toBe('UNIQUE');
    expect(rate.inputs[0].label).toBe('age');
    expect(rate.rules[0].when).toEqual(['< 18']);
  });

  it('refuses what is not DMN', () => {
    expect(() => parseDmn('<bpmn:definitions xmlns:bpmn="x"><bpmn:process/></bpmn:definitions>')).not.toThrow();
    expect(() => parseDmn('<process/>')).toThrow(/Not a DMN file/);
    expect(() => parseDmn('not xml <')).toThrow();
  });

  it('knows which decision a column comes from, by id or by name', () => {
    const model = parseDmn(`<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/">
      <decision id="riskBand" name="Risk band"><decisionTable><input><inputExpression><text>score</text></inputExpression></input><output name="band"/></decisionTable></decision>
      <decision id="route" name="Route"><informationRequirement><requiredDecision href="#riskBand"/></informationRequirement>
        <decisionTable><input label="Band"><inputExpression><text>Risk band</text></inputExpression></input><input><inputExpression><text>riskBand.band</text></inputExpression></input><input><inputExpression><text>amount</text></inputExpression></input><output name="queue"/></decisionTable></decision>
    </definitions>`);
    const route = model.decisions[1];
    expect(route.inputs.map((column) => sourceOf(column, route, model)?.id)).toEqual(['riskBand', 'riskBand', undefined]);
    expect(topDecisions(model).map((d) => d.id)).toEqual(['route']);
  });
});

describe('readable', () => {
  it('says a FEEL test in words, and leaves alone what it does not know', () => {
    expect(readable('"EMIR","MAS"')).toBe('EMIR or MAS');
    expect(readable('>= 150000000')).toBe('at least 150,000,000');
    expect(readable('[25..50)')).toBe('25 to under 50');
    expect(readable('(100000000..500000000]')).toBe('above 100,000,000 to 500,000,000');
    expect(readable('(3.5..4]')).toBe('above 3.5 to 4');
    expect(readable('< 25, > 75')).toBe('below 25 or above 75');
    expect(readable('not("A","B")')).toBe('not A or B');
    expect(readable('true')).toBe('yes');
    expect(readable('"a, b"')).toBe('a, b');
    expect(readable('date("2026-01-01")')).toBe('date("2026-01-01")');
    expect(readable('')).toBe('any');
  });
});

/** Every DMN file of the repository: the use cases' tables and the policy samples' generated files */
const root = resolve(import.meta.dirname, '../../..');
const files = readdirSync(join(root, 'usecases'), { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('.dmn'))
  .map((file) => join(root, 'usecases', file));

describe('every DMN file of the repository', () => {
  it('is found', () => expect(files.length).toBeGreaterThanOrEqual(9));

  it.each(files.map((file) => [file.slice(root.length + 1), file]))('%s becomes a tree with one outcome per rule and a layout without overlaps', (_name, file) => {
    const model = parseDmn(readFileSync(file, 'utf8'));
    expect(model.decisions.length).toBeGreaterThan(0);
    for (const decision of model.decisions) {
      const tree = buildTree(decision)!;
      expect(tree, decision.id).not.toBeNull();
      // a first-match table: every rule ends somewhere, once
      expect(outcomes(tree).flatMap((o) => o.rules.map((r) => r.number)).sort((a, b) => a - b)).toEqual(decision.rules.map((r) => r.number));
      const layout = layoutTree(tree, decision, model, new Set(), measure);
      expect(layout.boxes).toHaveLength(outcomes(tree).length + layout.boxes.filter((b) => b.kind === 'question').length);
      const overlapping = layout.boxes.flatMap((a, i) => layout.boxes.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id}/${b.id}`));
      expect(overlapping, decision.id).toEqual([]);
      expect(layout.width).toBeGreaterThan(0);
    }
  });
});
