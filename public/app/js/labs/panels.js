// Расчётные экраны лабораторных. Каждая функция получает { n, s, lab } и возвращает { html, mount?, fab? }.
import { api, triage } from '../api.js';
import { esc, money, fmt, pct, toast, sheet, field, readForm } from '../ui.js';
import { refresh } from '../main.js';
import * as c from './calc.js';
import { bars, line, stacked, quadrant } from '../charts.js';
import { loadLab, saveDoc } from './store.js';

const today = () => new Date().toLocaleDateString('sv-SE');
const addWeeks = (w) => { const d = new Date(); d.setDate(d.getDate() + w * 7); return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); };
const table = (head, rows) => `<div class="tbl-wrap"><table class="tbl"><thead><tr>${head.map((h) => `<th class="${h.num ? 'num' : ''}">${esc(h.t ?? h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td class="${head[i]?.num ? 'num' : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const LEVEL = { elite: ['Элита', 'ok'], high: ['Высокий', 'ok'], medium: ['Средний', 'ex'], low: ['Низкий', 'bad'] };

// ---------- ЛЗ 1 ----------
function l1Frequency({ s }) {
  const v = s.list('vacancy');
  const t = c.frequencyTable(v); const b = c.channelBias(v);
  return { html: `
    <div class="grid2"><div class="tile"><b>${v.length}</b><span>вакансий</span></div><div class="tile"><b>${b.channels}</b><span>каналов</span></div></div>
    ${b.topShare > 0.5 ? `<div class="note">Смещение выборки: ${pct(b.topShare)} вакансий из канала «${esc(b.top)}». Добавьте другие каналы.</div>` : ''}
    <div class="card"><h3>Частотная таблица требований</h3>${t.length ? table(['Требование', { t: 'Раз', num: true }, { t: 'Доля', num: true }, 'Группа'],
      t.map((r) => [esc(r.req), `${r.count} из ${v.length}`, pct(r.share), `<span class="tag ${r.share >= 0.5 ? 'ok' : r.share >= 0.2 ? 'info' : ''}">${esc(r.group)}</span>`])) : '<p class="muted">Добавьте вакансии с требованиями</p>'}</div>` };
}

// ---------- ЛЗ 2 ----------
const CRITERIA = ['Неопределённость требований', 'Стоимость ошибки', 'Регуляторика', 'Зрелость заказчика', 'Распределённость команды', 'Тип контракта'];
function l2Matrix({ n, s }) {
  const item = s.docItem('matrix');
  const m = item?.data ?? {};
  const cases = m.cases ?? ['Кейс 1', 'Кейс 2', 'Кейс 3'];
  const scores = m.scores ?? Object.fromEntries(CRITERIA.map((k) => [k, ['', '', '']]));
  const concl = m.conclusions ?? [{}, {}, {}];
  const opt = (v, list) => ['', ...list].map((o) => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('');
  return { html: `${item?.example ? '<div class="note">Учебный пример — замените кейсами от преподавателя.</div>' : ''}
    <form class="form" data-m>
      ${[0, 1, 2].map((ci) => `<div class="card form"><label class="field"><span>Кейс ${ci + 1}</span><input name="case${ci}" value="${esc(cases[ci])}"></label>
        ${CRITERIA.map((k) => `<label class="field"><span>${esc(k)}</span><input name="s_${CRITERIA.indexOf(k)}_${ci}" value="${esc(scores[k]?.[ci])}" placeholder="низкая / средняя / высокая"></label>`).join('')}
        <label class="field"><span>Модель</span><select name="model${ci}">${opt(concl[ci]?.model, ['Predictive', 'Adaptive (Scrum/Kanban)', 'Hybrid'])}</select></label>
        <label class="field"><span>Ритм принятия решений</span><input name="rhythm${ci}" value="${esc(concl[ci]?.rhythm)}"></label>
        <label class="field"><span>Переменная величина</span><select name="var${ci}">${opt(concl[ci]?.variable, ['срок', 'объём', 'качество'])}</select></label></div>`).join('')}
      <button class="btn block" type="submit">Сохранить матрицу</button></form>`,
  mount(el) {
    el.querySelector('[data-m]').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target;
      const data = { cases: [0, 1, 2].map((i) => f[`case${i}`].value), scores: Object.fromEntries(CRITERIA.map((k, ki) => [k, [0, 1, 2].map((i) => f[`s_${ki}_${i}`].value.trim())])),
        conclusions: [0, 1, 2].map((i) => ({ model: f[`model${i}`].value, rhythm: f[`rhythm${i}`].value, variable: f[`var${i}`].value })) };
      await saveDoc(n, 'matrix', item, data); toast('Сохранено ✓'); refresh();
    });
  } };
}

const TASK_FIELDS = [{ k: 'title', label: 'Задача', type: 'text', required: true }, { k: 'type', label: 'Тип', type: 'select', options: ['story', 'bug', 'tech', 'risk'] },
  { k: 'status', label: 'Статус', type: 'select', options: ['Backlog', 'Ready', 'In progress', 'Review', 'Blocked', 'Done'] }, { k: 'size', label: 'Size', type: 'select', options: ['S', 'M', 'L'] },
  { k: 'owner', label: 'Owner', type: 'text' }, { k: 'iteration', label: 'Iteration', type: 'text' }, { k: 'risk_id', label: 'Risk ID', type: 'text' }];
async function board() {
  const [b, l9] = await Promise.all([api('/api/tasks'), loadLab(9, false)]);
  const wip = l9.doc('wip');
  const edit = (t) => sheet(t ? 'Задача' : 'Новая задача', `<form class="form">${TASK_FIELDS.map((f) => field(f, t?.[f.k] ?? (f.k === 'status' ? 'Backlog' : ''))).join('')}
    <button class="btn block" type="submit">Сохранить</button>${t ? '<button class="btn danger block" type="button" data-del>Удалить</button>' : ''}</form>`, {
    onSubmit: async (form) => { const d = readForm(form, TASK_FIELDS); await (t ? api(`/api/tasks/${t.id}`, { method: 'PUT', body: d }) : api('/api/tasks', { method: 'POST', body: d })); toast('Сохранено ✓'); refresh(); return true; },
    onOpen: (sh) => sh.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm('Удалить задачу?')) { await api(`/api/tasks/${t.id}`, { method: 'DELETE' }); refresh(); } }),
  });
  return { fab: { label: 'Новая задача', onClick: () => edit(null) }, html: `
    <p class="small muted">Задач: ${b.tasks.length}. Листайте столбцы вбок, нажмите на карточку, чтобы сменить статус. Лимиты WIP задаются в Laboratory 09 и действуют здесь.</p>
    <div class="board">${b.statuses.map((st) => { const list = b.tasks.filter((t) => t.status === st); const lim = wip[st]; return `<div class="col"><h4>${esc(st)} <span class="lim ${lim && list.length > lim ? 'over' : ''}">${list.length}${lim ? ` / ${lim}` : ''}</span></h4>
      ${list.map((t) => `<div class="tcard" data-t="${t.id}"><b>${esc(t.title)}</b><span>${esc([t.type, t.size, t.owner, t.iteration].filter(Boolean).join(' · '))}${t.example ? ' · пример' : ''}</span></div>`).join('') || '<p class="small muted">пусто</p>'}</div>`; }).join('')}</div>`,
  mount(el) { el.querySelectorAll('[data-t]').forEach((x) => x.addEventListener('click', () => edit(b.tasks.find((t) => String(t.id) === x.dataset.t)))); } };
}

