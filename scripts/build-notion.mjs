// Converts exported Notion block data (JSON) into static HTML fragments + local images.
// Usage: node scripts/build-notion.mjs <dataDir> [--no-images]
// Output: src/content/notion/<slug>.html, src/data/notion-pages.json, public/images/<slug>/*
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import katex from 'katex';

const dataDir = process.argv[2];
const skipImages = process.argv.includes('--no-images');
const NOTION = 'https://sanjanasekhar.notion.site';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outHtml = path.join(root, 'src/content/notion');
const outImg = path.join(root, 'public/images');
fs.mkdirSync(outHtml, { recursive: true });

const PAGES = {
  '8fccbe69-daec-4879-8241-02f090826675': 'index',
  '3e27b1e7-8b39-439b-bc69-de97368d9a29': 'leptoquarks',
  '99fa2343-1ae4-4980-9784-66abfe44b94c': 'pixel-cnn',
  '23154d6c-bcae-46e5-ad36-d03224f45234': 'anomaly-detection',
  'd40d0ca4-04b7-4228-8915-1b0846dd1670': 'cms-roles',
  '10b56cc7-ef32-802a-9354-de2e349ef4e1': 'teaching',
  '10b56cc7-ef32-80ff-a028-d4f25b42bf57': 'art-photography-and-more',
};
const slugById = Object.fromEntries(Object.entries(PAGES).map(([id, s]) => [id.replace(/-/g, ''), s]));
// The old "Art, Photography and more" page now lives inside the Leisure tab.
const urlFor = (slug) => (slug === 'index' ? '/' : slug === 'art-photography-and-more' ? '/leisure/' : `/${slug}/`);

const val = (b) => b?.value?.value || b?.value;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const colorClass = (c) => {
  if (!c || c === 'default' || c === 'default_background') return '';
  return c.endsWith('_background') ? `bg-${c.replace('_background', '')}` : `tc-${c}`;
};

// ---------- images ----------
const imageMap = new Map(); // key -> local url
const counters = {};
async function localImage(slug, key, src, id, table = 'block') {
  if (imageMap.has(key)) return imageMap.get(key);
  // Stable names derived from the Notion block id, so regenerating never renames files.
  const nn = (key.startsWith('cover:') ? 'cover-' : '') + id.replace(/-/g, '');
  const rawName = decodeURIComponent(src.split('?')[0].split('/').pop());
  const stem = rawName.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40);
  const generic = /^(image|untitled|[0-9a-f-]{20,})$/i.test(stem);
  const url = src.startsWith('/') ? NOTION + src : `${NOTION}/image/${encodeURIComponent(src)}?table=${table}&id=${id}&cache=v2`;
  let ext = (rawName.match(/\.([A-Za-z0-9]+)$/) || [, 'png'])[1].toLowerCase();
  if (ext === 'webp') ext = 'webp';
  const rel = `${slug}/${nn}${generic ? '' : '-' + stem}.${ext}`;
  if (skipImages) {
    // Reuse the file already on disk (its extension may differ from the source name).
    const dir = path.join(outImg, slug);
    const hit = fs.existsSync(dir) && fs.readdirSync(dir).find((f) => f.startsWith(nn + (generic ? '.' : '-')));
    if (!hit) throw new Error('Image not downloaded yet (run without --no-images): ' + rel);
    const found = hit ? `/images/${slug}/${hit}` : '/images/' + rel;
    imageMap.set(key, found);
    return found;
  }
  if (!skipImages) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`image ${r.status}: ${src}`);
    const buf = Buffer.from(await r.arrayBuffer());
    const ct = r.headers.get('content-type') || '';
    const realExt = ct.includes('jpeg') ? 'jpg' : ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : ct.includes('gif') ? 'gif' : ext;
    const fixed = rel.replace(/\.[^.]+$/, '.' + realExt);
    fs.mkdirSync(path.dirname(path.join(outImg, fixed)), { recursive: true });
    fs.writeFileSync(path.join(outImg, fixed), buf);
    imageMap.set(key, '/images/' + fixed);
    return '/images/' + fixed;
  }
  imageMap.set(key, '/images/' + rel);
  return '/images/' + rel;
}

