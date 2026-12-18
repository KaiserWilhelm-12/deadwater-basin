/// <reference types="vitest/config" />
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** Writes dist/sw.js: precaches every built file (cache-first), so the installed game runs offline. The cache name carries a content hash, so a new build replaces the old one. */
function offlineCache(): Plugin {
  let out = 'dist';
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
  return {
    name: 'deadwater-offline-cache',
    apply: 'build',
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      const files = walk(out).map((f) => relative(out, f).split(sep).join('/')).filter((f) => f !== 'sw.js').sort();
      const hash = createHash('sha1'); for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const version = hash.digest('hex').slice(0, 10);
      writeFileSync(join(out, 'sw.js'), `const CACHE = 'deadwater-${version}';
const FILES = ${JSON.stringify(['./', ...files])};
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request)));
});
`);
    },
  };
}

// The game's tests live in tests/; the backend in server/ has its own tests, run from that folder.
export default defineConfig({ base: './', plugins: [react(), offlineCache()], server: { host: true, port: 5180 }, test: { include: ['tests/**/*.test.ts'] } });
