// Запись к врачу: жалоба → ИИ-подсказка (ЛЗ 12) → услуга, филиал, врач → свободное время
import { api, state, slots, triage } from '../api.js';
import { esc, money, toast } from '../ui.js';
import { go } from '../main.js';

const today = () => new Date().toLocaleDateString('sv-SE');

export default async function book() {
  if (state.user?.role !== 'client') { go('login'); return { title: 'Запись', html: '' }; }
  const [c, my] = await Promise.all([api('/api/clinic'), api('/api/my')]);
  if (!my.pets.length) return { title: 'Запись', html: '<p class="empty">Сначала добавьте питомца в разделе «Питомцы».</p>' };
  return { title: 'Запись на приём', sub: 'свободное время — по графику врача', html: `
    <form class="form" data-book>
      <div class="card form">
        <label class="field"><span>Питомец</span><select name="pet_id">${my.pets.map((p) => `<option value="${p.id}">${esc(p.name)} (${esc(p.species)})</option>`).join('')}</select></label>
        <label class="field"><span>Что беспокоит</span><textarea name="complaint" placeholder="Например: чешется спина и выпадает шерсть"></textarea></label>
        <div data-hint></div>
      </div>
      <div class="card form">
        <label class="field"><span>Услуга</span><select name="service_id">${c.services.map((s) => `<option value="${s.id}">${esc(s.name)} — ${money(s.price)}</option>`).join('')}</select></label>
        <label class="field"><span>Филиал</span><select name="branch"><option value="">Любой</option>${c.branches.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Врач</span><select name="vet_id">${c.doctors.map((d) => `<option value="${d.id}" data-branch="${d.branch_id}" data-spec="${esc(d.specialty)}">${esc(d.name)} · ${esc(d.specialty)}</option>`).join('')}</select></label>
        <label class="field"><span>Дата</span><input type="date" name="date" min="${today()}" value="${today()}"></label>
        <div><span class="small muted">Время</span><div class="slots" data-slots></div></div>
      </div>
      <button class="btn accent block" type="submit">Записаться</button>
    </form>`,
  mount(el) {
    const f = el.querySelector('[data-book]');
    const box = el.querySelector('[data-slots]');
    const hint = el.querySelector('[data-hint]');
    let time = ''; let suggestion = null; let timer;
    async function loadSlots() {
      time = '';
      box.innerHTML = '<span class="small muted">Загрузка…</span>';
      try {
        const r = await slots(f.vet_id.value, f.date.value, f.service_id.value);
        if (r.off) { box.innerHTML = `<span class="small muted">У врача ${esc(r.off)} — выберите другой день</span>`; return; }
        box.innerHTML = r.slots.map((s) => `<button type="button" class="slot" data-t="${s.time}" ${s.free ? '' : 'disabled'}>${s.time}</button>`).join('') || '<span class="small muted">Нет свободного времени</span>';
      } catch (e) { box.textContent = e.message; }
    }
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; time = b.dataset.t; box.querySelectorAll('.slot').forEach((s) => s.classList.toggle('on', s === b)); });
    f.branch.addEventListener('change', () => {
      [...f.vet_id.options].forEach((o) => { o.hidden = !!f.branch.value && o.dataset.branch !== f.branch.value; });
      const first = [...f.vet_id.options].find((o) => !o.hidden); if (first) f.vet_id.value = first.value;
      loadSlots();
    });
    [f.vet_id, f.date, f.service_id].forEach((x) => x.addEventListener('change', loadSlots));
    f.complaint.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const text = f.complaint.value.trim();
        if (text.length < 3) { hint.innerHTML = ''; suggestion = null; return; }
        suggestion = await triage(text);
        if (!suggestion?.label) { hint.innerHTML = ''; return; }
        const src = suggestion.source === 'ai' ? `<span class="badge">ИИ</span>` : '<span class="badge" style="background:#5d7279">Подсказка</span>';
        const note = suggestion.source === 'ai' ? `Подсказку дала модель ${esc(suggestion.model)} — решение за вами` : 'По ключевым словам — модель недоступна';
        hint.innerHTML = suggestion.emergency
          ? `<div class="ai urgent">${src}<div><b>Похоже на неотложный случай.</b> Звоните +7 7172 20 00 01 или езжайте в круглосуточный филиал: ${suggestion.branches24.map((b) => esc(b.name)).join(', ')}.<br><small>${note}</small></div></div>`
          : `<div class="ai">${src}<div>Похоже, нужен <b>${esc(suggestion.text)}</b>. <button type="button" class="btn sm soft" data-apply>Показать</button><br><small>${note}</small></div></div>`;
        hint.querySelector('[data-apply]')?.addEventListener('click', () => {
          f.branch.value = ''; [...f.vet_id.options].forEach((o) => { o.hidden = o.dataset.spec !== suggestion.specialty; });
          const first = [...f.vet_id.options].find((o) => !o.hidden); if (first) { f.vet_id.value = first.value; loadSlots(); }
        });
      }, 600);
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!time) { toast('Выберите время', true); return; }
      try {
        await api('/api/book', { method: 'POST', body: { pet_id: f.pet_id.value, service_id: f.service_id.value, vet_id: f.vet_id.value, date: f.date.value, time, complaint: f.complaint.value, ai_suggestion_id: suggestion?.id } });
        toast('Вы записаны! 🎉'); go('pets');
      } catch (err) { toast(err.message, true); loadSlots(); }
    });
    // Пришли из напоминания о прививке — выбираем питомца и услугу вакцинации
    if (state.bookVaccination) {
      f.pet_id.value = String(state.bookVaccination); state.bookVaccination = null;
      const vacc = [...f.service_id.options].find((o) => /акцин/i.test(o.text));
      if (vacc) f.service_id.value = vacc.value;
    }
    // Пришли из чата с ассистентом — показываем только врачей подсказанной специальности
    if (state.bookSpecialty) {
      const spec = state.bookSpecialty; state.bookSpecialty = null;
      if (state.bookComplaint) { f.complaint.value = state.bookComplaint; state.bookComplaint = null; }
      [...f.vet_id.options].forEach((o) => { o.hidden = o.dataset.spec !== spec; });
      const first = [...f.vet_id.options].find((o) => !o.hidden);
      if (first) f.vet_id.value = first.value;
      hint.innerHTML = `<div class="ai"><span class="badge">ИИ</span><div>Ассистент советует: <b>${esc(spec.toLowerCase())}</b>. Это подсказка, а не диагноз — врача можно сменить.</div></div>`;
      loadSlots();
    } else if (state.bookBranch) {
      f.branch.value = state.bookBranch; state.bookBranch = null;
      f.branch.dispatchEvent(new Event('change'));
    } else loadSlots();
  } };
}
