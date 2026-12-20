import { callRpc } from './_shared/ssr.js';

export async function onRequest({ env, request }) {
  try {
    const entries = await callRpc(env, 'get_public_sitemap_entries', {});
    const origin = new URL(request.url).origin;
    const urls = new Set([`${origin}/`]);
    for (const entry of Array.isArray(entries) ? entries : []) {
      if (entry.store_slug) urls.add(`${origin}/store/${encodeURIComponent(entry.store_slug)}`);
      if (entry.product_id) urls.add(`${origin}/product/${encodeURIComponent(entry.product_id)}`);
    }
    const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...urls].map((url) => `<url><loc>${xmlEscape(url)}</loc></url>`).join('')}</urlset>`;
    return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=1800' } });
  } catch {
    const origin = new URL(request.url).origin;
    const fallback = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${xmlEscape(origin + '/')}</loc></url></urlset>`;
    return new Response(fallback, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
  }
}

function xmlEscape(value) {
<<<<<<< HEAD
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
=======
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll('"', '&apos;');
>>>>>>> eb899700b4f70fe8540b525a4338545f5abe7e76
}
