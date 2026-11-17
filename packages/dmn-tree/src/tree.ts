// Turns a decision table into a tree: the questions it asks, in column order, a branch per condition,
// an outcome per rule. The tree says exactly what the table says; it reorders nothing a reader relies on.
import type { DmnDecision, DmnRule } from './dmn';

export interface Branch {
  /** The FEEL test as written, "-" for any */
  test: string;
  /** The test in words */
  label: string;
  /**
   * The catch-all of an ordered table: it is taken only when no branch above it fits. Drawn as the "else"
   * of an if / else-if ladder.
   */
  otherwise: boolean;
  child: TreeNode;
}

export interface QuestionNode {
  kind: 'question';
  /** Stable within the tree: the path of branch positions from the root */
  id: string;
  /** Index of the input column asked about */
  column: number;
  branches: Branch[];
}

export interface OutcomeNode {
  kind: 'outcome';
  id: string;
  /** The rule that decides here; several when a collecting table lets all of them apply */
  rules: DmnRule[];
}

export type TreeNode = QuestionNode | OutcomeNode;

/** Hit policies under which the position of a rule matters: an earlier rule is tried before a later one */
const ORDERED = new Set(['FIRST', 'RULE ORDER']);
/** Hit policies under which every matching rule contributes to the answer */
const COLLECTING = new Set(['COLLECT', 'RULE ORDER', 'OUTPUT ORDER']);

export const isOrdered = (decision: DmnDecision) => ORDERED.has(decision.hitPolicy);
export const isCollecting = (decision: DmnDecision) => COLLECTING.has(decision.hitPolicy);

/**
 * How a tree of this table is to be read, in one sentence, from its hit policy. Shown above the tree:
 * the same drawing means different things under FIRST and under COLLECT.
 */
export function readingRule(decision: DmnDecision): string {
  switch (decision.hitPolicy) {
    case 'FIRST':
      return 'Take the first branch that fits, top to bottom.';
    case 'UNIQUE':
      return 'Exactly one branch fits any case.';
    case 'ANY':
      return 'Several branches may fit; they all give the same answer.';
    case 'PRIORITY':
      return 'Several branches may fit; the answer highest in the list of output values wins.';
    case 'COLLECT':
      return `Every branch that fits contributes${decision.aggregation ? `; the answers are combined (${decision.aggregation.toLowerCase()})` : '; the answer is the list of all of them'}.`;
    case 'RULE ORDER':
      return 'Every branch that fits contributes; the answer lists them top to bottom.';
    case 'OUTPUT ORDER':
      return 'Every branch that fits contributes; the answer lists them in the order of the output values.';
    default:
      return `Hit policy ${decision.hitPolicy}.`;
  }
}

/**
 * The tree of a decision table, or null when the decision has no table or no rules.
 *
 * At each step the next column that at least one remaining rule cares about is asked. Under an ordered
 * hit policy only neighbouring rules with the same condition share a branch, so the branches stay in rule
 * order; otherwise rules with the same condition share a branch wherever they stand, and the branch for
 * "any value" comes last.
 */
export function buildTree(decision: DmnDecision): TreeNode | null {
  if (decision.kind !== 'table' || decision.rules.length === 0) return null;
  const ordered = isOrdered(decision);
  const width = decision.inputs.length;

  const build = (rules: DmnRule[], from: number, id: string): TreeNode => {
    let column = from;
    while (column < width && rules.every((rule) => isAny(rule.when[column]))) column++;
    if (column >= width) {
      // nothing left to ask. Ordered: the first rule decides and the rest can never apply; else all of them stand
      return { kind: 'outcome', id, rules: ordered && decision.hitPolicy === 'FIRST' ? [rules[0]] : rules };
    }
    const groups: { test: string; rules: DmnRule[] }[] = [];
    for (const rule of rules) {
      const test = isAny(rule.when[column]) ? '-' : rule.when[column];
      const same = ordered ? (groups[groups.length - 1]?.test === test ? groups[groups.length - 1] : undefined) : groups.find((g) => g.test === test);
      if (same) same.rules.push(rule);
      else groups.push({ test, rules: [rule] });
    }
    if (!ordered) {
      const any = groups.findIndex((g) => g.test === '-');
      if (any >= 0) groups.push(...groups.splice(any, 1));
    }
    return {
      kind: 'question',
      id,
      column,
      branches: groups.map((group, i) => {
        // "any" as the last branch of an ordered table is what is left over: the else. An "any" higher up is a
        // rule that applies whatever this column holds, tried in its turn, and must stay in its place
        const otherwise = ordered && group.test === '-' && i > 0 && i === groups.length - 1;
        return { test: group.test, label: group.test === '-' ? (otherwise ? 'otherwise' : 'any') : readable(group.test), otherwise, child: build(group.rules, column + 1, `${id}.${i}`) };
      })
    };
  };
  return build(decision.rules, 0, 'n');
}

