// The shapes the engine and the platform answer with. Shared by every library and by the platform's screens.

/* ------------------------------ engine: tasks and cases ------------------------------ */

export interface EngineTask {
  id: string;
  name: string;
  description: string | null;
  createTime: string;
  dueDate: string | null;
  priority: number;
  formKey: string | null;
  assignee: string | null;
  processInstanceId: string;
  processDefinitionId: string;
  taskDefinitionKey: string;
  tenantId?: string;
}

export interface EngineVariable {
  name: string;
  type: string;
  value: unknown;
  scope?: string;
}

export interface ProcessInstance {
  id: string;
  processDefinitionId: string;
  processDefinitionName: string | null;
  businessKey: string | null;
  startTime: string;
  ended: boolean;
  suspended: boolean;
  tenantId?: string;
}

export interface HistoricProcessInstance {
  id: string;
  processDefinitionId: string;
  processDefinitionName: string | null;
  startTime: string;
  endTime: string | null;
  durationInMillis: number | null;
}

export interface HistoricTask {
  id: string;
  name: string;
  startTime: string;
  endTime: string | null;
  dueDate: string | null;
  durationInMillis: number | null;
  processDefinitionId: string;
  assignee?: string | null;
  processInstanceId?: string;
}

/** A case (process instance) from history: running or finished, with its variables */
export interface HistoricCase {
  id: string;
  businessKey: string | null;
  processDefinitionId: string;
  processDefinitionName: string | null;
  startTime: string;
  endTime: string | null;
  durationInMillis: number | null;
  deleteReason: string | null;
  superProcessInstanceId: string | null;
  variables: EngineVariable[];
  tenantId?: string;
}

export interface HistoricActivity {
  id: string;
  activityId: string;
  activityName: string | null;
  activityType: string;
  processInstanceId: string;
  taskId: string | null;
  assignee: string | null;
  startTime: string;
  endTime: string | null;
  durationInMillis: number | null;
  calledProcessInstanceId: string | null;
}

export interface ProcessDefinition {
  id: string;
  key: string;
  name: string | null;
  version: number;
  tenantId?: string;
}

export interface IdentityLink {
  type: string;
  group: string | null;
  user: string | null;
}

/** The engine behind the platform API and the case actions it has; a screen hides what is false */
export interface EngineInfo {
  engine: string;
  version: string;
  suspend: boolean;
  move: boolean;
  deleteHistory: boolean;
  projects: boolean;
}

export interface Page<T> {
  data: T[];
  total: number;
}

/* ------------------------------ platform: models and forms ------------------------------ */

export type ModelType = 'BPMN' | 'DMN' | 'CMMN' | 'FORM' | 'DASHBOARD';

export interface ModelVersion {
  id: string;
  key: string;
  type: ModelType;
  name: string;
  version: number;
  fileName: string;
  deploymentId: string;
  status: string;
  author: string | null;
  createdAt: string;
  project?: string;
}

export interface CellChange {
  decisionId: string;
  rule: number;
  column: string;
  from: string;
  to: string;
}

export interface DecisionTestCase {
  name: string;
  inputs: Record<string, unknown>;
  expected: Record<string, unknown>;
}

export interface DecisionTestResult {
  name: string;
  passed: boolean;
  actual: Record<string, unknown>;
  error: string | null;
}

export interface WorkingCopy {
  status: 'DRAFT' | 'DEPLOYED';
  version: number;
  xml: string;
}

export interface StartForm {
  processKey: string;
  processName: string | null;
  formKey: string;
}

/** A form as the designer publishes it and the renderer shows it: JSON Schema plus a UI schema with the layout */
export interface FormDefinition {
  key: string;
  title: string;
  /** Set on start forms: the process this form starts */
  processKey?: string;
  /** Case data shown read-only above the form */
  context: string[];
  schema: Record<string, unknown>;
  uiSchema: Record<string, unknown>;
}

export interface StoredForm extends FormDefinition {
  version: number;
}

/* ------------------------------ platform: data sources and connectors ------------------------------ */

export interface LookupInfo {
  name: string;
  label: string;
  description: string;
  hierarchical: boolean;
  /** Placeholders of the URL a control must fill from the case, for example ["clientId"] */
  parameters: string[];
  /** built-in, config (application.yml) or saved (the Data sources screen) */
  source: 'built-in' | 'config' | 'saved';
  editable: boolean;
  kind: 'static' | 'rest';
}

export interface LookupValue {
  value: string;
  label?: string | null;
  parent?: string | null;
}

