// JSON-API мобильного приложения (/app): вход, клиника, запись, лабораторные 01–15, доска задач.
// Сессия — та же cookie, что у сайта. Изменяющие запросы требуют заголовок X-CSRF-Token.
import { HttpError, json, send, sessionCookie, readForm } from '../http.js';
import { verifyPassword, createSession, destroySession } from '../auth.js';
import { log, INVOICE_TOTAL_SQL } from '../db.js';
import { localDate, localDateTime, addDays, isDate, isTime, weekday } from '../util.js';
import { slotProblem } from '../schedule.js';
import { checkBookingDate, BOOK_DAYS_AHEAD, savePhoto } from './client.js';
import { markSuggestion, evalRuns } from './ai.js';
import { answer as assistantAnswer, assistantStats } from '../ai/assistant.js';
import { available as aiAvailable, OLLAMA_MODEL } from '../ai/ollama.js';
import { savings } from './pm.js';
import { collectFacts, DEFAULT_REPO } from '../pm/facts.js';
import { makeDraft, autoCheck, disclosure, PROMPT_VERSION } from '../pm/report.js';

const STATUSES = ['Backlog', 'Ready', 'In progress', 'Review', 'Blocked', 'Done'];
const MAX_BODY = 512 * 1024;

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new HttpError(413, 'Слишком большой запрос');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new HttpError(400, 'Неверный JSON'); }
}

const parseItem = (r) => ({ ...r, data: JSON.parse(r.data), example: !!r.example });