// ---------- ЛЗ 3 ----------
function l3Finance({ s }) {
  const p = s.doc('params'); const years = Number(p.horizon) || 3; const rate = c.num(p.rate) / 100;
  const costs = s.list('cost'); const benefits = s.list('benefit');
  if (!costs.length) return { html: '<p class="empty">Добавьте статьи затрат и выгод</p>' };
  const base = c.finance({ years, costs, benefits, rate });
  const scen = [['Базовый', 1, 1], ['Затраты +30 %', 1.3, 1], ['Эффект наполовину', 1, 0.5], ['Оба фактора', 1.3, 0.5]].map(([name, cf, bf]) => ({ name, ...c.finance({ years, costs, benefits, rate, costFactor: cf, benefitFactor: bf }) }));
  const be = c.breakEven({ years, costs, benefits, rate });
  const yearly = benefits.reduce((s2, b) => s2 + c.num(b.y1), 0);
  const cod = (c.num(p.annual_loss) || yearly) / 12;
  const oss = costs.reduce((s2, x) => s2 + c.num(x.oss), 0);
  const assumptions = [...costs, ...benefits].filter((x) => /допущ/i.test(x.source ?? ''));
  return { html: `
    <div class="grid2"><div class="tile"><b>${base.roi === null ? '—' : pct(base.roi)}</b><span>ROI за ${years} ${years === 3 ? 'года' : 'лет'}</span></div>
      <div class="tile"><b>${money(base.npv)}</b><span>NPV при ${fmt(rate * 100)} %</span></div>
      <div class="tile"><b>${base.payback === null ? 'нет' : `${fmt(base.payback, 2)} г.`}</b><span>срок окупаемости</span></div>
      <div class="tile"><b>${money(cod)}</b><span>стоимость задержки в месяц</span></div></div>
    <div class="card"><h3>Потоки по годам</h3>${table(['Год', { t: 'Затраты', num: true }, { t: 'Выгоды', num: true }, { t: 'Поток', num: true }, { t: 'Накоплено', num: true }],
      base.flows.map((f, y) => [y, money(base.cost[y]), money(base.ben[y]), money(f), money(base.cumulative[y])]))}
      <p class="small">Итого затраты ${money(base.totalCost)} = сумма строк ✓ · выгоды ${money(base.totalBen)}</p>
      ${bars(base.cumulative.map((v, y) => ({ label: `Г${y}`, value: Math.max(v, 0), tip: `Год ${y}: накоплено ${money(v)}` })), { fmt: (v) => `${Math.round(v / 1000)}k` })}</div>
    <div class="card"><h3>Чувствительность</h3>${table(['Сценарий', { t: 'ROI', num: true }, { t: 'NPV', num: true }, { t: 'Окупаемость', num: true }],
      scen.map((x) => [x.name, x.roi === null ? '—' : pct(x.roi), money(x.npv), x.payback === null ? 'нет' : `${fmt(x.payback, 2)} г.`]))}
      <p><b>Точка безубыточности:</b> ${be === null ? '—' : `проект выходит в ноль при ${pct(be)} от планового эффекта`}.</p></div>
    <div class="card"><h3>Открытое ПО</h3><p>Тот же объём на открытом стеке: <b>${money(oss)}</b> против ${money(base.totalCost)} (${base.totalCost ? pct(oss / base.totalCost) : '—'}).</p></div>
    <div class="card"><h3>Допущения (${assumptions.length})</h3>${assumptions.map((a) => `<p class="small">• ${esc(a.item)} — ${esc(a.source)}</p>`).join('') || '<p class="small muted">нет</p>'}</div>` };
}

