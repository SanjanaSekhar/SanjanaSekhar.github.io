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
const urlFor = (slug) => (slug === 'index' ? '/' : `/${slug}/`);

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
  counters[slug] = (counters[slug] || 0) + 1;
  const nn = String(counters[slug]).padStart(2, '0');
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
async function renderPage(pageId, slug) {
  const blocks = JSON.parse(fs.readFileSync(path.join(dataDir, pageId + '.json')));
  const page = val(blocks[pageId]);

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
    const t = inline(v.properties?.title);
    const cc = colorClass(v.format?.block_color);
    const clsAttr = (extra) => ` class="${[extra, cc].filter(Boolean).join(' ')}"`;
    const kids = (v.type === 'text' || v.type === 'bulleted_list') && v.content?.length ? await renderList(v.content) : '';
    switch (v.type) {
      case 'header': return `<h2${clsAttr('n-h1')}>${t}</h2>`;
      case 'sub_header': return `<h3${clsAttr('n-h2')}>${t}</h3>`;
      case 'sub_sub_header': return `<h4${clsAttr('n-h3')}>${t}</h4>`;
      case 'text': return t ? `<p${clsAttr('n-text')}>${t}</p>${kids ? `<div class="n-indent">${kids}</div>` : ''}` : `<p class="n-text n-empty">&nbsp;</p>`;
      case 'quote': return `<blockquote${clsAttr('n-quote')}><div>${t}</div></blockquote>`;
      case 'bulleted_list': return `<li${clsAttr('')}><div>${t}</div>${kids ? `<div class="n-sub">${kids}</div>` : ''}</li>`;
      case 'column_list': {
        const cols = v.content || [];
        const n = cols.length;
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
        return `<a class="n-pagelink ${cc}" href="${urlFor(s)}"><span class="n-pageicon">${v.format?.page_icon || ''}</span><span class="n-pagetitle">${inline(v.properties?.title)}</span></a>`;
      }
      default:
        console.warn('Unhandled block type', v.type, id);
        return '';
    }
  }

  const body = await renderList(page.content || []);
  let cover = null;
  if (page.format?.page_cover) cover = await localImage(slug, 'cover:' + pageId, page.format.page_cover, pageId);
  const title = (page.properties?.title || []).map((s) => s[0]).join('').trim();
  const firstText = (() => {
    for (const id of page.content || []) {
      const v = val(blocks[id]);
      const grab = (b) => (b?.properties?.title || []).map((s) => s[0]).join('').trim();
      if (v?.type === 'text' && grab(v)) return grab(v);
      if (v?.type === 'column_list') for (const cid of v.content) for (const bid of val(blocks[cid]).content || []) {
        const b = val(blocks[bid]);
        if ((b?.type === 'text' || b?.type === 'quote') && grab(b)) return grab(b);
      }
    }
    return '';
  })();
  fs.writeFileSync(path.join(outHtml, slug + '.html'), body);
  return {
    slug,
    id: pageId,
    title,
    icon: page.format?.page_icon || null,
    cover,
    coverY: page.format?.page_cover_position != null ? Number(((1 - page.format.page_cover_position) * 100).toFixed(2)) : 50,
    description: firstText.replace(/\s+/g, ' ').slice(0, 200),
  };
}

const meta = [];
for (const [id, slug] of Object.entries(PAGES)) {
  meta.push(await renderPage(id, slug));
  console.log('rendered', slug);
}
fs.mkdirSync(path.join(root, 'src/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'src/data/notion-pages.json'), JSON.stringify(meta, null, 2));
console.log('images:', imageMap.size);