export default function register(app) {
  const { db, route } = app;

  const need = (ctx, roles) => {
    if (!ctx.user) throw new HttpError(401, 'Войдите в приложение');
    if (roles && !roles.includes(ctx.user.role)) throw new HttpError(403, 'Недостаточно прав');
  };
  // Изменяющий запрос: сессия + CSRF-токен в заголовке
  const mutate = async (ctx, req, roles) => {
    need(ctx, roles);
    if (req.headers['x-csrf-token'] !== ctx.user.csrf) throw new HttpError(403, 'Сессия устарела, войдите снова');
    return readJson(req);
  };
  const me = (u) => (u ? { id: u.id, name: u.name, email: u.email, role: u.role, csrf: u.csrf } : null);

  // ---------- вход ----------
  route('GET', '/api/me', (ctx, res) => json(res, { user: me(ctx.user) }));

  route('POST', '/api/login', async (ctx, res, req) => {
    const f = await readJson(req);
    const key = String(f.email ?? '').toLowerCase().trim();
    if (app.limiter.lockedFor(key)) throw new HttpError(429, 'Слишком много неверных попыток. Подождите 5 минут.');
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(key);
    if (!u || u.phone_only || !verifyPassword(String(f.password ?? ''), u.password_hash)) {
      app.limiter.fail(key);
      throw new HttpError(401, 'Неверная почта или пароль');
    }
    if (u.blocked) throw new HttpError(403, 'Учётная запись заблокирована');
    app.limiter.reset(key);
    const s = createSession(db, u.id);
    log(db, u.id, 'Вход (приложение)', u.email);
    const session = db.prepare('SELECT csrf FROM sessions WHERE token = ?').get(s.token);
    send(res, 200, JSON.stringify({ user: me({ ...u, csrf: session.csrf }) }), {
      'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': sessionCookie(s.token, s.maxAge),
    });
  });

  route('POST', '/api/logout', async (ctx, res, req) => {
    if (ctx.user && req.headers['x-csrf-token'] === ctx.user.csrf) destroySession(db, ctx.user.token);
    send(res, 200, '{"ok":true}', { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': sessionCookie('', 0) });
  });

  // ---------- клиника ----------
  route('GET', '/api/clinic', (ctx, res) => {
    const today = localDate();
    json(res, {
      branches: app.branches(),
      doctors: app.doctors(),
      services: app.services(),
      stats: db.prepare(`SELECT
          (SELECT COUNT(*) FROM appointments WHERE starts_at LIKE ? AND status <> 'cancelled') AS today,
          (SELECT COUNT(*) FROM appointments WHERE starts_at >= ? AND starts_at < ? AND status <> 'cancelled') AS week,
          (SELECT COUNT(*) FROM pets) AS pets,
          (SELECT ROUND(AVG(rating), 2) FROM reviews) AS rating,
          (SELECT COUNT(*) FROM reviews) AS reviews`).get(`${today}T%`, today, addDays(today, 7)),
    });
  });

  route('GET', '/api/my', (ctx, res) => {
    need(ctx, ['client']);
    const pets = db.prepare(`SELECT p.*, (SELECT 1 FROM pet_photos ph WHERE ph.pet_id = p.id) AS has_photo
      FROM pets p WHERE owner_id = ? ORDER BY name`).all(ctx.user.id);
    const reviewed = new Set(db.prepare(`SELECT r.appointment_id AS id FROM reviews r JOIN appointments a ON a.id = r.appointment_id
      JOIN pets p ON p.id = a.pet_id WHERE p.owner_id = ?`).all(ctx.user.id).map((r) => r.id));
    const appts = db.prepare(`${app.apptSql} WHERE p.owner_id = ? ORDER BY a.starts_at DESC LIMIT 60`).all(ctx.user.id)
      .map((a) => ({ ...a, has_review: reviewed.has(a.id) }));
    const records = db.prepare(`SELECT r.*, a.starts_at FROM records r JOIN appointments a ON a.id = r.appointment_id
      JOIN pets p ON p.id = a.pet_id WHERE p.owner_id = ? ORDER BY a.starts_at DESC`).all(ctx.user.id);
    const today = localDate();
    const reminders = pets.map((p) => reminderOf(p, today)).filter(Boolean);
    json(res, { pets, appointments: appts, records, reminders, now: localDateTime() });
  });

  route('POST', '/api/book', async (ctx, res, req) => {
    const f = await mutate(ctx, req, ['client']);
    const pet = db.prepare('SELECT id, name FROM pets WHERE id = ? AND owner_id = ?').get(Number(f.pet_id), ctx.user.id);
    const vet = db.prepare('SELECT d.user_id, d.branch_id FROM doctors d JOIN users u ON u.id = d.user_id WHERE d.user_id = ? AND u.blocked = 0').get(Number(f.vet_id));
    const svc = db.prepare('SELECT * FROM services WHERE id = ? AND active = 1').get(Number(f.service_id));
    let error = !pet || !vet || !svc ? 'Выберите питомца, услугу и врача.' : checkBookingDate(f.date) ?? (!isTime(f.time) ? 'Выберите время.' : null);
    error ??= slotProblem(db, vet.user_id, f.date, f.time, svc.duration_min);
    if (error) throw new HttpError(400, error);
    const id = Number(db.prepare(`INSERT INTO appointments (pet_id, vet_id, branch_id, service_id, starts_at, complaint, duration_min, price, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(pet.id, vet.user_id, vet.branch_id, svc.id, `${f.date}T${f.time}`,
      String(f.complaint ?? '').slice(0, 500), svc.duration_min, svc.price, ctx.user.id).lastInsertRowid);
    if (f.ai_suggestion_id) markSuggestion(db, f.ai_suggestion_id, ctx.user.id, id);
    log(db, ctx.user.id, 'Запись (приложение)', `${pet.name}: ${svc.name}, ${f.date} ${f.time}`);
    json(res, { id, starts_at: `${f.date}T${f.time}`, max_days: BOOK_DAYS_AHEAD }, 201);
  });

  route('POST', '/api/appointments/:id/cancel', async (ctx, res, req, { id }) => {
    await mutate(ctx, req, ['client']);
    const a = app.apptById(id);
    if (!a || a.owner_id !== ctx.user.id) throw new HttpError(404);
    if (a.status !== 'booked' || a.starts_at <= localDateTime()) throw new HttpError(400, 'Эту запись уже нельзя отменить');
    db.prepare("UPDATE appointments SET status = 'cancelled' WHERE id = ?").run(a.id);
    log(db, ctx.user.id, 'Отмена (приложение)', `#${a.id}`);
    json(res, { ok: true });
  });

  route('POST', '/api/appointments/:id/reschedule', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, ['client']);
    const a = app.apptById(id);
    if (!a || a.owner_id !== ctx.user.id) throw new HttpError(404);
    if (a.status !== 'booked' || a.starts_at <= localDateTime()) throw new HttpError(400, 'Эту запись уже нельзя изменить. Позвоните в клинику.');
    const error = checkBookingDate(f.date) ?? (!isTime(f.time) ? 'Выберите время.' : null)
      ?? slotProblem(db, a.vet_id, f.date, f.time, a.duration_min, { excludeId: a.id });
    if (error) throw new HttpError(400, error);
    const to = `${f.date}T${f.time}`;
    db.prepare('UPDATE appointments SET starts_at = ? WHERE id = ?').run(to, a.id);
    log(db, ctx.user.id, 'Перенос (приложение)', `#${a.id} ${a.pet_name}: ${a.starts_at.replace('T', ' ')} → ${to.replace('T', ' ')}`);
    json(res, { ok: true, starts_at: to });
  });

  route('POST', '/api/appointments/:id/review', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, ['client']);
    const a = app.apptById(id);
    if (!a || a.owner_id !== ctx.user.id || a.status !== 'done') throw new HttpError(400, 'Отзыв можно оставить после завершённого приёма.');
    const rating = Number(f.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'Поставьте оценку от 1 до 5.');
    try {
      db.prepare('INSERT INTO reviews (appointment_id, rating, comment) VALUES (?, ?, ?)').run(a.id, rating, String(f.comment ?? '').slice(0, 300));
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) throw new HttpError(409, 'Вы уже оставили отзыв об этом приёме.');
      throw e;
    }
    log(db, ctx.user.id, 'Отзыв (приложение)', `${a.vet_name}: ${rating}/5`);
    json(res, { ok: true }, 201);
  });

  // ---------- ИИ-ассистент владельца ----------
  route('GET', '/api/assistant', async (ctx, res) => {
    need(ctx, ['client']);
    const messages = db.prepare(`SELECT id, role, text, source, model, latency_ms, rating, specialty, emergency, created_at
      FROM assistant_messages WHERE user_id = ? ORDER BY id DESC LIMIT 50`)
      .all(ctx.user.id).reverse();
    json(res, { messages, model: OLLAMA_MODEL, engine: 'Ollama', available: await aiAvailable() });
  });

  route('POST', '/api/assistant', async (ctx, res, req) => {
    const f = await mutate(ctx, req, ['client']);
    const text = String(f.text ?? '').trim().slice(0, 500);
    if (!text) throw new HttpError(400, 'Напишите вопрос');
    const r = await assistantAnswer(db, ctx.user.id, text, localDateTime());
    const add = db.prepare('INSERT INTO assistant_messages (user_id, role, text, source, model, latency_ms, specialty, emergency) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    add.run(ctx.user.id, 'user', text, null, null, null, null, 0);
    const id = Number(add.run(ctx.user.id, 'assistant', r.text, r.source, r.model, r.latencyMs, r.specialty, r.emergency ? 1 : 0).lastInsertRowid);
    json(res, { id, role: 'assistant', text: r.text, source: r.source, model: r.model, latency_ms: r.latencyMs,
      specialty: r.specialty, emergency: r.emergency ? 1 : 0, rating: null, created_at: localDateTime() }, 201);
  });

  // Оценка ответа: 1 — 👍, -1 — 👎, 0 — снять оценку
  route('POST', '/api/assistant/:id/rate', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, ['client']);
    const rating = Number(f.rating);
    if (![1, -1, 0].includes(rating)) throw new HttpError(400, 'Оценка: 1, -1 или 0');
    const r = db.prepare("UPDATE assistant_messages SET rating = ? WHERE id = ? AND user_id = ? AND role = 'assistant'")
      .run(rating || null, Number(id), ctx.user.id);
    if (!r.changes) throw new HttpError(404);
    json(res, { ok: true, rating: rating || null });
  });

  route('GET', '/api/assistant/stats', (ctx, res) => {
    need(ctx, PM);
    json(res, assistantStats(db));
  });

  route('DELETE', '/api/assistant', async (ctx, res, req) => {
    await mutate(ctx, req, ['client']);
    db.prepare('DELETE FROM assistant_messages WHERE user_id = ?').run(ctx.user.id);
    json(res, { ok: true });
  });

  // ---------- карточка питомца: вес, прививки, история, фото ----------
  const ownPet = (ctx, id) => {
    const p = db.prepare(`SELECT p.*, (SELECT 1 FROM pet_photos ph WHERE ph.pet_id = p.id) AS has_photo FROM pets p WHERE p.id = ? AND p.owner_id = ?`)
      .get(Number(id), ctx.user.id);
    if (!p) throw new HttpError(404, 'Питомец не найден');
    return p;
  };
  // Прививки: сделанные в клинике (завершённые записи на вакцинацию) + внесённые владельцем.
  // Следующая — по дате «повторить», а если её нет — через год после последней.
  const vaccInfo = (petId) => {
    const clinic = db.prepare(`SELECT s.name, substr(a.starts_at, 1, 10) AS date, NULL AS next_date, NULL AS id, 'clinic' AS source
      FROM appointments a JOIN services s ON s.id = a.service_id WHERE a.pet_id = ? AND s.is_vaccination = 1 AND a.status = 'done'`).all(petId);
    const own = db.prepare(`SELECT name, date, next_date, id, 'owner' AS source FROM vaccinations WHERE pet_id = ?`).all(petId);
    const list = [...clinic, ...own].map((v) => ({ ...v, due: v.next_date || addDays(v.date, 365) })).sort((a, b) => b.date.localeCompare(a.date));
    const planned = db.prepare(`SELECT a.starts_at FROM appointments a JOIN services s ON s.id = a.service_id
      WHERE a.pet_id = ? AND s.is_vaccination = 1 AND a.status IN ('booked','arrived') ORDER BY a.starts_at LIMIT 1`).get(petId)?.starts_at ?? null;
    const next = list.length ? list.reduce((m, v) => (v.due > m ? v.due : m), list[0].due) : null; // последняя по сроку
    return { list, next, planned };
  };
  const reminderOf = (pet, today) => {
    const v = vaccInfo(pet.id);
    if (v.planned) return null;
    if (!v.next) return { pet_id: pet.id, pet_name: pet.name, due: null, overdue: true, text: 'нет данных о прививках' };
    if (v.next > addDays(today, 30)) return null;
    return { pet_id: pet.id, pet_name: pet.name, due: v.next, overdue: v.next < today, text: v.next < today ? `прививка просрочена с ${v.next}` : `прививка до ${v.next}` };
  };

  route('GET', '/api/pets/:id', (ctx, res, req, { id }) => {
    need(ctx, ['client']);
    const pet = ownPet(ctx, id);
    const weights = [
      ...db.prepare(`SELECT NULL AS id, substr(a.starts_at, 1, 10) AS date, r.weight_kg, 'vet' AS source FROM records r
        JOIN appointments a ON a.id = r.appointment_id WHERE a.pet_id = ? AND r.weight_kg IS NOT NULL`).all(pet.id),
      ...db.prepare("SELECT id, date, weight_kg, 'owner' AS source FROM pet_weights WHERE pet_id = ?").all(pet.id),
    ].sort((a, b) => a.date.localeCompare(b.date));
    const visits = db.prepare(`SELECT a.starts_at, s.name AS service, u.name AS vet, r.diagnosis, r.treatment, r.recommendations, r.weight_kg
      FROM appointments a JOIN services s ON s.id = a.service_id JOIN users u ON u.id = a.vet_id LEFT JOIN records r ON r.appointment_id = a.id
      WHERE a.pet_id = ? AND a.status = 'done' ORDER BY a.starts_at DESC`).all(pet.id);
    const vacc = vaccInfo(pet.id);
    json(res, { pet, weights, vaccinations: vacc.list, next_vaccination: vacc.next, planned_vaccination: vacc.planned, visits,
      reminder: reminderOf(pet, localDate()), today: localDate() });
  });

  route('PUT', '/api/pets/:id', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, ['client']);
    const pet = ownPet(ctx, id);
    if (!String(f.name ?? '').trim()) throw new HttpError(400, 'Укажите кличку');
    if (f.birth_date && (!isDate(f.birth_date) || f.birth_date > localDate())) throw new HttpError(400, 'Неверная дата рождения');
    db.prepare('UPDATE pets SET name = ?, species = ?, breed = ?, birth_date = ?, notes = ? WHERE id = ?')
      .run(String(f.name).trim().slice(0, 40), String(f.species || 'Другое').slice(0, 20), String(f.breed ?? '').slice(0, 60), f.birth_date || null, String(f.notes ?? '').slice(0, 200), pet.id);
    log(db, ctx.user.id, 'Питомец изменён (приложение)', pet.name);
    json(res, { ok: true });
  });

  // Фото: multipart-форма, токен — в заголовке, как у остальных запросов приложения
  route('POST', '/api/pets/:id/photo', async (ctx, res, req, { id }) => {
    need(ctx, ['client']);
    if (req.headers['x-csrf-token'] !== ctx.user.csrf) throw new HttpError(403, 'Сессия устарела, войдите снова');
    const pet = ownPet(ctx, id);
    const f = await readForm(req, { limit: 2 * 1024 * 1024 + 64 * 1024 });
    if (!savePhoto(db, pet.id, f._files?.photo)) throw new HttpError(400, 'Выберите файл с фото.');
    json(res, { ok: true });
  });

  route('POST', '/api/pets/:id/weights', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, ['client']);
    const pet = ownPet(ctx, id);
    const w = Number(String(f.weight_kg ?? '').replace(',', '.'));
    const date = f.date || localDate();
    if (!(w > 0 && w < 200)) throw new HttpError(400, 'Вес — число в килограммах, например 4.2');
    if (!isDate(date) || date > localDate()) throw new HttpError(400, 'Неверная дата');
    const wid = Number(db.prepare('INSERT INTO pet_weights (pet_id, date, weight_kg) VALUES (?, ?, ?)').run(pet.id, date, Math.round(w * 100) / 100).lastInsertRowid);
    json(res, { id: wid }, 201);
  });

  route('DELETE', '/api/weights/:id', async (ctx, res, req, { id }) => {
    await mutate(ctx, req, ['client']);
    const r = db.prepare('DELETE FROM pet_weights WHERE id = ? AND pet_id IN (SELECT id FROM pets WHERE owner_id = ?)').run(Number(id), ctx.user.id);
    if (!r.changes) throw new HttpError(404);
    json(res, { ok: true });
  });

  route('POST', '/api/pets/:id/vaccinations', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, ['client']);
    const pet = ownPet(ctx, id);
    const name = String(f.name ?? '').trim().slice(0, 80);
    if (!name) throw new HttpError(400, 'Укажите название прививки');
    if (!isDate(f.date ?? '') || f.date > localDate()) throw new HttpError(400, 'Укажите дату прививки (не в будущем)');
    if (f.next_date && (!isDate(f.next_date) || f.next_date <= f.date)) throw new HttpError(400, 'Дата повтора должна быть позже даты прививки');
    const vid = Number(db.prepare('INSERT INTO vaccinations (pet_id, name, date, next_date) VALUES (?, ?, ?, ?)').run(pet.id, name, f.date, f.next_date || null).lastInsertRowid);
    log(db, ctx.user.id, 'Прививка (приложение)', `${pet.name}: ${name} ${f.date}`);
    json(res, { id: vid }, 201);
  });

  route('DELETE', '/api/vaccinations/:id', async (ctx, res, req, { id }) => {
    await mutate(ctx, req, ['client']);
    const r = db.prepare('DELETE FROM vaccinations WHERE id = ? AND pet_id IN (SELECT id FROM pets WHERE owner_id = ?)').run(Number(id), ctx.user.id);
    if (!r.changes) throw new HttpError(404);
    json(res, { ok: true });
  });

  route('POST', '/api/pets', async (ctx, res, req) => {
    const f = await mutate(ctx, req, ['client']);
    if (!String(f.name ?? '').trim()) throw new HttpError(400, 'Укажите кличку');
    if (f.birth_date && (!isDate(f.birth_date) || f.birth_date > localDate())) throw new HttpError(400, 'Неверная дата рождения');
    const id = Number(db.prepare('INSERT INTO pets (owner_id, name, species, breed, birth_date, notes) VALUES (?, ?, ?, ?, ?, ?)')
      .run(ctx.user.id, String(f.name).trim().slice(0, 40), String(f.species || 'Другое').slice(0, 20), String(f.breed ?? '').slice(0, 60),
        f.birth_date || null, String(f.notes ?? '').slice(0, 200)).lastInsertRowid);
    json(res, { id }, 201);
  });

  // ---------- лабораторные: универсальное хранилище ----------
  const PM = ['admin'];
  route('GET', '/api/labs/:lab', (ctx, res, req, { lab }) => {
    need(ctx, PM);
    const items = db.prepare('SELECT * FROM lab_items WHERE lab = ? ORDER BY kind, position, id').all(Number(lab)).map(parseItem);
    json(res, { lab: Number(lab), items });
  });

  route('GET', '/api/labs', (ctx, res) => {
    need(ctx, PM);
    const counts = db.prepare('SELECT lab, kind, COUNT(*) AS n, SUM(example) AS examples FROM lab_items GROUP BY lab, kind').all();
    json(res, { counts });
  });

  // Удалить все примеры лабораторной — чтобы начать со своих данных
  route('POST', '/api/labs/:lab/clear-examples', async (ctx, res, req, { lab }) => {
    await mutate(ctx, req, PM);
    const r = db.prepare('DELETE FROM lab_items WHERE lab = ? AND example = 1').run(Number(lab));
    json(res, { deleted: r.changes });
  });

  route('POST', '/api/labs/:lab/*kind', async (ctx, res, req, { lab, kind }) => {
    const f = await mutate(ctx, req, PM);
    const n = Number(lab);
    if (n < 1 || n > 15) throw new HttpError(400, 'Нет такой лабораторной');
    const pos = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM lab_items WHERE lab = ? AND kind = ?').get(n, kind).p;
    const id = Number(db.prepare('INSERT INTO lab_items (lab, kind, data, position, created_by) VALUES (?, ?, ?, ?, ?)')
      .run(n, kind, JSON.stringify(f.data ?? {}), pos, ctx.user.id).lastInsertRowid);
    json(res, parseItem(db.prepare('SELECT * FROM lab_items WHERE id = ?').get(id)), 201);
  });

  route('PUT', '/api/labs/items/:id', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, PM);
    const row = db.prepare('SELECT * FROM lab_items WHERE id = ?').get(Number(id));
    if (!row) throw new HttpError(404);
    // Правка примера превращает его в данные команды
    db.prepare("UPDATE lab_items SET data = ?, example = 0, updated_at = datetime('now','localtime') WHERE id = ?")
      .run(JSON.stringify(f.data ?? {}), row.id);
    json(res, parseItem(db.prepare('SELECT * FROM lab_items WHERE id = ?').get(row.id)));
  });

  route('DELETE', '/api/labs/items/:id', async (ctx, res, req, { id }) => {
    await mutate(ctx, req, PM);
    db.prepare('DELETE FROM lab_items WHERE id = ?').run(Number(id));
    json(res, { ok: true });
  });

  // ---------- доска задач (ЛЗ 2, 9) ----------
  const taskRow = (id) => db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(id));
  route('GET', '/api/tasks', (ctx, res) => {
    need(ctx, PM);
    json(res, {
      statuses: STATUSES,
      tasks: db.prepare('SELECT * FROM tasks ORDER BY id').all(),
      events: db.prepare('SELECT * FROM task_events ORDER BY at, id').all(),
    });
  });

  route('POST', '/api/tasks', async (ctx, res, req) => {
    const f = await mutate(ctx, req, PM);
    if (!String(f.title ?? '').trim()) throw new HttpError(400, 'Укажите название задачи');
    const status = STATUSES.includes(f.status) ? f.status : 'Backlog';
    const id = Number(db.prepare('INSERT INTO tasks (title, status, size, owner, iteration, risk_id, type) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(String(f.title).trim().slice(0, 200), status, ['S', 'M', 'L'].includes(f.size) ? f.size : null, f.owner || null,
        f.iteration || null, f.risk_id || null, ['story', 'bug', 'tech', 'risk'].includes(f.type) ? f.type : 'story').lastInsertRowid);
    db.prepare('INSERT INTO task_events (task_id, from_status, to_status, at) VALUES (?, NULL, ?, ?)').run(id, status, localDateTime().replace('T', ' ') + ':00');
    json(res, taskRow(id), 201);
  });

  route('PUT', '/api/tasks/:id', async (ctx, res, req, { id }) => {
    const f = await mutate(ctx, req, PM);
    const t = taskRow(id);
    if (!t) throw new HttpError(404);
    const next = { ...t, ...f };
    if (!STATUSES.includes(next.status)) throw new HttpError(400, 'Неизвестный статус');
    if (next.size && !['S', 'M', 'L'].includes(next.size)) throw new HttpError(400, 'Размер: S, M или L');
    // Лимиты WIP (ЛЗ 9): настраиваются в лабораторной 9
    if (next.status !== t.status) {
      const limits = db.prepare("SELECT data FROM lab_items WHERE lab = 9 AND kind = 'wip'").get();
      const limit = limits ? JSON.parse(limits.data)[next.status] : null;
      const inCol = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE status = ?').get(next.status).n;
      if (limit && inCol >= Number(limit) && !f.force) throw new HttpError(409, `Лимит WIP «${next.status}»: ${limit}. Сначала завершите текущие задачи.`);
    }
    db.prepare('UPDATE tasks SET title = ?, status = ?, size = ?, owner = ?, iteration = ?, risk_id = ?, type = ?, example = 0 WHERE id = ?')
      .run(String(next.title).slice(0, 200), next.status, next.size || null, next.owner || null, next.iteration || null, next.risk_id || null, next.type, t.id);
    if (next.status !== t.status) {
      db.prepare('INSERT INTO task_events (task_id, from_status, to_status, at) VALUES (?, ?, ?, ?)')
        .run(t.id, t.status, next.status, f.at && /^\d{4}-\d{2}-\d{2}/.test(f.at) ? f.at : localDateTime().replace('T', ' ') + ':00');
    }
    json(res, taskRow(t.id));
  });

  route('DELETE', '/api/tasks/:id', async (ctx, res, req, { id }) => {
    await mutate(ctx, req, PM);
    db.prepare('DELETE FROM tasks WHERE id = ?').run(Number(id));
    json(res, { ok: true });
  });

  // ---------- реальные данные проекта для аналитики (ЛЗ 6, 8, 14) ----------
  route('GET', '/api/data/clinic-weekly', (ctx, res) => {
    need(ctx, PM);
    // Завершённые приёмы по неделям — второй источник throughput для Монте-Карло
    const rows = db.prepare(`SELECT substr(starts_at, 1, 10) AS d, COUNT(*) AS n FROM appointments
      WHERE status = 'done' GROUP BY d ORDER BY d`).all();
    const revenue = db.prepare(`SELECT substr(a.starts_at, 1, 7) AS m, COALESCE(SUM(${INVOICE_TOTAL_SQL}), 0) AS sum, COUNT(*) AS n
      FROM appointments a WHERE a.paid_at IS NOT NULL GROUP BY m ORDER BY m`).all();
    const users = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'client'").get().n;
    json(res, { daily: rows, monthly: revenue, clients: users, weekdayOf: rows.map((r) => weekday(r.d)) });
  });

  // ---------- ЛЗ 12, 13 из приложения ----------
  route('GET', '/api/lab12', (ctx, res) => { need(ctx, PM); json(res, { runs: evalRuns() }); });

  route('GET', '/api/lab13', (ctx, res) => {
    need(ctx, PM);
    json(res, {
      reports: db.prepare('SELECT id, created_at, repo, period_from, period_to, source, model, draft, auto_flags, facts_json, verified_at FROM pm_reports ORDER BY id DESC LIMIT 20').all()
        .map((r) => ({ ...r, auto_flags: JSON.parse(r.auto_flags), facts: JSON.parse(r.facts_json), facts_json: undefined })),
      savings: savings(db), repo: DEFAULT_REPO, prompt: PROMPT_VERSION,
    });
  });

  route('POST', '/api/lab13/draft', async (ctx, res, req) => {
    const f = await mutate(ctx, req, PM);
    const repo = String(f.repo || DEFAULT_REPO);
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !isDate(f.from ?? '') || !isDate(f.to ?? '') || f.from > f.to) throw new HttpError(400, 'Проверьте репозиторий и период');
    const { source, facts } = await (app.pmFacts ?? collectFacts)(repo, f.from, f.to);
    const d = await makeDraft(facts);
    const flags = autoCheck(d.draft, facts);
    const id = Number(db.prepare(`INSERT INTO pm_reports (created_by, repo, period_from, period_to, facts_json, facts_source, prompt_version, source, model, draft, raw_output, gen_seconds, auto_flags, final_text)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(ctx.user.id, repo, f.from, f.to, JSON.stringify(facts), source, PROMPT_VERSION,
      d.source, d.model, d.draft, d.raw, d.seconds, JSON.stringify(flags), `${d.draft}\n\n${disclosure(d)}`).lastInsertRowid);
    db.prepare("INSERT INTO pm_time_log (report_id, kind, minutes, note, user_id) VALUES (?, 'generation', ?, 'автоматически', ?)")
      .run(id, Math.max(0.1, Math.round((d.seconds / 60) * 10) / 10), ctx.user.id);
    json(res, { id, source: d.source, draft: d.draft, flags, facts }, 201);
  });
}
