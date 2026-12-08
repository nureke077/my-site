// Карточка питомца: фото, данные, график веса, прививки с напоминанием, история приёмов
import { api, state } from '../api.js';
import { esc, toast, sheet, field, readForm, fmt } from '../ui.js';
import { go, refresh } from '../main.js';
import { line } from '../charts.js';

export const ART = { Кошка: 'cat', Собака: 'dog', Кролик: 'rabbit', Птица: 'bird', Грызун: 'rodent', Хорёк: 'ferret' };
const SPECIES = Object.keys(ART).concat('Другое');
const date = (s) => new Date(`${s.slice(0, 10)}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
const dayNo = (s) => Math.round(new Date(`${s}T12:00`).getTime() / 864e5);

function age(birth) {
  if (!birth) return '';
  const b = new Date(birth); const n = new Date();
  let m = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth();
  if (n.getDate() < b.getDate()) m -= 1;
  if (m < 12) return `${Math.max(m, 0)} мес.`;
  const y = Math.floor(m / 12);
  return `${y} ${y % 10 === 1 && y % 100 !== 11 ? 'год' : y % 10 >= 2 && y % 10 <= 4 && (y % 100 < 10 || y % 100 >= 20) ? 'года' : 'лет'}`;
}

export default async function petCard({ id }) {
  if (state.user?.role !== 'client') { go('login'); return { title: 'Питомец', html: '' }; }
  const d = await api(`/api/pets/${id}`);
  const p = d.pet;
  const img = p.has_photo ? `/pets/${p.id}/photo?v=${Date.now()}` : `/art/pet/${ART[p.species] ?? 'paw'}.svg`;
  const w = d.weights;
  const last = w.at(-1);
  const delta = w.length > 1 ? last.weight_kg - w.at(-2).weight_kg : null;
  const chart = w.length > 1
    ? line(w.map((x) => ({ x: dayNo(x.date), y: x.weight_kg })), { min: Math.floor(Math.min(...w.map((x) => x.weight_kg)) * 0.9), dots: true, yFmt: (v) => `${fmt(v)} кг`, xLabel: (x) => new Date(x * 864e5).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) })
    : '<p class="small muted">Добавьте хотя бы два взвешивания — появится график.</p>';
  const r = d.reminder;
  const vaccState = d.planned_vaccination
    ? `<span class="tag info">записаны на ${esc(date(d.planned_vaccination))}</span>`
    : d.next_vaccination ? `<span class="tag ${r ? (r.overdue ? 'bad' : 'ex') : 'ok'}">следующая до ${esc(date(d.next_vaccination))}</span>` : '<span class="tag bad">нет данных</span>';

  return { title: p.name, sub: [p.species, p.breed].filter(Boolean).join(', '), back: 'pets',
    action: '<button class="icon-btn" type="button" data-edit aria-label="Изменить данные питомца">✏️</button>',
    html: `
    <div class="pet-head card">
      <label class="pet-photo" title="Сменить фото"><img src="${img}" alt="Фото: ${esc(p.name)}"><span>📷</span><input type="file" accept="image/jpeg,image/png,image/webp" data-photo hidden></label>
      <div><b class="pet-name">${esc(p.name)}</b><p class="small muted">${esc(p.species)}${p.breed ? ` · ${esc(p.breed)}` : ''}${p.birth_date ? `<br>${esc(age(p.birth_date))} · родился ${esc(date(p.birth_date))}` : ''}</p>
        ${p.notes ? `<p class="small">⚠ ${esc(p.notes)}</p>` : ''}</div>
    </div>
    ${r ? `<div class="alert ${r.overdue ? 'bad' : ''}">💉 <div><b>${esc(r.text[0].toUpperCase() + r.text.slice(1))}</b><br><span class="small">Запишитесь на вакцинацию — врач проверит, какие прививки нужны.</span></div>
      <button class="btn sm" type="button" data-book-vacc>Записаться</button></div>` : ''}

    <div class="section-title"><h3>Вес</h3><a href="#" data-add-weight>+ Взвесили</a></div>
    <div class="card">${last ? `<p><b style="font-size:1.4rem">${fmt(last.weight_kg)} кг</b> <span class="small muted">на ${esc(date(last.date))}${delta !== null ? ` · ${delta >= 0 ? '+' : ''}${fmt(delta, 2)} кг` : ''}</span></p>` : ''}${chart}
      ${w.length ? `<div class="mini-list">${w.slice().reverse().map((x) => `<span>${esc(date(x.date))} — <b>${fmt(x.weight_kg)} кг</b> <i class="muted">${x.source === 'vet' ? 'на приёме' : 'дома'}</i>${x.id ? ` <button type="button" class="link-btn" data-del-weight="${x.id}" aria-label="Удалить запись веса">✕</button>` : ''}</span>`).join('')}</div>` : ''}</div>

    <div class="section-title"><h3>Прививки</h3><a href="#" data-add-vacc>+ Добавить</a></div>
    <div class="card"><p>${vaccState}</p>
      ${d.vaccinations.length ? `<div class="mini-list">${d.vaccinations.map((v) => `<span><b>${esc(v.name)}</b> — ${esc(date(v.date))} · повтор до ${esc(date(v.due))} <i class="muted">${v.source === 'clinic' ? 'в клинике' : 'внесено вами'}</i>${v.id ? ` <button type="button" class="link-btn" data-del-vacc="${v.id}" aria-label="Удалить прививку">✕</button>` : ''}</span>`).join('')}</div>` : '<p class="small muted">Прививок пока нет. Если делали в другой клинике — добавьте, чтобы мы напомнили о повторе.</p>'}</div>

    <div class="section-title"><h3>История приёмов</h3></div>
    ${d.visits.map((v) => `<div class="card"><p class="small muted">${esc(date(v.starts_at))} · ${esc(v.service)} · ${esc(v.vet)}</p>
      ${v.diagnosis ? `<p><b>${esc(v.diagnosis)}</b></p>` : ''}${v.treatment ? `<p class="small">Лечение: ${esc(v.treatment)}</p>` : ''}${v.recommendations ? `<p class="small">Рекомендации: ${esc(v.recommendations)}</p>` : ''}${v.weight_kg ? `<p class="small muted">Вес на приёме: ${fmt(v.weight_kg)} кг</p>` : ''}</div>`).join('') || '<p class="empty">Приёмов пока не было</p>'}
    <a class="btn accent block" href="#/book">📅 Записать ${esc(p.name)} на приём</a>`,

  mount(el, app) {
    app.querySelector('[data-edit]').addEventListener('click', () => {
      const F = [{ k: 'name', label: 'Кличка', type: 'text', required: true }, { k: 'species', label: 'Вид', type: 'select', options: SPECIES },
        { k: 'breed', label: 'Порода', type: 'text' }, { k: 'birth_date', label: 'Дата рождения', type: 'date' }, { k: 'notes', label: 'Особенности (аллергии)', type: 'text' }];
      sheet('Данные питомца', `<form class="form">${F.map((f) => field(f, p[f.k])).join('')}<button class="btn block" type="submit">Сохранить</button></form>`, {
        onSubmit: async (form) => { await api(`/api/pets/${p.id}`, { method: 'PUT', body: readForm(form, F) }); toast('Сохранено'); refresh(); return true; },
      });
    });

    el.querySelector('[data-photo]').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { toast('Фото больше 2 МБ — выберите поменьше', true); return; }
      const body = new FormData(); body.append('photo', file);
      const r = await fetch(`/api/pets/${p.id}/photo`, { method: 'POST', body, headers: { 'X-CSRF-Token': state.user.csrf }, credentials: 'same-origin' });
      if (!r.ok) { toast((await r.json().catch(() => null))?.error ?? 'Не удалось загрузить фото', true); return; }
      toast('Фото обновлено'); refresh();
    });

    el.querySelector('[data-add-weight]').addEventListener('click', (e) => {
      e.preventDefault();
      const F = [{ k: 'weight_kg', label: 'Вес, кг', type: 'number', required: true }, { k: 'date', label: 'Дата', type: 'date' }];
      sheet('Взвешивание', `<form class="form">${F.map((f) => field(f, f.k === 'date' ? d.today : '')).join('')}<button class="btn block" type="submit">Сохранить</button></form>`, {
        onSubmit: async (form) => { await api(`/api/pets/${p.id}/weights`, { method: 'POST', body: readForm(form, F) }); toast('Вес записан'); refresh(); return true; },
      });
    });

    el.querySelector('[data-add-vacc]').addEventListener('click', (e) => {
      e.preventDefault();
      const F = [{ k: 'name', label: 'Прививка (например, Нобивак Rabies)', type: 'text', required: true }, { k: 'date', label: 'Когда сделали', type: 'date', required: true },
        { k: 'next_date', label: 'Когда повторить (пусто — через год)', type: 'date' }];
      sheet('Прививка', `<form class="form">${F.map((f) => field(f, '')).join('')}<button class="btn block" type="submit">Добавить</button></form>`, {
        onSubmit: async (form) => { await api(`/api/pets/${p.id}/vaccinations`, { method: 'POST', body: readForm(form, F) }); toast('Прививка добавлена'); refresh(); return true; },
      });
    });

    el.addEventListener('click', async (e) => {
      const dw = e.target.closest('[data-del-weight]'); const dv = e.target.closest('[data-del-vacc]');
      if (!dw && !dv) return;
      if (!confirm('Удалить запись?')) return;
      try {
        await api(dw ? `/api/weights/${dw.dataset.delWeight}` : `/api/vaccinations/${dv.dataset.delVacc}`, { method: 'DELETE', body: {} });
        refresh();
      } catch (err) { toast(err.message, true); }
    });

    el.querySelector('[data-book-vacc]')?.addEventListener('click', () => { state.bookVaccination = p.id; go('book'); });
  } };
}
