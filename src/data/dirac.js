// Dirac Labs pages are Markdown files with `draft: true` until Sanjana approves them.
// Drafts are visible only in `astro dev`; production builds leave them out entirely
// (pages, nav links, sitemap).
const modules = import.meta.glob('../content/dirac-labs/*.md', { eager: true });

export function diracPages() {
  return Object.entries(modules)
    .map(([file, mod]) => ({
      slug: file.split('/').pop().replace(/\.md$/, ''),
      frontmatter: mod.frontmatter,
      Content: mod.Content,
    }))
    .filter((p) => !p.frontmatter.draft || import.meta.env.DEV)
    .sort((a, b) => (a.frontmatter.order ?? 99) - (b.frontmatter.order ?? 99));
}

export function diracHubVisible() {
  return diracPages().some((p) => p.slug === 'index');
}
