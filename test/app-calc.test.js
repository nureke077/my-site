// Проверка формул лабораторных 01–15 (public/app/js/labs/calc.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../public/app/js/labs/calc.js';

test('ЛЗ 1: частотная таблица считает по всем вакансиям, без повторов внутри одной', () => {
  const t = c.frequencyTable([
    { requirements: 'Jira, Agile, английский' }, { requirements: 'jira; SQL' }, { requirements: 'Agile, Agile' }, { requirements: 'Excel' },
  ]);
  const jira = t.find((r) => r.req === 'jira');
  assert.equal(jira.count, 2);
  assert.equal(jira.share, 0.5);
  assert.equal(jira.group, '50 % и чаще');
  assert.equal(t.find((r) => r.req === 'agile').count, 2, 'повтор внутри одной вакансии не считается дважды');
  assert.equal(t.find((r) => r.req === 'excel').group, '20–50 %');
  assert.deepEqual(c.channelBias([{ channel: 'hh.kz' }, { channel: 'hh.kz' }, { channel: 'LinkedIn' }]), { channels: 2, top: 'hh.kz', topShare: 2 / 3 });
});

test('ЛЗ 3: NPV, ROI, окупаемость и точка безубыточности', () => {
  // как в LibreOffice: =NPV(0,15; поток1..)+поток0
  assert.ok(Math.abs(c.npv(0.15, [-1000, 500, 500, 500]) - 141.61) < 0.01);
  assert.equal(c.payback([-1000, 400, 400, 400]), 2.5);
  assert.equal(c.payback([-1000, 100, 100]), null);
  const costs = [{ y0: 1000, y1: 100, y2: 100, y3: 100 }];
  const benefits = [{ y1: 600, y2: 600, y3: 600 }];
  const f = c.finance({ years: 3, costs, benefits, rate: 0.1 });
  assert.equal(f.totalCost, 1300);
  assert.equal(f.totalBen, 1800);
  assert.ok(Math.abs(f.roi - 500 / 1300) < 1e-9);
  const pess = c.finance({ years: 3, costs, benefits, rate: 0.1, costFactor: 1.3, benefitFactor: 0.5 });
  assert.ok(pess.npv < f.npv);
  const be = c.breakEven({ years: 3, costs, benefits, rate: 0.1 });
  const atBe = c.finance({ years: 3, costs, benefits, rate: 0.1, benefitFactor: be });
  assert.ok(Math.abs(atBe.npv) < 1e-6, 'при найденной доле эффекта NPV = 0');
});

test('ЛЗ 4–5: стратегия стейкхолдера, WBS, RACI, capacity', () => {
  assert.equal(c.stakeholderStrategy(5, 5), 'Управлять плотно');
  assert.equal(c.stakeholderStrategy(4, 1), 'Держать удовлетворённым');
  assert.equal(c.stakeholderStrategy(1, 4), 'Информировать');
  const w = c.wbsTree([{ code: '1', name: 'Сайт' }, { code: '1.1', name: 'Запись' }, { code: '1.1.1', name: 'Форма', hours: 10 }, { code: '1.1.2', name: 'API', hours: 6 }, { code: '1.2', name: 'Обучение', hours: 4 }]);
  assert.equal(w.total, 20);
  assert.equal(w.roots[0].children[0].total, 16);
  assert.equal(w.maxLevel, 3);
  assert.ok(c.looksLikeAction('Разрабатывать форму'));
  assert.ok(!c.looksLikeAction('Форма записи принята'));
  const r = c.raciProblems([{ artifact: 'ADR', pm: 'A', analyst: 'R' }, { artifact: 'WBS', pm: 'A', analyst: 'A', qa: 'R' }]);
  assert.deepEqual(r.map((x) => x.ok), [true, false]);
  assert.deepEqual(c.capacity({ people: 4, weeks: 12, hours: 6, minus_session: 48, reserve_pct: 12.5 }), { gross: 288, session: 48, reserve: 36, net: 204 });
});