// ---------- ЛЗ 4 ----------
function l4Matrix({ s }) {
  const st = s.list('stakeholder');
  return { html: `<div class="card">${quadrant(st.map((x) => ({ x: x.interest || 1, y: x.influence || 1, label: x.name, color: x.not_named ? '#cc4218' : '#14a394' })))}
    <div class="legend"><span><i style="background:#14a394"></i>назвал заказчик</span><span><i style="background:#cc4218"></i>нашли сами</span></div></div>
    <div class="card">${table(['Кто', 'Стратегия'], st.map((x) => [`${esc(x.name)}${x.can_stop ? ' ⛔' : ''}`, c.stakeholderStrategy(x.influence, x.interest)]))}</div>` };
}
function l4StoryMap({ s }) {
  const st = s.list('story');
  const acts = [...new Set(st.map((x) => x.activity || 'Без шага'))];
  const cell = (x) => `<div class="tcard"><b>${esc(x.want)}</b><span>${esc(x.as)} · ${esc(x.size)}</span></div>`;
  return { html: `<p class="small muted">Хребет — шаги пользователя слева направо. Над линией — срез MVP: по нему сквозной путь должен проходить целиком.</p>
    <div class="board">${acts.map((a) => `<div class="col"><h4>${esc(a)}</h4>${st.filter((x) => (x.activity || 'Без шага') === a && x.mvp).map(cell).join('')}
      <div style="border-top:2px dashed #cc4218;margin:8px 0;font-size:.7rem;color:#cc4218">MVP ↑</div>${st.filter((x) => (x.activity || 'Без шага') === a && !x.mvp).map(cell).join('')}</div>`).join('')}</div>
    ${acts.every((a) => st.some((x) => (x.activity || 'Без шага') === a && x.mvp)) && acts.length ? '<div class="note info">Сквозной путь: в каждом шаге есть история из MVP ✓</div>' : '<div class="note">Не в каждом шаге есть история MVP — сквозной путь разорван.</div>'}` };
}

// ---------- ЛЗ 5 ----------
function l5Wbs({ s }) {
  const tree = c.wbsTree(s.list('wbs'));
  const render = (nodes, lvl = 1) => nodes.map((x) => `<div style="padding:6px 0 6px ${(lvl - 1) * 14}px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;gap:8px">
    <span>${lvl === 1 ? '<b>' : ''}${esc(x.code)} ${esc(x.name)}${lvl === 1 ? '</b>' : ''}${c.looksLikeAction(x.name) ? ' <span class="tag bad">действие</span>' : ''}</span><b>${fmt(x.total, 0)} ч</b></div>${render(x.children, lvl + 1)}`).join('');
  return { html: `<div class="grid2"><div class="tile"><b>${fmt(tree.total, 0)} ч</b><span>итого (сумма вверх)</span></div><div class="tile"><b>${tree.maxLevel}</b><span>уровней</span></div></div>
    <div class="card">${render(tree.roots) || '<p class="muted">Добавьте элементы WBS</p>'}</div>` };
}
function l5Deps({ s }) {
  const d = s.list('dep');
  const id = (t) => `n${Math.abs([...String(t)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7))}`;
  const mermaid = ['graph LR', ...d.map((x) => `  ${id(x.from)}["${x.from}"] --> ${id(x.what)}["${x.what}"]${x.blocks ? ` --> ${id(x.blocks)}["${x.blocks}"]` : ''}`)].join('\n');
  const late = (x) => x.date && x.date < today();
  return { html: `<div class="rows">${d.map((x) => `<div class="row"><span class="ri">${x.external ? '🌐' : '🔗'}</span><span class="rt"><b>${esc(x.from)} → ${esc(x.what)} → ${esc(x.blocks)}</b>
      <span>${esc(x.date)}${late(x) ? ' · срок прошёл' : ''} · план Б: ${esc(x.fallback)}</span></span></div>`).join('') || '<p class="empty">Нет зависимостей</p>'}</div>
    <div class="card"><h3>Mermaid для docs/plan/dependencies.md</h3><pre class="code">${esc(mermaid)}</pre><button class="btn sm soft" data-copy>Скопировать</button></div>`,
  mount(el) { el.querySelector('[data-copy]').addEventListener('click', () => navigator.clipboard?.writeText(`\`\`\`mermaid\n${mermaid}\n\`\`\``).then(() => toast('Скопировано'))); } };
}
function l5Capacity({ s }) {
  const cap = c.capacity(s.doc('capacity')); const total = c.wbsTree(s.list('wbs')).total;
  const ratio = cap.net ? total / cap.net : null;
  return { html: `<div class="card"><dl class="kv"><dt>Человек × недель × часов</dt><dd>${fmt(cap.gross, 0)} ч</dd><dt>Сессия и контроли</dt><dd>−${fmt(cap.session, 0)} ч</dd>
    <dt>Резерв на неопределённость</dt><dd>−${fmt(cap.reserve, 0)} ч</dd><dt><b>Реальная capacity</b></dt><dd>${fmt(cap.net, 0)} ч</dd><dt>Объём по WBS</dt><dd>${fmt(total, 0)} ч</dd></dl></div>
    ${bars([{ label: 'Capacity', value: cap.net }, { label: 'Объём WBS', value: total }], { color: ratio > 1 ? '#cc4218' : '#14a394' })}
    <div class="note ${ratio !== null && ratio <= 1 ? 'info' : ''}">${ratio === null ? 'Заполните capacity' : ratio <= 1 ? `Объём укладывается: ${pct(ratio)} capacity` : `Работ больше capacity в ${fmt(ratio, 2)} раза — режьте объём сейчас. Первым выбывает: ${esc(s.doc('capacity').first_cut || '— не указано')}`}</div>` };
}

