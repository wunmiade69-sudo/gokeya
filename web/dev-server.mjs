import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountedMerchantResponse } from './merchant-mount.mjs';

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const settings = Object.fromEntries((await readFile(path.join(webRoot, '.dev.vars'), 'utf8'))
  .split(/\r?\n/)
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => {
    const separator = line.indexOf('=');
    return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
  }));

const port = Number(process.env.PORT || 8788);
const host = process.env.HOST || '0.0.0.0';
// Serve every top-level .js/.css/.svg asset with the correct MIME type.
// A hard-coded whitelist broke ES module loading when new modules were added.
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

function send(response, status, contentType, body) {
  response.writeHead(status, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    send(response, 405, 'text/plain; charset=utf-8', 'Method not allowed');
    return;
  }

  const mounted = await mountedMerchantResponse(url.pathname, {
    root: path.join(webRoot, '../merchant-dashboard'),
    config: { supabaseUrl: settings.SUPABASE_URL || '', supabaseAnonKey: settings.SUPABASE_ANON_KEY || '', customerSiteUrl: url.origin },
  });
  if (mounted) {
    send(response, mounted.status, mounted.type, request.method === 'HEAD' ? '' : mounted.body);
    return;
  }

  if (url.pathname === '/api/config') {
    if (!settings.SUPABASE_URL || !settings.SUPABASE_ANON_KEY) {
      send(response, 503, 'application/json; charset=utf-8', JSON.stringify({ error: 'Local Supabase configuration is missing.' }));
      return;
    }
    send(response, 200, 'application/json; charset=utf-8', JSON.stringify({
      supabaseUrl: settings.SUPABASE_URL,
      supabaseAnonKey: settings.SUPABASE_ANON_KEY,
      turnstileSiteKey: settings.TURNSTILE_SITE_KEY || '',
      metaPixelId: '',
      gaMeasurementId: '',
      googleAdsId: '',
      googleAdsConversionLabel: '',
      merchantDashboardUrl: process.env.MERCHANT_DASHBOARD_URL || `${url.origin}/merchant/workspace`,
    }));
    return;
  }

  if (url.pathname === '/robots.txt') {
    const origin = url.origin;
    send(response, 200, 'text/plain; charset=utf-8', `User-agent: *\nAllow: /\nDisallow: /checkout\nDisallow: /payment-result\nDisallow: /order-track\nSitemap: ${origin}/sitemap.xml\n`);
    return;
  }

  if (url.pathname === '/sitemap.xml') {
    send(response, 200, 'application/xml; charset=utf-8', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url.origin}/</loc></url></urlset>`);
    return;
  }

  // Resolve any existing static file under webRoot with the correct MIME type.
  const requested = url.pathname === '/' ? '/index.html' : url.pathname;
  const safe = path.normalize(requested).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(webRoot, safe);
  if (filePath.startsWith(webRoot)) {
    const ext = path.extname(filePath).toLowerCase();
    if (MIME[ext]) {
      try {
        const body = await readFile(filePath);
        send(response, 200, ext === '.js' ? MIME[ext] : MIME[ext], request.method === 'HEAD' ? '' : body);
        return;
      } catch { /* not found — fall through to SPA */ }
    }
  }

  // Client routes render from the real Supabase project after app.js loads.
  const html = await readFile(path.join(webRoot, 'index.html'));
  send(response, 200, 'text/html; charset=utf-8', request.method === 'HEAD' ? '' : html);
});

server.listen(port, host, () => {
  console.log(`Paxi local test server: http://localhost:${port}`);
  console.log(`Listening on ${host}:${port} for phone/LAN access.`);
});
