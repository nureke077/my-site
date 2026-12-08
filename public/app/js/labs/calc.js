// Расчёты всех 15 лабораторных — чистые функции без интерфейса.
// Используются приложением и проверяются автотестами (test/app-calc.test.js).

export const num = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

// Перцентиль методом «ближайшего ранга» (как в Excel ПЕРСЕНТИЛЬ.ВКЛ с интерполяцией)
export function percentile(values, p) {
  const a = [...values].sort((x, y) => x - y);
  if (!a.length) return null;
  const idx = (a.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return a[lo] + (a[hi] - a[lo]) * (idx - lo);
}
export const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
export const median = (a) => percentile(a, 0.5);

// Детерминированный генератор (mulberry32): одинаковое зерно — одинаковый результат
export function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- ЛЗ 1: частотная таблица требований ----------
export function frequencyTable(vacancies) {
  const n = vacancies.length;
  const counts = new Map();
  for (const v of vacancies) {
    const reqs = new Set(String(v.requirements ?? '').split(/[,;\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    for (const r of reqs) counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  return [...counts.entries()].map(([req, c]) => {
    const share = n ? c / n : 0;
    return { req, count: c, share, group: share >= 0.5 ? '50 % и чаще' : share >= 0.2 ? '20–50 %' : 'реже 20 %' };
  }).sort((a, b) => b.count - a.count || a.req.localeCompare(b.req));
}

export function channelBias(vacancies) {
  const by = new Map();
  for (const v of vacancies) by.set(v.channel || '—', (by.get(v.channel || '—') ?? 0) + 1);
  const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
  return { channels: by.size, top: top?.[0], topShare: vacancies.length ? (top?.[1] ?? 0) / vacancies.length : 0 };
}

// ---------- ЛЗ 3: финансовая модель ----------
// flows — чистые потоки по годам, начиная с года 0 (инвестиции)
export function npv(rate, flows) {
  return flows.reduce((s, f, t) => s + f / (1 + rate) ** t, 0);
}
export function payback(flows) {
  let cum = 0;
  for (let t = 0; t < flows.length; t++) {
    const prev = cum;
    cum += flows[t];
    if (prev < 0 && cum >= 0) return t - 1 + (-prev / flows[t]); // год перехода + доля года
    if (t === 0 && cum >= 0) return 0;
  }
  return null; // не окупается в горизонте
}
export function finance({ years, costs, benefits, rate, costFactor = 1, benefitFactor = 1 }) {
  const cost = Array.from({ length: years + 1 }, (_, y) => costs.reduce((s, c) => s + num(c[`y${y}`]), 0) * costFactor);
  const ben = Array.from({ length: years + 1 }, (_, y) => benefits.reduce((s, b) => s + num(b[`y${y}`]), 0) * benefitFactor);
  const flows = cost.map((c, y) => ben[y] - c);
  const totalCost = cost.reduce((s, x) => s + x, 0);
  const totalBen = ben.reduce((s, x) => s + x, 0);
  return {
    cost, ben, flows, totalCost, totalBen,
    roi: totalCost ? (totalBen - totalCost) / totalCost : null,
    npv: npv(rate, flows),
    payback: payback(flows),
    cumulative: flows.reduce((acc, f) => [...acc, (acc.at(-1) ?? 0) + f], []),
  };
}
// Точка безубыточности: какая доля планового эффекта даёт NPV = 0
export function breakEven({ years, costs, benefits, rate }) {
  const base = finance({ years, costs, benefits, rate });
  const pvCost = npv(rate, base.cost);
  const pvBen = npv(rate, base.ben);
  return pvBen ? pvCost / pvBen : null;
}

// ---------- ЛЗ 4: стейкхолдеры, НФТ, истории ----------
export function stakeholderStrategy(influence, interest) {
  const hi = (x) => num(x) >= 3;
  if (hi(influence) && hi(interest)) return 'Управлять плотно';
  if (hi(influence)) return 'Держать удовлетворённым';
  if (hi(interest)) return 'Информировать';
  return 'Наблюдать';
}
export const NFR_CATEGORIES = ['Производительность', 'Масштабируемость', 'Доступность (uptime)', 'Безопасность и доступ', 'Аудит', 'Резервное копирование RPO/RTO',
  'Персональные данные', 'Локализация kk/ru/en', 'Доступность интерфейса', 'Совместимость', 'Эксплуатация', 'Миграция данных'];
export const hasNumber = (s) => /\d/.test(String(s ?? ''));

// ---------- ЛЗ 5: WBS, RACI, capacity ----------
export function wbsTree(items) {
  const byCode = new Map(items.map((i) => [String(i.code).trim(), { ...i, code: String(i.code).trim(), own: num(i.hours), total: 0, children: [] }]));
  const roots = [];
  for (const node of byCode.values()) {
    const parent = node.code.split('.').slice(0, -1).join('.');
    if (parent && byCode.has(parent)) byCode.get(parent).children.push(node); else roots.push(node);
  }
  const sum = (n) => { n.total = n.children.length ? n.children.reduce((s, c) => s + sum(c), 0) : n.own; return n.total; };
  roots.forEach(sum);
  const sortRec = (arr) => arr.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })).forEach((n) => sortRec(n.children));
  sortRec(roots);
  return { roots, total: roots.reduce((s, r) => s + r.total, 0), maxLevel: Math.max(0, ...[...byCode.keys()].map((c) => c.split('.').length)) };
}
// Элемент WBS — результат, а не действие: ловим глаголы несовершенного вида в начале
export const looksLikeAction = (name) => /^(разрабатыва|делать|создавать|писать|тестировать|разработать|сделать|настраива|проводить)/i.test(String(name ?? '').trim());

export const RACI_ROLES = ['pm', 'analyst', 'backend', 'frontend', 'qa', 'customer'];
export function raciProblems(rows) {
  return rows.map((r) => {
    const a = RACI_ROLES.filter((k) => r[k] === 'A').length;
    const rr = RACI_ROLES.filter((k) => r[k] === 'R').length;
    return { artifact: r.artifact, a, r: rr, ok: a === 1 && rr >= 1 };
  });
}
export function capacity({ people, weeks, hours, minus_session, reserve_pct }) {
  const gross = num(people) * num(weeks) * num(hours);
  const reserve = Math.round(gross * num(reserve_pct) / 100);
  return { gross, session: num(minus_session), reserve, net: gross - num(minus_session) - reserve };
}

// ---------- ЛЗ 6: Монте-Карло ----------
export function monteCarlo(history, remaining, { runs = 10000, seed = 42, maxWeeks = 520 } = {}) {
  const h = history.map(num);
  if (!h.length || !h.some((x) => x > 0) || remaining <= 0) return null;
  const rand = rng(seed);
  const weeks = new Array(runs);
  for (let i = 0; i < runs; i++) {
    let done = 0; let w = 0;
    while (done < remaining && w < maxWeeks) { done += h[Math.floor(rand() * h.length)]; w++; }
    weeks[i] = w;
  }
  const hist = new Map();
  weeks.forEach((w) => hist.set(w, (hist.get(w) ?? 0) + 1));
  const bins = [...hist.entries()].sort((a, b) => a[0] - b[0]);
  let cum = 0;
  return {
    runs, seed, remaining,
    p: Object.fromEntries([0.5, 0.7, 0.85, 0.95].map((q) => [q, Math.ceil(percentile(weeks, q))])),
    histogram: bins.map(([w, c]) => ({ weeks: w, count: c })),
    cdf: bins.map(([w, c]) => { cum += c; return { weeks: w, share: cum / runs }; }),
    stats: { mean: mean(h), median: median(h), min: Math.min(...h), max: Math.max(...h), zeros: h.filter((x) => x === 0).length },
  };
}
export const spread = (estimates) => {
  const e = String(estimates ?? '').split(/[,;\s]+/).map(num).filter((x) => x > 0);
  return e.length ? { min: Math.min(...e), max: Math.max(...e), ratio: Math.max(...e) / Math.min(...e) } : null;
};

// ---------- ЛЗ 7: риски ----------
export const emv = (r) => (num(r.probability) / 100) * num(r.impact_hours);
// \b в JS не работает с кириллицей — границы слов задаём явно
export const isIfThen = (s) => /^\s*если\s[\s\S]+?[,\s]то(\s|$)/i.test(String(s ?? ''));

// ---------- ЛЗ 8: SLO, бюджет, юнит-экономика ----------
export function errorBudget(sloPct, windowHours) {
  const minutes = num(windowHours) * 60 * (1 - num(sloPct) / 100);
  return { minutes: round(minutes, 1), hours: round(minutes / 60, 2) };
}
export const hostingCost = (h, years = 3) => num(h.setup_kzt) + num(h.monthly_kzt) * 12 * years;

// ---------- ЛЗ 9: метрики потока из истории переходов ----------
const day = (s) => String(s).slice(0, 10);
const daysBetween = (a, b) => (new Date(b.replace(' ', 'T')) - new Date(a.replace(' ', 'T'))) / 864e5;
export function flowMetrics(tasks, events, from, to) {
  const ev = events.filter((e) => day(e.at) <= to);
  const byTask = new Map();
  ev.forEach((e) => { if (!byTask.has(e.task_id)) byTask.set(e.task_id, []); byTask.get(e.task_id).push(e); });
  const cycle = [];
  for (const [id, list] of byTask) {
    const start = list.find((e) => e.to_status === 'In progress');
    const done = [...list].reverse().find((e) => e.to_status === 'Done');
    if (start && done && day(done.at) >= from && day(done.at) <= to && done.at >= start.at) {
      cycle.push({ task_id: id, days: round(Math.max(daysBetween(start.at, done.at), 0.1), 1) });
    }
  }
  // WIP по дням: задачи в «In progress» или «Review» на конец дня
  const statusAt = (list, d) => { let s = null; for (const e of list) if (day(e.at) <= d) s = e.to_status; return s; };
  const daysList = [];
  for (let d = new Date(from); d <= new Date(to); d.setDate(d.getDate() + 1)) daysList.push(d.toISOString().slice(0, 10));
  const STAT = ['Backlog', 'Ready', 'In progress', 'Review', 'Blocked', 'Done'];
  const cfd = daysList.map((d) => {
    const c = Object.fromEntries(STAT.map((s) => [s, 0]));
    for (const list of byTask.values()) { const s = statusAt(list, d); if (s) c[s]++; }
    return { day: d, ...c };
  });
  const wip = cfd.map((c) => c['In progress'] + c.Review);
  const throughput = cycle.length;
  const nDays = Math.max(daysList.length, 1);
  const avgCycle = mean(cycle.map((c) => c.days));
  const avgWip = mean(wip) ?? 0;
  const littlePredicted = avgCycle !== null ? (throughput / nDays) * avgCycle : null;
  return {
    throughput, cycle, avgCycle: avgCycle !== null ? round(avgCycle, 1) : null,
    p85: cycle.length ? round(percentile(cycle.map((c) => c.days), 0.85), 1) : null,
    avgWip: round(avgWip, 2), littlePredicted: littlePredicted !== null ? round(littlePredicted, 2) : null,
    littleOk: littlePredicted !== null && avgWip ? Math.abs(littlePredicted - avgWip) / avgWip <= 0.35 : null,
    cfd, days: nDays,
  };
}
// Throughput по неделям из доски (для Монте-Карло)
export function weeklyThroughput(events) {
  const done = events.filter((e) => e.to_status === 'Done').map((e) => day(e.at)).sort();
  if (!done.length) return [];
  const monday = (d) => { const x = new Date(d); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x.toISOString().slice(0, 10); };
  const first = new Date(monday(done[0]));
  const last = new Date(monday(done.at(-1)));
  const out = [];
  for (let w = new Date(first); w <= last; w.setDate(w.getDate() + 7)) {
    const k = w.toISOString().slice(0, 10);
    out.push({ week: k, count: done.filter((d) => monday(d) === k).length });
  }
  return out;
}

// ---------- ЛЗ 10: DORA ----------
export function dora(deploys, periodDays) {
  const ok = deploys.filter((d) => d.success === true || d.success === 'true' || d.success === 'да');
  const failed = deploys.length - ok.length;
  const lead = deploys.filter((d) => d.commit_date && d.date).map((d) => daysBetween(String(d.commit_date), String(d.date)) * 24).filter((x) => x >= 0);
  const restore = deploys.filter((d) => num(d.restore_minutes) > 0).map((d) => num(d.restore_minutes) / 60);
  const perWeek = periodDays ? (deploys.length / periodDays) * 7 : 0;
  const m = {
    perWeek: round(perWeek, 2),
    leadHours: lead.length ? round(median(lead), 1) : null,
    cfr: deploys.length ? round(failed / deploys.length, 3) : null,
    mttrHours: restore.length ? round(median(restore), 2) : null,
  };
  // Пороги по отчёту DORA: elite / high / medium / low
  const level = {
    freq: perWeek >= 7 ? 'elite' : perWeek >= 1 ? 'high' : perWeek >= 0.25 ? 'medium' : 'low',
    lead: m.leadHours === null ? null : m.leadHours <= 24 ? 'elite' : m.leadHours <= 168 ? 'high' : m.leadHours <= 720 ? 'medium' : 'low',
    cfr: m.cfr === null ? null : m.cfr <= 0.05 ? 'elite' : m.cfr <= 0.1 ? 'high' : m.cfr <= 0.15 ? 'medium' : 'low',
    mttr: m.mttrHours === null ? null : m.mttrHours <= 1 ? 'elite' : m.mttrHours <= 24 ? 'high' : m.mttrHours <= 168 ? 'medium' : 'low',
  };
  return { ...m, level, total: deploys.length, failed };
}

// ---------- ЛЗ 11: генератор тестовых данных (без реальных персональных данных) ----------
const FIRST = ['Тест', 'Демо', 'Проба', 'Образец', 'Пример'];
const LAST = ['Владельцев', 'Хозяинов', 'Клиентов', 'Пользователев', 'Посетителев'];
const PETS = ['Кошка', 'Собака', 'Кролик', 'Птица', 'Грызун', 'Хорёк'];
export function testData(count, seed = 1) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    owner: `${pick(FIRST)} ${pick(LAST)} ${i + 1}`,
    email: `test${i + 1}@example.test`,
    phone: `+7 700 000 ${String(Math.floor(r() * 90) + 10)} ${String(i % 100).padStart(2, '0')}`,
    pet: `Питомец-${i + 1}`,
    species: pick(PETS),
    age_years: 1 + Math.floor(r() * 15),
  }));
}
export function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v) => (/[";\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
  return `﻿${[cols.join(';'), ...rows.map((r) => cols.map((c) => cell(r[c])).join(';'))].join('\r\n')}\r\n`;
}

// ---------- ЛЗ 14: WSJF ----------
export function wsjf(items) {
  const scored = items.map((i) => {
    const cod = num(i.value) + num(i.urgency) + num(i.risk);
    return { ...i, cod, wsjf: num(i.size) ? round(cod / num(i.size), 2) : null };
  });
  const sorted = [...scored].sort((a, b) => (b.wsjf ?? -1) - (a.wsjf ?? -1));
  return sorted.map((s, i) => ({ ...s, rank: i + 1 }));
}

// ---------- ЛЗ 15: прогноз против факта, резюме ----------
export function deviation(plan, fact) {
  const p = num(plan); const f = num(fact);
  if (!String(plan ?? '').trim() || !String(fact ?? '').trim()) return null;
  return { abs: round(f - p, 2), pct: p ? round(((f - p) / p) * 100, 1) : null };
}
export const WEAK_RESUME = /(знаком|изучал|интересуюсь|имею представление)/i;
export const VAGUE_LESSON = /^(нужно|надо|следует)\s+(лучше|больше)/i;
