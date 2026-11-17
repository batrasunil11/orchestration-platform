// @orchestration/dmn-tree: any DMN file as decision trees.
//
//   import { DmnDecisionTree } from '@orchestration/dmn-tree';
//   <div style={{ height: 600 }}><DmnDecisionTree xml={dmnXml} /></div>
//
// Without React: parseDmn(xml) reads the file, buildTree(decision) gives the tree of one table,
// layoutTree(...) its positions, for drawing it any other way.
export { DmnDecisionTree, THEME, type DmnDecisionTreeProps } from './DmnDecisionTree';
export { parseDmn, sourceOf, topDecisions, type DmnColumn, type DmnDecision, type DmnModel, type DmnRule } from './dmn';
export { buildTree, isCollecting, isOrdered, outcomes, pathTo, readable, readingRule, shown, type Branch, type OutcomeNode, type QuestionNode, type TreeNode } from './tree';
export { layoutTree, type Box, type Edge, type Layout, type Measure, type Pill } from './layout';
