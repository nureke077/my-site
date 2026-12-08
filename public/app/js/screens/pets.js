// Питомцы, записи и история приёмов владельца
import { api, state, slots } from '../api.js';
import { esc, toast, sheet, field, readForm } from '../ui.js';
import { go, refresh } from '../main.js';

const ART = { Кошка: 'cat', Собака: 'dog', Кролик: 'rabbit', Птица: 'bird', Грызун: 'rodent', Хорёк: 'ferret' };
const STATUS = { booked: ['Записан', 'info'], arrived: ['В клинике', 'ex'], done: ['Завершён', 'ok'], cancelled: ['Отменён', ''] };
const today = () => new Date().toLocaleDateString('sv-SE');
const when = (s) => new Date(s).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const PET_FIELDS = [{ k: 'name', label: 'Кличка', type: 'text', required: true }, { k: 'species', label: 'Вид', type: 'select', options: Object.keys(ART).concat('Другое') },
  { k: 'breed', label: 'Порода', type: 'text' }, { k: 'birth_date', label: 'Дата рождения', type: 'date' }, { k: 'notes', label: 'Особенности (аллергии)', type: 'text' }];

export default async function pets() {
  if (state.user?.role !== 'client') { go('login'); return { title: 'Питомцы', html: '' }; }
  const my = await api('/api/my');
  const upcoming = my.appointments.filter((a) => a.starts_at >= my.now.slice(0, 10) && ['booked', 'arrived'].includes(a.status)).reverse();
  const done = my.appointments.filter((a) => a.status === 'done').slice(0, 10);
  const byId = new Map(my.appointments.map((a) => [String(a.id), a]));
  return { title: 'Мои питомцы', fab: { label: 'Добавить питомца', onClick: addPet }, html: `
    ${my.reminders.map((r) => `<a class="alert ${r.overdue ? 'bad' : ''}" href="#/pet/${r.pet_id}">💉 <div><b>${esc(r.pet_name)}:</b> ${esc(r.text)}</div><span class="chev">›</span></a>`).join('')}
    <div class="rows">${my.pets.map((p) => `<a class="row" href="#/pet/${p.id}"><span class="ri"><img src="${p.has_photo ? `/pets/${p.id}/photo` : `/art/pet/${ART[p.species] ?? 'paw'}.svg`}" alt=""></span>
      <span class="rt"><b>${esc(p.name)}</b><span>${esc(p.species)}${p.breed ? `, ${esc(p.breed)}` : ''}${p.notes ? ` · ⚠ ${esc(p.notes)}` : ''}</span></span><span class="chev">›</span></a>`).join('') || '<p class="empty">Питомцев пока нет — нажмите «+»</p>'}</div>
    <div class="section-title"><h3>Предстоящие записи</h3></div>
    <div class="rows">${upcoming.map((a) => `<div class="row"><span class="ri">📅</span><span class="rt"><b>${esc(when(a.starts_at))} · ${esc(a.pet_name)}</b><span>${esc(a.service_name)} · ${esc(a.vet_name)} · ${esc(a.branch_name ?? '')}</span></span>
      ${a.status === 'booked' && a.starts_at > my.now ? `<span class="acts"><button class="btn soft sm" data-move="${a.id}">Перенести</button><button class="btn danger sm" data-cancel="${a.id}">Отменить</button></span>` : `<span class="tag ${STATUS[a.status][1]}">${STATUS[a.status][0]}</span>`}</div>`).join('') || '<p class="empty">Записей нет. <a href="#/book">Записаться</a></p>'}</div>
    ${done.length ? `<div class="section-title"><h3>Прошедшие приёмы</h3></div>
    <div class="rows">${done.map((a) => `<div class="row"><span class="ri">🩺</span><span class="rt"><b>${esc(when(a.starts_at))} · ${esc(a.pet_name)}</b><span>${esc(a.service_name)} · ${esc(a.vet_name)}</span></span>
      ${a.has_review ? '<span class="tag ok">Отзыв ✓</span>' : `<button class="btn accent sm" data-review="${a.id}">Оценить</button>`}</div>`).join('')}</div>` : ''}
    <div class="section-title"><h3>История приёмов</h3></div>
    ${my.records.map((r) => `<div class="card"><p class="small muted">${esc(when(r.starts_at))}</p><p><b>${esc(r.diagnosis)}</b></p>${r.treatment ? `<p class="small">Лечение: ${esc(r.treatment)}</p>` : ''}${r.recommendations ? `<p class="small">Рекомендации: ${esc(r.recommendations)}</p>` : ''}</div>`).join('') || '<p class="empty">Здесь появятся протоколы приёмов</p>'}`,
  mount(el) {
    el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Отменить запись?')) return;
      try { await api(`/api/appointments/${b.dataset.cancel}/cancel`, { method: 'POST', body: {} }); toast('Запись отменена'); refresh(); } catch (e) { toast(e.message, true); }
    }));
    el.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => reschedule(byId.get(b.dataset.move))));
    el.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () => review(byId.get(b.dataset.review))));
  } };
}