test('ЛЗ 6: Монте-Карло воспроизводим по зерну, перцентили растут', () => {
  const hist = [3, 5, 0, 4, 6, 2, 0, 5];
  const a = c.monteCarlo(hist, 30, { runs: 10000, seed: 7 });
  const b = c.monteCarlo(hist, 30, { runs: 10000, seed: 7 });
  assert.deepEqual(a.p, b.p, 'одно зерно — один результат');
  assert.ok(a.p[0.5] <= a.p[0.7] && a.p[0.7] <= a.p[0.85] && a.p[0.85] <= a.p[0.95]);
  assert.equal(a.histogram.reduce((s, h) => s + h.count, 0), 10000);
  assert.equal(a.cdf.at(-1).share, 1);
  assert.equal(a.stats.zeros, 2, 'нулевые недели не выброшены');
  assert.equal(c.monteCarlo([0, 0], 5), null);
  assert.deepEqual(c.spread('3, 5, 13'), { min: 3, max: 13, ratio: 13 / 3 });
});

test('ЛЗ 7–8: EMV, формат риска, error budget, хостинг', () => {
  assert.equal(c.emv({ probability: 30, impact_hours: 20 }), 6);
  assert.ok(c.isIfThen('Если сервер не выдадут к 10 неделе, то стенд не появится'));
  assert.ok(!c.isIfThen('Сроки'));
  assert.deepEqual(c.errorBudget(99, 312), { minutes: 187.2, hours: 3.12 });
  assert.equal(c.hostingCost({ setup_kzt: 100000, monthly_kzt: 10000 }), 460000);
});

test('ЛЗ 9: время цикла, throughput, WIP и закон Литтла из истории переходов', () => {
  const ev = [
    { task_id: 1, to_status: 'Backlog', at: '2026-11-02 09:00:00' }, { task_id: 1, to_status: 'In progress', at: '2026-11-02 10:00:00' }, { task_id: 1, to_status: 'Done', at: '2026-11-04 10:00:00' },
    { task_id: 2, to_status: 'Backlog', at: '2026-11-02 09:00:00' }, { task_id: 2, to_status: 'In progress', at: '2026-11-03 10:00:00' }, { task_id: 2, to_status: 'Done', at: '2026-11-07 10:00:00' },
    { task_id: 3, to_status: 'In progress', at: '2026-11-05 10:00:00' },
  ];
  const m = c.flowMetrics([], ev, '2026-11-02', '2026-11-08');
  assert.equal(m.throughput, 2);
  assert.deepEqual(m.cycle.map((x) => x.days).sort(), [2, 4]);
  assert.equal(m.avgCycle, 3);
  assert.equal(m.cfd.length, 7);
  assert.equal(m.cfd.at(-1).Done, 2);
  assert.equal(m.cfd.at(-1)['In progress'], 1);
  assert.deepEqual(c.weeklyThroughput(ev).map((w) => w.count), [2]);
});

test('ЛЗ 10, 11, 14, 15: DORA, тестовые данные, WSJF, отклонения', () => {
  const d = c.dora([
    { date: '2026-11-10 12:00', commit_date: '2026-11-10 10:00', success: true },
    { date: '2026-11-12 12:00', commit_date: '2026-11-11 12:00', success: false, restore_minutes: 90 },
  ], 14);
  assert.equal(d.perWeek, 1);
  assert.equal(d.cfr, 0.5);
  assert.equal(d.mttrHours, 1.5);
  assert.equal(d.leadHours, 13);
  assert.equal(d.level.cfr, 'low');
  const t1 = c.testData(5, 3);
  assert.deepEqual(t1, c.testData(5, 3), 'генератор с зерном воспроизводим');
  assert.ok(t1.every((r) => r.email.endsWith('@example.test')), 'нет реальных адресов');
  assert.match(c.toCsv(t1), /^﻿id;owner/);
  const w = c.wsjf([{ name: 'A', value: 8, urgency: 5, risk: 3, size: 8 }, { name: 'B', value: 3, urgency: 8, risk: 13, size: 3 }]);
  assert.equal(w[0].name, 'B');
  assert.equal(w[0].cod, 24);
  assert.equal(w[0].wsjf, 8);
  assert.deepEqual(c.deviation(10, 13), { abs: 3, pct: 30 });
  assert.ok(c.WEAK_RESUME.test('Знаком с Agile'));
});
