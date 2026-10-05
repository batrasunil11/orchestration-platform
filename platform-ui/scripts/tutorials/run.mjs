// Records tutorial videos from the running platform.
//   npm run tutorial -- 02-forms        one tutorial
//   npm run tutorials                   all of them
// Output: docs/videos/<name>.mp4 (+ .json with the narration) and docs/videos/index.html.
// Needs the engine and the UI dev server (scripts/dev.ps1 start), the demo models deployed, ffmpeg, and
// Python with edge-tts for the voice (falls back to the Windows voice).
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { writeIndex } from './lib/recorder.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const all = readdirSync(here).filter((f) => /^\d\d-.*\.mjs$/.test(f)).sort();
const files = wanted.length ? all.filter((f) => wanted.some((w) => f.startsWith(w))) : all;
if (!files.length) {
  console.log(`No tutorial matches ${wanted.join(', ')}. Available: ${all.map((f) => f.replace('.mjs', '')).join(', ')}`);
  process.exit(1);
}
let failed = 0;
for (const file of files) {
  const mod = await import(pathToFileURL(join(here, file)).href);
  try {
    await mod.default.record();
  } catch (e) {
    failed++;
    console.log(`${file}: FAILED ${e.message.split('\n')[0]}`);
  } finally {
    await mod.cleanup?.().catch(() => {});
  }
}
writeIndex();
console.log(`${files.length - failed} of ${files.length} tutorial(s) recorded; see docs/videos/index.html`);
process.exit(failed ? 1 : 0);
