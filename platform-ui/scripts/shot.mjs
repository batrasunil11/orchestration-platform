// Takes a screenshot of a platform page: node scripts/shot.mjs /p/demo/models shots/x.png [persona-id]
import { chromium } from 'playwright';

const [path = '/p/demo/inbox', out = 'shots/shot.png', persona] = process.argv.slice(2);
const base = process.env.UI_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
if (persona) await page.addInitScript((id) => window.sessionStorage.setItem('platform.persona', id), persona);
await page.goto(base + (path.startsWith('/') ? path : '/' + path), { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.screenshot({ path: out });
console.log(`saved ${out}; url now ${page.url()}; console errors: ${errors.length}`);
errors.slice(0, 5).forEach((e) => console.log('  ', e.slice(0, 300)));
await browser.close();
