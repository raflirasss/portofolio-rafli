import { defineConfig, envField } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';
import { portfolio } from './src/data/portfolio';

// The production URL lives in src/data/portfolio.ts → seo.siteUrl.
// Every page is still prerendered (static). Only /api/admin/* runs on demand
// (Vercel function) so the /dashboard can save new projects.
export default defineConfig({
  site: portfolio.seo.siteUrl,
  trailingSlash: 'ignore',
  adapter: vercel(),
  // /print/ is the PDF version of the site, /dashboard is the admin — keep both out of the sitemap.
  integrations: [
    sitemap({ filter: (page) => !page.includes('/print') && !page.includes('/dashboard') }),
  ],
  env: {
    schema: {
      // Password for /dashboard. Required — without it the admin API refuses every request.
      ADMIN_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Optional extra key mixed into session signatures; change it to sign everyone out.
      ADMIN_SESSION_SECRET: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Optional: Upstash Redis REST credentials so the login lockout is shared by all server instances.
      UPSTASH_REDIS_REST_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      UPSTASH_REDIS_REST_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      // "local" writes files on disk (npm run dev); "github" commits to the repo (production).
      // Default: local in dev, github in production.
      ADMIN_STORAGE: envField.enum({ context: 'server', access: 'secret', values: ['local', 'github'], optional: true }),
      // Fine-grained GitHub token with "Contents: Read and write" on the repo below.
      GITHUB_TOKEN: envField.string({ context: 'server', access: 'secret', optional: true }),
      GITHUB_REPO: envField.string({ context: 'server', access: 'secret', default: 'raflirasss/portofolio-rafli' }),
      GITHUB_BRANCH: envField.string({ context: 'server', access: 'secret', default: 'main' }),
    },
  },
  prefetch: {
    prefetchAll: false,
    defaultStrategy: 'hover',
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