// ---------- ЛЗ 6 ----------
function l6Mc({ s }) {
  const d = s.doc('mc');
  const fromBoard = c.weeklyThroughput(s.events);
  const history = d.source === 'ручной ввод' ? String(d.manual ?? '').split(/[,;\s]+/).filter(Boolean).map(c.num) : fromBoard.map((w) => w.count);
  const remaining = c.num(d.remaining) || s.tasks.filter((t) => t.status !== 'Done').length;
  const seed = c.num(d.seed) || 42;
  const r = c.monteCarlo(history, remaining, { runs: 10000, seed });
  if (!r) return { html: `<div class="note">Нужны данные throughput (не только нули) и N &gt; 0. Источник: ${esc(d.source || 'доска')}, недель в истории: ${history.length}.</div>` };
  const sp = c.num(d.sp_weeks);
  return { html: `
    <div class="card"><dl class="kv"><dt>Источник</dt><dd>${esc(d.source || 'доска команды')}</dd><dt>Недель в истории</dt><dd>${history.length} (нулевых: ${r.stats.zeros})</dd>
      <dt>Среднее / медиана</dt><dd>${fmt(r.stats.mean)} / ${fmt(r.stats.median)}</dd><dt>Мин / макс</dt><dd>${r.stats.min} / ${r.stats.max}</dd><dt>Осталось N</dt><dd>${remaining}</dd><dt>Прогонов · зерно</dt><dd>${r.runs} · ${seed}</dd></dl></div>
    <div class="card"><h3>Когда будет готово</h3>${table(['Уверенность', { t: 'Недель', num: true }, 'Дата'], [[50, 0.5], [70, 0.7], [85, 0.85], [95, 0.95]].map(([p, q]) => [`P${p}`, r.p[q], addWeeks(r.p[q])]))}
      ${sp ? `<p class="small">Оценка команды по story points: <b>${sp} нед.</b> — это примерно P${Math.round((r.cdf.filter((x) => x.weeks <= sp).at(-1)?.share ?? 0) * 100)} по симуляции.</p>` : ''}</div>
    <div class="card"><h3>Кумулятивная кривая</h3>${line(r.cdf.map((x) => ({ x: x.weeks, y: x.share })), { xLabel: (x) => `${x} нед`, marks: [{ x: r.p[0.85], label: 'P85' }] })}</div>
    <div class="card"><h3>Распределение (${r.runs} прогонов)</h3>${bars(r.histogram.map((h) => ({ label: String(h.weeks), value: h.count, tip: `${h.weeks} нед: ${h.count} прогонов` })))}</div>` };
}

// ---------- ЛЗ 7 ----------
function l7Emv({ s }) {
  const risks = s.list('raid').filter((r) => r.type === 'Риск').map((r) => ({ ...r, emv: c.emv(r) })).sort((a, b) => b.emv - a.emv);
  const total = risks.reduce((t, r) => t + r.emv, 0);
  const res = s.doc('reserve'); const mgmt = (c.num(res.mgmt_pct) / 100) * c.num(res.base_hours);
  return { html: `<div class="grid2"><div class="tile"><b>${fmt(total)} ч</b><span>риск-резерв (Σ EMV), распоряжается PM</span></div><div class="tile"><b>${fmt(mgmt)} ч</b><span>управленческий резерв, распоряжается спонсор</span></div></div>
    <div class="card"><h3>Риски по EMV</h3>${table(['Риск', { t: 'P', num: true }, { t: 'Влияние', num: true }, { t: 'EMV', num: true }],
      risks.map((r) => [`${r.top ? '⭐ ' : ''}${esc(r.text)}<br><span class="small muted">${esc(r.owner)} · ${esc(r.strategy)}</span>`, `${fmt(r.probability, 0)}%`, `${fmt(r.impact_hours, 0)} ч`, `<b>${fmt(r.emv)}</b>`]))}</div>` };
}

