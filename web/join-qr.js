// Public landing URLs only. No user input, session, query or invitation token is
// ever encoded. The calling UI always supplies window.location.origin.
export const PUBLIC_JOIN_PATHS = Object.freeze({
  customer: '/join/customer', merchant: '/join/merchant', courier: '/join/courier',
});

export function publicJoinUrl(kind, origin) {
  if (!Object.hasOwn(PUBLIC_JOIN_PATHS, kind)) throw new Error('Choose a customer, merchant or courier joining page.');
  const base = new URL(origin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if ((base.protocol !== 'https:' && !(base.protocol === 'http:' && local))
      || base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('Joining links need this site’s secure origin. Use HTTPS outside local development.');
  }
  return `${base.origin}${PUBLIC_JOIN_PATHS[kind]}`;
}

export async function createJoinQr(kind, origin) {
  const url = publicJoinUrl(kind, origin);
  // Vendored, unmodified qrcode-generator js2.0.4 (MIT); no remote QR service.
  const { qrcode } = await import('./vendor/qrcode-generator-2.0.4.mjs');
  const code = qrcode(0, 'M');
  code.addData(url, 'Byte');
  code.make();
  const size = code.getModuleCount();
  const matrix = Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => code.isDark(row, col)));
  const quiet = 4;
  const dimension = size + quiet * 2;
  const path = matrix.flatMap((row, y) => row.flatMap((dark, x) => dark ? [`M${x + quiet},${y + quiet}h1v1h-1z`] : [])).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dimension} ${dimension}" width="256" height="256" role="img" aria-label="Scan to open GOKEYA ${kind} joining" shape-rendering="crispEdges"><rect width="${dimension}" height="${dimension}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  return { url, matrix, quiet, svg };
}
