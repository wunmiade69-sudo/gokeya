// Development-only file mount of the EXISTING merchant app. Not a cloned
// application or a production proxy. Hosted path routing needs owner approval.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { MERCHANT_ROUTES, WORKSPACE_MOUNT } from '../merchant-dashboard/paths.js';

const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon' };

export function mountedMerchantHtml(html) {
  return html.replace(/(href|src)="\/(?!\/)/g, `$1="${WORKSPACE_MOUNT}/`);
}

export async function mountedMerchantResponse(pathname, { root, config } = {}) {
  if (pathname !== WORKSPACE_MOUNT && !pathname.startsWith(`${WORKSPACE_MOUNT}/`)) return null;
  const relative = pathname.slice(WORKSPACE_MOUNT.length) || '/';
  const response = (status, type, body) => ({ status, type, body });
  if (relative === '/api/config') return response(200, 'application/json; charset=utf-8', JSON.stringify(config));
  if (MERCHANT_ROUTES.includes(relative.replace(/\/$/, '') || '/')) {
    const html = await readFile(path.join(root, 'index.html'), 'utf8');
    return response(200, 'text/html; charset=utf-8', mountedMerchantHtml(html));
  }
  // Only public, actual top-level modules/styles and the existing asset folder.
  // No .dev.vars, hidden folders, node_modules, arbitrary files or SPA fallback
  // for a missing module (which would conceal a broken import with HTML).
  let decoded;
  try { decoded = decodeURIComponent(relative); } catch { return response(400, 'text/plain', 'Invalid path'); }
  if (decoded.includes('\\') || decoded.split('/').some((part) => part.startsWith('.'))
      || !(/^\/[a-z0-9][a-z0-9.-]*\.(?:js|mjs|css)$/i.test(decoded) || /^\/assets\/[a-z0-9_./-]+$/i.test(decoded))) {
    return response(404, 'text/plain; charset=utf-8', 'Merchant page not found');
  }
  const type = TYPES[path.extname(decoded).toLowerCase()];
  if (!type) return response(404, 'text/plain; charset=utf-8', 'Asset not found');
  try { return response(200, type, await readFile(path.join(root, decoded))); }
  catch { return response(404, 'text/plain; charset=utf-8', 'Asset not found'); }
}
