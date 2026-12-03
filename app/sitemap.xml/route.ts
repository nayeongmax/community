import { site } from '../../lib/site';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const deploymentOrigin = new URL(request.url).origin;
  const productionOrigin = site.url.startsWith('http://localhost') ? deploymentOrigin : site.url;
  // The live function supplies the current sitemap pages. Use this deployment's
  // origin so a Deploy Preview can be tested before updating production.
  try {
    const sitemap = await fetch(new URL('/loop-sitemap-index.xml', deploymentOrigin), { cache: 'no-store', signal: AbortSignal.timeout(4000) });
    if (sitemap.ok) {
      const body = await sitemap.text();
      if (body.includes('<sitemapindex')) return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  } catch {
    // Keep both sitemap locations discoverable if the live index is temporarily unavailable.
  }
  const locations = ['/community-sitemap.xml', '/live-sitemap.xml'].map(path => '<sitemap><loc>' + new URL(path, productionOrigin) + '</loc></sitemap>').join('');
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + locations + '</sitemapindex>', {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
