// ИИ-ассистент владельца: чат с локальной моделью (qwen2.5:3b через Ollama), переписка хранится в базе
import { api, state } from '../api.js';
import { esc, toast } from '../ui.js';
import { go, refresh } from '../main.js';

const HINTS = ['Где ближайший круглосуточный филиал?', 'Когда у нас следующий приём?', 'Сколько стоит вакцинация?', 'Кот чешется и лысеет, к кому записаться?', 'Мысық тамақ ішпейді, не істеу керек?'];
const time = (s) => (s ? s.slice(11, 16) : new Date().toTimeString().slice(0, 5));
// Ответ модели — обычный текст: экранируем и сохраняем переносы строк, **жирный** делаем жирным
const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

// Винительный падеж для кнопки: «Записаться к терапевту»
const TO = { Терапевт: 'терапевту', Дерматолог: 'дерматологу', Хирург: 'хирургу', Стоматолог: 'стоматологу', Офтальмолог: 'офтальмологу' };

function bubble(m) {
  if (m.role !== 'assistant' || !m.id) {
    const meta = m.role === 'assistant' ? '' : time(m.created_at);
    return `<div class="msg ${m.role === 'user' ? 'me' : 'bot'}"><div class="bub">${fmt(m.text)}</div>${meta ? `<span class="meta">${meta}</span>` : ''}</div>`;
  }
  const meta = `${m.source === 'ai' ? `ИИ · ${esc(m.model)}` : 'без ИИ · правила'}${m.latency_ms ? ` · ${(m.latency_ms / 1000).toFixed(1)} с` : ''} · ${time(m.created_at)}`;
  const act = m.emergency
    ? '<a class="btn danger sm" href="tel:+77172200001">📞 Позвонить в клинику</a>'
    : m.specialty ? `<button class="btn soft sm" type="button" data-book-spec="${esc(m.specialty)}">📅 Записаться к ${esc(TO[m.specialty] ?? m.specialty)}</button>` : '';
  return `<div class="msg bot" data-id="${m.id}"><div class="bub">${fmt(m.text)}</div>${act ? `<div class="msg-act">${act}</div>` : ''}
    <span class="meta">${meta}<span class="rate" role="group" aria-label="Оцените ответ">
      <button type="button" data-rate="1" class="${m.rating === 1 ? 'on' : ''}" aria-pressed="${m.rating === 1}" aria-label="Полезный ответ">👍</button>
      <button type="button" data-rate="-1" class="${m.rating === -1 ? 'on' : ''}" aria-pressed="${m.rating === -1}" aria-label="Плохой ответ">👎</button></span></span></div>`;
}

export default async function assistant() {
  if (state.user?.role !== 'client') { go('login'); return { title: 'Ассистент', html: '' }; }
  const d = await api('/api/assistant');
  const status = d.available
    ? `<span class="tag ok">● ${esc(d.model)} · ${esc(d.engine)}</span>`
    : '<span class="tag ex">● модель не запущена — отвечают правила</span>';
  return {
    title: 'ИИ-ассистент', sub: 'вопросы о клинике и питомцах',
    action: d.messages.length ? '<button class="icon-btn" type="button" data-clear aria-label="Очистить переписку">🗑</button>' : '',
    html: `
      <div class="ai-head card"><p class="small">${status}</p>
        <p class="small muted">Модель <b>${esc(d.model)}</b> работает локально через <b>${esc(d.engine)}</b> на сервере клиники — переписка не уходит в интернет и хранится в базе приложения. Ассистент не ставит диагноз.</p></div>
      <div class="chat" data-chat>${d.messages.map(bubble).join('') || `<div class="msg bot"><div class="bub">Здравствуйте, ${esc(state.user.name.split(' ')[0])}! Я знаю адреса филиалов, цены, ваши записи и подскажу, к какому врачу обратиться. Сәлеметсіз бе! Қазақша да сұрай аласыз.</div></div>`}</div>
      <div class="hints" data-hints ${d.messages.length ? 'hidden' : ''}>${HINTS.map((h) => `<button type="button" class="chip">${esc(h)}</button>`).join('')}</div>
      <div style="height:64px"></div>`,
    mount(el, app) {
      const chat = el.querySelector('[data-chat]');
      const form = document.createElement('form');
      form.className = 'composer';
      form.innerHTML = '<input name="q" placeholder="Спросите ассистента…" autocomplete="off" maxlength="500" aria-label="Вопрос ассистенту"><button class="btn" type="submit" aria-label="Отправить">➤</button>';
      app.append(form);
      const input = form.q;
      const scroll = () => { el.scrollTop = el.scrollHeight; };
      scroll();

      async function send(text) {
        text = text.trim();
        if (!text) return;
        input.value = ''; input.disabled = true; form.querySelector('button').disabled = true;
        el.querySelector('[data-hints]')?.remove();
        chat.insertAdjacentHTML('beforeend', bubble({ role: 'user', text }));
        chat.insertAdjacentHTML('beforeend', '<div class="msg bot" data-typing><div class="bub typing"><i></i><i></i><i></i></div><span class="meta">думает…</span></div>');
        scroll();
        try {
          const r = await api('/api/assistant', { method: 'POST', body: { text } });
          chat.querySelector('[data-typing]')?.remove();
          chat.insertAdjacentHTML('beforeend', bubble(r));
        } catch (e) {
          chat.querySelector('[data-typing]')?.remove();
          toast(e.message, true);
        } finally {
          input.disabled = false; form.querySelector('button').disabled = false; input.focus(); scroll();
        }
      }
      form.addEventListener('submit', (e) => { e.preventDefault(); send(input.value); });
      chat.addEventListener('click', async (e) => {
        const spec = e.target.closest('[data-book-spec]');
        if (spec) {
          // Вопрос владельца переносим в «Что беспокоит» — врач увидит жалобу в записи
          const q = spec.closest('.msg')?.previousElementSibling?.querySelector('.bub')?.textContent;
          state.bookSpecialty = spec.dataset.bookSpec; state.bookComplaint = q ?? '';
          go('book'); return;
        }
        const b = e.target.closest('[data-rate]');
        if (!b) return;
        const msg = b.closest('[data-id]');
        const value = b.classList.contains('on') ? 0 : Number(b.dataset.rate); // повторное нажатие снимает оценку
        try {
          await api(`/api/assistant/${msg.dataset.id}/rate`, { method: 'POST', body: { rating: value } });
          msg.querySelectorAll('[data-rate]').forEach((x) => { const on = Number(x.dataset.rate) === value; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
          if (value) toast(value > 0 ? 'Спасибо за оценку!' : 'Спасибо — учтём, ответ попадёт на разбор');
        } catch (err) { toast(err.message, true); }
      });
      el.querySelectorAll('[data-hints] .chip').forEach((b) => b.addEventListener('click', () => send(b.textContent)));
      app.querySelector('[data-clear]')?.addEventListener('click', async () => {
        if (!confirm('Удалить всю переписку с ассистентом?')) return;
        await api('/api/assistant', { method: 'DELETE', body: {} }); refresh();
      });
    },
  };
}