// ---------- rich text ----------
function inline(title) {
  if (!title) return '';
  return title
    .map(([text, anns = []]) => {
      let html;
      const eq = anns.find((a) => a[0] === 'e');
      const pm = anns.find((a) => a[0] === 'p');
      if (eq) {
        html = katex.renderToString(eq[1], { throwOnError: false });
      } else if (pm) {
        const slug = slugById[pm[1].replace(/-/g, '')];
        html = `<a href="${slug ? urlFor(slug) : '#'}">${esc(text)}</a>`;
      } else {
        html = esc(text).replace(/\n/g, '<br>');
      }
      const cls = [];
      for (const a of anns) {
        if (a[0] === 'b') html = `<strong>${html}</strong>`;
        else if (a[0] === 'i') html = `<em>${html}</em>`;
        else if (a[0] === 's') html = `<s>${html}</s>`;
        else if (a[0] === '_') html = `<u>${html}</u>`;
        else if (a[0] === 'c') html = `<code>${html}</code>`;
        else if (a[0] === 'h') { const c = colorClass(a[1]); if (c) cls.push(c); }
      }
      if (cls.length) html = `<span class="${cls.join(' ')}">${html}</span>`;
      const link = anns.find((a) => a[0] === 'a');
      if (link) {
        let href = link[1];
        const m = href.match(/^\/(?:p\/)?(?:[^/?#]*-)?([0-9a-f]{32})(?:[?#].*)?$/);
        if (m && slugById[m[1]]) href = urlFor(slugById[m[1]]);
        else if (href.startsWith('/')) href = NOTION + href;
        const ext = /^https?:/.test(href);
        html = `<a href="${esc(href)}"${ext ? ' rel="noopener"' : ''}>${html}</a>`;
      }
      return html;
    })
    .join('');
}

// ---------- blocks ----------
async function loadPage(pageId, slug) {
  const blocks = JSON.parse(fs.readFileSync(path.join(dataDir, pageId + '.json')));
  const page = val(blocks[pageId]);
  let colFilter = () => true; // lets a caller drop individual columns while rendering
  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const idAttr = (v) => {
    const text = (v.properties?.title || []).map((s) => s[0]).join('');
    const id = slugify(text);
    return id ? ` id="${id}"` : '';
  };

  async function renderList(ids) {
    let out = '';
    let i = 0;
    while (i < ids.length) {
      const v = val(blocks[ids[i]]);
      if (v?.type === 'bulleted_list') {
        let items = '';
        while (i < ids.length && val(blocks[ids[i]])?.type === 'bulleted_list') {
          items += await renderBlock(ids[i]);
          i++;
        }
        out += `<ul class="n-bullets">${items}</ul>`;
      } else {
        out += await renderBlock(ids[i]);
        i++;
      }
    }
    return out;
  }

  async function renderBlock(id) {
    const v = val(blocks[id]);
    if (!v || v.alive === false) return '';
    // Subheadings are shown without the underline they carry in Notion.
    const t = inline(v.type === 'sub_header' ? (v.properties?.title || []).map(([s, a = []]) => [s, a.filter((x) => x[0] !== '_')]) : v.properties?.title);
    const cc = colorClass(v.format?.block_color);
    const clsAttr = (extra) => ` class="${[extra, cc].filter(Boolean).join(' ')}"`;
    const kids = (v.type === 'text' || v.type === 'bulleted_list') && v.content?.length ? await renderList(v.content) : '';
    switch (v.type) {
      // Headings get an anchor id so the nav dropdowns can link to sections.
      case 'header': return `<h2${idAttr(v)}${clsAttr('n-h1')}>${t}</h2>`;
      case 'sub_header': return `<h3${idAttr(v)}${clsAttr('n-h2')}>${t}</h3>`;
      case 'sub_sub_header': return `<h4${idAttr(v)}${clsAttr('n-h3')}>${t}</h4>`;
      case 'text': return t ? `<p${clsAttr('n-text')}>${t}</p>${kids ? `<div class="n-indent">${kids}</div>` : ''}` : `<p class="n-text n-empty">&nbsp;</p>`;
      case 'quote': return `<blockquote${clsAttr('n-quote')}><div>${t}</div></blockquote>`;
      case 'bulleted_list': return `<li${clsAttr('')}><div>${t}</div>${kids ? `<div class="n-sub">${kids}</div>` : ''}</li>`;
      case 'column_list': {
        const cols = (v.content || []).filter((cid) => colFilter(val(blocks[cid]), blocks));
        const n = cols.length;
        if (!n) return '';
        // Notion normalizes stored column ratios; missing ones share what is left.
        const raw = cols.map((cid) => val(blocks[cid]).format?.column_ratio);
        const known = raw.filter((r) => r != null).reduce((a, b) => a + b, 0);
        const unknown = raw.filter((r) => r == null).length;
        const filled = raw.map((r) => (r != null ? r : Math.max(1 - known, 0.1) / unknown));
        const total = filled.reduce((a, b) => a + b, 0);
        let inner = '';
        for (let k = 0; k < cols.length; k++) {
          const c = val(blocks[cols[k]]);
          const ratio = filled[k] / total;
          inner += `<div class="n-col" style="--r:${Number(ratio.toFixed(4))}">${await renderList(c.content || [])}</div>`;
        }
        return `<div class="n-cols" style="--n:${n}">${inner}</div>`;
      }
      case 'image': {
        const src = v.format?.display_source || v.properties?.source?.[0]?.[0];
        const local = await localImage(slug, 'b:' + id, src, id);
        const f = v.format || {};
        const w = f.block_page_width ? '100%' : `${Math.round(f.block_width || 480)}px`;
        const ar = f.block_aspect_ratio ? ` style="width:${w};aspect-ratio:${(1 / f.block_aspect_ratio).toFixed(5)}"` : ` style="width:${w}"`;
        return `<figure class="n-image"><img src="${local}" alt=""${ar} loading="lazy" decoding="async" /></figure>`;
      }
      case 'page': {
        const s = PAGES[v.id];
        if (!s || v.id === pageId) return '';
        return `<a class="n-pagelink ${cc}" href="${urlFor(s)}"><span class="n-pagetitle">${inline(v.properties?.title)}</span></a>`;
      }
      default:
        console.warn('Unhandled block type', v.type, id);
        return '';
    }
  }

  let cover = null;
  // The old Art page's cover is unused now that its content lives inside the Leisure tab.
  if (page.format?.page_cover && slug !== 'art-photography-and-more') cover = await localImage(slug, 'cover:' + pageId, page.format.page_cover, pageId);
  const grab = (b) => (b?.properties?.title || []).map((s) => s[0]).join('').trim();
  const firstText = (() => {
    for (const id of page.content || []) {
      const v = val(blocks[id]);
      if (v?.type === 'text' && grab(v)) return grab(v);
      if (v?.type === 'column_list') for (const cid of v.content) for (const bid of val(blocks[cid]).content || []) {
        const b = val(blocks[bid]);
        if ((b?.type === 'text' || b?.type === 'quote') && grab(b)) return grab(b);
      }
    }
    return '';
  })();
  return {
    blocks, page, renderList, renderBlock, grab,
    setColFilter: (f) => { colFilter = f; },
    meta: {
      slug,
      id: pageId,
      title: grab(page),
      icon: null, // Notion page icons (emoji) are intentionally dropped; the bud logo is used instead
      cover,
      coverY: page.format?.page_cover_position != null ? Number(((1 - page.format.page_cover_position) * 100).toFixed(2)) : 50,
      description: firstText.replace(/\s+/g, ' ').slice(0, 200),
    },
  };
}

// ---------- compose the site's tabs ----------
const ctx = {};
for (const [id, slug] of Object.entries(PAGES)) ctx[slug] = await loadPage(id, slug);
// The leptoquark page uses the CMS analysis plot (CMS-PAS-EXO-22-013, Fig. 10) as its cover and card image.
ctx['leptoquarks'].meta.cover = '/images/leptoquarks/cms-pas-exo-22-013-fig10.png';
ctx['leptoquarks'].meta.coverY = 56;

const write = (slug, html) => fs.writeFileSync(path.join(outHtml, slug + '.html'), html);
const meta = [];

// ----- wording updates (applied to the Notion data before anything is written) -----
{
  const WORDING = [
    // Anomaly detection: the paper is published (Phys. Rev. D 112, 055040, Sep 2025) and does use a normalizing flow.
    { page: 'anomaly-detection', re: /the next stage involves training/, to: 'the next stage involved training' },
    { page: 'anomaly-detection', re: /We plan to wrap up the experiments by December 2024, and publish to arXiv in February 2025\./, to: 'The results were published in Physical Review D in September 2025.' },
    // Pixel CNN
    { page: 'pixel-cnn', re: /I am building a CNN based algorithm/, to: 'I built a CNN based algorithm' },
    { page: 'pixel-cnn', re: /for use in data-taking in 2026/, to: 'for use in data-taking at the High-Luminosity LHC (HL-LHC)' },
    { page: 'pixel-cnn', re: /Currently, position determination algorithms in CMS used/, to: 'Currently, position determination algorithms in CMS use' },
    { page: 'pixel-cnn', re: /was present at the/, to: 'was presented at the' },
    // Reconciled with the resume (11/30/26): one set of figures everywhere.
    { page: 'pixel-cnn', re: /improvement in accuracy/, to: 'improvement in resolution' },
    { page: 'pixel-cnn', re: /30 times faster at inference/, to: '50 times faster at inference' },
    { page: 'pixel-cnn', re: /is currently being integrated into/, to: 'has been integrated into' },
    { page: 'index', re: /by 5% and is orders of magnitude faster/, to: 'by 5% in resolution and is 50 times faster' },
    { page: 'leptoquarks', re: /The limits on the signal strength are also /, to: 'The confidence limits are also ' },
    { page: 'leptoquarks', re: /30% better than theoretical estimates/, to: '30% tighter than those of all previous searches' },
    { page: 'index', re: /2021-2024 \(on and off\)/, to: '2022-2024' },
    { page: 'teaching', re: /I was the head teaching assistant for 3 semesters/, to: 'I was the sole head teaching assistant for 3 semesters' },
    // Home page
    { page: 'index', re: /2019 - present \(8 semesters\)/, to: '2019 - 2025 (8 semesters)' },
    { page: 'index', re: /August 2021 - July 2025/, to: 'August 2019 - December 2025' },
  ];
  for (const w of WORDING) {
    let n = 0;
    for (const b of Object.values(ctx[w.page].blocks)) {
      for (const seg of val(b)?.properties?.title || []) {
        if (w.re.test(seg[0])) { seg[0] = seg[0].replace(w.re, w.to); n++; }
      }
    }
    if (n !== 1) throw new Error(`Wording fix expected once, applied ${n}x on ${w.page}: ${w.re}`);
  }
}

// Subpages that stay as detail pages (each belongs to a tab).
const PARENT = { leptoquarks: 'research', 'pixel-cnn': 'research', 'anomaly-detection': 'research', 'cms-roles': 'leadership-and-teaching', teaching: 'leadership-and-teaching' };
for (const slug of Object.keys(PARENT)) {
  const c = ctx[slug];
  write(slug, await c.renderList(c.page.content || []));
  meta.push({ ...c.meta, parent: PARENT[slug] });
  console.log('rendered', slug);
}

// Split the home page into sections by its top-level headings.
const home = ctx.index;
const sections = {};
let current = null;
for (const id of home.page.content) {
  const v = val(home.blocks[id]);
  if (v?.type === 'header') { current = home.grab(v); sections[current] = []; }
  if (current) sections[current].push(id);
}
const section = (...names) => names.flatMap((n) => {
  if (!sections[n]) throw new Error('Missing section: ' + n);
  return sections[n];
});
const dropHeader = (ids) => ids.filter((id) => val(home.blocks[id]).type !== 'header');
const colText = (c, blocks) => (c.content || []).map((id) => val(blocks[id])).map((b) => (b?.properties?.title || []).map((s) => s[0]).join('')).join(' ');
const isResumeCol = (c, blocks) => /^\s*Resume\b/.test(colText(c, blocks));
const isInstagramCol = (c, blocks) => /art_experiments/.test(colText(c, blocks));

// The Resume link is not published; Instagram links move to the Leisure tab.
const instagramCol = (() => {
  for (const id of home.page.content) {
    const v = val(home.blocks[id]);
    if (v?.type !== 'column_list') continue;
    for (const cid of v.content) if (isInstagramCol(val(home.blocks[cid]), home.blocks)) return val(home.blocks[cid]);
  }
  throw new Error('Instagram column not found');
})();

home.setColFilter((c, blocks) => !isResumeCol(c, blocks) && !isInstagramCol(c, blocks));
// The landing-page portrait is replaced with /images/index/portrait.jpg (kept in public/, not from Notion).
const homeHtml = (await home.renderList([...dropHeader(section('Introduction')), ...section('Education', 'Awards')]))
  .replace('<div class="n-cols" style="--n:2">', '<div class="n-cols n-wrap" style="--n:2">')
  .replace(/<img src="\/images\/index\/274c374d492348b096055f38ac01f74d\.png" alt="" style="width:336px;aspect-ratio:[\d.]+"/, '<img src="/images/index/portrait.jpg" alt="Portrait of Sanjana Sekhar" style="width:252px;aspect-ratio:0.75"');
if (!homeHtml.includes('portrait.jpg')) throw new Error('portrait replacement did not apply');
// Articles (src/articles/*.md): cards shown on the home page and on Professional Experience.
const articleDir = path.join(root, 'src/articles');
const articles = fs.readdirSync(articleDir).filter((f) => f.endsWith('.md')).map((f) => {
  const fm = {};
  for (const line of fs.readFileSync(path.join(articleDir, f), 'utf8').split(/\r?\n/).slice(1)) {
    if (line === '---') break;
    const m = line.match(/^(\w+):\s*"?(.*?)"?\s*$/);
    if (m) fm[m[1]] = m[2];
  }
  return { slug: f.replace(/\.md$/, ''), ...fm };
}).sort((a, b) => Number(a.order) - Number(b.order));
const articleCards = () => articles.map((a) => {
  const href = `/professional-experience/${a.slug}/`;
  const card = `<a class="n-card" href="${href}"><img src="${a.image}" alt="" loading="lazy" decoding="async" style="object-position:${a.imagePos || '50% 50%'}" /><span class="n-card-title">${esc(a.heading)}</span></a>`;
  const body = `<h3 class="n-h2">${esc(a.heading)}</h3><p class="n-text">${esc(a.summary)}</p><p class="n-text n-readmore"><a class="n-logolink" href="${href}">Read the full article</a></p>`;
  return `<div class="n-project">${card}<div class="n-project-body">${body}</div></div>`;
}).join("");

// Home page: one image block per write-up across all tabs (title only, no description).
const homeBlocks = () => {
  const blocks = [
    ...articles.map((a) => ({ href: `/professional-experience/${a.slug}/`, title: a.heading, img: a.image, pos: a.imagePos || "50% 50%" })),
    ...["leptoquarks", "pixel-cnn", "anomaly-detection"].map((s) => ({ href: urlFor(s), title: ctx[s].meta.title, img: ctx[s].meta.cover, pos: `50% ${ctx[s].meta.coverY}%` })),
    ...[["cms-roles", "Roles in the CMS Collaboration"], ["teaching", "Teaching at JHU"]].map(([s, title]) => ({ href: urlFor(s), title, img: ctx[s].meta.cover, pos: `50% ${ctx[s].meta.coverY}%` })),
  ];
  return `<div class="n-card-grid">${blocks.map((b) => `<a class="n-card" href="${b.href}"><img src="${b.img}" alt="" loading="lazy" decoding="async" style="object-position:${b.pos}" /><span class="n-card-title">${esc(b.title)}</span></a>`).join("")}</div>`;
};
// The introduction text is written by Sanjana (edited in a Claude doc, 2026-12-01), not taken from Notion.
const INTRO_HTML =
  '<blockquote class="n-quote"><div>Hi! I am a <span class="tc-red">Physics Ph.D. from Johns Hopkins University</span>, interested in developing research programs. I am currently at <a href="https://diraclabs.com" rel="noopener">Dirac Labs</a> as the Grants and Research Programs Lead. ' +
  'In my Ph.D., I spent time thinking about processes governing the interactions of the tiniest constituents of nature, and the scientific tools physicists use to perform large scale particle physics experiments. My research was in collaboration with the <a href="https://home.cern/science/experiments/cms" rel="noopener"><span class="tc-red">Compact Muon Solenoid Experiment (CMS)</span></a>, a magnificent apparatus located at the Large Hadron Collider in <a href="https://home.cern" rel="noopener">CERN</a>, Geneva.</div></blockquote>' +
  '<p class="n-text">Having spent several years dedicating myself to physics, I enjoy the delicious moments where several tiny parts loosely hold together to create grand systems. I now work in grants and research programs at an early-stage quantum sensing startup. My role spans end-to-end proposal development, effective communication and collaboration with professionals across the US and UK.<br><br>' +
  'In my free time I enjoy taking deep dives into dark comedy dramas and human behaviour. I am an amateur metalsmith and an overly doting cat parent. Contribution and service towards animal and human care are my emotional anchors.<br><br>' +
  'Definitely <a href="/get-in-touch/">reach out to me</a> if anything on this website makes you curious for a chat.</p>';
const introRe = /(<div class="n-col" style="--r:0\.75">)[\s\S]*?(<\/div><\/div><div class="n-cols" style="--n:3">)/;
if (!introRe.test(homeHtml)) throw new Error('intro replacement did not apply');
let homeOut = homeHtml.replace(introRe, (_, a, b) => a + INTRO_HTML + b);
const eduAt = homeOut.indexOf('<h2 id="education"');
if (eduAt < 0) throw new Error('Education heading not found on home page');
homeOut = homeOut.slice(0, eduAt) + '<h2 id="articles" class="n-h1">Articles</h2>' + homeBlocks() + homeOut.slice(eduAt);
write('index', homeOut);
meta.push({
  ...home.meta,
  description: 'Sanjana Sekhar is a physicist (Ph.D., Johns Hopkins and CERN) working in grants, research development and research program management, with a background in quantum sensing, particle physics and machine learning.',
});

home.setColFilter(() => true);

// ----- text fixes requested by Sanjana -----
const JHEP_URL = 'https://doi.org/10.1007/JHEP12(2025)052';
const setTitle = (id, title) => { val(home.blocks[id]).properties.title = title; };
// Project write-up: link the published paper directly instead of "accepted by".
setTitle('849389af-59ce-4001-9a43-614ea861fdcf', [
  ['Paper published in the Journal of High Energy Physics ('],
  ['JHEP 12 (2025) 052', [['a', JHEP_URL]]],
  ['), and '],
  ['on arXiv:2503.20023', [['a', 'https://arxiv.org/abs/2503.20023']]],
]);
// Publications list: replace "Acc. by JHEP" with the JHEP reference, linked.
{
  const b = val(home.blocks['1dc56cc7-ef32-8004-9402-e229254e0aa5']);
  const t = b.properties.title;
  const i = t.findIndex((s) => /Acc\. by JHEP/.test(s[0]));
  if (i === -1) throw new Error('Publications bullet changed; update the patch');
  t.splice(i, 1, ['JHEP 12 (2025) 052', [['a', JHEP_URL], ['b'], ['h', 'red']]], [', ', [['b']]]);
}

// The leptoquark paper is now published, so the "will be submitted in October 2024" sentences are updated.
{
  const fixes = [
    [/and will be submitted to the Journal of High Energy Physics in October 2024\./, 'and the paper has been published in the Journal of High Energy Physics.'],
    [/and the final paper will be submitted to the Journal of High Energy Physics in October 2024\./, 'and the final paper has been published in the Journal of High Energy Physics.'],
  ];
  let applied = 0;
  for (const c of [home, ctx.leptoquarks]) {
    for (const b of Object.values(c.blocks)) {
      for (const seg of val(b)?.properties?.title || []) {
        for (const [re, to] of fixes) if (re.test(seg[0])) { seg[0] = seg[0].replace(re, to); applied++; }
      }
    }
  }
  if (applied !== 2) throw new Error(`Expected 2 "October 2024" fixes, applied ${applied}`);
  // The leptoquark page was already written above; write it again with the updated sentence.
  write('leptoquarks', await ctx.leptoquarks.renderList(ctx.leptoquarks.page.content || []));
}

// ----- Research tab: one clickable card per project, write-up on the right -----
const stripReadMore = (id) => {
  const t = val(home.blocks[id]).properties?.title;
  if (!t) return;
  for (const seg of t) seg[0] = seg[0].replace(/\s*Read more about this project here:\s*/, ' ');
  const last = t[t.length - 1];
  last[0] = last[0].replace(/\s+$/, '');
};
const projIds = section('Research Projects');
const groups = [];
{
  let g = null;
  for (const id of projIds.slice(1)) {
    const v = val(home.blocks[id]);
    if (v.type === 'sub_header') { g = { head: id, rest: [], links: [], page: null }; groups.push(g); continue; }
    if (!g) continue;
    if (v.type === 'page') { g.page = v; continue; }
    if (v.type === 'text' && !home.grab(v)) continue; // drop empty spacer lines
    // Paper / GitHub lines come after the project's page link in the source; they move to the project page.
    if (g.page) { g.links.push(id); continue; }
    if (v.type === 'text') stripReadMore(id);
    g.rest.push(id);
  }
}
let researchHtml = await home.renderBlock(projIds[0]);
for (const g of groups) {
  const slug = g.page && PAGES[g.page.id];
  if (!slug) { researchHtml += (await home.renderList([g.head])) + (await home.renderList(g.rest)); continue; }
  const m = ctx[slug].meta;
  const href = urlFor(slug);
  // Put the paper and GitHub links at the bottom of the project's own page.
  // Their blocks carry a red/pink text color in Notion; drop it so only the links are colored.
  if (g.links.length) {
    for (const id of g.links) { const f = val(home.blocks[id]).format; if (f) delete f.block_color; }
    const file = path.join(outHtml, slug + '.html');
    write(slug, fs.readFileSync(file, 'utf8') + `<div class="n-page-links">${await home.renderList(g.links)}</div>`);
  }
  const card = `<a class="n-card" href="${href}"><img src="${m.cover}" alt="" loading="lazy" decoding="async" style="object-position:50% ${m.coverY}%" /><span class="n-card-title">${esc(m.title)}</span></a>`;
  const body = (await home.renderList([g.head])) + (await home.renderList(g.rest)) + `<p class="n-text n-readmore"><a class="n-logolink" href="${href}">Read more about this project</a></p>`;
  researchHtml += `<div class="n-project">${card}<div class="n-project-body">${body}</div></div>`;
}
// A plain link to the Publications page, so it is reachable without the hover dropdown (e.g. on phones).
researchHtml += `<p class="n-text" style="margin-top:28px"><a class="n-logolink" href="/publications/">Publications, Conferences and Workshops &rarr;</a></p>`;
write('research', researchHtml);
meta.push({
  slug: 'research', id: 'composed', title: 'Research', icon: null, cover: home.meta.cover, coverY: home.meta.coverY,
  description: 'Physics research at the CMS experiment at CERN: a leptoquark search, neural networks for particle positions, and anomaly detection.',
});

// ----- Publications, conferences and workshops: its own page under Research -----
const pubIds = sections['Publications'];
const confIds = sections['Conferences/Workshops'];
const inspireNote = `<p class="n-text">A full list of publications can be found at <a href="https://inspirehep.net/authors/2090104" rel="noopener">INSPIRE HEP</a>.</p>`;
// Conferences/Workshops come as two Notion columns (names, dates). Zip them into one borderless table so each date stays on its event's row.
let confHtml = await home.renderList(confIds);
confHtml = confHtml.replace(
  /<div class="n-cols" style="--n:2"><div class="n-col" style="--r:[\d.]+">([\s\S]*?)<\/div><div class="n-col" style="--r:[\d.]+">([\s\S]*?)<\/div><\/div>/,
  (all, names, dates) => {
    const items = (s) => [...s.matchAll(/<p class="n-text[^"]*">([\s\S]*?)<\/p>/g)].map((m) => m[1]);
    const n = items(names), d = items(dates);
    if (!n.length || n.length !== d.length) throw new Error(`Conferences: ${n.length} names vs ${d.length} dates`);
    return `<table class="n-conf"><tbody>${n.map((x, i) => `<tr><td class="n-conf-name">${x}</td><td class="n-conf-date">${d[i]}</td></tr>`).join('')}</tbody></table>`;
  },
);
if (!confHtml.includes('n-conf')) throw new Error('Conferences table was not built');
write('publications',
  (await home.renderList([pubIds[0]])) + inspireNote + (await home.renderList(pubIds.slice(1))) + confHtml);
meta.push({
  // The pink section headings already say what is here, so the page heading is just "Research".
  slug: 'publications', id: 'composed', parent: 'research', title: 'Publications, Conferences and Workshops', heading: 'Research', icon: null, cover: home.meta.cover, coverY: home.meta.coverY,
  description: 'Publications by Sanjana Sekhar in JHEP and Physical Review D, with the conferences, schools and workshops attended.',
});

write('leadership-and-teaching', await home.renderList(dropHeader(section('Positions of Responsibility'))));
meta.push({
  slug: 'leadership-and-teaching', id: 'composed', title: 'Leadership and Teaching', icon: null, cover: home.meta.cover, coverY: home.meta.coverY,
  description: 'Roles in the CMS experiment at CERN (alignment, calibrations and data quality) and eight semesters as a teaching assistant at Johns Hopkins.',
});

// Leisure: her short intro, Instagram links, then everything from the old "Art, Photography and more" page.
const art = ctx['art-photography-and-more'];
const leisureIntro = dropHeader(section('Leisure')).filter((id) => val(home.blocks[id]).type !== 'page');
const instaHtml = `<div class="n-cols" style="--n:2"><div class="n-col" style="--r:0.3">${await home.renderList(instagramCol.content)}</div><div class="n-col" style="--r:0.7"></div></div>`;
write('leisure', (await home.renderList(leisureIntro)) + (await art.renderList(art.page.content || [])) + instaHtml);
meta.push({
  slug: 'leisure', id: 'composed', title: 'Leisure', icon: null, cover: home.meta.cover, coverY: home.meta.coverY,
  description: 'Fine art, photography, concerts, and the movies and TV shows Sanjana rewatches every year.',
});

// Professional Experience: a role line and one clickable card per article (src/articles/*.md, served at /professional-experience/<slug>/).
let peHtml = '<p class="n-text">I am the Grants and Research Programs Lead at <a href="https://diraclabs.com" rel="noopener">Dirac Labs</a> since March 2026.</p>';
peHtml += '<h2 id="articles" class="n-h1">Articles</h2>';
peHtml += articleCards();
write('professional-experience', peHtml);
meta.push({
  slug: 'professional-experience', id: 'composed', title: 'Professional Experience', icon: null, cover: home.meta.cover, coverY: home.meta.coverY,
  description: 'Professional experience of Sanjana Sekhar: grants and research programs lead at Dirac Labs, with articles on running grant proposals and building AI tools for funding workflows.',
});

// Get In Touch: the email / GitHub / LinkedIn icon row again (the form is added by the page template).
const linksList = home.page.content.find((id) => {
  const v = val(home.blocks[id]);
  return v?.type === 'column_list' && v.content.some((cid) => /github\.com/.test(colText(val(home.blocks[cid]), home.blocks)));
});
home.setColFilter((c, blocks) => !isResumeCol(c, blocks) && !isInstagramCol(c, blocks));
write('get-in-touch', await home.renderBlock(linksList));
home.setColFilter(() => true);
meta.push({
  slug: 'get-in-touch', id: 'composed', title: 'Get In Touch', icon: null, cover: home.meta.cover, coverY: home.meta.coverY,
  description: 'Get in touch with Sanjana Sekhar by email, GitHub, LinkedIn or the contact form.',
});

const order = ['index', 'professional-experience', 'research', 'publications', 'leadership-and-teaching', 'leisure', 'get-in-touch', 'leptoquarks', 'pixel-cnn', 'anomaly-detection', 'cms-roles', 'teaching'];
meta.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));
fs.mkdirSync(path.join(root, 'src/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'src/data/notion-pages.json'), JSON.stringify(meta, null, 2));
console.log('pages:', meta.map((m) => m.slug).join(', '));
console.log('images:', imageMap.size);
