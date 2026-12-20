// Run after both production builds. Local static checks only, no network calls.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../', import.meta.url));
const secret = /sb_secret_[a-zA-Z0-9_-]{16,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|rzp_(?:live|test)_[A-Za-z0-9]+:[A-Za-z0-9_-]{12,}/;
const serviceRole = text => Array.from(text.matchAll(/eyJ[\w-]+\.([\w-]+)\.[\w-]+/g)).some(match => {
  try { return JSON.parse(Buffer.from(match[1], 'base64url').toString()).role === 'service_role'; }
  catch { return false; }
});

for (const app of ['student', 'admin']) {
  const out = join(root, 'dist', app, 'browser');
  const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter(f => f.isFile());
  assert(files.some(f => f.name === 'index.html'), 'Missing index.html for ' + app);
  assert(files.some(f => /^main.*\.js$/.test(f.name)), 'Missing app bundle for ' + app);
  const headers = readFileSync(join(out, '_headers'), 'utf8').replaceAll('\r','');
  assert.equal(headers, readFileSync(join(root,'projects',app,'public','_headers'),'utf8').replaceAll('\r',''));
  for (const line of ["frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'",
    'X-Frame-Options: DENY', 'X-Content-Type-Options: nosniff',
    'Referrer-Policy: strict-origin-when-cross-origin',
    ...(app === 'admin' ? ['X-Robots-Tag: noindex, nofollow'] : [])]) {
    assert(headers.includes(line), 'Missing header rule for ' + app + ' / ' + line);
  }
  for (const file of files) {
    if (/^(?:\.env(?:\..*)?|.*\.(?:map|pem|pfx|key|sql))$/i.test(file.name)) {
      throw Error('Unexpected file in ' + app + ' build: ' + file.name);
    }
    if (!/\.(?:js|mjs|html|css|json|svg|txt)$/i.test(file.name)) continue;
    const text = readFileSync(join(file.parentPath, file.name), 'utf8');
    if (secret.test(text) || serviceRole(text)) throw Error('Possible private credential in ' + app + ' / ' + file.name);
  }
  console.log('PASS', app, 'build files, header rules and known credential patterns');
}
