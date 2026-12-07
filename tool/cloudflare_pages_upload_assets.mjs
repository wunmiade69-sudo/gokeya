import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webRoot = path.join(projectRoot, 'web');
const assetPaths = ['index.html', 'app.js', 'catalog-query.js', 'styles.css', 'favicon.svg'];
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

if (process.stdin.isTTY) process.stdin.setRawMode(true);
const input = createInterface({ input: process.stdin, terminal: false });
const jwt = await new Promise((resolve, reject) => {
  input.once('line', (line) => {
    input.close();
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    resolve(line.trim());
  });
  input.once('error', reject);
});
if (!jwt) throw new Error('Pages upload token is missing.');

const assets = await Promise.all(assetPaths.map(async (relativePath) => {
  const content = await readFile(path.join(webRoot, relativePath));
  return {
    relativePath,
    content,
    hash: createHash('sha256').update(content).digest('hex'),
    contentType: contentTypes[path.extname(relativePath)] || 'application/octet-stream',
  };
}));
const hashes = assets.map((asset) => asset.hash);

async function pagesAssetRequest(endpoint, body) {
  const response = await fetch(`https://api.cloudflare.com/client/v4${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    throw new Error(`Pages asset request failed (${response.status}): ${JSON.stringify(result?.errors || [])}`);
  }
  return result.result;
}

const missing = await pagesAssetRequest('/pages/assets/check-missing', { hashes });
const missingHashes = new Set(Array.isArray(missing) ? missing : []);
if (missingHashes.size) {
  await pagesAssetRequest('/pages/assets/upload', assets
    .filter((asset) => missingHashes.has(asset.hash))
    .map((asset) => ({
      key: asset.hash,
      value: asset.content.toString('base64'),
      metadata: { contentType: asset.contentType },
      base64: true,
    })));
}
await pagesAssetRequest('/pages/assets/upsert-hashes', { hashes });

const manifest = Object.fromEntries(assets.map((asset) => [`/${asset.relativePath}`, asset.hash]));
process.stdout.write(JSON.stringify(manifest));
