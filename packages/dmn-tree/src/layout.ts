// Places a decision tree on a plane, left to right: a question, then for each of its branches the
// condition and what follows. The catch-all of an ordered table ("otherwise") that leads to a further
// question goes below instead of to the right, which draws a first-match table as the if / else-if
// ladder it is, rather than as a staircase that runs off the page.
import type { DmnDecision, DmnModel } from './dmn';
import { sourceOf } from './dmn';
import { outcomes, shown, type OutcomeNode, type QuestionNode, type TreeNode } from './tree';

export interface TextLine {
  text: string;
  /** The text before it was cut to fit, when it was */
  full?: string;
  role: 'title' | 'detail' | 'note';
}

export interface Box {
  id: string;
  kind: 'question' | 'outcome';
  x: number;
  y: number;
  w: number;
  h: number;
  lines: TextLine[];
  /** Question: the decision its value comes from */
  sourceId?: string;
  /** Question: how many outcomes are folded away under it, when collapsed */
  folded?: number;
  /** Question: whether it has anything to fold */
  foldable?: boolean;
  /** Outcome: the rules that decide here */
  ruleNumbers?: number[];
  /** Outcome: the primary answer, for giving equal answers the same colour */
  answer?: string;
}

export interface Pill {
  /** The id of the node the branch leads to */
  to: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  full?: string;
  otherwise: boolean;
}

