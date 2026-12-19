/*
 * Optional Cloudflare Worker that lets the site read the visitor badge.
 *
 * The badge service answers every request with the SVG but sends no
 * Access-Control-Allow-Origin header, so a browser won't let the site read it.
 * This Worker asks the service for the badge (which counts one visit) and
 * passes the SVG back with that header added, for this site only.
 *
 * Requests that don't come from the site's own pages are refused without
 * touching the counter, so opening the Worker's address directly doesn't count.
 */
const BADGE = 'https://visitor-badge.laobi.icu/badge?page_id=Rafee-M.advising-ublock';
const SITE = 'https://rafee-m.github.io';

export default {
  async fetch(request) {
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
    if (request.headers.get('Origin') !== SITE) return new Response('Forbidden', { status: 403 });

    const upstream = await fetch(BADGE, { headers: { 'Cache-Control': 'no-cache' }, cf: { cacheTtl: 0 } });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': SITE,
        Vary: 'Origin',
      },
    });
  },
};
