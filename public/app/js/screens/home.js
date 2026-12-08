// Главная: для гостя — о клинике, для владельца — ближайшая запись, для PM — дашборд и прогресс лабораторных.
import { api, state } from '../api.js';
import { esc, money, fmt } from '../ui.js';
import { LABS } from '../labs/schema.js';
import { loadAll } from '../labs/store.js';

const when = (s) => new Date(s).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

export default async function home() {
  const clinic = await api('/api/clinic');
  const st = clinic.stats;
  const tiles = `<div class="grid2">
    <div class="tile"><b>${clinic.branches.length}</b><span>филиалов в Астане</span></div>
    <div class="tile"><b>${clinic.doctors.length}</b><span>врачей</span></div>
    <div class="tile"><b>${st.today}</b><span>записей сегодня</span></div>
    <div class="tile"><b>${st.rating ?? '—'} ★</b><span>${st.reviews} отзывов</span></div></div>`;
  const u = state.user;

  if (!u) {
    return { title: 'Доктор Хвост', sub: 'ветклиника · Астана', html: `
      <div class="hero"><h2>Заботимся о тех, кто не может пожаловаться словами</h2><p>Запись к врачу за минуту, электронная карта питомца, 10 филиалов.</p><img src="/art/pet/dog.svg" alt=""></div>
      ${tiles}
      <div class="btns"><a class="btn block" href="#/login">Войти и записаться</a><a class="btn ghost block" href="#/clinic">Филиалы и врачи</a></div>
      <div class="card"><h3>Учебные входы</h3><p class="small muted">Владелец: client@khvost.local / Client12345<br>Менеджер проекта (лабораторные): admin@khvost.local / Admin12345</p></div>` };
  }

  if (u.role === 'client') {
    const my = await api('/api/my');
    const next = my.appointments.filter((a) => a.starts_at >= my.now && ['booked', 'arrived'].includes(a.status)).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
    return { title: `Здравствуйте, ${u.name.split(' ')[0]}!`, sub: 'Доктор Хвост', html: `
      ${next ? `<div class="hero"><p>Ближайший приём</p><h2>${esc(when(next.starts_at))}</h2><p>${esc(next.pet_name)} · ${esc(next.service_name)}<br>${esc(next.vet_name)} · ${esc(next.branch_name ?? '')}</p></div>`
        : '<div class="hero"><h2>Записей нет</h2><p>Запишитесь к врачу — свободное время видно сразу.</p><img src="/art/pet/cat.svg" alt=""></div>'}
      ${my.reminders.map((r) => `<a class="alert ${r.overdue ? 'bad' : ''}" href="#/pet/${r.pet_id}">💉 <div><b>${esc(r.pet_name)}:</b> ${esc(r.text)}<br><span class="small">Нажмите, чтобы записаться</span></div><span class="chev">›</span></a>`).join('')}
      <div class="btns"><a class="btn accent block" href="#/book">📅 Записаться на приём</a></div>
      <div class="grid2 quick"><a class="tile" href="#/assistant"><b>🤖</b><span>Спросить ИИ-ассистента</span></a><a class="tile" href="#/clinic"><b>🗺️</b><span>Филиалы на карте</span></a></div>
      <div class="section-title"><h3>Мои питомцы</h3><a href="#/pets">Все</a></div>
      <div class="rows">${my.pets.map((p) => `<a class="row" href="#/pet/${p.id}"><span class="ri"><img src="${p.has_photo ? `/pets/${p.id}/photo` : `/art/pet/${({ Кошка: 'cat', Собака: 'dog', Кролик: 'rabbit', Птица: 'bird', Грызун: 'rodent', Хорёк: 'ferret' })[p.species] ?? 'paw'}.svg`}" alt=""></span><span class="rt"><b>${esc(p.name)}</b><span>${esc(p.species)}${p.breed ? `, ${esc(p.breed)}` : ''}</span></span><span class="chev">›</span></a>`).join('') || '<p class="empty">Добавьте питомца</p>'}</div>
      ${tiles}` };
  }

  // Менеджер проекта: прогресс 15 лабораторных по проверкам «перед сдачей»
  const states = await loadAll();
  const progress = LABS.map((l, i) => { const ch = l.checks(states[i]); return { l, ok: ch.filter((c) => c.ok).length, total: ch.length, items: states[i].items.length }; });
  const okAll = progress.reduce((s, p) => s + p.ok, 0); const totalAll = progress.reduce((s, p) => s + p.total, 0);
  return { title: 'Панель проекта', sub: `${u.name} · менеджер проекта`, html: `
    <div class="hero"><p>Готовность лабораторных к сдаче</p><h2>${okAll} из ${totalAll} проверок</h2>
      <div class="progress" style="background:rgb(255 255 255 / .25)"><i style="width:${totalAll ? (okAll / totalAll) * 100 : 0}%;background:#fff"></i></div>
      <p class="small">Проверки взяты из раздела «Перед сдачей» методички</p></div>
    ${tiles}
    <div class="grid2"><div class="tile"><b>${fmt(st.week, 0)}</b><span>записей на неделю</span></div><div class="tile"><b>${states[1].tasks.length}</b><span>задач на доске</span></div></div>
    <a class="row card" href="#/ai-stats" style="margin-top:4px"><span class="ri">🤖</span><span class="rt"><b>ИИ-ассистент владельцев</b><span>Статистика вопросов и оценки 👍/👎</span></span><span class="chev">›</span></a>
    <div class="section-title"><h3>Лабораторные</h3><a href="#/labs">Все 15</a></div>
    <div class="rows">${progress.map(({ l, ok, total, items }) => `<a class="row" href="#/lab/${l.n}"><span class="ri">${l.icon}</span>
      <span class="rt"><b>Laboratory ${String(l.n).padStart(2, '0')} · ${esc(l.title)}</b><span>${total ? `${ok}/${total} проверок` : 'расчёт на данных сайта'} · ${items} записей</span></span><span class="chev">›</span></a>`).join('')}</div>` };
}
