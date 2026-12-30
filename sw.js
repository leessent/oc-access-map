/* OC Access Map without a connection: keeps the page and every part of the map that was opened once. Files are asked for
   with ?v=<version>; each version has a cache of its own, and the old one goes once the new page is up. */
'use strict';
const HOME = new URL('./', self.location).href, NEXT = HOME + '?next', PAGE = 'page';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), v = u.searchParams.get('v');
  if (r.method !== 'GET' || !r.url.startsWith(HOME)) return;
  if (v && /^[0-9a-f]{8}$/.test(v)) e.respondWith(kept(r, v));
  else if (r.mode === 'navigate' && !u.search && /\/(index\.html)?$/.test(u.pathname)) e.respondWith(page(r));
});
async function kept(r, v) {
  const c = await caches.open('map-' + v), hit = await c.match(r.url);
  if (hit) return hit;
  const a = await fetch(r);
  if (a.status === 200) c.put(r.url, a.clone()).catch(() => { /* no room left */ });
  return a;
}
/** The page itself comes from the network when there is one, so a new version shows at once. */
async function page(r) {
  const c = await caches.open(PAGE), old = await c.match(HOME);
  try {
    const a = await (old ? Promise.race([fetch(r), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 5000))]) : fetch(r));
    if (a.status === 200) await c.put(NEXT, a.clone());
    return a;
  } catch (err) { if (old) return old; throw err; }
}
/* the page says it is up: { up: version, files: [what it cannot start without], keep: the whole map of an older version is saved } */
self.addEventListener('message', e => { if (e.data && e.data.up) e.waitUntil(up(e.data)); });
async function up({ up: v, files, keep }) {
  const p = await caches.open(PAGE), next = await p.match(NEXT), c = await caches.open('map-' + v);
  if (next) { await p.put(HOME, next); await p.delete(NEXT); } else if (!await p.match(HOME)) await p.add(HOME).catch(() => {});
  for (const f of files) { const u = new URL(f, HOME).href; if (!await c.match(u)) await c.add(u).catch(() => {}); }
  if (!keep) for (const k of await caches.keys()) if (k.startsWith('map-') && k !== 'map-' + v) await caches.delete(k);
}
