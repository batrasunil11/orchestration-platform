// Converts the documentation to standalone, presentable HTML in docs/html/, inlining the rendered diagrams:
// docs/*.md and docs/playbooks/*.md under their own names, the README as index.html (the start page), and
// each package's README as package-<name>.html. Links between documents point at their HTML pages.
//   npm run docs                 -> everything
//   npm run docs -- guide        -> docs/guide.md only
//   npm run docs -- guide --fragment <out>   (page content without the html/head/body skeleton)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join, basename, dirname, relative } from 'node:path';
import { Marked } from 'marked';

const root = resolve(import.meta.dirname, '../..');
const docsDir = join(root, 'docs');
const outDir = join(docsDir, 'html');
mkdirSync(outDir, { recursive: true });

const args = process.argv.slice(2);
const fragment = args.includes('--fragment');
const fragmentOut = fragment ? args[args.indexOf('--fragment') + 1] : null;
const names = args.filter((a) => !a.startsWith('--') && a !== fragmentOut);
const packagesDir = join(root, 'packages');
const packageReadmes = existsSync(packagesDir) ? readdirSync(packagesDir).map((d) => join(packagesDir, d, 'README.md')).filter((f) => existsSync(f)) : [];
const files = names.length
  ? names.map((n) => join(docsDir, n.endsWith('.md') ? n : `${n}.md`))
  : [
      ...readdirSync(docsDir).filter((f) => f.endsWith('.md')).map((f) => join(docsDir, f)),
      // Playbooks (docs/playbooks/*.md) render next to the others
      ...(existsSync(join(docsDir, 'playbooks')) ? readdirSync(join(docsDir, 'playbooks')).filter((f) => f.endsWith('.md')).map((f) => join(docsDir, 'playbooks', f)) : []),
      join(root, 'README.md'),
      ...packageReadmes
    ];

/** The HTML page a Markdown file becomes; every page lands in docs/html, side by side */
const htmlName = (file) => {
  const rel = relative(root, file).replace(/\\/g, '/');
  if (rel === 'README.md') return 'index.html';
  const pkg = rel.match(/^packages\/([^/]+)\/README\.md$/);
  if (pkg) return `package-${pkg[1]}.html`;
  return `${basename(file, '.md')}.html`;
};

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');

function frontMatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return { meta: {}, body: md };
  const meta = {};
  m[1].split('\n').forEach((line) => {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });
  return { meta, body: md.slice(m[0].length) };
}

function convert(md, mdDir) {
  const toc = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const id = 's-' + slug(text);
        if (depth === 2 || depth === 3) toc.push({ depth, id, text });
        return `<h${depth} id="${id}">${text}</h${depth}>\n`;
      },
      // A link to another document goes to its HTML page (anchors kept); everything else is left alone
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        let target = href;
        const m = href.match(/^([^:#?]+\.md)(#.*)?$/);
        if (m) {
          const file = resolve(mdDir, m[1]);
          if (existsSync(file)) target = htmlName(file) + (m[2] ?? '');
        }
        return `<a href="${target}"${title ? ` title="${title}"` : ''}>${text}</a>`;
      },
      image({ href, text }) {
        // Inline SVG diagrams so the page is a single file and the drawing scales with the column
        if (href.endsWith('.svg')) {
          const file = join(mdDir, href);
          if (existsSync(file)) {
            let svg = readFileSync(file, 'utf8').replace(/<\?xml[^>]*>/, '');
            svg = svg.replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1').replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1');
            return `<figure class="diagram"><div class="diagram-scroll">${svg}</div><figcaption>${text}</figcaption></figure>`;
          }
        }
        return `<figure><img src="${href}" alt="${text}"><figcaption>${text}</figcaption></figure>`;
      },
      table({ header, rows }) {
        const th = header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join('');
        const body = rows
          .map((r) => `<tr>${r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join('')}</tr>`)
          .join('\n');
        return `<div class="table-scroll"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>\n`;
      }
    }
  });
  const html = marked.parse(md);
  return { html, toc };
}

