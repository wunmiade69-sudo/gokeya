#!/usr/bin/env node
/* Prepare (never deploy) the existing Pages preview's complete public output.
 * Run: node tool/prepare_pages_preview.mjs /tmp/opencode/<new-directory>
 * Environment bindings stay in Cloudflare; .dev.vars is never copied. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFile, lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(root, 'web');
const destination = path.resolve(process.argv[2] || '.');
assert.equal(process.argv.length, 3, 'Provide one new output directory under /tmp/opencode.');
assert.ok(destination.startsWith('/tmp/opencode/'), 'Output must stay outside the source tree, under /tmp/opencode.');
await mkdir(destination); // Fail instead of overwriting an existing artifact.
const publicRoot = path.join(destination, 'public');
await mkdir(publicRoot);

const build = spawnSync('npm', ['run', 'build:functions'], {
  cwd: web, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
});
await writeFile(path.join(destination, 'functions-build.log'), `${build.stdout || ''}${build.stderr || ''}`, { flag: 'wx' });
assert.equal(build.status, 0, `Functions build failed; inspect ${destination}/functions-build.log.`);

const staticTypes = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.ico', '.woff', '.woff2', '.ttf', '.otf']);
const sources = new Map();
for (const item of await readdir(web, { withFileTypes: true })) {
  if (item.isSymbolicLink()) throw new Error('Public root contains a symbolic link; review it before packaging.');
  if (item.isFile() && (/^[a-z0-9][a-z0-9-]*\.(?:js|css)$/i.test(item.name)
    || ['index.html', 'favicon.svg', 'manifest.webmanifest', '_headers'].includes(item.name))) {
    sources.set(item.name, path.join(web, item.name));
  }
}
async function collectAssets(directory, relative = 'assets') {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (item.name.startsWith('.')) continue;
    if (item.isSymbolicLink()) throw new Error('Asset symbolic links are not allowed.');
    const name = `${relative}/${item.name}`, source = path.join(directory, item.name);
    if (item.isDirectory()) await collectAssets(source, name);
    else if (item.isFile() && staticTypes.has(path.extname(item.name).toLowerCase())) sources.set(name, source);
  }
}
await collectAssets(path.join(web, 'assets'));
for (const name of ['qrcode-generator-2.0.4.mjs', 'qrcode-generator-LICENSE.txt']) {
  sources.set(`vendor/${name}`, path.join(web, 'vendor', name));
}
sources.set('_worker.js', path.join(web, '.wrangler/out/index.js'));
sources.set('_routes.json', path.join(web, '.wrangler/routes.json'));
assert.ok(sources.size <= 20000, 'Pages asset limit exceeded.');

const records = [];
for (const [name, source] of [...sources].sort(([a], [b]) => a.localeCompare(b))) {
  const stat = await lstat(source);
  assert.ok(stat.isFile() && !stat.isSymbolicLink(), `Not a regular file: ${name}`);
  assert.ok(stat.size <= 25 * 1024 * 1024, `File exceeds Pages limit: ${name}`);
  assert.ok(!/(^|\/)(?:\.|node_modules|functions\/)|(?:\.map|\.dev\.vars|package(?:-lock)?\.json)$/.test(name), `Private source leaked: ${name}`);
  const target = path.join(publicRoot, name);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(source, target);
  const bytes = await readFile(target);
  records.push({ path: `/${name}`, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
}
const routes = JSON.parse(await readFile(path.join(publicRoot, '_routes.json'), 'utf8'));
for (const route of ['/', '/help', '/api/config', '/product/*', '/store/*']) assert.ok(routes.include.includes(route), `Missing Function route: ${route}`);
for (const file of ['help-page.js', 'passkey-client.js', 'cart-validation.js', 'auth.js', 'app.js', 'index.html', '_headers']) assert.ok(sources.has(file), `Missing public file: ${file}`);

const report = {
  preparedAt: new Date().toISOString(), status: 'prepared-not-deployed',
  project: 'paxi-commerce-live-test', branch: 'live-test', environment: 'preview',
  compatibilityDate: '2026-11-26', publicDirectory: publicRoot,
  fileCount: records.length, totalBytes: records.reduce((sum, file) => sum + file.size, 0),
  note: 'No upload, project edit, Auth enablement, database write, live-payment activation or production deployment was performed.',
  files: records,
};
await writeFile(path.join(destination, 'manifest.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ ...report, files: undefined, manifest: path.join(destination, 'manifest.json') }, null, 2));