// ---------- ЛЗ 8 ----------
async function l8Money({ s }) {
  const data = await api('/api/data/clinic-weekly');
  const budget = s.list('budget'); const total = budget.reduce((t, b) => t + c.num(b.monthly) * (c.num(b.months) || 12), 0);
  const fact = budget.reduce((t, b) => t + c.num(b.fact), 0);
  const months = data.monthly.slice(-3); const works = c.num(s.doc('unit').works) || Math.round(months.reduce((t, m) => t + m.n, 0) / Math.max(months.length, 1));
  const users = c.num(s.doc('unit').users) || data.clients;
  const monthly = total / 12;
  const hosting = s.list('hosting').map((h) => ({ ...h, cost3: c.hostingCost(h) })).sort((a, b) => a.cost3 - b.cost3);
  return { html: `<div class="card"><h3>Бюджет на 12 месяцев</h3>${table(['Статья', { t: 'Год, ₸', num: true }], budget.map((b) => [esc(b.item), money(c.num(b.monthly) * (c.num(b.months) || 12))]))}
    <p><b>Итого: ${money(total)}</b> (= сумма строк ✓). Факт: ${money(fact)}.</p></div>
    <div class="grid2"><div class="tile"><b>${money(users ? monthly / users : 0)}</b><span>на пользователя в месяц (${users} польз.)</span></div>
      <div class="tile"><b>${money(works ? monthly / works : 0)}</b><span>на одну запись (${works} в мес.)</span></div></div>
    <p class="small muted">Пользователи и записи по умолчанию — из базы сайта (оплаченные приёмы за последние месяцы).</p>
    <div class="card"><h3>Размещение: 3 года</h3>${table(['Вариант', { t: '3 года', num: true }, 'РК'], hosting.map((h) => [esc(h.name), money(h.cost3), h.kz ? '✓' : '<span class="tag bad">нет</span>']))}
      ${hosting.length ? `<p class="small">Дешевле всего: <b>${esc(hosting[0].name)}</b>${!hosting[0].kz ? ' — но данные не в РК: по требованию хранить ПДн в РК вариант отпадает' : ''}.</p>` : ''}</div>` };
}

// ---------- ЛЗ 9 ----------
function l9Flow({ s }) {
  const sprints = s.list('sprint').filter((x) => x.from && x.to);
  if (!sprints.length) return { html: '<p class="empty">Добавьте спринты с датами</p>' };
  const ms = sprints.map((sp) => ({ sp, m: c.flowMetrics(s.tasks, s.events, sp.from, sp.to) }));
  const colors = ['#c7d2d0', '#9fd3c9', '#14a394', '#f5a524', '#cc4218', '#0b7d70'];
  return { html: `<div class="card"><h3>Сравнение спринтов</h3>${table(['', ...ms.map((x) => ({ t: x.sp.name, num: true }))], [
      ['Throughput', ...ms.map((x) => x.m.throughput)], ['Время цикла, среднее (дн)', ...ms.map((x) => fmt(x.m.avgCycle))], ['Время цикла p85 (дн)', ...ms.map((x) => fmt(x.m.p85))],
      ['Средний WIP', ...ms.map((x) => fmt(x.m.avgWip, 2))], ['Литтл: throughput/день × цикл', ...ms.map((x) => fmt(x.m.littlePredicted, 2))],
      ['Закон Литтла сходится', ...ms.map((x) => (x.m.littleOk === null ? '—' : x.m.littleOk ? '✓' : '✗ проверьте даты'))]])}</div>
    ${ms.map((x) => `<div class="card"><h3>CFD: ${esc(x.sp.name)}</h3>${stacked(x.m.cfd, ['Done', 'Review', 'In progress', 'Blocked', 'Ready', 'Backlog'], ['#0b7d70', '#f5a524', '#14a394', '#cc4218', '#9fd3c9', '#c7d2d0'])}
      <p class="small muted">Где полоса расширяется — там копится работа (узкое место).</p></div>`).join('')}` };
}

// ---------- ЛЗ 10 ----------
const CI = `name: Тесты
on: { push: { branches: [main] }, pull_request: {} }
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm test`;
function l10Pipeline() {
  return { html: `<div class="card"><h3>.github/workflows/test.yml</h3><pre class="code">${esc(CI)}</pre>
    <p class="small">Пайплайн проекта запускает автотесты (<code>npm test</code>) при каждом push и pull request. Время — около минуты, укладывается в лимит 10 минут.</p></div>
    <div class="card"><h3>Защита ветки main</h3><p class="small">Settings → Rules → Rulesets: запрет прямого push, обязательный pull request и зелёная сборка.</p></div>` };
}
function l10Dora({ s }) {
  const d = s.list('deploy');
  if (!d.length) return { html: '<p class="empty">Добавьте развёртывания</p>' };
  const dates = d.map((x) => x.date).filter(Boolean).sort();
  const period = Math.max((new Date(dates.at(-1)) - new Date(dates[0])) / 864e5, 7);
  const m = c.dora(d.map((x) => ({ ...x, success: x.success === true })), period);
  const tile = (v, label, lvl) => `<div class="tile"><b>${v}</b><span>${label}</span><br>${lvl ? `<span class="tag ${LEVEL[lvl][1]}">${LEVEL[lvl][0]}</span>` : ''}</div>`;
  return { html: `<div class="grid2">${tile(`${fmt(m.perWeek, 2)}/нед`, 'частота развёртываний', m.level.freq)}${tile(m.leadHours === null ? '—' : `${fmt(m.leadHours)} ч`, 'от коммита до стенда', m.level.lead)}
    ${tile(m.cfr === null ? '—' : pct(m.cfr), 'доля неудачных', m.level.cfr)}${tile(m.mttrHours === null ? '—' : `${fmt(m.mttrHours)} ч`, 'время восстановления', m.level.mttr)}</div>
    <p class="small muted">Период ${fmt(period, 0)} дн, развёртываний ${m.total}, неудачных ${m.failed}. Уровни — по порогам отчёта DORA.</p>` };
}

