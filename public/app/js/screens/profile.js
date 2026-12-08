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
      ${u.role === 'admin' ? '<a class="row" href="#/ai-stats"><span class="ri">🤖</span><span class="rt"><b>ИИ-ассистент владельцев</b><span>Вопросы, оценки 👍/👎, время ответа</span></span><span class="chev">›</span></a>' : ''}
      <a class="row" href="/" target="_blank"><span class="ri">🌐</span><span class="rt"><b>Сайт клиники</b><span>Полная версия в браузере</span></span><span class="chev">›</span></a>
      ${u.role === 'admin' ? '<a class="row" href="/admin" target="_blank"><span class="ri">🛠️</span><span class="rt"><b>Управление на сайте</b><span>Сотрудники, прайс, отчёты, резервные копии</span></span><span class="chev">›</span></a>' : ''}
    </div>
    <div class="card"><h3>Установить на телефон</h3>
      ${window.matchMedia('(display-mode: standalone)').matches ? '<p class="small">✅ Приложение уже установлено и открыто с главного экрана.</p>'
        : state.installPrompt ? '<p class="small">Иконка появится на главном экране, приложение откроется без адресной строки и покажет сохранённые данные без интернета.</p><button class="btn block" type="button" data-install>📲 Установить приложение</button>'
        : '<p class="small">Android/Chrome: меню ⋮ → «Установить приложение» или «Добавить на главный экран». iPhone/Safari: «Поделиться» → «На экран „Домой“». Установка и офлайн работают, когда приложение открыто по https или на этом компьютере (localhost).</p>'}</div>
    <div class="card"><h3>О приложении</h3><p class="small">Мобильное приложение ветклиники «Доктор Хвост» и 15 лабораторных по дисциплине «Управление ИТ-проектами». Работает локально, без интернета (кроме карты и данных GitHub в ЛЗ 13).</p></div>
    <button class="btn danger block" data-logout>Выйти</button>`,
  mount(el) {
    el.querySelector('[data-install]')?.addEventListener('click', async () => {
      const p = state.installPrompt; if (!p) return;
      p.prompt(); await p.userChoice; state.installPrompt = null;
    });
    el.querySelector('[data-logout]').addEventListener('click', async () => {
      try { await api('/api/logout', { method: 'POST', body: {} }); } catch { /* сессия уже закрыта */ }
      state.user = null; toast('Вы вышли'); go('home');
    });
  } };
}
