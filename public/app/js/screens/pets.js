// Питомцы, записи и история приёмов владельца
import { api, state } from '../api.js';
import { esc, toast, sheet, field, readForm } from '../ui.js';
import { go, refresh } from '../main.js';

const ART = { Кошка: 'cat', Собака: 'dog', Кролик: 'rabbit', Птица: 'bird', Грызун: 'rodent', Хорёк: 'ferret' };
const STATUS = { booked: ['Записан', 'info'], arrived: ['В клинике', 'ex'], done: ['Завершён', 'ok'], cancelled: ['Отменён', ''] };
const when = (s) => new Date(s).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const PET_FIELDS = [{ k: 'name', label: 'Кличка', type: 'text', required: true }, { k: 'species', label: 'Вид', type: 'select', options: Object.keys(ART).concat('Другое') },
  { k: 'breed', label: 'Порода', type: 'text' }, { k: 'birth_date', label: 'Дата рождения', type: 'date' }, { k: 'notes', label: 'Особенности (аллергии)', type: 'text' }];

export default async function pets() {
  if (state.user?.role !== 'client') { go('login'); return { title: 'Питомцы', html: '' }; }
  const my = await api('/api/my');
  const upcoming = my.appointments.filter((a) => a.starts_at >= my.now.slice(0, 10) && ['booked', 'arrived'].includes(a.status)).reverse();
  return { title: 'Мои питомцы', fab: { label: 'Добавить питомца', onClick: addPet }, html: `
    <div class="rows">${my.pets.map((p) => `<div class="row"><span class="ri"><img src="${p.has_photo ? `/pets/${p.id}/photo` : `/art/pet/${ART[p.species] ?? 'paw'}.svg`}" alt=""></span>
      <span class="rt"><b>${esc(p.name)}</b><span>${esc(p.species)}${p.breed ? `, ${esc(p.breed)}` : ''}${p.notes ? ` · ⚠ ${esc(p.notes)}` : ''}</span></span></div>`).join('') || '<p class="empty">Питомцев пока нет — нажмите «+»</p>'}</div>
    <div class="section-title"><h3>Предстоящие записи</h3></div>
    <div class="rows">${upcoming.map((a) => `<div class="row"><span class="ri">📅</span><span class="rt"><b>${esc(when(a.starts_at))} · ${esc(a.pet_name)}</b><span>${esc(a.service_name)} · ${esc(a.vet_name)} · ${esc(a.branch_name ?? '')}</span></span>
      ${a.status === 'booked' && a.starts_at > my.now ? `<button class="btn danger sm" data-cancel="${a.id}">Отменить</button>` : `<span class="tag ${STATUS[a.status][1]}">${STATUS[a.status][0]}</span>`}</div>`).join('') || '<p class="empty">Записей нет. <a href="#/book">Записаться</a></p>'}</div>
    <div class="section-title"><h3>История приёмов</h3></div>
    ${my.records.map((r) => `<div class="card"><p class="small muted">${esc(when(r.starts_at))}</p><p><b>${esc(r.diagnosis)}</b></p>${r.treatment ? `<p class="small">Лечение: ${esc(r.treatment)}</p>` : ''}${r.recommendations ? `<p class="small">Рекомендации: ${esc(r.recommendations)}</p>` : ''}</div>`).join('') || '<p class="empty">Здесь появятся протоколы приёмов</p>'}`,
  mount(el) {
    el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Отменить запись?')) return;
      try { await api(`/api/appointments/${b.dataset.cancel}/cancel`, { method: 'POST', body: {} }); toast('Запись отменена'); refresh(); } catch (e) { toast(e.message, true); }
    }));
  } };
}

function addPet() {
  sheet('Новый питомец', `<form class="form">${PET_FIELDS.map((f) => field(f, '')).join('')}<button class="btn block" type="submit">Добавить</button></form>`, {
    onSubmit: async (form) => { await api('/api/pets', { method: 'POST', body: readForm(form, PET_FIELDS) }); toast('Питомец добавлен'); refresh(); return true; },
  });
}
