import { communitySitemap } from '../../lib/server/community-sitemap';

export const dynamic = 'force-dynamic';

const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function GET() {
  const items = await communitySitemap();
  const body = items.map(item => '<url><loc>' + xml(item.url) + '</loc>' +
    (item.lastModified ? '<lastmod>' + new Date(item.lastModified).toISOString() + '</lastmod>' : '') + '</url>').join('');
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + body + '</urlset>', {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
}
