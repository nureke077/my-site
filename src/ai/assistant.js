// ИИ-ассистент владельца в мобильном приложении.
// Модель: локальная qwen2.5:3b через Ollama (см. ollama.js) — данные клиники и питомцев не уходят в интернет.
// Модели в запрос даём только факты из базы: филиалы, услуги и цены, питомцы и записи этого владельца.
// Если Ollama не запущена — отвечают запасные правила, приложение работает дальше.
import { available, chat, OLLAMA_MODEL } from './ollama.js';
import { classifyRules, ROUTE } from './triage.js';

const HISTORY = 8; // сколько последних сообщений помнит ассистент

const fmtMoney = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/\s/g, ' ')} ₸`;
const fmtWhen = (s) => s.replace('T', ' ');

export function clinicFacts(db, userId, now) {
  const branches = db.prepare('SELECT * FROM branches ORDER BY id').all();
  const services = db.prepare('SELECT name, price, duration_min, category FROM services WHERE active = 1 ORDER BY category, price').all();
  const doctors = db.prepare(`SELECT u.name, d.specialty, b.name AS branch FROM doctors d JOIN users u ON u.id = d.user_id
    LEFT JOIN branches b ON b.id = d.branch_id WHERE u.blocked = 0 ORDER BY d.specialty`).all();
  const pets = db.prepare('SELECT name, species, breed, birth_date, notes FROM pets WHERE owner_id = ? ORDER BY name').all(userId);
  const appts = db.prepare(`SELECT a.starts_at, a.status, p.name AS pet, s.name AS service, u.name AS vet, b.name AS branch
    FROM appointments a JOIN pets p ON p.id = a.pet_id JOIN services s ON s.id = a.service_id JOIN users u ON u.id = a.vet_id
    LEFT JOIN branches b ON b.id = a.branch_id WHERE p.owner_id = ? AND a.status IN ('booked','arrived') AND a.starts_at >= ?
    ORDER BY a.starts_at LIMIT 5`).all(userId, now);
  const records = db.prepare(`SELECT a.starts_at, p.name AS pet, r.diagnosis, r.recommendations FROM records r
    JOIN appointments a ON a.id = r.appointment_id JOIN pets p ON p.id = a.pet_id WHERE p.owner_id = ? ORDER BY a.starts_at DESC LIMIT 3`).all(userId);
  return { branches, services, doctors, pets, appts, records };
}

export function systemPrompt(f, now) {
  const specs = [...new Set(f.doctors.map((d) => d.specialty))];
  return `Ты — ассистент ветеринарной клиники «Доктор Хвост» (Астана) в мобильном приложении. Сейчас ${fmtWhen(now)}.
Правила:
- Отвечай кратко (до 5 предложений), дружелюбно, на языке вопроса (русский или казахский).
- Используй только факты ниже. Если ответа в фактах нет — так и скажи и предложи позвонить +7 7172 20 00 01.
- Ты не врач и не ставишь диагноз. Можно подсказать, к какому специалисту записаться.
- Если похоже на неотложный случай (кровотечение, отравление, судороги, не дышит, травма, не встаёт) — сразу советуй звонить +7 7172 20 00 01 и ехать в круглосуточный филиал.
- Записаться, перенести или отменить приём владелец может сам во вкладках «Запись» и «Питомцы».

ФИЛИАЛЫ:
${f.branches.map((b) => `- ${b.name}: ${b.address}, ${b.hours}${b.is_24h ? ' (круглосуточно)' : ''}, тел. ${b.phone}`).join('\n')}
СПЕЦИАЛИСТЫ: ${specs.join(', ')}
УСЛУГИ И ЦЕНЫ:
${f.services.map((s) => `- ${s.name}: ${fmtMoney(s.price)}, ${s.duration_min} мин`).join('\n')}
ПИТОМЦЫ ВЛАДЕЛЬЦА:
${f.pets.map((p) => `- ${p.name}: ${p.species}${p.breed ? `, ${p.breed}` : ''}${p.birth_date ? `, родился ${p.birth_date}` : ''}${p.notes ? `, особенности: ${p.notes}` : ''}`).join('\n') || '- нет'}
ПРЕДСТОЯЩИЕ ЗАПИСИ:
${f.appts.map((a) => `- ${fmtWhen(a.starts_at)}: ${a.pet}, ${a.service}, врач ${a.vet}, филиал ${a.branch ?? ''}`).join('\n') || '- нет'}
ПОСЛЕДНИЕ ПРИЁМЫ:
${f.records.map((r) => `- ${fmtWhen(r.starts_at)}: ${r.pet} — ${r.diagnosis}${r.recommendations ? `; рекомендации: ${r.recommendations}` : ''}`).join('\n') || '- нет'}`;
}

// Запасной ответ без модели: ключевые слова + та же классификация жалоб, что в ЛЗ 12
export function rulesAnswer(text, f) {
  const t = text.toLowerCase();
  const h24 = f.branches.filter((b) => b.is_24h);
  const { label, matched } = classifyRules(text);
  if (matched && ROUTE[label]?.emergency) {
    return `Похоже на неотложный случай. Звоните +7 7172 20 00 01 и езжайте в круглосуточный филиал: ${h24.map((b) => `${b.name} (${b.address})`).join(', ')}.`;
  }
  if (/запис|приём|прием|визит|когда/.test(t) && f.appts.length) {
    return `Ваши ближайшие записи: ${f.appts.map((a) => `${fmtWhen(a.starts_at)} — ${a.pet}, ${a.service}, ${a.branch ?? ''}`).join('; ')}. Перенести или отменить можно во вкладке «Питомцы».`;
  }
  if (/адрес|филиал|где|ближайш|карт|мекенжай|қайда/.test(t)) {
    return `У нас ${f.branches.length} филиалов в Астане, круглосуточно работают ${h24.map((b) => b.name).join(' и ')}. Адреса и карта — во вкладке «Клиника».`;
  }
  if (/цен|сколько|стоим|стоит|баға|қанша/.test(t)) {
    const hit = f.services.filter((s) => t.split(/\s+/).some((w) => w.length > 3 && s.name.toLowerCase().includes(w.slice(0, 5))));
    const list = (hit.length ? hit : f.services.slice(0, 4)).map((s) => `${s.name} — ${fmtMoney(s.price)}`).join('; ');
    return `${hit.length ? '' : 'Несколько услуг: '}${list}. Полный прайс — во вкладке «Клиника».`;
  }
  if (matched && ROUTE[label]) return `По описанию лучше записаться к специалисту: ${ROUTE[label].text}. Это подсказка, а не диагноз. Записаться можно во вкладке «Запись».`;
  return 'Я пока отвечаю без модели ИИ и могу подсказать адреса филиалов, цены, ваши записи и к какому врачу обратиться. Для остального звоните +7 7172 20 00 01.';
}

export async function answer(db, userId, text, now) {
  const f = clinicFacts(db, userId, now);
  const history = db.prepare('SELECT role, text FROM assistant_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, HISTORY).reverse();
  if (await available()) {
    const r = await chat([{ role: 'system', content: systemPrompt(f, now) }, ...history.map((m) => ({ role: m.role, content: m.text })), { role: 'user', content: text }],
      { options: { temperature: 0.3, num_predict: 300 } });
    if (r?.text.trim()) return { text: r.text.trim(), source: 'ai', model: OLLAMA_MODEL, latencyMs: r.ms };
  }
  const t0 = Date.now();
  return { text: rulesAnswer(text, f), source: 'rules', model: null, latencyMs: Date.now() - t0 };
}
