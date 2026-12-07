import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dashboardRoot = path.dirname(fileURLToPath(import.meta.url));
let settings = {};
try {
  settings = Object.fromEntries((await readFile(path.join(dashboardRoot, '.dev.vars'), 'utf8'))
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    }));
} catch {
  // A missing .dev.vars is reported by /api/config as a configuration error.
}

const port = Number(process.env.PORT || 8789);
const host = process.env.HOST || '0.0.0.0';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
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

  if (url.pathname === '/api/config') {
    if (!settings.SUPABASE_URL || !settings.SUPABASE_ANON_KEY) {
      send(response, 503, 'application/json; charset=utf-8', JSON.stringify({ error: 'Local Supabase configuration is missing.' }));
      return;
    }
    send(response, 200, 'application/json; charset=utf-8', JSON.stringify({
      supabaseUrl: settings.SUPABASE_URL,
      supabaseAnonKey: settings.SUPABASE_ANON_KEY,
      customerSiteUrl: process.env.CUSTOMER_SITE_URL || settings.CUSTOMER_SITE_URL || 'http://localhost:8788',
    }));
    return;
  }

  // Serve real static assets (including /assets/brand/* used by the login and
  // header). The old hard-coded whitelist returned index.html for SVG logos,
  // which made the merchant site's branding and links appear broken locally.
  const requested = url.pathname === '/' ? '/index.html' : url.pathname;
  const safe = path.normalize(requested).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(dashboardRoot, safe);
  if (filePath.startsWith(dashboardRoot)) {
    const ext = path.extname(filePath).toLowerCase();
    if (MIME[ext]) {
      try {
        const body = await readFile(filePath);
        send(response, 200, MIME[ext], request.method === 'HEAD' ? '' : body);
        return;
      } catch { /* not a real file — fall through to the SPA shell */ }
    }
  }

  // Client routes render from the real Supabase project after app.js loads.
  const html = await readFile(path.join(dashboardRoot, 'index.html'));
  send(response, 200, 'text/html; charset=utf-8', request.method === 'HEAD' ? '' : html);
});

server.listen(port, host, () => {
  console.log(`GOKEYA Merchant Portal local test server: http://localhost:${port}`);
  console.log(`Listening on ${host}:${port} for phone/LAN access.`);
});