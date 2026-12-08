// Выгрузка 15 лабораторных из базы приложения в папку labs/ (по папке на неделю).
// Запуск: node scripts/export_labs.js            — из data/clinic.db
//         CLINIC_DB=путь node scripts/export_labs.js
import { mkdirSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { openDb } from '../src/db.js';
import { LABS } from '../public/app/js/labs/schema.js';
import { makeState } from '../public/app/js/labs/store.js';

const OUT = 'labs';
const db = openDb(process.env.CLINIC_DB || 'data/clinic.db');
const STATUSES = ['Backlog', 'Ready', 'In progress', 'Review', 'Blocked', 'Done'];
const board = {
  statuses: STATUSES,
  tasks: db.prepare('SELECT * FROM tasks ORDER BY id').all(),
  events: db.prepare('SELECT * FROM task_events ORDER BY at, id').all(),
};

// Материалы, которые уже лежат в репозитории отдельными файлами: копируем в папку недели
const FILES = {
  12: ['docs/lab12/LZ12-report.pdf', 'docs/lab12/LZ12-report-kk.pdf', 'docs/lab12/screenshot-hint.png', 'docs/lab12/screenshot-urgent.png',
    'docs/adr/0002-ai-specialist-hint.md', 'evals/results.md'],
  13: ['docs/lab13/LZ13-report.pdf', 'docs/lab13/LZ13-report-kk.pdf', 'docs/lab13/screenshot-pm.png', 'docs/lab13/instruction.md',
    'reports/status-2026-11-15.md', 'reports/status-2026-11-22.md'],
};
// Код и данные, на которые ссылаемся (не копируем, чтобы не было двух версий)
const LINKS = {
  9: [['src/routes/api.js', 'доска задач и лимиты WIP (API /api/tasks)']],
  10: [['.github/workflows', 'пайплайн CI/CD']],
  12: [['evals', 'датасет, разметка, правила, прогон модели'], ['src/routes/ai.js', 'ИИ-подсказка специалиста на сайте']],
  13: [['scripts/weekly_status.py', 'генератор статус-отчёта'], ['scripts/pm_prompt.txt', 'промпт'], ['reports', 'отчёты по спринтам']],
};

const pad = (n) => String(n).padStart(2, '0');
const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>').trim();
const val = (f, v) => {
  if (v === undefined || v === null || v === '') return '';
  if (f?.type === 'bool') return v ? 'да' : 'нет';
  return String(v);
};

function listMd(sec, rows) {
  if (!rows.length) return '_Записей нет._\n';
  const fields = sec.fields ?? Object.keys(rows[0]).map((k) => ({ k, label: k }));
  const long = fields.length > 6 || fields.some((f) => f.type === 'textarea');
  if (!long) {
    return [`| № | ${fields.map((f) => cell(f.label)).join(' | ')} |`, `|---|${fields.map(() => '---').join('|')}|`,
      ...rows.map((d, i) => `| ${i + 1} | ${fields.map((f) => cell(val(f, d[f.k]))).join(' | ')} |`)].join('\n') + '\n';
  }
  return rows.map((d, i) => {
    const head = sec.summary ? (() => { try { return sec.summary(d); } catch { return ''; } })() : '';
    const lines = fields.map((f) => [f, val(f, d[f.k])]).filter(([, v]) => v).map(([f, v]) => `- **${f.label}:** ${v.replace(/\r?\n/g, '  \n  ')}`);
    return `**${i + 1}. ${head || ''}**\n\n${lines.join('\n')}\n`;
  }).join('\n');
}

function docMd(sec, d) {
  const lines = (sec.fields ?? []).map((f) => [f, val(f, d[f.k])]).filter(([, v]) => v);
  return lines.length ? lines.map(([f, v]) => `**${f.label}:** ${v.replace(/\r?\n/g, '  \n')}`).join('\n\n') + '\n' : '_Не заполнено._\n';
}

function boardMd() {
  return ['| № | Задача | Статус | Размер | Исполнитель | Спринт |', '|---|---|---|---|---|---|',
    ...board.tasks.map((t) => `| ${t.id} | ${cell(t.title)} | ${t.status} | ${t.size ?? ''} | ${cell(t.owner)} | ${cell(t.iteration)} |`)].join('\n') + '\n';
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
const index = [];

for (const lab of LABS) {
  const dir = join(OUT, `lab-${pad(lab.n)}`);
  mkdirSync(dir, { recursive: true });
  const items = db.prepare('SELECT * FROM lab_items WHERE lab = ? ORDER BY kind, position, id').all(lab.n)
    .map((r) => ({ ...r, data: JSON.parse(r.data), example: !!r.example }));
  const s = makeState(items, board);
  const md = [`# ЛЗ ${pad(lab.n)} (неделя ${lab.n}). ${lab.title}`, '', `${lab.short}`, '', lab.goal ? `**Цель:** ${lab.goal}\n` : ''];

  const used = new Set();
  for (const sec of lab.sections) {
    md.push(`## ${sec.title}`, '');
    if (sec.type === 'list') { used.add(sec.kind); md.push(listMd(sec, s.list(sec.kind))); }
    else if (sec.type === 'doc') { used.add(sec.kind); md.push(docMd(sec, s.doc(sec.kind))); }
    else if (sec.id === 'board') md.push(boardMd());
    else md.push('_Расчётный экран: графики и итоги считаются в приложении по данным выше (раздел «Лабы 1–15»)._\n');
  }
  const extra = [...new Set(items.map((i) => i.kind))].filter((k) => !used.has(k));
  for (const k of extra) md.push(`## Прочие записи: ${k}`, '', listMd({}, s.list(k)));

  let checks = [];
  try { checks = lab.checks(s); } catch { /* проверка требует данных из браузера */ }
  if (checks.length) md.push('## Проверка перед сдачей', '', ...checks.map((c) => `- [${c.ok ? 'x' : ' '}] ${c.text}`), '');

  const files = (FILES[lab.n] ?? []).filter((f) => existsSync(f));
  for (const f of files) copyFileSync(f, join(dir, basename(f)));
  if (files.length) md.push('## Файлы', '', ...files.map((f) => `- [${basename(f)}](${basename(f)})`), '');
  if (LINKS[lab.n]) md.push('## Код в репозитории', '', ...LINKS[lab.n].map(([p, t]) => `- [${p}](../../${p}) — ${t}`), '');
  if (items.some((i) => i.example)) md.push('> Часть записей — учебные примеры из приложения; их можно заменить своими данными и выгрузить заново.', '');

  writeFileSync(join(dir, 'README.md'), md.join('\n'));
  index.push(`| ${lab.n} | [${lab.title}](lab-${pad(lab.n)}/README.md) | ${lab.short} | ${items.length} |`);
}

writeFileSync(join(OUT, 'README.md'), [
  '# Лабораторные работы 1–15 (недели 1–15)', '',
  'Проект: веб-сайт и мобильное приложение ветклиники «Доктор Хвост». В каждой папке `lab-NN` — работа одной недели.', '',
  '| Неделя | Лабораторная | Что сделано | Записей |', '|---|---|---|---|', ...index, '',
  'Общий отчёт по 15 лабораторным: [docs/Otchet_15_lab_KZ.docx](../docs/Otchet_15_lab_KZ.docx).', '',
  'Все данные вводятся в приложении: `start-app.bat` → войти как admin → вкладка «Лабы 1–15».',
  'Обновить эту папку после изменений: `node scripts/export_labs.js`.', '',
].join('\n'));

console.log(`Готово: ${LABS.length} лабораторных выгружены в ${OUT}/`);
