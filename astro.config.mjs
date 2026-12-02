import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// User site: repo named SanjanaSekhar.github.io, so no `base` is needed.
export default defineConfig({
  site: 'https://sanjanasekhar.github.io',
  integrations: [
    sitemap(),
  ],
  trailingSlash: 'always',
  build: { format: 'directory' },
  redirects: {
    // The Art page now lives inside the Leisure tab.
    '/art-photography-and-more/': '/leisure/',
  },
});