const css = `
:root {
  --ground: #f4f6f9; --surface: #ffffff; --paper: #ffffff;
  --ink: #16202b; --body: #2c3847; --muted: #5f6c7b;
  --accent: #005daa; --accent-ink: #004a88; --accent-soft: #e7f0fa;
  --rule: #d9e0e8; --code-bg: #eef2f7; --code-ink: #1f2a37;
  --toc-w: 264px;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --ground: #0f141a; --surface: #151b23; --paper: #f7f8fa;
    --ink: #e9eef4; --body: #c9d1db; --muted: #8d99a8;
    --accent: #6fb1ee; --accent-ink: #9cc8f3; --accent-soft: #1a2a3c;
    --rule: #28323e; --code-bg: #1b232d; --code-ink: #dbe3ec;
  }
}
:root[data-theme="dark"] {
  --ground: #0f141a; --surface: #151b23; --paper: #f7f8fa;
  --ink: #e9eef4; --body: #c9d1db; --muted: #8d99a8;
  --accent: #6fb1ee; --accent-ink: #9cc8f3; --accent-soft: #1a2a3c;
  --rule: #28323e; --code-bg: #1b232d; --code-ink: #dbe3ec;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--ground); color: var(--body); font: 16px/1.6 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; }
a { color: var(--accent-ink); text-decoration-color: color-mix(in srgb, var(--accent) 40%, transparent); }
a:hover { text-decoration-color: var(--accent); }
.masthead { background: var(--surface); border-bottom: 1px solid var(--rule); }
.masthead-inner { max-width: 1240px; margin: 0 auto; padding: 40px 24px 28px; }
.eyebrow { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--accent-ink); font-weight: 600; margin: 0 0 10px; }
.masthead h1 { font: 500 2.1rem/1.15 "IBM Plex Serif", Georgia, serif; color: var(--ink); margin: 0 0 8px; text-wrap: balance; letter-spacing: -0.01em; }
.subtitle { margin: 0; color: var(--muted); font-size: 1.05rem; max-width: 70ch; }
.meta { margin: 14px 0 0; font-size: 13px; color: var(--muted); display: flex; gap: 18px; flex-wrap: wrap; }
.layout { max-width: 1240px; margin: 0 auto; padding: 32px 24px 80px; display: grid; grid-template-columns: var(--toc-w) minmax(0, 1fr); gap: 40px; align-items: start; }
.toc { position: sticky; top: calc(16px + env(safe-area-inset-top, 0px)); max-height: calc(100vh - 32px); overflow: auto; font-size: 13.5px; padding-right: 8px; }
.toc-title { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin: 0 0 8px; font-weight: 600; }
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc li { margin: 0; }
.toc a { display: block; padding: 4px 0 4px 10px; border-left: 2px solid var(--rule); color: var(--body); text-decoration: none; line-height: 1.35; }
.toc a:hover { border-left-color: var(--accent); color: var(--accent-ink); }
.toc li.h3 a { padding-left: 22px; color: var(--muted); font-size: 12.5px; }
article { background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; padding: 8px 40px 40px; min-width: 0; }
article > h1 { display: none; }
article h2 { font: 500 1.55rem/1.25 "IBM Plex Serif", Georgia, serif; color: var(--ink); margin: 48px 0 14px; padding-top: 28px; border-top: 1px solid var(--rule); text-wrap: balance; }
article h2:first-of-type { border-top: 0; padding-top: 0; margin-top: 24px; }
article h3 { font: 600 1.1rem/1.3 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; color: var(--ink); margin: 32px 0 8px; text-wrap: balance; }
article p, article li { max-width: 74ch; }
article p { margin: 0 0 14px; }
article ul, article ol { padding-left: 24px; margin: 0 0 14px; }
article li { margin: 4px 0; }
article li > p { margin: 0 0 6px; }
article hr { border: 0; height: 0; margin: 0; }
article strong { color: var(--ink); font-weight: 600; }
article code { font: 0.88em/1.5 "IBM Plex Mono", Consolas, monospace; background: var(--code-bg); color: var(--code-ink); padding: 1px 5px; border-radius: 4px; }
article pre { background: var(--code-bg); color: var(--code-ink); border: 1px solid var(--rule); border-radius: 6px; padding: 14px 16px; overflow-x: auto; font: 13px/1.55 "IBM Plex Mono", Consolas, monospace; margin: 0 0 16px; }
article pre code { background: none; padding: 0; font: inherit; }
.table-scroll { overflow-x: auto; margin: 0 0 18px; border: 1px solid var(--rule); border-radius: 6px; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { text-align: left; vertical-align: top; padding: 8px 12px; border-bottom: 1px solid var(--rule); }
th { background: var(--accent-soft); color: var(--ink); font-weight: 600; font-size: 12.5px; letter-spacing: .02em; }
tr:last-child td { border-bottom: 0; }
td code { white-space: nowrap; }
td { font-variant-numeric: tabular-nums; }
figure { margin: 8px 0 22px; }
figure.diagram { background: var(--paper); border: 1px solid var(--rule); border-radius: 6px; padding: 12px; }
.diagram-scroll { overflow-x: auto; }
.diagram-scroll svg { display: block; width: 100%; min-width: 640px; height: auto; max-width: 100%; }
figcaption { font-size: 12.5px; color: var(--muted); margin-top: 8px; text-align: center; }
blockquote { margin: 0 0 14px; padding: 6px 16px; border-left: 3px solid var(--accent); background: var(--accent-soft); border-radius: 0 6px 6px 0; }
.footer { max-width: 1240px; margin: 0 auto; padding: 0 24px 40px; font-size: 13px; color: var(--muted); }
@media (max-width: 1000px) {
  .layout { grid-template-columns: 1fr; gap: 24px; padding: 20px 16px 60px; }
  .toc { position: static; max-height: none; background: var(--surface); border: 1px solid var(--rule); border-radius: 6px; padding: 14px 16px; }
  .toc li.h3 { display: none; }
  article { padding: 4px 18px 24px; }
  .masthead-inner { padding: 28px 16px 20px; }
  .masthead h1 { font-size: 1.6rem; }
}
@media print {
  body { background: #fff; }
  .toc, .masthead .meta { display: none; }
  .layout { display: block; padding: 0; }
  article { border: 0; padding: 0; }
  article h2 { break-before: page; }
  article h2:first-of-type { break-before: auto; }
  figure.diagram, .table-scroll, pre { break-inside: avoid; }
}
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
`;