// ---------- ЛЗ 11 ----------
function l11Generator() {
  return { html: `<form class="form card" data-g><label class="field"><span>Зерно</span><input name="seed" value="2026" inputmode="numeric"></label>
    <label class="field"><span>Сколько записей</span><input name="count" value="20" inputmode="numeric"></label><button class="btn block" type="submit">Сгенерировать</button></form>
    <div data-out></div><div class="note info">В тестовой среде не бывает реальных персональных данных: имена и почты вымышленные (@example.test), одно зерно — одинаковый набор.</div>`,
  mount(el) {
    el.querySelector('[data-g]').addEventListener('submit', (e) => {
      e.preventDefault();
      const rows = c.testData(Math.min(Math.max(c.num(e.target.count), 1), 1000), c.num(e.target.seed));
      const csv = c.toCsv(rows);
      el.querySelector('[data-out]').innerHTML = `<div class="card">${table(['#', 'Владелец', 'Почта', 'Питомец', 'Вид'], rows.slice(0, 10).map((r) => [r.id, esc(r.owner), esc(r.email), esc(r.pet), esc(r.species)]))}
        <p class="small">Показаны первые 10 из ${rows.length}.</p><a class="btn sm" download="test-data.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(csv)}">Скачать CSV</a></div>`;
    });
  } };
}
function l11Protocol({ s }) {
  const u = s.list('uat'); const meta = s.doc('uat_meta');
  const by = (r) => u.filter((x) => (x.result || 'не проводился') === r).length;
  const remarks = u.filter((x) => x.notes);
  return { html: `<div class="report"><h3 style="margin-top:0">Протокол UAT</h3><p><b>Дата:</b> ${esc(meta.date || '—')}<br><b>Участники:</b> ${esc(meta.participants || '—')}</p>
    <p>Сценариев: ${u.length} · пройдено: <b>${by('пройден')}</b> · не пройдено: <b>${by('не пройден')}</b> · не проводились: ${by('не проводился')}</p>
    ${table(['Сценарий', 'Результат'], u.map((x) => [`${esc(x.title)}${x.negative ? ' <span class="tag">негатив</span>' : ''}`, esc(x.result || 'не проводился')]))}
    <h4>Замечания (${remarks.length})</h4>${remarks.map((x) => `<p class="small">• [${esc(x.priority || 'без приоритета')}] ${esc(x.title)}: ${esc(x.notes)}</p>`).join('') || '<p class="small muted">нет</p>'}</div>` };
}

// ---------- ЛЗ 12 ----------
async function l12() {
  const r = await api('/api/lab12');
  const NAMES = { baseline: 'Правила без ИИ', 'zero-shot': 'Модель без примеров', 'few-shot': 'Модель, few-shot' };
  return { html: `<div class="card"><h3>Что это</h3><p class="small">При записи владелец пишет жалобу, приложение подсказывает специалиста (терапевт, дерматолог, хирург, стоматолог, офтальмолог) или неотложный случай. Модель — локальная qwen2.5:3b (Ollama); без неё работают правила по ключевым словам.</p></div>
    <form class="form card" data-try><label class="field"><span>Попробуйте: жалоба</span><input name="t" value="Чешется спина и выпадает шерсть"></label><button class="btn block" type="submit">Подсказать</button><div data-res></div></form>
    <div class="card"><h3>Замер на наборе из 44 примеров</h3>${table(['Подход', { t: 'accuracy', num: true }, { t: 'macro F1', num: true }],
      r.runs.map((x) => [esc(NAMES[x.name]), x.missing ? '—' : fmt(x.metrics.accuracy, 3), x.missing ? 'нет прогона' : `<b>${fmt(x.metrics.macro_f1, 3)}</b>`]))}
      <p class="small muted">Прогон модели: run_lab12_13.bat (нужна Ollama). Полный отчёт — на сайте: Управление → ИИ-подсказки.</p>
      <a class="btn sm soft" href="/admin/lab12/report" target="_blank">Отчёт ЛЗ 12 (PDF)</a></div>`,
  mount(el) {
    el.querySelector('[data-try]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const x = await triage(e.target.t.value);
      el.querySelector('[data-res]').innerHTML = !x?.label ? '<p class="small muted">Подсказки нет (отказ: «не уверен»).</p>'
        : `<div class="ai ${x.emergency ? 'urgent' : ''}"><span class="badge">${x.source === 'ai' ? 'ИИ' : 'правила'}</span><div>${x.emergency ? 'Неотложный случай → круглосуточные филиалы' : `Нужен <b>${esc(x.text)}</b>`}</div></div>`;
    });
  } };
}

