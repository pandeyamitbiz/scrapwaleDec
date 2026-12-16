import { defineConfig } from 'astro/config';

// Static site. Output goes to dist/ and is served by Caddy from /var/www/landing (see ../deploy/Caddyfile).
export default defineConfig({
  site: 'https://scrapwale.tech',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory' },
  server: { port: 4321 },
});