// Перенос: тот же врач и услуга, новое свободное время (текущая запись не считается занятой)
function reschedule(a) {
  const [curDate, curTime] = a.starts_at.split('T');
  let time = '';
  sheet('Перенос записи', `<p class="small muted">${esc(a.pet_name)} · ${esc(a.service_name)} · ${esc(a.vet_name)}<br>Сейчас: ${esc(when(a.starts_at))}</p>
    <form class="form"><label class="field"><span>Новая дата</span><input type="date" name="date" min="${today()}" value="${curDate}"></label>
    <div><span class="small muted">Время</span><div class="slots" data-slots></div></div>
    <button class="btn block" type="submit">Перенести</button></form>`, {
    onOpen(s) {
      const box = s.querySelector('[data-slots]');
      const date = s.querySelector('[name=date]');
      async function load() {
        time = '';
        box.innerHTML = '<span class="small muted">Загрузка…</span>';
        try {
          const r = await slots(a.vet_id, date.value, a.service_id, a.id);
          if (r.off) { box.innerHTML = `<span class="small muted">У врача ${esc(r.off)} — выберите другой день</span>`; return; }
          box.innerHTML = r.slots.map((x) => {
            const same = date.value === curDate && x.time === curTime.slice(0, 5);
            return `<button type="button" class="slot" data-t="${x.time}" ${x.free && !same ? '' : 'disabled'}>${x.time}</button>`;
          }).join('') || '<span class="small muted">Нет свободного времени</span>';
        } catch (e) { box.textContent = e.message; }
      }
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; time = b.dataset.t; box.querySelectorAll('.slot').forEach((x) => x.classList.toggle('on', x === b)); });
      date.addEventListener('change', load);
      load();
    },
    onSubmit: async (form) => {
      if (!time) { toast('Выберите время', true); return false; }
      await api(`/api/appointments/${a.id}/reschedule`, { method: 'POST', body: { date: form.date.value, time } });
      toast('Запись перенесена'); refresh(); return true;
    },
  });
}

// Отзыв о завершённом приёме: 1–5 звёзд и комментарий
function review(a) {
  let rating = 0;
  sheet('Оцените приём', `<p class="small muted">${esc(when(a.starts_at))} · ${esc(a.pet_name)} · ${esc(a.vet_name)}</p>
    <form class="form"><div class="stars" role="radiogroup" aria-label="Оценка">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="false" aria-label="${n} из 5" data-star="${n}">★</button>`).join('')}</div>
    <label class="field"><span>Комментарий</span><textarea name="comment" maxlength="300" placeholder="Что понравилось, что улучшить"></textarea></label>
    <button class="btn accent block" type="submit">Отправить отзыв</button></form>`, {
    onOpen(s) {
      const stars = [...s.querySelectorAll('[data-star]')];
      s.querySelector('.stars').addEventListener('click', (e) => {
        const b = e.target.closest('[data-star]'); if (!b) return;
        rating = Number(b.dataset.star);
        stars.forEach((x) => { const on = Number(x.dataset.star) <= rating; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(x === b)); });
      });
    },
    onSubmit: async (form) => {
      if (!rating) { toast('Поставьте оценку', true); return false; }
      await api(`/api/appointments/${a.id}/review`, { method: 'POST', body: { rating, comment: form.comment.value.trim() } });
      toast('Спасибо за отзыв!'); refresh(); return true;
    },
  });
}

function addPet() {
  sheet('Новый питомец', `<form class="form">${PET_FIELDS.map((f) => field(f, '')).join('')}<button class="btn block" type="submit">Добавить</button></form>`, {
    onSubmit: async (form) => { await api('/api/pets', { method: 'POST', body: readForm(form, PET_FIELDS) }); toast('Питомец добавлен'); refresh(); return true; },
  });
}