export const isAny = (test: string | undefined) => test === undefined || test.trim() === '' || test.trim() === '-';

/** The outcomes of a tree, top to bottom */
export function outcomes(node: TreeNode | null): OutcomeNode[] {
  if (!node) return [];
  return node.kind === 'outcome' ? [node] : node.branches.flatMap((branch) => outcomes(branch.child));
}

/** The ids of the nodes from the root to the outcome(s) of the given rules: the path a case took */
export function pathTo(node: TreeNode | null, ruleNumbers: number[]): Set<string> {
  const path = new Set<string>();
  const walk = (current: TreeNode): boolean => {
    const hit = current.kind === 'outcome' ? current.rules.some((rule) => ruleNumbers.includes(rule.number)) : current.branches.map((b) => walk(b.child)).some(Boolean);
    if (hit) path.add(current.id);
    return hit;
  };
  if (node && ruleNumbers.length) walk(node);
  return path;
}

const grouped = (number: string) => {
  const [whole, fraction] = number.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? `.${fraction}` : '');
};
const NUMBER = '-?\\d+(?:\\.\\d+)?';
const plain = (token: string) => {
  const t = token.trim();
  if (/^".*"$/.test(t)) return t.slice(1, -1);
  if (new RegExp(`^${NUMBER}$`).test(t)) return grouped(t);
  if (t === 'true') return 'yes';
  if (t === 'false') return 'no';
  return t;
};

/** Splits a FEEL list at its top-level commas, leaving commas inside quotes and brackets alone */
function splitList(test: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < test.length; i++) {
    const c = test[i];
    if (c === '"' && test[i - 1] !== '\\') quoted = !quoted;
    else if (!quoted && (c === '(' || c === '[' || c === '{')) depth++;
    // a range may close with the "wrong" bracket: [1..5) and (1..5]
    else if (!quoted && (c === ')' || c === ']' || c === '}')) depth = Math.max(0, depth - 1);
    else if (!quoted && depth === 0 && c === ',') {
      parts.push(test.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(test.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * A FEEL unary test in words a reviewer reads: "A","B" is "A or B", [25..50) is "25 to under 50",
 * not("X") is "not X". Anything it does not recognise is returned as written, so nothing is misread.
 */
export function readable(test: string): string {
  const t = test.trim();
  if (isAny(t)) return 'any';
  const negated = t.match(/^not\s*\(([\s\S]*)\)$/);
  if (negated) return `not ${readable(negated[1])}`;
  const parts = splitList(t);
  if (parts.length > 1) return parts.map(readable).join(' or ');
  const range = t.match(new RegExp(`^([\\[(\\]])\\s*(${NUMBER})\\s*\\.\\.\\s*(${NUMBER})\\s*([\\])\\[])$`));
  if (range) {
    const from = range[1] === '[' ? grouped(range[2]) : `above ${grouped(range[2])}`;
    const to = range[4] === ']' ? `to ${grouped(range[3])}` : `to under ${grouped(range[3])}`;
    return `${from} ${to}`;
  }
  const compare = t.match(new RegExp(`^(>=|<=|>|<|=|!=)\\s*(${NUMBER}|"[^"]*"|true|false)$`));
  if (compare) {
    const words: Record<string, string> = { '>=': 'at least', '<=': 'at most', '>': 'above', '<': 'below', '=': '', '!=': 'not' };
    return `${words[compare[1]]} ${plain(compare[2])}`.trim();
  }
  return plain(t);
}

/** An output value as shown in an outcome: quotes off, thousands grouped, true/false as yes/no */
export const shown = (value: string) => (value.trim() === '' ? '(no value)' : plain(value));