export interface Edge {
  /** The id of the node the edge leads to */
  to: string;
  kind: 'branch' | 'stub' | 'else';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Layout {
  boxes: Box[];
  pills: Pill[];
  edges: Edge[];
  width: number;
  height: number;
}

export const FONT = { title: 600, size: 13, small: 11.5 } as const;

/** Width of a text in pixels at a font size and weight */
export type Measure = (text: string, size: number, weight: number) => number;

const PAD_X = 12;
const LINE = 17;
const GAP_X = 34; // question to condition
const GAP_PILL = 14; // condition to what follows
const GAP_Y = 12; // between neighbours
const GAP_LADDER = 30; // from a question down to its "otherwise" question
const PILL_H = 24;
const MAX_TEXT = 300;
const LADDER_INSET = 22; // where the ladder's vertical line runs, from the question's left edge

export function layoutTree(tree: TreeNode, decision: DmnDecision, model: DmnModel, collapsed: ReadonlySet<string>, measure: Measure): Layout {
  const boxes: Box[] = [];
  const pills: Pill[] = [];
  const edges: Edge[] = [];

  const fit = (text: string, size: number, weight: number, role: TextLine['role']): TextLine & { width: number } => {
    let width = measure(text, size, weight);
    if (width <= MAX_TEXT) return { text, role, width };
    let cut = text;
    while (cut.length > 4 && width > MAX_TEXT) {
      cut = cut.slice(0, -2);
      width = measure(`${cut}…`, size, weight);
    }
    return { text: `${cut}…`, full: text, role, width };
  };

  const questionBox = (node: QuestionNode): Box => {
    const column = decision.inputs[node.column];
    const source = sourceOf(column, decision, model);
    const lines = [fit(`${column.label}?`, FONT.size, FONT.title, 'title')];
    if (source) lines.push(fit(`from ${source.name}`, FONT.small, 400, 'note'));
    const folded = collapsed.has(node.id) ? outcomes(node).length : undefined;
    return {
      id: node.id,
      kind: 'question',
      x: 0,
      y: 0,
      // room on the right for the fold control
      w: Math.max(...lines.map((line) => line.width)) + PAD_X * 2 + 16,
      h: 14 + lines.length * LINE,
      lines,
      sourceId: source?.id,
      folded,
      foldable: true
    };
  };

  const outcomeBox = (node: OutcomeNode): Box => {
    const lines: (TextLine & { width: number })[] = [];
    for (const rule of node.rules) {
      lines.push(fit(shown(rule.then[0] ?? ''), FONT.size, FONT.title, 'title'));
      rule.then.slice(1).forEach((value, i) => lines.push(fit(`${decision.outputs[i + 1]?.label ?? `output ${i + 2}`}: ${shown(value)}`, FONT.small, 400, 'detail')));
      if (rule.annotation) lines.push(fit(rule.annotation, FONT.small, 400, 'note'));
      else if (node.rules.length > 1) lines.push(fit(`rule ${rule.number}`, FONT.small, 400, 'note'));
    }
    return {
      id: node.id,
      kind: 'outcome',
      x: 0,
      y: 0,
      w: Math.max(...lines.map((line) => line.width)) + PAD_X * 2,
      h: 14 + lines.length * LINE,
      lines,
      ruleNumbers: node.rules.map((rule) => rule.number),
      answer: node.rules.length === 1 ? shown(node.rules[0].then[0] ?? '') : undefined
    };
  };

  const shift = (marks: [number, number, number], dy: number) => {
    for (let i = marks[0]; i < boxes.length; i++) boxes[i].y += dy;
    for (let i = marks[1]; i < pills.length; i++) pills[i].y += dy;
    for (let i = marks[2]; i < edges.length; i++) {
      edges[i].y1 += dy;
      edges[i].y2 += dy;
    }
  };

  /** Places the subtree with its top at `top`; answers where it ends */
  const place = (node: TreeNode, x: number, top: number): number => {
    if (node.kind === 'outcome') {
      const box = outcomeBox(node);
      boxes.push(Object.assign(box, { x, y: top }));
      return top + box.h;
    }
    const box = questionBox(node);
    boxes.push(box);
    box.x = x;
    if (collapsed.has(node.id)) {
      box.y = top;
      return top + box.h;
    }
    const marks: [number, number, number] = [boxes.length, pills.length, edges.length];
    // the else of the ladder: an "otherwise" that asks a further question
    const last = node.branches[node.branches.length - 1];
    const ladder = last?.otherwise && last.child.kind === 'question' ? last : undefined;
    const beside = node.branches.filter((branch) => branch !== ladder);
    const centers: number[] = [];
    let cursor = top;
    const stubs: { pill: Pill; child: Box }[] = [];
    for (const branch of beside) {
      const label = fit(branch.label, FONT.small, 400, 'detail');
      const pillX = x + box.w + GAP_X;
      const pill: Pill = { to: branch.child.id, x: pillX, y: 0, w: label.width + 20, h: PILL_H, text: label.text, full: label.full, otherwise: branch.test === '-' };
      const index = boxes.length;
      cursor = place(branch.child, pillX + pill.w + GAP_PILL, cursor) + GAP_Y;
      const child = boxes[index];
      const center = child.y + child.h / 2;
      pill.y = center - PILL_H / 2;
      pills.push(pill);
      stubs.push({ pill, child });
      centers.push(center);
    }
    let bottom = cursor - GAP_Y;
    const center = centers.length ? (centers[0] + centers[centers.length - 1]) / 2 : top + box.h / 2;
    box.y = center - box.h / 2;
    if (box.y < top) {
      // the question is taller than what hangs off it: move its branches down to make room
      const dy = top - box.y;
      shift(marks, dy);
      stubs.forEach(({ pill }) => (pill.y = pill.y));
      box.y = top;
      bottom += dy;
    }
    bottom = Math.max(bottom, box.y + box.h);
    for (const { pill, child } of stubs) {
      const y = pill.y + PILL_H / 2;
      edges.push({ to: child.id, kind: 'branch', x1: x + box.w, y1: box.y + box.h / 2, x2: pill.x, y2: y });
      edges.push({ to: child.id, kind: 'stub', x1: pill.x + pill.w, y1: y, x2: child.x, y2: y });
    }
    if (ladder) {
      const index = boxes.length;
      const end = place(ladder.child, x, bottom + GAP_LADDER);
      const next = boxes[index];
      edges.push({ to: next.id, kind: 'else', x1: x + LADDER_INSET, y1: box.y + box.h, x2: x + LADDER_INSET, y2: next.y });
      return end;
    }
    return bottom;
  };

  const height = place(tree, 0, 0);
  const width = Math.max(...boxes.map((b) => b.x + b.w), ...pills.map((p) => p.x + p.w), 0);
  return { boxes, pills, edges, width, height };
}
