// Клиника: филиалы, врачи, услуги (данные из базы сайта)
import { api } from '../api.js';
import { esc, money } from '../ui.js';

export default async function clinic() {
  const c = await api('/api/clinic');
  return { title: 'Клиника', sub: `${c.branches.length} филиалов · ${c.doctors.length} врачей`, html: `
    <div class="section-title"><h3>Филиалы</h3><a href="/branches" target="_blank">Карта</a></div>
    <div class="rows">${c.branches.map((b) => `<div class="row"><span class="ri">${b.is_24h ? '🌙' : '📍'}</span><span class="rt"><b>${esc(b.name)} ${b.is_24h ? '<span class="tag bad">24/7</span>' : ''}</b><span>${esc(b.address)} · ${esc(b.hours)}</span></span></div>`).join('')}</div>
    <div class="section-title"><h3>Врачи</h3></div>
    <div class="rows">${c.doctors.map((d) => `<div class="row"><span class="ri"><img src="/doctors/${d.id}/photo" alt="" loading="lazy"></span><span class="rt"><b>${esc(d.name)}</b><span>${esc(d.specialty)} · ${esc(d.branch_name ?? '')}</span></span></div>`).join('')}</div>
    <div class="section-title"><h3>Услуги и цены</h3></div>
    <div class="rows">${c.services.map((s) => `<div class="row"><span class="ri">💊</span><span class="rt"><b>${esc(s.name)}</b><span>${esc(s.category)} · ${s.duration_min} мин</span></span><b>${money(s.price)}</b></div>`).join('')}</div>` };
}
