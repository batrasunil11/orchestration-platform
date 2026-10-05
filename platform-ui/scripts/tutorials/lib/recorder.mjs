// Records a tutorial: a headless browser at 1080p drives the platform step by step, a caption bar and a
// highlighted cursor are drawn into the page, every step is narrated (text to speech) and the pieces are
// assembled into one mp4 with ffmpeg. A tutorial is a list of steps { say, caption?, run }: `say` is read
// aloud and shown as the caption (unless `caption` says otherwise), `run` drives the page while it plays.
//
// Prerequisites: the engine and the UI dev server running (scripts/dev.ps1 start), ffmpeg on the PATH,
// Python with edge-tts (`pip install edge-tts`) for the voice; without it the Windows voice (SAPI) is used.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

export const BASE = process.env.UI_URL ?? 'http://localhost:5173';
const VOICE = process.env.TUTORIAL_VOICE ?? 'en-GB-RyanNeural';
const OUT_DIR = resolve(process.env.TUTORIAL_OUT ?? '../docs/videos');
const SIZE = { width: 1920, height: 1080 };

/** Speech for one step: an mp3 file and its length in seconds */
async function narrate(text, file) {
  const edge = spawnSync('python', ['-c', `import asyncio, edge_tts, sys\nasync def m():\n    await edge_tts.Communicate(sys.argv[1], sys.argv[2], rate='-5%').save(sys.argv[3])\nasyncio.run(m())`, text, VOICE, file], { encoding: 'utf8' });
  if (edge.status !== 0 || !existsSync(file)) {
    // fallback: the Windows voice, to wav then mp3
    const wav = file.replace(/\.mp3$/, '.wav');
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = -1; $s.SetOutputToWaveFile('${wav.replace(/'/g, "''")}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose()`;
    spawnSync('powershell', ['-NoProfile', '-Command', ps], { input: text, encoding: 'utf8' });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-q:a', '4', file]);
    rmSync(wav, { force: true });
  }
  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return Number(probe.trim());
}

/** The caption bar and cursor dot drawn into the page (survives navigation within the SPA) */
const OVERLAY = `
(() => {
  // as an init script this runs before the document has a body: wait for it
  if (!document.body) { document.addEventListener('DOMContentLoaded', () => { eval(window.__tutOverlaySource); }); return; }
  if (document.getElementById('tut-caption')) return;
  const style = document.createElement('style');
  style.textContent = \`
    #tut-caption { position: fixed; left: 50%; bottom: 36px; transform: translateX(-50%); max-width: 1500px; padding: 14px 26px; border-radius: 12px;
      background: rgba(17, 24, 39, 0.88); color: #fff; font: 500 26px/1.35 "Segoe UI", Roboto, sans-serif; letter-spacing: 0.1px; z-index: 2147483000;
      box-shadow: 0 8px 30px rgba(0,0,0,0.35); transition: opacity .25s; pointer-events: none; text-align: center; }
    #tut-caption:empty { opacity: 0; }
    #tut-cursor { position: fixed; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%; border: 3px solid #f59e0b; background: rgba(245, 158, 11, 0.25);
      z-index: 2147483001; pointer-events: none; transition: left .12s, top .12s, transform .12s; left: -100px; top: -100px; }
    #tut-cursor.click { transform: scale(0.6); background: rgba(245, 158, 11, 0.7); }
    #tut-title { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; background: #0f2a5a; color: #fff;
      font-family: "Segoe UI", Roboto, sans-serif; z-index: 2147483002; transition: opacity .4s; }
    #tut-title h1 { font-size: 64px; margin: 0; font-weight: 600; } #tut-title p { font-size: 30px; margin: 0; opacity: .85; }
  \`;
  document.head.appendChild(style);
  const cap = document.createElement('div'); cap.id = 'tut-caption'; document.body.appendChild(cap);
  const cur = document.createElement('div'); cur.id = 'tut-cursor'; document.body.appendChild(cur);
  window.__tut = {
    caption: (t) => { cap.textContent = t; },
    cursor: (x, y) => { cur.style.left = x + 'px'; cur.style.top = y + 'px'; },
    click: () => { cur.classList.add('click'); setTimeout(() => cur.classList.remove('click'), 220); },
    title: (h, p) => { const t = document.createElement('div'); t.id = 'tut-title'; t.innerHTML = '<h1></h1><p></p>'; t.querySelector('h1').textContent = h; t.querySelector('p').textContent = p; document.body.appendChild(t); },
    untitle: () => { const t = document.getElementById('tut-title'); if (t) { t.style.opacity = '0'; setTimeout(() => t.remove(), 450); } }
  };
})();`;

export class Tutorial {
  constructor(name, { title, subtitle }) {
    this.name = name;
    this.title = title;
    this.subtitle = subtitle;
    this.steps = [];
    this.work = join(OUT_DIR, '.work', name);
  }

  /** A narrated step: `say` is spoken (and captioned); `run(page, t)` acts meanwhile */
  step(say, run, { caption } = {}) {
    this.steps.push({ say, caption: caption ?? say, run });
    return this;
  }

  async record() {
    rmSync(this.work, { recursive: true, force: true });
    mkdirSync(this.work, { recursive: true });
    mkdirSync(OUT_DIR, { recursive: true });

    // 1. narration first, so each step knows how long it has
    console.log(`${this.name}: narrating ${this.steps.length} steps`);
    for (const [i, s] of this.steps.entries()) {
      s.audio = join(this.work, `step-${String(i).padStart(2, '0')}.mp3`);
      s.seconds = await narrate(s.say, s.audio);
    }
    const introSeconds = await narrate(`${this.title}. ${this.subtitle}`, join(this.work, 'intro.mp3'));

    // 2. the browser, recorded
    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: SIZE, recordVideo: { dir: this.work, size: SIZE }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const timeline = []; // { at, audio } in seconds from the start of the recording
    const started = Date.now();
    const now = () => (Date.now() - started) / 1000;
    const helpers = this.helpers(page);

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.addInitScript(`window.__tutOverlaySource = ${JSON.stringify(OVERLAY)}; ${OVERLAY}`);
    await page.evaluate(OVERLAY);
    await page.evaluate(([h, p]) => window.__tut.title(h, p), [this.title, this.subtitle]);
    timeline.push({ at: now(), audio: join(this.work, 'intro.mp3') });
    await page.waitForTimeout(Math.max(2500, introSeconds * 1000 + 400));
    await page.evaluate(() => window.__tut.untitle());
    await page.waitForTimeout(500);

    for (const [i, s] of this.steps.entries()) {
      await page.evaluate(OVERLAY);
      await page.evaluate((t) => window.__tut.caption(t), s.caption);
      const stepStart = now();
      timeline.push({ at: stepStart, audio: s.audio });
      try {
        await s.run(page, helpers);
      } catch (e) {
        console.log(`step ${i} (${s.say.slice(0, 50)}…) failed: ${e.message.split('\n')[0]}`);
        await page.screenshot({ path: join(this.work, `failed-step-${i}.png`) }).catch(() => {});
        throw e;
      } finally {
        // never cut a sentence: the step lasts at least as long as its narration
        const remaining = s.seconds + 0.6 - (now() - stepStart);
        if (remaining > 0) await page.waitForTimeout(remaining * 1000);
      }
    }
    await page.evaluate(OVERLAY);
    await page.evaluate(() => window.__tut.caption(''));
    await page.waitForTimeout(1200);
    const video = page.video();
    await context.close();
    await browser.close();
    const webm = await video.path();

    // 3. assemble: mp4 video + the narration placed on the timeline
    const inputs = ['-i', webm];
    const delays = [];
    timeline.forEach((t, i) => {
      inputs.push('-i', t.audio);
      delays.push(`[${i + 1}:a]adelay=${Math.round(t.at * 1000)}|${Math.round(t.at * 1000)}[a${i}]`);
    });
    const mix = `${delays.join(';')};${timeline.map((_, i) => `[a${i}]`).join('')}amix=inputs=${timeline.length}:normalize=0[aout]`;
    const out = join(OUT_DIR, `${this.name}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', mix, '-map', '0:v', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-shortest', out]);
    const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], { encoding: 'utf8' }).trim());
    writeFileSync(join(OUT_DIR, `${this.name}.json`), JSON.stringify({ name: this.name, title: this.title, subtitle: this.subtitle, seconds, steps: this.steps.map((s) => ({ say: s.say, seconds: s.seconds })), recordedAt: new Date().toISOString() }, null, 2));
    rmSync(this.work, { recursive: true, force: true });
    console.log(`${this.name}: ${out} (${Math.round(seconds)} s, ${Math.round(statSync(out).size / 1024 / 1024)} MB)`);
    return out;
  }

  /** Visible actions: the cursor glides to the element, pauses, then acts */
  helpers(page) {
    const moveTo = async (locator, dwell = 350) => {
      const box = await locator.boundingBox();
      if (!box) throw new Error('element not visible');
      const x = box.x + Math.min(box.width / 2, 120);
      const y = box.y + box.height / 2;
      await page.evaluate(([px, py]) => window.__tut.cursor(px, py), [x, y]);
      await page.mouse.move(x, y, { steps: 12 });
      await page.waitForTimeout(dwell);
      return { x, y };
    };
    const click = async (locator, dwell) => {
      await moveTo(locator, dwell);
      await page.evaluate(() => window.__tut.click());
      await locator.click();
      await page.waitForTimeout(350);
    };
    const type = async (locator, text, delay = 45) => {
      await click(locator);
      await locator.fill('');
      await locator.pressSequentially(text, { delay });
      await page.waitForTimeout(300);
    };
    const pick = async (locator, option) => {
      await click(locator);
      const opt = page.getByRole('option', { name: option });
      await opt.waitFor({ timeout: 10000 });
      await click(opt, 250);
    };
    const tab = (name) => click(page.getByRole('tab', { name, exact: true }));
    const pause = (ms) => page.waitForTimeout(ms);
    const caption = (t) => page.evaluate((text) => window.__tut.caption(text), t);
    /** HTML5 drag with a visible cursor path */
    const drag = async (source, target, offset = { x: 0.5, y: 0.5 }) => {
      const from = await moveTo(source, 200);
      const box = await target.boundingBox();
      const to = { x: box.x + box.width * offset.x, y: box.y + box.height * offset.y };
      await page.mouse.down();
      for (let i = 1; i <= 16; i++) {
        const x = from.x + ((to.x - from.x) * i) / 16;
        const y = from.y + ((to.y - from.y) * i) / 16;
        await page.evaluate(([px, py]) => window.__tut.cursor(px, py), [x, y]);
        await page.mouse.move(x, y);
        await page.waitForTimeout(45);
      }
      await page.mouse.up();
      await page.waitForTimeout(500);
    };
    const persona = async (name) => {
      await click(page.getByTestId('persona-switcher').getByRole('combobox'));
      await click(page.getByRole('option', { name }));
      await pause(600);
    };
    return { moveTo, click, type, pick, tab, pause, caption, drag, persona };
  }
}

/** The index page listing every recorded tutorial */
export function writeIndex() {
  const videos = readdirSync(OUT_DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(OUT_DIR, f), 'utf8')));
  const cards = videos.sort((a, b) => a.name.localeCompare(b.name)).map((v) => `
    <section>
      <h2>${v.title}</h2><p>${v.subtitle} · ${Math.round(v.seconds / 60)} min</p>
      <video controls preload="metadata" src="${v.name}.mp4" width="960"></video>
      <details><summary>What is said</summary><ol>${v.steps.map((s) => `<li>${s.say}</li>`).join('')}</ol></details>
    </section>`).join('\n');
  writeFileSync(join(OUT_DIR, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Platform tutorials</title>
<style>body{font-family:Segoe UI,Roboto,sans-serif;max-width:1000px;margin:40px auto;padding:0 16px;color:#111}section{margin-bottom:48px}video{max-width:100%;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,.15)}li{margin:4px 0}</style>
<h1>Platform tutorials</h1><p>Recorded from the running platform by <code>npm run tutorials</code>; regenerate any time the screens change.</p>${cards}`);
}
