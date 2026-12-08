// Точка входа приложения: роутер по адресу после # и нижнее меню.
import { api, state } from './api.js';
import { esc, toast, close } from './ui.js';
import home from './screens/home.js';
import login from './screens/login.js';
import clinic from './screens/clinic.js';
import book from './screens/book.js';
import pets from './screens/pets.js';
import profile from './screens/profile.js';
import assistant from './screens/assistant.js';
import aistats from './screens/aistats.js';
import petCard from './screens/pet.js';
import { labsList, labScreen, sectionScreen } from './screens/labs.js';

// Маршруты: путь → экран. :n и :i — параметры.
const ROUTES = [
  ['home', home], ['login', login], ['clinic', clinic], ['book', book], ['pets', pets], ['profile', profile], ['assistant', assistant], ['ai-stats', aistats], ['pet/:id', petCard],
  ['labs', labsList], ['lab/:n', labScreen], ['lab/:n/s/:i', sectionScreen],
];

function match(path) {
  for (const [pattern, screen] of ROUTES) {
    const keys = [];
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
    const m = path.match(re);
    if (m) return { screen, params: Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

function tabs() {
  const u = state.user;
  if (!u) return [['home', '🏠', 'Главная'], ['clinic', '🏥', 'Клиника'], ['login', '👤', 'Войти']];
  if (u.role === 'client') return [['home', '🏠', 'Главная'], ['book', '📅', 'Запись'], ['assistant', '🤖', 'Ассистент'], ['pets', '🐾', 'Питомцы'], ['profile', '👤', 'Профиль']];
  return [['home', '🏠', 'Главная'], ['clinic', '🏥', 'Клиника'], ['labs', '🧪', 'Лабы 1–15'], ['profile', '👤', 'Профиль']];
}

let lastDepth = 0;
let renderId = 0;

export async function render() {
  close();
  const id = ++renderId;
  const path = location.hash.replace(/^#\/?/, '') || 'home';
  const m = match(path) ?? match('home');
  const depth = path.split('/').length;
  const app = document.getElementById('app');
  let view;
  try {
    view = await m.screen(m.params);
  } catch (e) {
    if (e.status === 401) { location.hash = '#/login'; return; }
    view = { title: 'Ошибка', html: `<div class="err">${esc(e.message)}</div>` };
  }
  if (id !== renderId) return; // пользователь уже ушёл на другой экран
  const top = path.split('/')[0];
  const active = { lab: 'labs', pet: 'pets', 'ai-stats': 'home' }[top] ?? top;
  const keepToast = app.querySelector('.toast'); // уведомление переживает переход на другой экран
  app.innerHTML = `
    <header class="top">
      ${view.back ? `<a class="icon-btn" href="#/${esc(view.back)}" aria-label="Назад">‹</a>` : '<img src="/static/favicon.svg" alt="" width="34" height="34">'}
      <h1>${esc(view.title)}${view.sub ? `<span class="sub">${esc(view.sub)}</span>` : ''}</h1>
      ${view.action ?? ''}
    </header>
    <main class="screen ${depth >= lastDepth ? 'enter' : 'back'}">${view.html}</main>
    ${view.fab ? `<button class="fab" type="button" aria-label="${esc(view.fab.label)}" data-fab>+</button>` : ''}
    <nav class="tabbar" aria-label="Разделы">${tabs().map(([href, icon, label]) => `<a href="#/${href}" class="${active === href ? 'on' : ''}"><span class="ti">${icon}</span>${label}</a>`).join('')}</nav>`;
  if (keepToast) app.append(keepToast);
  lastDepth = depth;
  const screenEl = app.querySelector('.screen');
  if (view.fab) app.querySelector('[data-fab]').addEventListener('click', view.fab.onClick);
  try { await view.mount?.(screenEl, app); } catch (e) { toast(e.message, true); }
}

export const go = (path) => { location.hash = `#/${path}`; };
export const refresh = () => render();

window.addEventListener('hashchange', render);

// Установка на главный экран и работа без интернета (service worker — /app-sw.js).
// Браузер разрешает это только на https или localhost; по Wi-Fi через http приложение работает как обычный сайт.
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/app-sw.js', { scope: '/' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => { document.documentElement.dataset.sw = 'ready'; }) // метка для проверки: офлайн-режим включён
    .catch(() => { /* без офлайна — не страшно */ });
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installPrompt = e; });
window.addEventListener('appinstalled', () => { state.installPrompt = null; toast('Приложение установлено'); });
const onlineState = () => document.documentElement.classList.toggle('offline', !navigator.onLine);
window.addEventListener('offline', () => { onlineState(); toast('Нет интернета — показываем сохранённые данные', true); });
window.addEventListener('online', () => { onlineState(); toast('Снова онлайн'); render(); });
onlineState();
(async () => {
  try { state.user = (await api('/api/me')).user; } catch { state.user = null; }
  render();
})();
