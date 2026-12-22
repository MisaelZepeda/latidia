/* Latidia — service worker: caché offline + notificaciones */
importScripts('js/core.js');

const CACHE = 'latidia-v26';
// Librerías externas versionadas (no cambian): caché primero
const CDN = ['https://www.gstatic.com/firebasejs/', 'https://cdn.jsdelivr.net/npm/'];
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'css/neu.css',
  'css/plus.css',
  'js/core.js',
  'js/firebase-config.js',
  'js/push-config.js',
  'js/cloud.js',
  'js/icons.js',
  'js/chart.js',
  'js/report-pdf.js',
  'js/labs.js',
  'js/medlib.js',
  'js/plus.js',
  'js/app.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/badge-96.png',
  'icons/favicon.svg',
  'icons/maskable-512.png'
];

// Librerías que conviene tener listas para usar la app sin conexión (si fallan no detienen la instalación)
const CDN_CACHE = 'latidia-cdn';
const CDN_ASSETS = [
  ...['app', 'auth', 'firestore'].map(m => `https://www.gstatic.com/firebasejs/12.19.0/firebase-${m}.js`),
  'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.8/dist/jspdf.plugin.autotable.min.js'
];
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname); // en desarrollo siempre se lee del disco

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    // cache:'reload' evita mezclar archivos viejos (caché HTTP de GitHub Pages, 10 min) con nuevos
    await (await caches.open(CACHE)).addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })));
    const cdn = await caches.open(CDN_CACHE);
    await Promise.all(CDN_ASSETS.map(async u => { try { if (!(await cdn.match(u, { ignoreVary: true }))) await cdn.add(u); } catch (_) {} }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== CDN_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (CDN.some(c => req.url.startsWith(c))) {
    e.respondWith((async () => {
      const cdn = await caches.open(CDN_CACHE);
      const hit = await cdn.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cdn.put(req, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }
  const url = new URL(req.url);
  if (url.origin !== location.origin || LOCAL) return;
  // Archivos propios: siempre los de esta versión (abre al instante, con mala señal o sin internet).
  // Las versiones nuevas llegan al cambiar CACHE: el navegador detecta el sw.js nuevo y la app se recarga sola.
  e.respondWith((async () => {
    const own = await caches.open(CACHE);
    const hit = await own.match(req.mode === 'navigate' ? 'index.html' : req, { ignoreSearch: true });
    return hit || fetch(req);
  })());
});

// Revisión periódica en segundo plano (Chrome/Edge con la app instalada)
self.addEventListener('periodicsync', e => {
  if (e.tag === 'medicsoft-reminders') e.waitUntil(MS.runReminders(self.registration));
});

// Mensajes desde la página
self.addEventListener('message', e => {
  if (e.data === 'check-reminders') e.waitUntil(MS.runReminders(self.registration));
});

// Notificaciones del servidor (llegan aunque la app esté cerrada)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Latidia', body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    // Aviso de nueva versión: descarga la actualización en segundo plano
    if (d.data && d.data.kind === 'update') { try { await self.registration.update(); } catch (_) {} }
    await self.registration.showNotification(d.title || 'Latidia', {
      body: d.body || '', tag: d.tag || undefined, data: d.data || {}, actions: d.actions || [],
      requireInteraction: !!d.requireInteraction, renotify: !!d.tag,
      icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', vibrate: [200, 100, 200]
    });
    try {
      if (d.tag) await MS.markSent([d.tag]);   // evita que el aviso local lo repita
      await MS.logNotifications([{ title: d.title || 'Latidia', body: d.body || '', data: d.data }]);
      await MS.updateBadge();
    } catch (_) {}
  })());
});

// Avisa al servidor desde el service worker (sin sesión: usa el secreto del dispositivo)
async function deviceAction(payload) {
  const cfg = await MS.DB.getKV('pushCfg', null);
  if (!cfg) return false;
  try {
    const r = await fetch(cfg.url + '/device-action', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ uid: cfg.uid, deviceId: cfg.deviceId, secret: cfg.secret }, payload))
    });
    return r.ok;
  } catch (_) { return false; }
}

self.addEventListener('notificationclick', e => {
  const n = e.notification;
  const data = n.data || {};
  n.close();
  e.waitUntil((async () => {
    if (e.action === 'taken' && data.key) {
      await MS.markTaken(data.key, 'taken');
      // La página sube este cambio a Firebase la próxima vez que esté abierta
      const box = await MS.DB.getKV('outbox', []);
      box.push({ store: 'intakes', id: data.key });
      await MS.DB.setKV('outbox', box);
      await deviceAction({ action: 'done', id: 'med:' + data.key }); // cancela el recordatorio repetido
      await MS.updateBadge();
      await broadcast({ type: 'data-changed' });
      return;
    }
    if (e.action === 'water') {
      const r = await MS.addWaterFromNotification(250);
      const box = await MS.DB.getKV('outbox', []);
      box.push({ store: 'water', id: r.rec.id });
      await MS.DB.setKV('outbox', box);
      for (const id of r.cancel) await deviceAction({ action: 'done', id }); // el servidor no repite avisos que ya no aplican
      await MS.markSent(r.cancel);
      await broadcast({ type: 'data-changed' });
      return;
    }
    if (e.action === 'snooze') {
      const actions = Array.from(n.actions || []).map(x => ({ action: x.action, title: x.title }));
      const viaServer = (await MS.serverPushActive()) &&
        await deviceAction({ action: 'snooze', id: n.tag, minutes: 10, title: n.title, body: n.body, data, actions });
      if (!viaServer) await MS.snooze({ tag: n.tag, title: n.title, body: n.body, data, actions }, 10);
      return;
    }
    const url = new URL(data.url || './', self.registration.scope).href;
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Nueva versión: recarga la app abierta para que tome los archivos nuevos
    if (data.kind === 'update' && wins.length) {
      for (const w of wins) if ('navigate' in w) await w.navigate(url).catch(() => {});
      if ('focus' in wins[0]) await wins[0].focus();
      return;
    }
    for (const w of wins) {
      if ('focus' in w) { await w.focus(); if ('navigate' in w) w.navigate(url).catch(() => {}); return; }
    }
    await self.clients.openWindow(url);
  })());
});

async function broadcast(msg) {
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  wins.forEach(w => w.postMessage(msg));
}
