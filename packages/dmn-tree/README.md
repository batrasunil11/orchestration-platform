# @orchestration/dmn-tree

Any DMN file as decision trees. Each decision table is drawn as the questions it asks, branching on the
conditions of its rules and ending in the outcomes. Plain React and SVG: no UI library, no DMN library,
no server. It reads the DMN XML in the browser.

```tsx
import { DmnDecisionTree } from '@orchestration/dmn-tree';

<div style={{ height: 600 }}>
  <DmnDecisionTree xml={dmnXml} />
</div>
```

## What it shows

- **One decision at a time**, with a chip per decision of the file, the final answer first. A question whose
  value is another decision's answer says "from <that decision>"; clicking it opens that decision's tree.
- **Conditions in words**: `"EMIR","MAS"` is "EMIR or MAS", `[25..50)` is "25 to under 50", `>= 150000000`
  is "at least 150,000,000". Anything it does not recognise is shown as written.
- **Outcomes** with every output, the rule's annotation (for example the clause it comes from), and one
  colour per distinct answer.
- **How to read it**, in one line taken from the table's hit policy ("Take the first branch that fits, top
  to bottom", "Every branch that fits contributes", ...).
- Zoom (buttons, or Ctrl + wheel), pan (drag, or wheel), fit, fold a branch by clicking its question,
  expand and collapse all.

## The tree says what the table says

| Hit policy | How branches are formed |
|---|---|
| FIRST, RULE ORDER | Rule order is kept: only neighbouring rules with the same condition share a branch. The last "any" is drawn as *otherwise*; when it leads to a further question that question goes below, so the table reads as an if / else-if ladder. An "any" higher up stays where it is. |
| UNIQUE, ANY, PRIORITY, COLLECT, OUTPUT ORDER | Rules with the same condition share a branch wherever they stand; "any" comes last. |
| COLLECT, RULE ORDER, OUTPUT ORDER | Rules that end at the same place are all kept in the outcome. |

A column no rule of a branch cares about is not asked on that branch. A decision that is a literal
expression, or has no rules, shows a line saying so instead of a tree.

## Props

| Prop | Meaning |
|---|---|
| `xml` | the DMN file (or give `model`, from `parseDmn`) |
| `decisionId`, `onDecisionChange` | the decision shown; leave out to let the component keep it |
| `highlight` | `{ [decisionId]: ruleNumbers }`: the rules a case matched; their outcomes and the path to them are emphasised |
| `changes` | `{ [decisionId]: { [ruleNumber]: 'ADDED' \| 'CHANGED' } }`: marks on outcomes, for comparing versions |
| `height`, `style`, `className` | the frame; give it a height |

## Look

Colours and font are CSS variables on the component's root (`THEME` lists them with their defaults). Set
them on an ancestor to match a design system:

```css
.rules { --dmn-tree-font: "Aura Sans", sans-serif; --dmn-tree-accent: #005daa; --dmn-tree-bg: #fff; }
```

## Without React

```ts
import { parseDmn, buildTree, layoutTree, readable } from '@orchestration/dmn-tree';

const model = parseDmn(xml);                 // decisions, columns, rules, which decision needs which
const tree = buildTree(model.decisions[0]);  // questions, branches, outcomes
```

`parseDmn` uses the browser's `DOMParser`; elsewhere pass one (`parseDmn(xml, new JSDOM().window.DOMParser())`).
It matches elements by local name, so DMN 1.1 to 1.5 and files from Camunda, Flowable or other tools read alike.

## In this platform

Policies > a policy > **Decision tree**, and Rules > **Decision tree** for the table open in the editor.
`src/tree.test.ts` turns every DMN file under `usecases/` into a tree and checks one outcome per rule and a
layout without overlaps.
