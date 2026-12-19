/* 臺灣老城 3D：Service Worker（離線瀏覽 3D 場景） */
const VERSION = 'tw3d-v1.0.0';
const SHELL = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;
const SHELL_FILES = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/main.js', './js/island.js', './js/town.js', './js/people.js', './js/hud.js', './js/audio.js', './js/physics.js', './js/util.js',
  './vendor/three/three.module.min.js', './vendor/three/addons/controls/OrbitControls.js', './vendor/gsap.min.js', './vendor/Tone.js', './vendor/rapier.es.js',
  './data/places.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // 影片：交給瀏覽器直接串流（支援 Range 分段讀取），不進快取以免占滿空間
  if (url.pathname.includes('/videos/')) return;
  // 頁面導覽：網路優先，離線時回傳快取的首頁
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { caches.open(SHELL).then((c) => c.put('./index.html', res.clone())); return res; }).catch(() => caches.match('./index.html')));
    return;
  }
  // 其他靜態檔：快取優先、背景更新（stale-while-revalidate）
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res.ok && res.status === 200) { const copy = res.clone(); caches.open(url.pathname.includes('/posters/') ? RUNTIME : SHELL).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
