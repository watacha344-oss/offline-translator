// 一度開いたら、ネットがなくても使えるようにするためのキャッシュ
const VERSION = 'v3';
const SHELL = `shell-${VERSION}`;
const DATA = `data-${VERSION}`;
const LIB = 'lib-v1';
const PRECACHE = ['./', 'index.html', 'style.css', 'js/app.js', 'js/dict.js', 'js/morph.js', 'js/worker.js',
  'data/en.json', 'data/extra.json', 'data/config.json', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => ![SHELL, DATA, LIB].includes(k) && !k.startsWith('transformers')).map((k) => caches.delete(k)),
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // AI モデル本体(Hugging Face)は Transformers.js 自身が保存するので触らない
  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith('/data/ja.json') || url.pathname.endsWith('/data/en.json')) {
      e.respondWith(cacheFirst(req, DATA)); // 大きな辞書は一度取ったら使い回す
    } else {
      e.respondWith(networkFirst(req, SHELL)); // 画面やコードは新しい版を優先
    }
  } else if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(cacheFirst(req, LIB));
  }
});

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function networkFirst(req, name) {
  const cache = await caches.open(name);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw new Error('offline');
  }
}
