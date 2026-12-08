// API мобильного приложения: вход, права, хранилище лабораторных, доска с WIP, запись, ЛЗ 13.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openDb } from '../src/db.js';
import { createApp } from '../src/server.js';
import { LABS } from '../public/app/js/labs/schema.js';
import { makeState } from '../public/app/js/labs/store.js';
import { localDate, addDays, weekday } from '../src/util.js';

let server, base, db;
before(async () => {
  db = openDb(':memory:');
  const pmFacts = async (repo, from, to) => ({ source: 'github', facts: { repo, period: { from, to }, commits: { count: 3, authors_count: 1 }, issues: null, pull_requests: null, ci: null, deployments: null } });
  server = http.createServer(createApp(db, { pmFacts }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function login(email, password) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  assert.equal(r.status, 200);
  const { user } = await r.json();
  return { cookie: r.headers.get('set-cookie').split(';')[0], csrf: user.csrf, user };
}
const call = (s, path, method = 'GET', body, csrf = s?.csrf) => fetch(`${base}${path}`, {
  method, headers: { ...(s ? { cookie: s.cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(csrf && method !== 'GET' ? { 'X-CSRF-Token': csrf } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});

test('приложение открывается, вход и /api/me', async () => {
  const page = await fetch(`${base}/app`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /app\/js\/main\.js/);
  assert.equal((await fetch(`${base}/static/app/js/labs/calc.js`)).headers.get('content-type'), 'text/javascript; charset=utf-8');
  const bad = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@khvost.local', password: 'x' }) });
  assert.equal(bad.status, 401);
  const s = await login('admin@khvost.local', 'Admin12345');
  const me = await (await call(s, '/api/me')).json();
  assert.equal(me.user.role, 'admin');
  assert.equal((await fetch(`${base}/api/labs/1`)).status, 401, 'без входа — 401 в JSON, а не редирект');
});

test('учебные примеры есть во всех 15 лабораторных, проверки считаются', async () => {
  const s = await login('admin@khvost.local', 'Admin12345');
  const board = await (await call(s, '/api/tasks')).json();
  assert.ok(board.tasks.length >= 15 && board.events.length > board.tasks.length);
  for (const lab of LABS) {
    const { items } = await (await call(s, `/api/labs/${lab.n}`)).json();
    if (![12, 13].includes(lab.n)) assert.ok(items.length > 0, `ЛЗ ${lab.n}: есть примеры`);
    assert.ok(items.every((i) => i.example), `ЛЗ ${lab.n}: всё помечено как пример`);
    const checks = lab.checks(makeState(items, board));
    assert.ok(Array.isArray(checks));
  }
});

test('хранилище: CSRF обязателен, правка примера делает его своим, удаление примеров', async () => {
  const s = await login('admin@khvost.local', 'Admin12345');
  assert.equal((await call(s, '/api/labs/1/vacancy', 'POST', { data: { role: 'X' } }, 'wrong')).status, 403);
  const created = await (await call(s, '/api/labs/1/vacancy', 'POST', { data: { role: 'Junior PM', channel: 'hh.kz', url: 'https://hh.kz/vacancy/1' } })).json();
  assert.equal(created.example, false);
  const ex = (await (await call(s, '/api/labs/1')).json()).items.find((i) => i.example && i.kind === 'competency');
  const upd = await (await call(s, `/api/labs/items/${ex.id}`, 'PUT', { data: { ...ex.data, level: 'есть' } })).json();
  assert.equal(upd.example, false);
  const r = await (await call(s, '/api/labs/1/clear-examples', 'POST', {})).json();
  assert.ok(r.deleted > 10);
  const left = (await (await call(s, '/api/labs/1')).json()).items;
  assert.deepEqual(left.map((i) => i.id).sort(), [created.id, upd.id].sort(), 'остались только данные команды');
});

test('доска: история переходов и лимит WIP из ЛЗ 9', async () => {
  const s = await login('admin@khvost.local', 'Admin12345');
  const t = await (await call(s, '/api/tasks', 'POST', { title: 'Новая задача', size: 'S', owner: 'QA' })).json();
  assert.equal(t.status, 'Backlog');
  const wip = (await (await call(s, '/api/labs/9')).json()).items.find((i) => i.kind === 'wip');
  await call(s, `/api/labs/items/${wip.id}`, 'PUT', { data: { 'In progress': '1' } });
  const blocked = await call(s, `/api/tasks/${t.id}`, 'PUT', { status: 'In progress' });
  assert.equal(blocked.status, 409, 'колонка уже заполнена сверх лимита');
  await call(s, `/api/labs/items/${wip.id}`, 'PUT', { data: { 'In progress': '20' } });
  assert.equal((await call(s, `/api/tasks/${t.id}`, 'PUT', { status: 'In progress' })).status, 200);
  const ev = (await (await call(s, '/api/tasks')).json()).events.filter((e) => e.task_id === t.id);
  assert.deepEqual(ev.map((e) => e.to_status), ['Backlog', 'In progress']);
});

test('права: владелец не видит лабораторные; запись к врачу через API', async () => {
  const c = await login('client@khvost.local', 'Client12345');
  assert.equal((await call(c, '/api/labs/1')).status, 403);
  const my = await (await call(c, '/api/my')).json();
  const vet = db.prepare("SELECT user_id FROM doctors WHERE specialty = 'Терапевт' LIMIT 1").get().user_id;
  let date = addDays(localDate(), 30);
  while (!db.prepare('SELECT 1 FROM vet_schedule WHERE vet_id = ? AND weekday = ?').get(vet, weekday(date))) date = addDays(date, 1);
  const slots = await (await call(c, `/api/slots?vet=${vet}&date=${date}&service=1`)).json();
  const time = slots.slots.find((x) => x.free).time;
  const r = await call(c, '/api/book', 'POST', { pet_id: my.pets[0].id, service_id: 1, vet_id: vet, date, time, complaint: 'Плановый осмотр' });
  assert.equal(r.status, 201);
  assert.equal((await call(c, '/api/book', 'POST', { pet_id: my.pets[0].id, service_id: 1, vet_id: vet, date, time })).status, 400, 'занятое время');
  const id = (await r.json()).id;
  assert.equal((await call(c, `/api/appointments/${id}/cancel`, 'POST', {})).status, 200);
});

test('ИИ-ассистент: переписка в базе, запасные правила без модели, права', async () => {
  const prev = process.env.AI_MODE;
  process.env.AI_MODE = 'rules'; // без Ollama — отвечают правила, тест не зависит от модели
  try {
    const c = await login('client@khvost.local', 'Client12345');
    const a = await login('admin@khvost.local', 'Admin12345');
    assert.equal((await call(a, '/api/assistant')).status, 403, 'ассистент — только для владельца');
    assert.equal((await call(c, '/api/assistant', 'POST', { text: 'привет' }, 'wrong')).status, 403, 'CSRF');
    assert.equal((await call(c, '/api/assistant', 'POST', { text: '  ' })).status, 400);
    const status = await (await call(c, '/api/assistant')).json();
    assert.equal(status.model, 'qwen2.5:3b');
    assert.equal(status.engine, 'Ollama');

    const urgent = await (await call(c, '/api/assistant', 'POST', { text: 'собака отравилась, рвота с кровью' })).json();
    assert.equal(urgent.source, 'rules');
    assert.match(urgent.text, /круглосуточн/);
    const where = await (await call(c, '/api/assistant', 'POST', { text: 'Где ваши филиалы?' })).json();
    assert.match(where.text, /филиал/);

    const hist = await (await call(c, '/api/assistant')).json();
    assert.deepEqual(hist.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
    const uid = c.user.id;
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM assistant_messages WHERE user_id = ?').get(uid).n, 4, 'сохранено в таблице assistant_messages');
    assert.equal((await call(c, '/api/assistant', 'DELETE', {})).status, 200);
    assert.equal((await (await call(c, '/api/assistant')).json()).messages.length, 0);
  } finally {
    if (prev === undefined) delete process.env.AI_MODE; else process.env.AI_MODE = prev;
  }
});

test('приложение: перенос записи и отзыв после приёма', async () => {
  const c = await login('client@khvost.local', 'Client12345');
  const my = await (await call(c, '/api/my')).json();
  const vet = db.prepare("SELECT user_id FROM doctors WHERE specialty = 'Терапевт' LIMIT 1").get().user_id;
  let date = addDays(localDate(), 20);
  while (!db.prepare('SELECT 1 FROM vet_schedule WHERE vet_id = ? AND weekday = ?').get(vet, weekday(date))) date = addDays(date, 1);
  const free = (await (await call(c, `/api/slots?vet=${vet}&date=${date}&service=1`)).json()).slots.filter((x) => x.free).map((x) => x.time);
  const book = (time) => call(c, '/api/book', 'POST', { pet_id: my.pets[0].id, service_id: 1, vet_id: vet, date, time });
  const id = (await (await book(free[0])).json()).id;
  const other = (await (await book(free[2])).json()).id;

  // перенос: на чужое занятое время нельзя, на свободное — можно; CSRF обязателен
  assert.equal((await call(c, `/api/appointments/${id}/reschedule`, 'POST', { date, time: free[2] })).status, 400);
  assert.equal((await call(c, `/api/appointments/${id}/reschedule`, 'POST', { date, time: free[1] }, 'wrong')).status, 403);
  const moved = await call(c, `/api/appointments/${id}/reschedule`, 'POST', { date, time: free[1] });
  assert.equal(moved.status, 200);
  assert.equal(db.prepare('SELECT starts_at FROM appointments WHERE id = ?').get(id).starts_at, `${date}T${free[1]}`);

  // отзыв: только после завершённого приёма, оценка 1–5, один раз
  assert.equal((await call(c, `/api/appointments/${id}/review`, 'POST', { rating: 5 })).status, 400);
  db.prepare("UPDATE appointments SET status = 'done' WHERE id = ?").run(id);
  assert.equal((await call(c, `/api/appointments/${id}/reschedule`, 'POST', { date, time: free[3] })).status, 400, 'завершённую не переносим');
  assert.equal((await call(c, `/api/appointments/${id}/review`, 'POST', { rating: 7 })).status, 400);
  assert.equal((await call(c, `/api/appointments/${id}/review`, 'POST', { rating: 4, comment: 'Спасибо' })).status, 201);
  assert.equal((await call(c, `/api/appointments/${id}/review`, 'POST', { rating: 5 })).status, 409);
  const after = await (await call(c, '/api/my')).json();
  assert.equal(after.appointments.find((a) => a.id === id).has_review, true);
  assert.equal(after.appointments.find((a) => a.id === other).has_review, false);
});

test('ЛЗ 13 из приложения: черновик по фактам', async () => {
  const s = await login('admin@khvost.local', 'Admin12345');
  const r = await call(s, '/api/lab13/draft', 'POST', { repo: 'nureke077/my-site', from: '2026-11-16', to: '2026-11-22' });
  assert.equal(r.status, 201);
  const d = await r.json();
  assert.match(d.draft, /коммитов: 3/);
  assert.deepEqual(d.flags, []);
  const list = await (await call(s, '/api/lab13')).json();
  assert.equal(list.reports.length, 1);
});
