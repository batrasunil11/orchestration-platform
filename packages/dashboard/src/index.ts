// @orchestration/dashboard: dashboards over the platform's processes for any React application.
//
//   <PlatformProvider client={client}>
//     <ProcessDashboard processKey="creditAssessment" template="operations" />
//     <WorkInbox />
//   </PlatformProvider>
//
// Templates arrange blocks; the blocks (CaseGrid, TaskGrid, StatTiles, the charts, CaseDetail) are
// exported too, with the hook that feeds them, so an application can compose its own page.
// Import the stylesheet once: import '@orchestration/dashboard/style.css'.
export { ProcessDashboard, TemplatePicker, type ProcessDashboardProps } from './ProcessDashboard';
export { WorkInbox, type WorkInboxProps } from './WorkInbox';
export { CaseGrid, type CaseGridProps } from './CaseGrid';
export { TaskGrid, taskRows, scopeRows, type TaskGridProps, type TaskRow, type TaskScope } from './TaskGrid';
export { CaseDetail, type CaseDetailProps } from './CaseDetail';
export { CaseDetailDrawer, type CaseDetailDrawerProps } from './CaseDetailDrawer';
export { CaseDiagram } from './CaseDiagram';
export { StatTile, StatTiles, ChartCard, BarsChart, ThroughputChart, SlaChart } from './blocks';
export { useProcessSnapshot, processOptions, personName, type Snapshot, type SnapshotState, type SnapshotOptions } from './snapshot';
export { useViewer, EVERYONE, type Viewer } from './viewer';
export * from './caseModel';
export * from './config';
export * from './stats';
export { gridTheme, formatDuration, cellText, when, relative } from './grid';
