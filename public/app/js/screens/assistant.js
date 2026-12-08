// ИИ-ассистент владельца: чат с локальной моделью (qwen2.5:3b через Ollama), переписка хранится в базе
import { api, state } from '../api.js';
import { esc, toast } from '../ui.js';
import { go, refresh } from '../main.js';

const HINTS = ['Где ближайший круглосуточный филиал?', 'Когда у нас следующий приём?', 'Сколько стоит вакцинация?', 'Кот чешется и лысеет, к кому записаться?', 'Мысық тамақ ішпейді, не істеу керек?'];
const time = (s) => (s ? s.slice(11, 16) : new Date().toTimeString().slice(0, 5));
// Ответ модели — обычный текст: экранируем и сохраняем переносы строк, **жирный** делаем жирным
const fmt = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');

function bubble(m) {
  const meta = m.role === 'assistant'
    ? `${m.source === 'ai' ? `ИИ · ${esc(m.model)}` : 'без ИИ · правила'}${m.latency_ms ? ` · ${(m.latency_ms / 1000).toFixed(1)} с` : ''} · ${time(m.created_at)}`
    : time(m.created_at);
  return `<div class="msg ${m.role === 'user' ? 'me' : 'bot'}"><div class="bub">${fmt(m.text)}</div><span class="meta">${meta}</span></div>`;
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
      <div class="hints" data-hints>${HINTS.map((h) => `<button type="button" class="chip">${esc(h)}</button>`).join('')}</div>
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
      el.querySelectorAll('[data-hints] .chip').forEach((b) => b.addEventListener('click', () => send(b.textContent)));
      app.querySelector('[data-clear]')?.addEventListener('click', async () => {
        if (!confirm('Удалить всю переписку с ассистентом?')) return;
        await api('/api/assistant', { method: 'DELETE', body: {} }); refresh();
      });
    },
  };
}