/** A definition as the Data sources screen edits it (see LookupDefinition in the engine) */
export interface LookupDefinition {
  name: string;
  label?: string | null;
  description?: string | null;
  kind: 'static' | 'rest';
  hierarchical?: boolean;
  values?: LookupValue[];
  url?: string | null;
  method?: string | null;
  headers?: Record<string, string>;
  body?: string | null;
  itemsPath?: string | null;
  valueField?: string | null;
  labelField?: string | null;
  parentField?: string | null;
  cacheSeconds?: number | null;
  source?: string;
}

export interface LookupEntry {
  value: string;
  label: string;
  parent: string | null;
  /** The whole record the API returned */
  data: Record<string, unknown>;
}

export interface LookupPreview {
  entries: LookupEntry[];
  count: number;
  raw: string | null;
  keys: string[];
  requestUrl: string | null;
  error: string | null;
}

export interface LookupQuery {
  q?: string;
  parent?: string;
  values?: string[];
  limit?: number;
  /** Every entry of a hierarchy at once */
  all?: boolean;
  /** Values for the URL's placeholders */
  params?: Record<string, string>;
}

export interface HttpConnectorDefinition {
  name: string;
  label: string;
  description?: string;
  method: string;
  /** Template: {field} is case data (URL-encoded), {self} this engine, {env:NAME} a secret */
  url: string;
  headers: Record<string, string>;
  body?: string;
  /** case data field <- dotted path into the reply ("", "." = the whole reply, "[0].name" indexes arrays) */
  writes: Record<string, string>;
  timeoutSeconds?: number;
  /** fail: raise CONNECTOR_FAILED (a model can catch it); skip: write nothing and go on */
  onError: 'fail' | 'skip';
  source?: 'config' | 'saved';
}

export interface ConnectorPreview {
  url: string;
  reply: unknown;
  writes: Record<string, unknown>;
  error?: string;
}

export interface ConnectorInfo {
  name: string;
  label: string;
  reads: string[];
  writes: string[];
  /** java: a class provided by developers (called by bean name); http: defined under Data → Connectors */
  kind?: 'java' | 'http';
}

export interface AgentInfo {
  topic: string;
  label: string;
  description: string;
  reads: string[];
  writes: string[];
}

/* ------------------------------ platform: files, people, projects ------------------------------ */

export interface StoredFile {
  fileId: string;
  name: string;
  size: number;
  contentType: string;
  /** Relative URL that serves the bytes (inline for PDFs and images, a download otherwise) */
  url: string;
  uploadedAt?: string;
}

export interface DirectoryGroup {
  id: string;
  label: string;
  description?: string;
}

export type Role = 'viewer' | 'rules' | 'author' | 'admin';

export interface DirectoryUser {
  id: string;
  name: string;
  email?: string;
  title?: string;
  groups: string[];
  supervisor?: boolean;
  role?: Role;
}

export interface Directory {
  groups: DirectoryGroup[];
  users: DirectoryUser[];
}

export interface Project {
  key: string;
  name: string;
  description?: string | null;
  createdBy?: string | null;
  createdAt?: string;
}

/** A variable seen in recent cases of a process, with a sample value */
export interface ObservedVariable {
  name: string;
  type: string;
  seenIn: number;
  cases: number;
  sample: unknown;
  lastSeen: string | null;
}

/* ------------------------------ platform: dashboard settings ------------------------------ */

export type DashboardTemplate = 'work' | 'cases' | 'operations' | 'team' | 'analytics';

/** A column of the case grid: a case data field and how to show it */
export interface DashboardColumn {
  field: string;
  label?: string;
  type?: 'text' | 'number' | 'amount' | 'date' | 'dateTime' | 'boolean';
}

/** A status of the process in business words, decided by the step the case is on or a value in its data */
export interface DashboardStatus {
  id: string;
  label: string;
  colour?: 'default' | 'primary' | 'secondary' | 'info' | 'success' | 'warning' | 'error';
  when: { steps?: string[]; variable?: { name: string; equals: unknown } };
}

/** A filter offered above the case grid */
export interface DashboardFilter {
  field: string;
  label?: string;
  type?: 'text' | 'choice' | 'number' | 'boolean';
  /** choice: the values offered; left out, the values seen in the cases are offered */
  options?: { value: string; label?: string }[];
}

export interface DashboardChart {
  /** outcome: counts of a case data field's values; the others need no field */
  kind: 'queue' | 'step' | 'status' | 'throughput' | 'cycleTime' | 'outcome';
  field?: string;
  label?: string;
}

/** Everything a dashboard needs to know about a process beyond what the engine tells it */
export interface DashboardConfig {
  kind: 'dashboard';
  processKey: string;
  title?: string;
  /** Case data fields tried in order for a case's subject */
  subject: string[];
  columns: DashboardColumn[];
  statuses: DashboardStatus[];
  filters: DashboardFilter[];
  charts?: DashboardChart[];
  defaultTemplate?: DashboardTemplate;
  version?: number;
}
