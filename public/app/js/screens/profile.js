import { api, state } from '../api.js';
import { esc, toast } from '../ui.js';
import { go } from '../main.js';

const ROLE = { admin: 'Менеджер проекта (администратор)', reception: 'Регистратура', vet: 'Врач', client: 'Владелец питомца' };

export default async function profile() {
  const u = state.user;
  if (!u) { go('login'); return { title: 'Профиль', html: '' }; }
  return { title: 'Профиль', html: `
    <div class="card" style="display:flex;gap:14px;align-items:center"><span class="ri" style="width:56px;height:56px;border-radius:18px;background:var(--brand-soft);display:grid;place-items:center;font-size:1.6rem">👤</span>
      <div><b>${esc(u.name)}</b><br><span class="muted small">${esc(u.email)}<br>${esc(ROLE[u.role] ?? u.role)}</span></div></div>
    <div class="rows">
      <a class="row" href="/" target="_blank"><span class="ri">🌐</span><span class="rt"><b>Сайт клиники</b><span>Полная версия в браузере</span></span><span class="chev">›</span></a>
      ${u.role === 'admin' ? '<a class="row" href="/admin" target="_blank"><span class="ri">🛠️</span><span class="rt"><b>Управление на сайте</b><span>Сотрудники, прайс, отчёты, резервные копии</span></span><span class="chev">›</span></a>' : ''}
    </div>
    <div class="card"><h3>О приложении</h3><p class="small">Мобильное приложение ветклиники «Доктор Хвост» и 15 лабораторных по дисциплине «Управление ИТ-проектами». Работает локально, без интернета (кроме карты и данных GitHub в ЛЗ 13).</p></div>
    <button class="btn danger block" data-logout>Выйти</button>`,
  mount(el) {
    el.querySelector('[data-logout]').addEventListener('click', async () => {
      try { await api('/api/logout', { method: 'POST', body: {} }); } catch { /* сессия уже закрыта */ }
      state.user = null; toast('Вы вышли'); go('home');
    });
  } };
}
