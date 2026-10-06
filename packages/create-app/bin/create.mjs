#!/usr/bin/env node
// Creates an application from the template: npx create-orchestration-app my-app [--name "My app"] [--port 5175]
// Copies template/ into the directory, fills in the name and port, and prints what to do next.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const template = fileURLToPath(new URL('../template/', import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
};

if (args.includes('--check')) {
  // used by `npm test`: the template is complete
  const required = ['package.json', 'index.html', 'vite.config.ts', 'tsconfig.json', 'src/main.tsx', 'src/App.tsx', 'src/app.config.ts', 'src/platform.tsx', 'src/theme.ts'];
  const missing = required.filter((f) => !existsSync(join(template, f)));
  if (missing.length) {
    console.error('template is missing', missing.join(', '));
    process.exit(1);
  }
  console.log(`template ok (${walk(template).length} files)`);
  process.exit(0);
}

const target = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1]?.startsWith('--') !== true);
if (!target) {
  console.log('Usage: create-orchestration-app <directory> [--name "My app"] [--port 5175] [--engine http://localhost:8080] [--project demo]');
  process.exit(1);
}
const dir = resolve(target);
const name = flag('--name', basename(dir).replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
const port = flag('--port', '5175');
const engine = flag('--engine', 'http://localhost:8080');
const project = flag('--project', 'demo');
const packageName = basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, '-');

if (existsSync(dir) && readdirSync(dir).length) {
  console.error(`${dir} exists and is not empty`);
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
cpSync(template, dir, { recursive: true });
for (const file of walk(dir)) {
  if (!/\.(json|html|ts|tsx|md|mjs)$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  const filled = text.replaceAll('__APP_NAME__', name).replaceAll('__PACKAGE_NAME__', packageName).replaceAll('__PORT__', port).replaceAll('__ENGINE_URL__', engine).replaceAll('__PROJECT__', project);
  if (filled !== text) writeFileSync(file, filled);
}

console.log(`
Created ${name} in ${dir}

Next:
  cd ${target}
  npm install              # inside this repository the @orchestration packages come from the workspace;
                           # elsewhere install their tarballs first: npm install ../path/orchestration-client-0.1.0.tgz ...
  npm run dev              # http://localhost:${port}, proxying the engine at ${engine}

Then edit src/app.config.ts: which processes to show, with which dashboard template, and who the user is.
`);

function walk(root) {
  return readdirSync(root).flatMap((f) => {
    const p = join(root, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