// ---------- ЛЗ 13 ----------
async function l13() {
  const r = await api('/api/lab13'); const sv = r.savings;
  const weekAgo = new Date(Date.now() - 7 * 864e5).toLocaleDateString('sv-SE'); const yest = new Date(Date.now() - 864e5).toLocaleDateString('sv-SE');
  return { html: `<div class="card"><h3>Принцип</h3><p class="small">Числа (коммиты, задачи, CI) считает код по GitHub; модель только пишет текст. Автопроверка ловит числа, которых нет в фактах. Каждый черновик проверяет человек.</p></div>
    <form class="form card" data-d><label class="field"><span>Репозиторий</span><input name="repo" value="${esc(r.repo)}"></label>
      <div class="grid2" style="margin:0"><label class="field"><span>С</span><input type="date" name="from" value="${weekAgo}"></label><label class="field"><span>По</span><input type="date" name="to" value="${yest}"></label></div>
      <button class="btn block" type="submit">Собрать факты и сделать черновик</button><div data-res></div></form>
    <div class="grid2"><div class="tile"><b>${sv.manualAvg === null ? '—' : `${fmt(sv.manualAvg)} мин`}</b><span>вручную (замеров ${sv.manualCount})</span></div><div class="tile"><b>${sv.saving === null ? '—' : `${fmt(sv.saving)} мин`}</b><span>экономия на отчёт</span></div></div>
    <div class="section-title"><h3>Черновики</h3><a href="/admin/pm" target="_blank">Журнал и замеры</a></div>
    <div class="rows">${r.reports.map((x) => `<div class="row"><span class="ri">📝</span><span class="rt"><b>${esc(x.period_from)} — ${esc(x.period_to)}</b><span>${x.source === 'ai' ? `ИИ · ${esc(x.model)}` : 'шаблон без ИИ'} · замечаний автопроверки: ${x.auto_flags.length}</span></span></div>`).join('') || '<p class="empty">Черновиков пока нет</p>'}</div>`,
  mount(el) {
    el.querySelector('[data-d]').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; const out = el.querySelector('[data-res]');
      out.innerHTML = '<p class="small muted">Собираю данные GitHub…</p>';
      try {
        const d = await api('/api/lab13/draft', { method: 'POST', body: { repo: f.repo.value, from: f.from.value, to: f.to.value } });
        out.innerHTML = `<p class="small"><b>${d.source === 'ai' ? 'Черновик ИИ' : 'Отчёт без ИИ'}</b>, автопроверка: ${d.flags.length ? d.flags.map((x) => esc(`${x.type}: ${x.value}`)).join('; ') : 'замечаний нет'}</p><pre class="code" style="white-space:pre-wrap">${esc(d.draft)}</pre>`;
      } catch (err) { out.innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    });
  } };
}

// ---------- ЛЗ 14 ----------
function l14Wsjf({ s }) {
  const w = c.wsjf(s.list('initiative')); const lim = c.num(s.doc('portfolio').wip) || 3;
  return { html: `<div class="card">${table([{ t: '#', num: true }, 'Инициатива', { t: 'CoD', num: true }, { t: 'Размер', num: true }, { t: 'WSJF', num: true }],
    w.map((x) => [x.rank, `${esc(x.name)}${x.rank <= lim ? ' <span class="tag ok">в работе</span>' : ''}<br><span class="small muted">ценность ${esc(x.value)} + срочность ${esc(x.urgency)} + риск ${esc(x.risk)}</span>`, x.cod, esc(x.size), `<b>${fmt(x.wsjf, 2)}</b>`]))}
    <p class="small">WSJF = (ценность + срочность + снижение риска) / размер. Портфельный лимит WIP: <b>${lim}</b> — одновременно запускаются только верхние ${lim}.</p></div>` };
}
async function l14Dashboard() {
  const [l5, l7, l8, l9, l10, b] = await Promise.all([5, 7, 8, 9, 10].map((n) => loadLab(n, false)).concat(api('/api/tasks')));
  const rel = l5.list('release'); const deps = l5.list('dep');
  const sprints = l9.list('sprint').filter((x) => x.from && x.to); const last = sprints.at(-1);
  const flow = last ? c.flowMetrics(b.tasks, b.events, last.from, last.to) : null;
  const dep = l10.list('deploy'); const dates = dep.map((x) => x.date).sort();
  const dora = dep.length ? c.dora(dep.map((x) => ({ ...x, success: x.success === true })), Math.max((new Date(dates.at(-1)) - new Date(dates[0])) / 864e5, 7)) : null;
  const plan = l8.list('budget').reduce((t, x) => t + c.num(x.monthly) * (c.num(x.months) || 12), 0); const fact = l8.list('budget').reduce((t, x) => t + c.num(x.fact), 0);
  const risks = l7.list('raid').filter((r) => r.type === 'Риск').map((r) => ({ ...r, emv: c.emv(r) })).sort((a, z) => z.emv - a.emv).slice(0, 3);
  const panel = (title, who, body) => `<div class="card"><p class="small muted" style="margin:0">${who}</p><h3>${title}</h3>${body}</div>`;
  return { html: `
    ${panel('Прогресс по вехам', 'для спонсора', rel.map((r) => `<p class="small">• ${esc(r.name)} (нед. ${esc(r.weeks)}): ${esc(r.criterion)}</p>`).join('') || '<p class="muted small">нет данных (ЛЗ 5)</p>')}
    ${panel('Бюджет: план / факт', 'для спонсора', `<p><b>${money(fact)}</b> из ${money(plan)} (${plan ? pct(fact / plan) : '—'})</p><div class="progress"><i style="width:${plan ? Math.min(fact / plan, 1) * 100 : 0}%"></i></div>`)}
    ${panel('Топ рисков', 'для спонсора', risks.map((r) => `<p class="small">• ${esc(r.text)} — EMV ${fmt(r.emv)} ч</p>`).join('') || '<p class="muted small">нет данных (ЛЗ 7)</p>')}
    ${panel('Зависимости', 'для спонсора', deps.map((d) => `<p class="small">${d.date && d.date < today() ? '🔴' : '🟢'} ${esc(d.what)} ← ${esc(d.from)} (${esc(d.date)})</p>`).join('') || '<p class="muted small">нет данных (ЛЗ 5)</p>')}
    ${panel('Метрики потока', 'для команды', flow ? `<p class="small">${esc(last.name)}: throughput ${flow.throughput}, цикл p85 ${fmt(flow.p85)} дн, WIP ${fmt(flow.avgWip, 1)}</p>` : '<p class="muted small">нет данных (ЛЗ 9)</p>')}
    ${panel('DORA', 'для команды', dora ? `<p class="small">${fmt(dora.perWeek, 2)} развёрт./нед · lead ${fmt(dora.leadHours)} ч · CFR ${pct(dora.cfr)} · MTTR ${fmt(dora.mttrHours)} ч</p>` : '<p class="muted small">нет данных (ЛЗ 10)</p>')}` };
}
function l14Report({ s }) {
  const r = s.doc('status');
  const color = { зелёный: '#137a3f', жёлтый: '#c98a00', красный: '#c0352b' }[r.color] ?? '#5d7279';
  const p = (t, v) => (v ? `<p><b>${t}</b><br>${esc(v).replace(/\n/g, '<br>')}</p>` : '');
  return { html: `<div class="report"><p><span class="status" style="background:${color}">${esc(r.color || 'статус не задан')}</span></p>${p('Почему', r.why)}${p('Сделано', r.done)}${p('Идёт', r.ongoing)}
    ${p('Проблема', r.problem)}${p('Что сделали мы', r.our)}<div style="border:2px solid ${color};border-radius:10px;padding:8px 10px"><b>Нужно решение спонсора${r.deadline ? ` до ${esc(r.deadline)}` : ''}</b><br>${esc(r.ask || '—')}
    <br><span class="small">Если решения не будет: ${esc(r.default || '—')}</span></div></div>` };
}

