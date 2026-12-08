// Раздел «Laboratory 01–15»: список, экран лабораторной, экран раздела (список / форма / расчёт).
import { api, state } from '../api.js';
import { esc, toast, sheet, field, readForm } from '../ui.js';
import { go, refresh } from '../main.js';
import { LABS, labByN } from '../labs/schema.js';
import { loadAll, loadLab, saveDoc } from '../labs/store.js';
import { PANELS } from '../labs/panels.js';

const pad = (n) => String(n).padStart(2, '0');
// Пустые поля показываем как пусто, а не «undefined»
const safe = (data) => new Proxy(data, { get: (t, k) => t[k] ?? '' });
const needPm = () => { if (state.user?.role !== 'admin') { go('login'); return true; } return false; };

export async function labsList() {
  if (needPm()) return { title: '', html: '' };
  const states = await loadAll();
  return { title: 'Лабораторные', sub: '«Управление ИТ-проектами» · 15 работ', html: `
    <div class="note info">Каждая лабораторная — рабочий инструмент на данных проекта «Доктор Хвост». Записи с меткой <span class="tag ex">пример</span> — учебные образцы: замените их данными своей команды.</div>
    <div class="rows">${LABS.map((l, i) => {
      const ch = l.checks(states[i]); const ok = ch.filter((c) => c.ok).length;
      return `<a class="row" href="#/lab/${l.n}"><span class="ri">${l.icon}</span><span class="rt"><b>Laboratory ${pad(l.n)}</b><span>${esc(l.title)}</span></span>
        <span class="tag ${ch.length && ok === ch.length ? 'ok' : ''}">${ch.length ? `${ok}/${ch.length}` : 'live'}</span></a>`;
    }).join('')}</div>` };
}

export async function labScreen({ n }) {
  if (needPm()) return { title: '', html: '' };
  const lab = labByN(n);
  if (!lab) throw new Error('Нет такой лабораторной');
  const s = await loadLab(n);
  const ch = lab.checks(s); const ok = ch.filter((c) => c.ok).length;
  const examples = s.items.filter((i) => i.example).length;
  const countFor = (sec) => (sec.type === 'list' ? s.raw(sec.kind).length : sec.type === 'doc' ? (s.docItem(sec.kind) ? '✓' : '—') : '›');
  return { title: `Laboratory ${pad(lab.n)}`, sub: lab.title, back: 'labs', html: `
    <div class="card"><p class="small muted">Цель</p><p>${esc(lab.goal)}</p></div>
    ${ch.length ? `<div class="card"><h3>Перед сдачей: ${ok} из ${ch.length}</h3><div class="progress"><i style="width:${(ok / ch.length) * 100}%"></i></div>
      <ul class="checks">${ch.map((c) => `<li class="${c.ok ? 'ok' : ''}">${esc(c.text)}</li>`).join('')}</ul></div>` : ''}
    <div class="section-title"><h3>Разделы</h3></div>
    <div class="rows">${lab.sections.map((sec, i) => `<a class="row" href="#/lab/${lab.n}/s/${i}"><span class="ri">${sec.type === 'panel' ? '📊' : sec.type === 'doc' ? '📝' : '📋'}</span>
      <span class="rt"><b>${esc(sec.title)}</b><span>${sec.type === 'panel' ? 'расчёт и графики' : sec.type === 'doc' ? 'форма' : `записей: ${s.raw(sec.kind).length}${sec.min ? ` из ${sec.min}` : ''}`}</span></span><span class="chev">${countFor(sec)}</span></a>`).join('')}</div>
    ${examples ? `<div class="note">В этой лабораторной ${examples} учебных примеров. Когда внесёте свои данные, примеры можно удалить.<div class="btns"><button class="btn sm danger" data-clear>Удалить примеры</button></div></div>` : ''}`,
  mount(el) {
    el.querySelector('[data-clear]')?.addEventListener('click', async () => {
      if (!confirm('Удалить все учебные примеры этой лабораторной? Ваши записи останутся.')) return;
      const r = await api(`/api/labs/${n}/clear-examples`, { method: 'POST', body: {} });
      toast(`Удалено примеров: ${r.deleted}`); refresh();
    });
  } };
}

export async function sectionScreen({ n, i }) {
  if (needPm()) return { title: '', html: '' };
  const lab = labByN(n);
  const sec = lab?.sections[Number(i)];
  if (!sec) throw new Error('Раздел не найден');
  const s = await loadLab(n);
  const base = { title: sec.title, sub: `Laboratory ${pad(lab.n)}`, back: `lab/${lab.n}` };

  if (sec.type === 'panel') {
    const p = await PANELS[sec.id]({ n: lab.n, s, lab });
    return { ...base, html: p.html, mount: p.mount, fab: p.fab };
  }

  if (sec.type === 'doc') {
    const item = s.docItem(sec.kind);
    return { ...base, html: `${item?.example ? '<div class="note">Это учебный пример — отредактируйте под свой проект и сохраните.</div>' : ''}
      <form class="form card" data-doc>${sec.fields.map((f) => field(f, item?.data[f.k])).join('')}<button class="btn block" type="submit">Сохранить</button></form>`,
    mount(el) {
      const form = el.querySelector('[data-doc]');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await saveDoc(lab.n, sec.kind, item, readForm(form, sec.fields)); toast('Сохранено ✓'); refresh(); } catch (err) { toast(err.message, true); }
      });
    } };
  }

  // Список записей
  const items = s.raw(sec.kind);
  const open = (item) => {
    sheet(item ? 'Изменить запись' : 'Новая запись', `<form class="form">${sec.fields.map((f) => field(f, item?.data[f.k])).join('')}
      <button class="btn block" type="submit">Сохранить</button>${item ? '<button class="btn danger block" type="button" data-del>Удалить</button>' : ''}</form>`, {
      onSubmit: async (form) => {
        const data = readForm(form, sec.fields);
        await (item ? api(`/api/labs/items/${item.id}`, { method: 'PUT', body: { data } }) : api(`/api/labs/${lab.n}/${sec.kind}`, { method: 'POST', body: { data } }));
        toast('Сохранено ✓'); refresh(); return true;
      },
      onOpen: (sh) => sh.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm('Удалить запись?')) return;
        await api(`/api/labs/items/${item.id}`, { method: 'DELETE' }); toast('Удалено'); refresh();
      }),
    });
  };
  return { ...base, sub: `Laboratory ${pad(lab.n)} · ${items.length}${sec.min ? ` из ${sec.min}` : ''}`, fab: { label: 'Добавить', onClick: () => open(null) }, html: `
    ${sec.min && items.length < sec.min ? `<div class="note">Нужно не меньше ${sec.min}. Сейчас ${items.length}.</div>` : ''}
    <div class="rows">${items.map((it) => { const d = safe(it.data); return `<button class="row" type="button" data-id="${it.id}"><span class="rt"><b>${esc(sec.summary?.(d) ?? JSON.stringify(it.data))}</b><span>${it.example ? '<span class="tag ex">пример</span> ' : ''}${esc(sec.sub?.(d) ?? '')}</span></span><span class="chev">›</span></button>`; }).join('')
      || '<p class="empty">Записей пока нет. Нажмите «+», чтобы добавить.</p>'}</div>`,
  mount(el) {
    el.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => open(items.find((x) => String(x.id) === b.dataset.id))));
  } };
}
