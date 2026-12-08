// Клиника: карта филиалов (Leaflet + OpenStreetMap), врачи, услуги — данные из базы сайта
import { api, state } from '../api.js';
import { esc, money, toast } from '../ui.js';
import { go } from '../main.js';

// Leaflet уже лежит в проекте (public/vendor/leaflet) — подгружаем один раз, только на этом экране
let leaflet;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  leaflet ??= new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '/static/vendor/leaflet/leaflet.css';
    document.head.append(css);
    const js = document.createElement('script');
    js.src = '/static/vendor/leaflet/leaflet.js';
    js.onload = () => resolve(window.L);
    js.onerror = () => { leaflet = null; reject(new Error('Карта не загрузилась')); };
    document.head.append(js);
  });
  return leaflet;
}

// Расстояние по прямой, км
function km(a, b) {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const route = (b) => `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`;
const tel = (p) => `tel:${p.replace(/\s/g, '')}`;

export default async function clinic() {
  const c = await api('/api/clinic');
  const client = state.user?.role === 'client';
  return { title: 'Клиника', sub: `${c.branches.length} филиалов · ${c.doctors.length} врачей`, back: client ? 'home' : null, html: `
    <div class="app-map" data-map role="region" aria-label="Карта филиалов"><p class="small muted" style="padding:16px">Загрузка карты…</p></div>
    <div class="btns"><button class="btn soft sm" type="button" data-near>📍 Ближайший ко мне</button><span class="small muted" style="align-self:center">🔴 — круглосуточно</span></div>
    <div class="section-title"><h3>Филиалы</h3></div>
    <div class="rows">${c.branches.map((b) => `<div class="row" data-branch="${b.id}" tabindex="0"><span class="ri pin${b.is_24h ? ' h24' : ''}">${b.id}</span>
      <span class="rt"><b>${esc(b.name)} ${b.is_24h ? '<span class="tag bad">24/7</span>' : ''}</b><span>${esc(b.address)} · ${esc(b.hours)}</span><span data-dist></span></span>
      <a class="btn ghost sm" href="${route(b)}" target="_blank" rel="noopener" aria-label="Маршрут до филиала ${esc(b.name)}">🧭</a></div>`).join('')}</div>
    <div class="section-title"><h3>Врачи</h3></div>
    <div class="rows">${c.doctors.map((d) => `<div class="row"><span class="ri"><img src="/doctors/${d.id}/photo" alt="" loading="lazy"></span><span class="rt"><b>${esc(d.name)}</b><span>${esc(d.specialty)} · ${esc(d.branch_name ?? '')}</span></span></div>`).join('')}</div>
    <div class="section-title"><h3>Услуги и цены</h3></div>
    <div class="rows">${c.services.map((s) => `<div class="row"><span class="ri">💊</span><span class="rt"><b>${esc(s.name)}</b><span>${esc(s.category)} · ${s.duration_min} мин</span></span><b>${money(s.price)}</b></div>`).join('')}</div>`,
  async mount(el) {
    const box = el.querySelector('[data-map]');
    let L;
    try { L = await loadLeaflet(); } catch (e) { box.innerHTML = `<p class="small muted" style="padding:16px">${esc(e.message)}. Адреса филиалов — ниже.</p>`; return; }
    if (!box.isConnected) return; // пользователь уже ушёл с экрана
    box.innerHTML = '';
    const map = L.map(box, { zoomControl: true, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    const markers = {};
    for (const b of c.branches) {
      const icon = L.divIcon({ className: `map-pin${b.is_24h ? ' map-pin-24' : ''}`, html: `<span>${b.id}</span>`, iconSize: [32, 42], iconAnchor: [16, 42], popupAnchor: [0, -38] });
      markers[b.id] = L.marker([b.lat, b.lng], { icon, title: b.name }).addTo(map).bindPopup(`<div class="map-popup"><b>${esc(b.name)}</b>${b.is_24h ? ' · 24/7' : ''}
        <p>${esc(b.address)}<br>${esc(b.hours)} · <a href="${tel(b.phone)}">${esc(b.phone)}</a></p>
        <div class="btns">${client ? `<button class="btn sm" type="button" data-book-branch="${b.id}">Записаться</button>` : ''}<a class="btn ghost sm" href="${route(b)}" target="_blank" rel="noopener">Маршрут</a></div></div>`);
    }
    const all = L.latLngBounds(c.branches.map((b) => [b.lat, b.lng]));
    map.fitBounds(all, { padding: [24, 24] });
    // Карта внутри экрана с анимацией: пересчитываем размер, когда экран встал на место
    setTimeout(() => { map.invalidateSize(); map.fitBounds(all, { padding: [24, 24] }); }, 260);

    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-book-branch]');
      if (b) { state.bookBranch = b.dataset.bookBranch; go('book'); }
    });
    el.querySelectorAll('[data-branch]').forEach((row) => {
      const show = (e) => {
        if (e.target.closest('a')) return;
        const b = c.branches.find((x) => String(x.id) === row.dataset.branch);
        map.setView([b.lat, b.lng], 15); markers[b.id].openPopup();
        el.scrollTo({ top: 0, behavior: 'smooth' });
      };
      row.addEventListener('click', show);
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter') show(e); });
    });

    el.querySelector('[data-near]').addEventListener('click', () => {
      if (!navigator.geolocation) { toast('Телефон не даёт определить место', true); return; }
      navigator.geolocation.getCurrentPosition((p) => {
        const me = { lat: p.coords.latitude, lng: p.coords.longitude };
        const sorted = c.branches.map((b) => ({ b, d: km(me, b) })).sort((x, y) => x.d - y.d);
        for (const { b, d } of sorted) el.querySelector(`[data-branch="${b.id}"] [data-dist]`).textContent = `≈ ${d.toFixed(1)} км от вас`;
        L.circleMarker([me.lat, me.lng], { radius: 8, color: '#2457c5', fillOpacity: 0.8 }).addTo(map).bindTooltip('Вы здесь');
        const near = sorted[0].b;
        map.fitBounds(L.latLngBounds([[me.lat, me.lng], [near.lat, near.lng]]), { padding: [40, 40], maxZoom: 15 });
        markers[near.id].openPopup();
        toast(`Ближайший: ${near.name}, ≈ ${sorted[0].d.toFixed(1)} км`);
      }, () => toast('Не удалось определить место — разрешите доступ к геолокации (на телефоне по Wi-Fi браузер может запретить её для http)', true), { timeout: 10000 });
    });
  } };
}
