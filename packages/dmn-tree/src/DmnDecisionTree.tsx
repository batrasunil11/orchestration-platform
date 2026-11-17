// <DmnDecisionTree xml={...} />: any DMN file as decision trees. One decision is shown at a time; a
// question whose value is another decision's answer links to that decision's tree. Drawn in SVG, so it
// is sharp at any zoom; no UI library, colours and font through CSS variables (see THEME).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { parseDmn, topDecisions, type DmnDecision, type DmnModel } from './dmn';
import { FONT, layoutTree, type Box, type Layout, type Measure } from './layout';
import { buildTree, outcomes, pathTo, readingRule, type TreeNode } from './tree';

/**
 * The look, as CSS variables on the component's root. Set any of them on an ancestor (or through the
 * `style` prop) to match a design system; the values here are the defaults.
 */
export const THEME: Record<string, string> = {
  '--dmn-tree-font': 'Inter, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  '--dmn-tree-bg': '#f7f8fa',
  '--dmn-tree-text': '#1c2430',
  '--dmn-tree-muted': '#5f6b7a',
  '--dmn-tree-line': '#b8c1cc',
  '--dmn-tree-question-bg': '#ffffff',
  '--dmn-tree-question-border': '#7b8794',
  '--dmn-tree-link': '#0b5cad',
  '--dmn-tree-pill-bg': '#ffffff',
  '--dmn-tree-pill-border': '#c5ccd6',
  '--dmn-tree-accent': '#0b5cad',
  '--dmn-tree-added': '#2e7d32',
  '--dmn-tree-changed': '#ed6c02'
};

/** Fill and border of outcomes; equal answers get the same pair, so the eye finds them */
const ANSWER_COLORS: [string, string][] = [
  ['#e6f4ea', '#3c8d4f'],
  ['#e8f0fe', '#3b6fd4'],
  ['#fff4e0', '#c77c11'],
  ['#fde8e8', '#c94a4a'],
  ['#f1e9fb', '#7e57c2'],
  ['#e0f5f5', '#1f8a8a'],
  ['#fbeaf3', '#b8457e'],
  ['#eef1f4', '#5f6b7a']
];

export interface DmnDecisionTreeProps {
  /** The DMN file. Give this or `model` */
  xml?: string;
  /** An already parsed file (parseDmn) */
  model?: DmnModel;
  /** The decision shown; uncontrolled when left out (starts at the decision no other decision needs) */
  decisionId?: string;
  onDecisionChange?: (decisionId: string) => void;
  /** Per decision id, the rule numbers a case matched: their outcomes and the path to them are emphasised */
  highlight?: Record<string, number[]>;
  /** Per decision id and rule number, a mark on the outcome: a rule that is new or changed against another version */
  changes?: Record<string, Record<number, 'ADDED' | 'CHANGED'>>;
  /** CSS height of the drawing area. Default 100% (give the parent a height) */
  height?: number | string;
  style?: CSSProperties;
  className?: string;
}

