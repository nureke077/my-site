// Service worker приложения: оболочка и последние данные доступны без интернета.
// Отдаётся сервером по адресу /app-sw.js, чтобы управлять страницей /app.
// Стратегия «сначала сеть»: онлайн всегда свежие данные, офлайн — последняя сохранённая копия.
const CACHE = 'khvost-app-v1';
const SHELL = [
  '/app', '/static/app/app.css', '/static/app/manifest.webmanifest', '/static/favicon.svg', '/static/app/icon-192.png',
  '/static/app/js/main.js', '/static/app/js/api.js', '/static/app/js/ui.js', '/static/app/js/charts.js',
  '/static/app/js/screens/home.js', '/static/app/js/screens/login.js', '/static/app/js/screens/clinic.js', '/static/app/js/screens/book.js',
  '/static/app/js/screens/pets.js', '/static/app/js/screens/pet.js', '/static/app/js/screens/profile.js', '/static/app/js/screens/assistant.js',
  '/static/app/js/screens/aistats.js', '/static/app/js/screens/labs.js', '/static/app/js/labs/schema.js', '/static/app/js/labs/calc.js',
  '/static/app/js/labs/panels.js', '/static/app/js/labs/store.js', '/static/vendor/leaflet/leaflet.css', '/static/vendor/leaflet/leaflet.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Изменения (запись, отмена, чат) и чужие сайты — только через сеть
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Только то, что нужно приложению: его страница, статика, картинки и чтение API
  if (!(url.pathname === '/app' || /^\/(static|art|pets|doctors)\//.test(url.pathname) || url.pathname.startsWith('/api/'))) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    } catch {
      const hit = await caches.match(req, { ignoreSearch: url.pathname.startsWith('/static/') });
      if (hit) return hit;
      if (url.pathname.startsWith('/api/')) {
        return new Response(JSON.stringify({ error: 'Нет интернета — эти данные ещё не сохранены на телефоне' }), { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
      }
      return Response.error();
    }
  })());
});