// ---------- ЛЗ 15 ----------
const SEGMENTS = [['Проблема в цифрах', 1], ['Живая демонстрация', 4], ['Экономика', 2], ['Прогноз против факта', 2], ['Метрики', 2], ['Риски', 2], ['Уроки', 2]];
function l15Timer() {
  let timer = null; let left = 0; let seg = 0; let mode = 'defense';
  const total = () => (mode === 'defense' ? SEGMENTS.reduce((t, x) => t + x[1], 0) * 60 : 90);
  return { html: `<div class="btns"><button class="btn sm soft" data-mode="defense">Защита 15 мин</button><button class="btn sm soft" data-mode="pitch">Рассказ 90 с</button></div>
    <div class="card"><div class="timer" data-t>15:00</div><div class="btns" style="justify-content:center"><button class="btn" data-go>Старт</button><button class="btn ghost" data-reset>Сброс</button></div></div>
    <div data-segs></div><p class="small muted">План защиты по методичке: минута — проблема в цифрах, четыре — живая демонстрация, по две — экономика, прогноз/факт, метрики, риски, уроки.</p>`,
  mount(el) {
    const tEl = el.querySelector('[data-t]'); const segs = el.querySelector('[data-segs]');
    const draw = () => {
      tEl.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
      if (mode !== 'defense') { segs.innerHTML = ''; return; }
      const elapsed = total() - left; let acc = 0; seg = 0;
      segs.innerHTML = SEGMENTS.map(([name, m], i) => { const st = acc; acc += m * 60; if (elapsed >= st && elapsed < acc) seg = i; return `<div class="seg ${elapsed >= acc ? 'done' : elapsed >= st ? 'now' : ''}"><span>${esc(name)}</span><span>${m} мин</span></div>`; }).join('');
    };
    const reset = () => { clearInterval(timer); timer = null; left = total(); el.querySelector('[data-go]').textContent = 'Старт'; draw(); };
    el.querySelector('[data-go]').addEventListener('click', (e) => {
      if (timer) { clearInterval(timer); timer = null; e.target.textContent = 'Продолжить'; return; }
      e.target.textContent = 'Пауза';
      timer = setInterval(() => { left = Math.max(left - 1, 0); draw(); if (!left) { clearInterval(timer); timer = null; toast('Время вышло!'); } if (!document.body.contains(tEl)) clearInterval(timer); }, 1000);
    });
    el.querySelector('[data-reset]').addEventListener('click', reset);
    el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; reset(); }));
    reset();
  } };
}

export const PANELS = {
  'l1-frequency': l1Frequency, 'l2-matrix': l2Matrix, board, 'l3-finance': l3Finance, 'l4-matrix': l4Matrix, 'l4-storymap': l4StoryMap,
  'l5-wbs': l5Wbs, 'l5-deps': l5Deps, 'l5-capacity': l5Capacity, 'l6-mc': l6Mc, 'l7-emv': l7Emv, 'l8-money': l8Money, 'l9-flow': l9Flow,
  'l10-pipeline': l10Pipeline, 'l10-dora': l10Dora, 'l11-generator': l11Generator, 'l11-protocol': l11Protocol, l12, l13,
  'l14-wsjf': l14Wsjf, 'l14-dashboard': l14Dashboard, 'l14-report': l14Report, 'l15-timer': l15Timer,
};
