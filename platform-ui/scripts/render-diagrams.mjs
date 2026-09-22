// Renders every BPMN model in usecases/ to docs/img/<process>.svg (and .png) using the bpmn-js viewer,
// so documentation shows the same pictures analysts see in the editor. Run: npm run diagrams
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, join, basename } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '../..');
const outDir = join(root, 'docs', 'img');
mkdirSync(outDir, { recursive: true });

const models = readdirSync(join(root, 'usecases'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) => {
    const dir = join(root, 'usecases', d.name, 'bpmn');
    return readdirSync(dir).map((f) => join(dir, f));
  });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 700 }, deviceScaleFactor: 2 });
await page.setContent('<!doctype html><html><body style="margin:0;background:#fff"><div id="canvas" style="width:1600px;height:700px"></div></body></html>');
await page.addScriptTag({ path: join(root, 'platform-ui/node_modules/bpmn-js/dist/bpmn-viewer.development.js') });
await page.addStyleTag({ path: join(root, 'platform-ui/node_modules/bpmn-js/dist/assets/diagram-js.css') });
await page.addStyleTag({ path: join(root, 'platform-ui/node_modules/bpmn-js/dist/assets/bpmn-js.css') });
// The icon font must load from the same origin as the page; inline it as a data URL instead
const fontCss = readFileSync(join(root, 'platform-ui/node_modules/bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css'), 'utf8');
await page.addStyleTag({ content: fontCss });

for (const file of models) {
  const xml = readFileSync(file, 'utf8');
  const name = basename(file).replace('.bpmn20.xml', '');
  const svg = await page.evaluate(async (xml) => {
    document.getElementById('canvas').innerHTML = '';
    const viewer = new BpmnJS({ container: '#canvas' });
    await viewer.importXML(xml);
    viewer.get('canvas').zoom('fit-viewport');
    const { svg } = await viewer.saveSVG();
    return svg;
  }, xml);
  writeFileSync(join(outDir, `${name}.svg`), svg);
  await page.locator('#canvas').screenshot({ path: join(outDir, `${name}.png`) });
  console.log('rendered', name);
}
await browser.close();
