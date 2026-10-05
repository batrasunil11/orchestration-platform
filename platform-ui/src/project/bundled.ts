// The demo use cases ship with the platform and belong to the demo project only. Another project starts
// empty: its editors open on a starting point instead, and its lists fall back to nothing.
import { DEFAULT_PROJECT, type FormDefinition } from '@orchestration/client';
import { client } from '../client';
import { decisionTemplate, processTemplate } from '../modeler/templates';

export const inDemoProject = () => client.project === DEFAULT_PROJECT;

const NONE: never[] = [];

/** The bundled items in the demo project, nothing elsewhere (a stable empty array, safe as a hook dependency) */
export const demoOnly = <T>(items: T[]): T[] => (inDemoProject() ? items : NONE);

/** The bundled models in the demo project; in another project one starting point, so an empty project still opens an editor */
export const bundledOr = <T>(bundled: T[], starter: () => T): T[] => (inDemoProject() ? bundled : [starter()]);

const STARTER_HINT = 'A starting point for this project: rename it with New, import a file, or pick a model once some are deployed.';

export const starterProcess = () => ({ key: 'untitledProcess', name: 'Untitled process', fileName: 'untitledProcess.bpmn20.xml', xml: processTemplate('human', 'untitledProcess', 'Untitled process'), hint: STARTER_HINT });

export const starterDecision = () => ({ key: 'untitledTable', name: 'Untitled rules table', fileName: 'untitledTable.dmn', xml: decisionTemplate('untitledTable', 'Untitled rules table'), tests: [], hint: STARTER_HINT });

export const starterFormDefinition = (): FormDefinition => ({ key: 'untitledForm', title: 'Untitled form', context: [], schema: { type: 'object', properties: {} }, uiSchema: {} });

const STARTER_KEYS = new Set(['untitledProcess', 'untitledTable', 'untitledForm']);

/** Whether a model is one of the starting points above (never something to prefer over a real model) */
export const isStarter = (m: { key: string; status?: string }) => STARTER_KEYS.has(m.key) && (m.status === undefined || m.status === 'file');
