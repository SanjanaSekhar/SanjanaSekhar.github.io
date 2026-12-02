// Articles shown under the Professional Experience tab (Markdown in src/articles/).
const modules = import.meta.glob('../articles/*.md', { eager: true });

export function articles() {
  return Object.entries(modules)
    .map(([file, mod]) => ({
      slug: file.split('/').pop().replace(/\.md$/, ''),
      frontmatter: mod.frontmatter,
      compiledContent: mod.compiledContent,
    }))
    .sort((a, b) => (a.frontmatter.order ?? 99) - (b.frontmatter.order ?? 99));
}
