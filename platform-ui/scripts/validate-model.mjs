// Validates BPMN files from the command line with the same checks the process editor shows analysts.
//   npm run validate -- ../usecases/client-onboarding/bpmn/kyc-review.bpmn20.xml [more files]
// Uses the running engine (connectors, agents, deployed models) when it is up, otherwise what ships
// in usecases/ and the connector beans declared in engine-service. Exit code 1 when any error is found.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { createServer } from 'vite';
import { BpmnModdle } from 'bpmn-moddle';

const uiDir = resolve(import.meta.dirname, '..');
const root = resolve(uiDir, '..');
const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: npm run validate -- <file.bpmn20.xml> [...]');
  process.exit(2);
}

const ENGINE = process.env.ENGINE_URL ?? 'http://localhost:8080';
const fetchJson = async (path) => {
  try {
    const res = await fetch(`${ENGINE}${path}`, { signal: AbortSignal.timeout(2000) });
    return res.ok ? res.json() : null;
  } catch {
    return null;
  }
};

/** Keys of every model shipped in usecases/, so validation works without a running engine */
function localKeys() {
  const decisionKeys = new Set();
  const processKeys = new Set();
  const formKeys = new Set();
  const usecases = join(root, 'usecases');
  for (const uc of readdirSync(usecases, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const dir = join(usecases, uc.name);
    const list = (sub, ext) => (existsSync(join(dir, sub)) ? readdirSync(join(dir, sub)).filter((f) => f.endsWith(ext)).map((f) => join(dir, sub, f)) : []);
    for (const f of list('dmn', '.dmn')) {
      for (const m of readFileSync(f, 'utf8').matchAll(/<decision\s[^>]*\bid="([^"]+)"/g)) decisionKeys.add(m[1]);
    }
    for (const f of list('bpmn', '.xml')) {
      for (const m of readFileSync(f, 'utf8').matchAll(/<process\s[^>]*\bid="([^"]+)"/g)) processKeys.add(m[1]);
    }
    for (const f of list('forms', '.json')) formKeys.add(JSON.parse(readFileSync(f, 'utf8')).key);
  }
  const connectorNames = new Set();
  const javaDir = join(root, 'engine-service/src/main/java');
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).forEach((d) => {
      const p = join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (p.endsWith('.java')) for (const m of readFileSync(p, 'utf8').matchAll(/@Component\("(\w+)"\)/g)) connectorNames.add(m[1]);
    });
  if (existsSync(javaDir)) walk(javaDir);
  const agentTopics = new Set();
  const yml = join(root, 'engine-service/src/main/resources/application.yml');
  if (existsSync(yml)) for (const m of readFileSync(yml, 'utf8').matchAll(/topic:\s*(\S+)/g)) agentTopics.add(m[1]);
  return { decisionKeys, processKeys, connectorNames, agentTopics, formKeys };
}

async function context() {
  const ctx = localKeys();
  const [connectors, agents, models] = await Promise.all([fetchJson('/api/catalog/connectors'), fetchJson('/api/catalog/agents'), fetchJson('/api/models')]);
  const live = connectors !== null;
  if (connectors) connectors.forEach((c) => ctx.connectorNames.add(c.name));
  if (agents) agents.forEach((a) => ctx.agentTopics.add(a.topic));
  if (models) models.forEach((m) => (m.type === 'DMN' ? ctx.decisionKeys : m.type === 'BPMN' ? ctx.processKeys : new Set()).add(m.key));
  return { ctx, live };
}

// The editor's validator is TypeScript; Vite loads it for us without a build step
const vite = await createServer({ root: uiDir, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { validateDefinitions } = await vite.ssrLoadModule('/src/modeler/validate.ts');
const flowable = JSON.parse(readFileSync(join(uiDir, 'src/modeler/flowable-moddle.json'), 'utf8'));
const moddle = new BpmnModdle({ flowable });
const { ctx, live } = await context();
console.log(live ? `checking against the running engine at ${ENGINE}` : 'engine not running: checking against the files in the repository');

let errors = 0;
for (const file of files) {
  const path = resolve(process.cwd(), file);
  console.log(`\n${relative(root, path)}`);
  let problems;
  try {
    const { rootElement, warnings } = await moddle.fromXML(readFileSync(path, 'utf8'));
    warnings.forEach((w) => console.log(`  warn  ${w.message ?? w}`));
    problems = validateDefinitions(rootElement, ctx);
  } catch (e) {
    console.log(`  error cannot parse: ${e.message}`);
    errors += 1;
    continue;
  }
  if (problems.length === 0) console.log('  ok    no problems found');
  for (const p of problems) {
    console.log(`  ${p.level === 'error' ? 'error' : 'warn '} ${p.message}`);
    if (p.level === 'error') errors += 1;
  }
}
await vite.close();
process.exit(errors ? 1 : 0);