const fontLink = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;600&family=IBM+Plex+Serif:wght@500&family=IBM+Plex+Mono:wght@400&display=swap">';

function page(meta, toc, html, asFragment) {
  const title = meta.title ?? 'Documentation';
  const shortTitle = meta.short ?? title.split(' - ')[0];
  const tocHtml = toc.map((t) => `<li class="h${t.depth}"><a href="#${t.id}">${t.text}</a></li>`).join('\n');
  const built = new Date().toISOString().slice(0, 10);
  const body = `<title>${shortTitle}</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${fontLink}
<style>${css}</style>
<header class="masthead"><div class="masthead-inner">
  <p class="eyebrow">Orchestration Platform</p>
  <h1>${title.replace(/^Orchestration Platform - /, '')}</h1>
  ${meta.subtitle ? `<p class="subtitle">${meta.subtitle}</p>` : ''}
  <p class="meta"><span>Built ${built}</span><span>Flowable 8 · bpmn.io · React MUI</span><span>All data synthetic</span></p>
</div></header>
<div class="layout">
  <nav class="toc" aria-label="Contents"><p class="toc-title">Contents</p><ol>${tocHtml}</ol></nav>
  <article>${html}</article>
</div>
<p class="footer">Generated from <code>${meta.__file}</code> by <code>npm run docs</code>. ${meta.__file === 'README.md' ? '' : '<a href="index.html">All documents</a>. '}Diagrams rendered from the deployed BPMN models.</p>`;
  if (asFragment) return body;
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n${body.replace('</style>', '</style>\n</head>\n<body>')}\n</body>\n</html>\n`;
}

for (const file of files) {
  const md = readFileSync(file, 'utf8');
  const { meta, body } = frontMatter(md);
  meta.__file = relative(root, file).replace(/\\/g, '/');
  if (!meta.title) {
    const h1 = body.match(/^#\s+(.+)$/m);
    meta.title = h1 ? h1[1] : basename(file, '.md');
  }
  const { html, toc } = convert(body, dirname(file));
  const out = fragmentOut ?? join(outDir, htmlName(file));
  writeFileSync(out, page(meta, toc, html, fragment));
  console.log('wrote', out, `(${Math.round(readFileSync(out).length / 1024)} KB)`);
}