let canvas: CanvasRenderingContext2D | null | undefined;
/** Text width from a canvas; an estimate where there is none (tests, server rendering) */
const measureWith =
  (family: string): Measure =>
  (text, size, weight) => {
    if (canvas === undefined) canvas = typeof document === 'undefined' ? null : (document.createElement('canvas').getContext?.('2d') ?? null);
    if (!canvas) return text.length * size * 0.56;
    canvas.font = `${weight} ${size}px ${family}`;
    return canvas.measureText(text).width;
  };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function DmnDecisionTree(props: DmnDecisionTreeProps) {
  const { xml, highlight, changes, height = '100%', style, className, onDecisionChange } = props;
  const parsed = useMemo((): { model?: DmnModel; error?: string } => {
    if (props.model) return { model: props.model };
    try {
      return { model: parseDmn(xml ?? '') };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [props.model, xml]);
  const model = parsed.model;

  // the decisions in reading order: the final answer first, then what it draws on
  const ordered = useMemo(() => {
    if (!model) return [];
    const seen = new Set<string>();
    const list: DmnDecision[] = [];
    const visit = (decision: DmnDecision) => {
      if (seen.has(decision.id)) return;
      seen.add(decision.id);
      list.push(decision);
      decision.requires.map((id) => model.decisions.find((d) => d.id === id)).forEach((d) => d && visit(d));
    };
    topDecisions(model).forEach(visit);
    model.decisions.forEach(visit);
    return list;
  }, [model]);

  const [own, setOwn] = useState<string | null>(null);
  const currentId = props.decisionId ?? own ?? ordered[0]?.id ?? null;
  const decision = ordered.find((d) => d.id === currentId) ?? ordered[0];
  const choose = useCallback(
    (id: string) => {
      setOwn(id);
      onDecisionChange?.(id);
    },
    [onDecisionChange]
  );

  const tree = useMemo(() => (decision ? buildTree(decision) : null), [decision]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setCollapsed(new Set()), [decision?.id, model]);

  const root = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [family, setFamily] = useState(THEME['--dmn-tree-font']);
  useLayoutEffect(() => {
    // measure with the font the page actually uses for the component
    if (root.current) setFamily(getComputedStyle(root.current).getPropertyValue('--dmn-tree-font').trim() || THEME['--dmn-tree-font']);
  }, []);

  const layout = useMemo((): Layout | null => (tree && decision && model ? layoutTree(tree, decision, model, collapsed, measureWith(family)) : null), [tree, decision, model, collapsed, family]);
  const matched = decision ? (highlight?.[decision.id] ?? []) : [];
  const path = useMemo(() => pathTo(tree, matched), [tree, matched.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const colorOf = useMemo(() => {
    const answers = [...new Set(outcomes(tree).map((o) => (o.rules.length === 1 ? o.rules[0].then[0] : '')))];
    return (box: Box) => ANSWER_COLORS[Math.max(0, answers.findIndex((a) => a !== '' && box.answer !== undefined && plainAnswer(a) === box.answer)) % ANSWER_COLORS.length];
  }, [tree]);

  /* ---------- view: zoom and pan ---------- */
  const [view, setView] = useState({ k: 1, x: 24, y: 24 });
  const fit = useCallback(() => {
    if (!layout || !area.current) return;
    const { width: w, height: h } = area.current.getBoundingClientRect();
    if (w < 40 || h < 40) return;
    // whole tree in view when that keeps it readable; else readable size from the top-left
    const k = clamp(Math.min((w - 48) / layout.width, (h - 48) / layout.height), 0.7, 1);
    setView({ k, x: Math.max(24, (w - layout.width * k) / 2), y: clamp((h - layout.height * k) / 2, 24, 72) });
  }, [layout]);
  // fit when another decision or file is shown, not on every fold
  useLayoutEffect(fit, [decision?.id, model, family]); // eslint-disable-line react-hooks/exhaustive-deps

  const zoom = (factor: number, cx?: number, cy?: number) =>
    setView((v) => {
      const box = area.current?.getBoundingClientRect();
      const px = cx ?? (box ? box.width / 2 : 0);
      const py = cy ?? (box ? box.height / 2 : 0);
      const k = clamp(v.k * factor, 0.25, 2.5);
      return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
    });
  const onWheel = (e: ReactWheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      const box = area.current!.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - box.left, e.clientY - box.top);
    } else {
      setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    }
  };
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onPointerDown = (e: ReactPointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const from = drag.current;
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (!from.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: true };
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const endDrag = () => {
    // let the click that ends a drag pass without folding a node
    setTimeout(() => (drag.current = null), 0);
  };

  // folding moves things; the node that was clicked stays under the pointer
  const anchor = useRef<{ id: string; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const held = anchor.current;
    anchor.current = null;
    const now = held && layout?.boxes.find((box) => box.id === held.id);
    if (held && now) setView((v) => ({ ...v, x: v.x + (held.x - now.x) * v.k, y: v.y + (held.y - now.y) * v.k }));
  }, [layout]);

  const toggle = (id: string) => {
    if (drag.current?.moved) return;
    const box = layout?.boxes.find((b) => b.id === id);
    if (box) anchor.current = { id, x: box.x, y: box.y };
    setCollapsed((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const allQuestions = useMemo(() => {
    const ids: string[] = [];
    const walk = (node: TreeNode | null, depth: number) => {
      if (!node || node.kind === 'outcome') return;
      if (depth > 0) ids.push(node.id);
      node.branches.forEach((b) => walk(b.child, depth + 1));
    };
    walk(tree, 0);
    return ids;
  }, [tree]);

  const [hover, setHover] = useState<string | null>(null);
  // the path from the root to what the pointer is on: a node id is the path of positions to it
  const hot = (id: string) => hover !== null && (hover === id || hover.startsWith(`${id}.`));

  if (parsed.error || !model) {
    return (
      <div ref={root} className={className} style={{ ...(THEME as CSSProperties), ...frame, ...style, padding: 16 }} data-dmn-tree="error">
        This file cannot be shown as a decision tree: {parsed.error ?? 'no DMN'}.
      </div>
    );
  }

  const ruleChanges = decision ? (changes?.[decision.id] ?? {}) : {};
  return (
    <div ref={root} className={className} style={{ ...(THEME as CSSProperties), ...frame, height, ...style }} data-dmn-tree={decision?.id ?? ''}>
      <div style={bar}>
        {ordered.length > 1 &&
          ordered.map((d) => (
            <button key={d.id} type="button" onClick={() => choose(d.id)} style={d.id === decision?.id ? chipOn : chip} data-dmn-tree-decision={d.id} aria-pressed={d.id === decision?.id}>
              {d.name}
            </button>
          ))}
        <span style={{ flexGrow: 1 }} />
        {allQuestions.length > 0 && (
          <>
            <button type="button" style={tool} onClick={() => setCollapsed(new Set())} title="Open every branch">
              Expand all
            </button>
            <button type="button" style={tool} onClick={() => setCollapsed(new Set(allQuestions))} title="Fold every branch below the first question">
              Collapse
            </button>
          </>
        )}
        <button type="button" style={tool} onClick={() => zoom(1 / 1.2)} aria-label="Zoom out">
          −
        </button>
        <button type="button" style={tool} onClick={() => zoom(1.2)} aria-label="Zoom in">
          +
        </button>
        <button type="button" style={tool} onClick={fit} data-dmn-tree-fit>
          Fit
        </button>
      </div>
      {decision && (
        <div style={caption}>
          <strong style={{ color: 'var(--dmn-tree-text)' }}>{decision.name}</strong>
          {decision.kind === 'table' && ` · ${decision.rules.length} rules, ${outcomes(tree).length} outcomes · ${readingRule(decision)}`}
          {decision.description && ` · ${decision.description}`}
        </div>
      )}
      <div ref={area} style={canvasArea} onWheel={onWheel} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerLeave={endDrag}>
        {!layout || !decision ? (
          <div style={{ padding: 16, color: 'var(--dmn-tree-muted)' }}>
            {!decision
              ? 'The file has no decision.'
              : decision.kind === 'expression'
                ? `${decision.name} is an expression, not a table: ${decision.expression}`
                : decision.kind === 'table'
                  ? `${decision.name} has no rules yet.`
                  : `${decision.name} is not a decision table.`}
          </div>
        ) : (
          <svg width="100%" height="100%" role="img" aria-label={`Decision tree of ${decision.name}`} style={{ display: 'block', cursor: 'grab', userSelect: 'none', touchAction: 'none' }}>
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`} fontFamily="var(--dmn-tree-font)">
              {layout.edges.map((edge, i) => {
                const on = path.has(edge.to) || hot(edge.to);
                const stroke = path.has(edge.to) ? 'var(--dmn-tree-accent)' : hot(edge.to) ? 'var(--dmn-tree-text)' : 'var(--dmn-tree-line)';
                const mid = (edge.x1 + edge.x2) / 2;
                const d =
                  edge.kind === 'branch' ? `M ${edge.x1} ${edge.y1} C ${mid} ${edge.y1}, ${mid} ${edge.y2}, ${edge.x2} ${edge.y2}` : `M ${edge.x1} ${edge.y1} L ${edge.x2} ${edge.y2}`;
                return <path key={i} d={d} fill="none" stroke={stroke} strokeWidth={on ? 2.2 : 1.4} strokeDasharray={edge.kind === 'else' ? '5 4' : undefined} />;
              })}
              {layout.edges
                .filter((edge) => edge.kind === 'else')
                .map((edge, i) => (
                  <text key={`else${i}`} x={edge.x1 + 8} y={(edge.y1 + edge.y2) / 2 + 4} fontSize={FONT.small} fontStyle="italic" fill="var(--dmn-tree-muted)">
                    otherwise
                  </text>
                ))}
              {layout.pills.map((pill, i) => {
                const on = path.has(pill.to);
                return (
                  <g key={i} onPointerEnter={() => setHover(pill.to)} onPointerLeave={() => setHover(null)}>
                    {pill.full && <title>{pill.full}</title>}
                    <rect x={pill.x} y={pill.y} width={pill.w} height={pill.h} rx={pill.h / 2} fill="var(--dmn-tree-pill-bg)" stroke={on ? 'var(--dmn-tree-accent)' : 'var(--dmn-tree-pill-border)'} strokeWidth={on ? 2 : 1} strokeDasharray={pill.otherwise ? '4 3' : undefined} />
                    <text x={pill.x + pill.w / 2} y={pill.y + pill.h / 2 + 4} textAnchor="middle" fontSize={FONT.small} fontStyle={pill.otherwise ? 'italic' : undefined} fill={pill.otherwise ? 'var(--dmn-tree-muted)' : 'var(--dmn-tree-text)'}>
                      {pill.text}
                    </text>
                  </g>
                );
              })}
              {layout.boxes.map((box) =>
                box.kind === 'question' ? (
                  <g key={box.id} data-dmn-tree-question={box.id} onPointerEnter={() => setHover(box.id)} onPointerLeave={() => setHover(null)} onClick={() => toggle(box.id)} style={{ cursor: 'pointer' }}>
                    <title>{box.folded ? 'Open this branch' : 'Fold this branch'}</title>
                    <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={8} fill="var(--dmn-tree-question-bg)" stroke={path.has(box.id) ? 'var(--dmn-tree-accent)' : box.sourceId ? 'var(--dmn-tree-link)' : 'var(--dmn-tree-question-border)'} strokeWidth={path.has(box.id) ? 2.2 : 1.3} />
                    <rect x={box.x} y={box.y + 6} width={3.5} height={box.h - 12} rx={2} fill={box.sourceId ? 'var(--dmn-tree-link)' : 'var(--dmn-tree-question-border)'} />
                    {box.lines.map((line, i) => (
                      <text
                        key={i}
                        x={box.x + 12}
                        y={box.y + 7 + (i + 1) * 17 - 4}
                        fontSize={line.role === 'title' ? FONT.size : FONT.small}
                        fontWeight={line.role === 'title' ? FONT.title : 400}
                        fill={line.role === 'note' ? 'var(--dmn-tree-link)' : 'var(--dmn-tree-text)'}
                        textDecoration={line.role === 'note' ? 'underline' : undefined}
                        data-dmn-tree-source={line.role === 'note' ? box.sourceId : undefined}
                        onClick={
                          line.role === 'note' && box.sourceId
                            ? (e) => {
                                e.stopPropagation();
                                if (!drag.current?.moved) choose(box.sourceId!);
                              }
                            : undefined
                        }
                      >
                        {line.text}
                      </text>
                    ))}
                    {box.folded ? (
                      <g>
                        <rect x={box.x + box.w - 9} y={box.y + box.h / 2 - 10} width={measureWith(family)(`+${box.folded}`, 11, 600) + 12} height={20} rx={10} fill="var(--dmn-tree-accent)" />
                        <text x={box.x + box.w - 3} y={box.y + box.h / 2 + 4} fontSize={11} fontWeight={600} fill="#fff">
                          +{box.folded}
                        </text>
                      </g>
                    ) : (
                      <text x={box.x + box.w - 13} y={box.y + box.h / 2 + 4} fontSize={12} fill="var(--dmn-tree-muted)">
                        ›
                      </text>
                    )}
                  </g>
                ) : (
                  <Outcome key={box.id} box={box} color={colorOf(box)} matched={path.has(box.id)} hot={hot(box.id)} change={box.ruleNumbers?.map((n) => ruleChanges[n]).find(Boolean)} onHover={setHover} />
                )
              )}
            </g>
          </svg>
        )}
      </div>
    </div>
  );
}

const plainAnswer = (value: string) => {
  const t = value.trim();
  return /^".*"$/.test(t) ? t.slice(1, -1) : t;
};

function Outcome({ box, color, matched, hot, change, onHover }: { box: Box; color: [string, string]; matched: boolean; hot: boolean; change?: 'ADDED' | 'CHANGED'; onHover: (id: string | null) => void }) {
  const mark = change === 'ADDED' ? 'var(--dmn-tree-added)' : change === 'CHANGED' ? 'var(--dmn-tree-changed)' : null;
  return (
    <g data-dmn-tree-outcome={box.ruleNumbers?.join(',')} data-dmn-tree-change={change} data-dmn-tree-matched={matched || undefined} onPointerEnter={() => onHover(box.id)} onPointerLeave={() => onHover(null)}>
      {box.lines.some((line) => line.full) && <title>{box.lines.map((line) => line.full ?? line.text).join('\n')}</title>}
      {matched && <rect x={box.x - 4} y={box.y - 4} width={box.w + 8} height={box.h + 8} rx={11} fill="none" stroke="var(--dmn-tree-accent)" strokeWidth={2.5} />}
      <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={8} fill={color[0]} stroke={mark ?? color[1]} strokeWidth={mark || hot ? 2.2 : 1.2} strokeDasharray={mark ? '6 3' : undefined} />
      {box.lines.map((line, i) => (
        <text key={i} x={box.x + 12} y={box.y + 7 + (i + 1) * 17 - 4} fontSize={line.role === 'title' ? FONT.size : FONT.small} fontWeight={line.role === 'title' ? FONT.title : 400} fill={line.role === 'note' ? 'var(--dmn-tree-muted)' : 'var(--dmn-tree-text)'}>
          {line.text}
        </text>
      ))}
      {mark && (
        <g>
          <rect x={box.x + box.w - (change === 'ADDED' ? 34 : 58) - 8} y={box.y - 9} width={change === 'ADDED' ? 34 : 58} height={18} rx={9} fill={mark} />
          <text x={box.x + box.w - (change === 'ADDED' ? 34 : 58) - 1} y={box.y + 4} fontSize={10.5} fontWeight={600} fill="#fff">
            {change === 'ADDED' ? 'new' : 'changed'}
          </text>
        </g>
      )}
    </g>
  );
}

const frame: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  minHeight: 240,
  background: 'var(--dmn-tree-bg)',
  color: 'var(--dmn-tree-text)',
  fontFamily: 'var(--dmn-tree-font)',
  fontSize: 13,
  boxSizing: 'border-box'
};
const bar: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '8px 12px 4px' };
const caption: CSSProperties = { padding: '2px 12px 8px', color: 'var(--dmn-tree-muted)', fontSize: 12.5, lineHeight: 1.4 };
const canvasArea: CSSProperties = { flexGrow: 1, minHeight: 0, overflow: 'hidden', position: 'relative' };
const chip: CSSProperties = {
  fontFamily: 'inherit',
  fontSize: 12.5,
  fontWeight: 400,
  padding: '4px 12px',
  borderRadius: 16,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: 'var(--dmn-tree-pill-border)',
  background: 'var(--dmn-tree-pill-bg)',
  color: 'var(--dmn-tree-text)',
  cursor: 'pointer'
};
const chipOn: CSSProperties = { ...chip, background: 'var(--dmn-tree-accent)', borderColor: 'var(--dmn-tree-accent)', color: '#fff', fontWeight: 600 };
const tool: CSSProperties = { ...chip, borderRadius: 6, padding: '3px 9px', minWidth: 30 };
