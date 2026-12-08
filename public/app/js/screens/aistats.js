// Статистика ИИ-ассистента для менеджера проекта: объём, кто отвечал, скорость, оценки 👍/👎 и плохие ответы на разбор
import { api, state } from '../api.js';
import { esc, fmt, pct } from '../ui.js';
import { go } from '../main.js';
import { bars } from '../charts.js';

export default async function aistats() {
  if (state.user?.role !== 'admin') { go('home'); return { title: 'ИИ-ассистент', html: '' }; }
  const s = await api('/api/assistant/stats');
  const tile = (v, label) => `<div class="tile"><b>${v}</b><span>${label}</span></div>`;
  const answers = (s.ai ?? 0) + (s.rules ?? 0);
  return { title: 'ИИ-ассистент', sub: `модель ${s.model} · Ollama`, back: 'home', html: `
    <div class="hero"><p>Доля полезных ответов (👍 от оценённых)</p><h2>${s.upShare === null ? 'оценок пока нет' : pct(s.upShare)}</h2>
      <p class="small">${s.up ?? 0} 👍 · ${s.down ?? 0} 👎 · оценено ${s.rated} из ${answers} ответов</p></div>
    <div class="grid2">
      ${tile(fmt(s.questions ?? 0, 0), `вопросов · владельцев: ${s.users ?? 0}`)}
      ${tile(answers ? pct((s.ai ?? 0) / answers) : '—', `ответила модель (${s.ai ?? 0}), правила — ${s.rules ?? 0}`)}
      ${tile(s.ai_latency ? `${fmt(s.ai_latency / 1000)} с` : '—', 'среднее время ответа модели')}
      ${tile(fmt(s.with_doctor ?? 0, 0), `подсказок врача · неотложных: ${s.emergency ?? 0}`)}
    </div>
    <div class="card"><h3>Вопросы по дням</h3>${bars(s.byDay.map((d) => ({ label: d.day.slice(5), value: d.questions, tip: `${d.day}: ${d.questions} вопр., 👍 ${d.up ?? 0}, 👎 ${d.down ?? 0}` })))}</div>
    <div class="section-title"><h3>Ответы с 👎 — на разбор</h3></div>
    ${s.disliked.map((m) => `<div class="card"><p class="small muted">${esc(m.created_at)} · ${m.source === 'ai' ? 'модель' : 'правила'}</p>
      <p class="small"><b>Вопрос:</b> ${esc(m.question ?? '—')}</p><p class="small"><b>Ответ:</b> ${esc(m.text)}</p></div>`).join('') || '<p class="empty">Плохих оценок нет</p>'}
    <div class="card"><h3>Как считаем</h3><p class="small">Каждый вопрос и ответ хранятся в таблице <code>assistant_messages</code>. Владелец ставит 👍 или 👎 под ответом. Доля полезных = 👍 / (👍 + 👎); неоценённые ответы не учитываются. Ответы с 👎 — материал для улучшения промпта, как разбор ошибок в ЛЗ 12.</p></div>` };
}
