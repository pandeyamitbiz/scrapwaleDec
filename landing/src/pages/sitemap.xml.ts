import type { APIRoute } from 'astro';
import { slugs, href } from '../i18n/routes';
import { langs } from '../i18n/copy';

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL('https://scrapwale.tech');
  const urls = langs.flatMap((l) => slugs.map((s) => new URL(href(l, s), base).toString()));
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'content-type': 'application/xml' } });
};
