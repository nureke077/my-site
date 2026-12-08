// Описание 15 лабораторных: разделы, поля форм и проверки «перед сдачей» — по методичке курса.
// type: list — список записей; doc — одна форма; panel — расчётный экран (см. panels.js).
import * as c from './calc.js';

const F = (k, label, type = 'text', extra = {}) => ({ k, label, type, ...extra });
const sel = (k, label, options, extra) => F(k, label, 'select', { options, ...extra });
const FIB = ['1', '2', '3', '5', '8', '13'];
const RACI = ['', 'R', 'A', 'C', 'I'];
const yearFields = (n = 5, from = 0) => Array.from({ length: n - from + 1 }, (_, i) => F(`y${i + from}`, `Год ${i + from}`, 'number'));

// Помощники для проверок: s.list(kind) — записи, s.doc(kind) — форма
const check = (ok, text) => ({ ok: !!ok, text });

export const LABS = [
  {
    n: 1, icon: '🔍', title: 'Рынок труда и разбор провала', short: 'Карта компетенций, кейс, карточка проекта',
    goal: 'Понять, что рынок требует от junior PM, честно оценить себя и разобрать чужую управленческую ошибку.',
    sections: [
      { type: 'list', kind: 'vacancy', title: '10 вакансий', min: 10, summary: (d) => `${d.role} · ${d.employer}`, sub: (d) => `${d.channel} · ${d.date}`,
        fields: [F('role', 'Роль', 'text', { required: true }), F('employer', 'Работодатель и город'), sel('channel', 'Канал', ['hh.kz', 'LinkedIn', 'Telegram', 'Сайт компании', 'Другое']),
          F('date', 'Дата обращения', 'date'), F('url', 'Ссылка', 'url'), F('requirements', 'Требования (через запятую)', 'textarea')] },
      { type: 'panel', id: 'l1-frequency', title: 'Частотная таблица и выводы' },
      { type: 'doc', kind: 'conclusions', title: 'Выводы из таблицы', fields: [F('c1', 'Вывод 1', 'textarea'), F('c2', 'Вывод 2', 'textarea'), F('c3', 'Вывод 3', 'textarea'), F('bias', 'Смещение выборки', 'textarea')] },
      { type: 'list', kind: 'competency', title: 'Карта компетенций', summary: (d) => d.requirement, sub: (d) => d.level,
        fields: [F('requirement', 'Требование', 'text', { required: true }), sel('level', 'Уровень', ['есть', 'частично', 'нет']), F('evidence', 'Чем подтверждаю (результат работы)')] },
      { type: 'list', kind: 'gap', title: 'План закрытия пробелов', summary: (d) => d.action, sub: (d) => `${d.period} · ${d.lab}`,
        fields: [sel('period', 'Недели', ['1–4', '5–8', '9–11', '12–15']), F('action', 'Что закрываю', 'text', { required: true }), F('proof', 'Чем подтверждено'), F('lab', 'Номер ЛЗ')] },
      { type: 'doc', kind: 'case', title: 'Провальный проект', fields: [F('project', 'Проект'), F('sources', 'Источники (ссылка + дата обращения)', 'textarea')] },
      { type: 'list', kind: 'failure', title: 'Ошибка — этап — артефакт — неделя', summary: (d) => d.error, sub: (d) => `${d.stage} → ${d.artifact} (нед. ${d.week})`,
        fields: [F('error', 'Управленческая ошибка', 'textarea', { required: true }), F('stage', 'Где можно было поймать'), F('artifact', 'Какой артефакт предотвратил бы'), F('week', 'Неделя курса', 'number')] },
      { type: 'doc', kind: 'project_card', title: 'Карточка проекта', fields: [F('name', 'Название и одна фраза'), F('customer', 'Заказчик (конкретный человек)'), F('problem', 'Проблема', 'textarea'),
        F('numbers', 'Как проблема видна в цифрах', 'textarea'), F('effect', 'Ожидаемый эффект', 'textarea'), F('in_scope', 'Входит', 'textarea'), F('out_scope', 'Не входит', 'textarea'),
        F('team', 'Команда'), F('risk1', 'Риск номер один', 'textarea')] },
    ],
    checks: (s) => {
      const v = s.list('vacancy');
      const bias = c.channelBias(v);
      return [check(v.length >= 10, `Вакансий ${v.length} из 10`), check(v.length && v.every((x) => x.url && x.date), 'У каждой вакансии есть ссылка и дата'),
        check(bias.channels >= 3, `Каналов: ${bias.channels} (нужно разные, не один агрегатор)`), check([1, 2, 3].every((i) => s.doc('conclusions')[`c${i}`]) && s.doc('conclusions').bias, 'Три вывода + вывод о смещении'),
        check(s.list('gap').every((g) => g.lab) && s.list('gap').length, 'В плане пробелов указаны номера ЛЗ'), check(/\d{4}/.test(s.doc('case').sources ?? ''), 'У кейса есть источники с датой'),
        check(s.doc('project_card').customer && !/^кафедра$/i.test(s.doc('project_card').customer.trim()), 'В карточке назван конкретный человек')];
    },
  },
  {
    n: 2, icon: '🧭', title: 'Модель поставки и рабочее пространство', short: '3 кейса, ADR-001, доска',
    goal: 'Научиться выбирать модель поставки по критериям и развернуть рабочее место команды.',
    sections: [
      { type: 'panel', id: 'l2-matrix', title: 'Критерии × 3 кейса' },
      { type: 'doc', kind: 'adr', title: 'ADR-001 (шаблон MADR)', fields: [F('title', 'Название'), sel('status', 'Статус', ['предложено', 'принято', 'отменено']), F('date', 'Дата', 'date'),
        F('context', 'Контекст', 'textarea'), F('drivers', 'Движущие силы', 'textarea'), F('options', 'Рассмотренные варианты', 'textarea'),
        F('rejected', 'Отвергнутые варианты: «вариант — причина», по строке на вариант', 'textarea'), F('decision', 'Решение', 'textarea'),
        F('pos', 'Последствия положительные', 'textarea'), F('neg', 'Последствия отрицательные', 'textarea'), F('review', 'Критерий пересмотра', 'textarea')] },
      { type: 'panel', id: 'board', title: 'Доска задач' },
      { type: 'doc', kind: 'workspace', title: 'Рабочее пространство', fields: [F('repo', 'Ссылка на репозиторий', 'url'), F('wiki', 'Страницы вики (5)', 'textarea'),
        F('branches', 'Имена веток'), F('commits', 'Формат коммитов'), F('rule', 'Правило веток')] },
    ],
    checks: (s) => {
      const m = s.doc('matrix'); const adr = s.doc('adr'); const t = s.tasks;
      const statuses = new Set(t.map((x) => x.status));
      const concl = (m.conclusions ?? []).map((x) => x?.model).filter(Boolean);
      return [check(m.scores && Object.values(m.scores).every((r) => r.every(Boolean)), 'Все 6 критериев заполнены по 3 кейсам'), check(concl.length === 3 && new Set(concl).size > 1, 'Модели для кейсов разные'),
        check(String(adr.rejected ?? '').split('\n').filter((x) => x.trim()).length >= 2, 'В ADR минимум 2 отвергнутых варианта с причиной'), check(adr.neg, 'В ADR есть отрицательные последствия'),
        check(t.length >= 15, `Задач на доске: ${t.length} из 15`), check(statuses.size >= 3, `Статусов в работе: ${statuses.size} (нужно ≥ 3)`),
        check(t.filter((x) => x.status === 'In progress').every((x) => x.size && x.owner), 'У задач «In progress» заполнены Size и Owner')];
    },
  },
  {
    n: 3, icon: '💰', title: 'Бизнес-кейс, устав, финмодель', short: 'TCO, ROI, NPV, окупаемость, чувствительность',
    goal: 'Обосновать проект языком денег.',
    sections: [
      { type: 'doc', kind: 'params', title: 'Параметры расчёта', fields: [sel('horizon', 'Горизонт (согласован до расчёта)', ['3', '5']), F('rate', 'Ставка дисконтирования, %', 'number'), F('rate_source', 'Откуда ставка'),
        F('metric', 'Целевая метрика: с … → до … → к сроку'), F('baseline', 'Замер текущего состояния', 'textarea'), F('annual_loss', 'Потери «ничего не делать», ₸ в год', 'number')] },
      { type: 'list', kind: 'option', title: 'Варианты решения (≥ 4)', summary: (d) => d.name, sub: (d) => `${d.cost ?? ''} ₸ · ${d.verdict ?? ''}`,
        fields: [F('name', 'Вариант', 'text', { required: true }), F('description', 'Суть', 'textarea'), F('cost', 'Стоимость за горизонт, ₸', 'number'), sel('verdict', 'Решение', ['выбран', 'отклонён'])] },
      { type: 'list', kind: 'cost', title: 'TCO: затраты по годам', summary: (d) => d.item, sub: (d) => d.source,
        fields: [F('item', 'Статья', 'text', { required: true }), ...yearFields(5), F('oss', 'Вариант на открытом ПО (итого), ₸', 'number'), F('source', 'Источник или «допущение»'), F('date', 'Дата', 'date')] },
      { type: 'list', kind: 'benefit', title: 'Выгоды по годам', summary: (d) => d.item, sub: (d) => d.source,
        fields: [F('item', 'Выгода', 'text', { required: true }), ...yearFields(5, 1), F('source', 'Источник или «допущение»'), F('date', 'Дата', 'date')] },
      { type: 'panel', id: 'l3-finance', title: 'ROI, NPV, окупаемость, чувствительность' },
      { type: 'doc', kind: 'charter', title: 'Устав проекта', fields: [F('goals', 'Цели', 'textarea'), F('in_scope', 'Входит', 'textarea'), F('out_scope', 'Не входит', 'textarea'),
        F('assumptions', 'Допущения', 'textarea'), F('constraints', 'Ограничения', 'textarea'), F('stakeholders', 'Стейкхолдеры', 'textarea'), F('success', 'Критерии успеха', 'textarea'),
        F('authority', 'Полномочия руководителя проекта', 'textarea'), F('milestones', 'Вехи', 'textarea'), F('escalation', 'Порог эскалации', 'textarea')] },
    ],
    checks: (s) => {
      const opts = s.list('option').map((o) => String(o.name).toLowerCase());
      const rows = [...s.list('cost'), ...s.list('benefit')];
      const items = s.list('cost').map((x) => String(x.item).toLowerCase()).join(' ');
      return [check(opts.length >= 4, `Вариантов ${opts.length} из 4`), check(opts.some((o) => o.includes('ничего')), 'Есть вариант «ничего не делать»'), check(opts.some((o) => o.includes('куп')), 'Есть вариант «купить готовое»'),
        check(s.doc('params').annual_loss, '«Ничего не делать» посчитан в деньгах'), check(rows.length && rows.every((r) => r.source), 'У каждой цифры есть источник или «допущение»'),
        check(['миграц', 'обучен', 'поддерж', 'вывод'].every((k) => items.includes(k)), 'В TCO есть миграция, обучение, поддержка, вывод старого решения'),
        check(s.doc('charter').out_scope, 'В уставе заполнен раздел «не входит»')];
    },
  },
  {
    n: 4, icon: '🗺️', title: 'Story map, бэклог, НФТ', short: 'Стейкхолдеры, интервью, истории, ≥ 12 НФТ',
    goal: 'Собрать требования системно и не потерять нефункциональные.',
    sections: [
      { type: 'list', kind: 'stakeholder', title: 'Стейкхолдеры', summary: (d) => d.name, sub: (d) => `${c.stakeholderStrategy(d.influence, d.interest)}${d.not_named ? ' · не назвал заказчик' : ''}`,
        fields: [F('name', 'Кто', 'text', { required: true }), F('role', 'Роль'), sel('influence', 'Влияние', ['1', '2', '3', '4', '5']), sel('interest', 'Интерес', ['1', '2', '3', '4', '5']),
          F('not_named', 'Заказчик сам не назвал', 'bool'), F('can_stop', 'Может остановить запуск', 'bool')] },
      { type: 'panel', id: 'l4-matrix', title: 'Матрица «влияние — интерес»' },
      { type: 'list', kind: 'comm', title: 'План коммуникаций', summary: (d) => d.what, sub: (d) => `${d.to} · ${d.freq} · ${d.channel}`,
        fields: [F('what', 'Что сообщается', 'text', { required: true }), F('to', 'Кому'), F('freq', 'Как часто'), F('channel', 'Канал'), F('owner', 'Владелец')] },
      { type: 'doc', kind: 'comm_rule', title: 'Правило рабочих вопросов', fields: [F('rule', 'Как копим и задаём вопросы заказчику', 'textarea')] },
      { type: 'list', kind: 'interview', title: 'Интервью (2)', summary: (d) => `${d.who} · ${d.kind}`, sub: (d) => d.date,
        fields: [F('who', 'С кем'), sel('kind', 'Тип', ['заказчик', 'пользователь']), F('date', 'Дата', 'date'), F('quotes', 'Дословные формулировки', 'textarea'), F('change', 'Что изменилось в бэклоге', 'textarea')] },
      { type: 'list', kind: 'story', title: 'Истории (15–20)', summary: (d) => `Как ${d.as}, я хочу ${d.want}`, sub: (d) => `${d.activity} · ${d.size}${d.mvp ? ' · MVP' : ''}`,
        fields: [F('activity', 'Шаг пользователя (хребет карты)'), F('as', 'Как <роль>'), F('want', 'Я хочу <действие>'), F('so', 'Чтобы <польза>'), F('epic', 'Эпик'), sel('size', 'Размер', ['S', 'M', 'L']),
          F('mvp', 'Входит в срез MVP', 'bool'), F('given', 'Дано', 'textarea'), F('when', 'Когда', 'textarea'), F('then', 'Тогда', 'textarea'), F('negative', 'Отрицательный сценарий', 'textarea')] },
      { type: 'panel', id: 'l4-storymap', title: 'Story map и срез MVP' },
      { type: 'list', kind: 'nfr', title: 'НФТ (≥ 12)', summary: (d) => d.text, sub: (d) => `${d.category} · ${d.method}`,
        fields: [sel('category', 'Категория', c.NFR_CATEGORIES), F('text', 'Требование с числом', 'textarea', { required: true }), F('method', 'Способ проверки')] },
    ],
    checks: (s) => {
      const st = s.list('story'); const nfr = s.list('nfr'); const mvp = st.filter((x) => x.mvp);
      return [check(s.list('stakeholder').filter((x) => x.not_named).length >= 2, 'Минимум 2 стейкхолдера, которых заказчик не назвал'),
        check(s.list('interview').length >= 2 && s.list('interview').every((i) => i.change), '2 интервью, у каждого записано изменение бэклога'),
        check(st.length >= 15 && st.length <= 20, `Историй ${st.length} (нужно 15–20)`), check(mvp.length && mvp.every((x) => x.given && x.when && x.then && x.negative), 'У историй MVP есть критерии и отрицательный сценарий'),
        check(!st.some((x) => x.size === 'L'), 'Нет историй размера L (их надо разбить)'), check(nfr.length >= 12, `НФТ ${nfr.length} из 12`),
        check(nfr.length && nfr.every((x) => c.hasNumber(x.text) && x.method), 'Каждое НФТ с числом и способом проверки'),
        check(new Set(nfr.map((x) => x.category)).size >= 6, 'НФТ не только про скорость (≥ 6 категорий)')];
    },
  },
  {
    n: 5, icon: '🧱', title: 'WBS, релизы, зависимости', short: 'WBS, RACI, capacity',
    goal: 'Построить план, который учитывает зависимости и реальную доступность команды.',
    sections: [
      { type: 'list', kind: 'wbs', title: 'Элементы WBS', summary: (d) => `${d.code} ${d.name}`, sub: (d) => (d.hours ? `${d.hours} ч` : 'сумма вложенных'),
        fields: [F('code', 'Код (1.2.3)', 'text', { required: true }), F('name', 'Результат (не действие)', 'text', { required: true }), F('hours', 'Оценка, ч (для 3-го уровня)', 'number'), F('owner', 'Ответственный')] },
      { type: 'panel', id: 'l5-wbs', title: 'Дерево WBS и сумма часов' },
      { type: 'list', kind: 'dict', title: 'Словарь WBS (5 пакетов)', summary: (d) => `${d.code} ${d.result}`, sub: (d) => d.owner,
        fields: [F('code', 'Пакет'), F('result', 'Результат'), F('input', 'Вход и предпосылки', 'textarea'), F('done', 'Критерий готовности', 'textarea'), F('owner', 'Ответственный'), F('estimate', 'Оценка, ч', 'number')] },
      { type: 'list', kind: 'release', title: 'План 3 инкрементов', summary: (d) => `${d.name}: ${d.goal}`, sub: (d) => `недели ${d.weeks}`,
        fields: [F('name', 'Инкремент'), F('weeks', 'Недели'), F('goal', 'Цель'), F('content', 'Содержание', 'textarea'), F('criterion', 'Проверяемый критерий вехи', 'textarea')] },
      { type: 'list', kind: 'dep', title: 'Зависимости', summary: (d) => `${d.what} ← ${d.from}`, sub: (d) => `${d.external ? 'внешняя · ' : ''}${d.date ?? ''} · блокирует: ${d.blocks ?? ''}`,
        fields: [F('what', 'Что', 'text', { required: true }), F('from', 'От кого'), F('date', 'Дата подтверждения', 'date'), F('blocks', 'Что блокирует'), F('fallback', 'План при срыве', 'textarea'), F('external', 'Внешняя', 'bool')] },
      { type: 'panel', id: 'l5-deps', title: 'Карта зависимостей' },
      { type: 'doc', kind: 'topology', title: 'Топология команд', fields: [F('stream', 'Stream-aligned'), F('platform', 'Платформенная'), F('enabling', 'Enabling')] },
      { type: 'list', kind: 'raci', title: 'RACI', summary: (d) => d.artifact, sub: (d) => c.RACI_ROLES.map((r) => d[r] || '—').join(' '),
        fields: [F('artifact', 'Артефакт', 'text', { required: true }), sel('pm', 'PM', RACI), sel('analyst', 'Аналитик', RACI), sel('backend', 'Backend', RACI), sel('frontend', 'Frontend', RACI), sel('qa', 'QA', RACI), sel('customer', 'Заказчик', RACI)] },
      { type: 'doc', kind: 'capacity', title: 'Capacity', fields: [F('people', 'Человек', 'number'), F('weeks', 'Недель', 'number'), F('hours', 'Часов в неделю на человека', 'number'),
        F('minus_session', 'Минус сессия и рубежные контроли, ч', 'number'), F('reserve_pct', 'Резерв на неопределённость, %', 'number'), F('first_cut', 'Что выбывает первым при отставании', 'textarea')] },
      { type: 'panel', id: 'l5-capacity', title: 'Объём против capacity' },
    ],
    checks: (s) => {
      const w = s.list('wbs'); const names = w.map((x) => String(x.name).toLowerCase()).join(' ');
      const tree = c.wbsTree(w); const cap = c.capacity(s.doc('capacity'));
      const ext = s.list('dep').filter((d) => d.external);
      return [check(tree.maxLevel >= 3, 'WBS до 3-го уровня'), check(!w.some((x) => c.looksLikeAction(x.name)), 'Элементы WBS — результаты, а не действия'),
        check(['миграц', 'обучен', 'передач'].every((k) => names.includes(k)), 'Есть миграция, обучение и передача в эксплуатацию'), check(s.list('dict').length >= 5, `Словарь WBS: ${s.list('dict').length} из 5`),
        check(ext.length >= 3 && ext.every((d) => d.from && d.date && d.fallback), 'Минимум 3 внешние зависимости с владельцем, датой и запасным ходом'),
        check(s.list('raci').length && c.raciProblems(s.list('raci')).every((r) => r.ok), 'В каждой строке RACI ровно один A'),
        check(cap.net > 0 && tree.total <= cap.net * 2, `Объём ${tree.total} ч не превышает capacity ${cap.net} ч вдвое`)];
    },
  },
  {
    n: 6, icon: '🎲', title: 'Прогноз сроков: Монте-Карло', short: '10 000 прогонов, P50–P95, покер',
    goal: 'Отвечать на вопрос «когда будет готово» диапазоном с вероятностью.',
    sections: [
      { type: 'doc', kind: 'mc', title: 'Данные и параметры', fields: [sel('source', 'Источник throughput', ['доска команды (ЛЗ 9)', 'ручной ввод']), F('manual', 'Throughput по неделям через запятую', 'textarea'),
        F('source_note', 'Откуда данные и за какой период'), F('remaining', 'Осталось элементов N (пусто — посчитать по доске)', 'number'), F('seed', 'Зерно генератора', 'number'), F('sp_weeks', 'Оценка команды по story points, недель', 'number'),
        F('why_diff', 'Почему расходится с оценкой команды', 'textarea')] },
      { type: 'panel', id: 'l6-mc', title: 'Симуляция и графики' },
      { type: 'list', kind: 'poker', title: 'Покер планирования (10 историй)', summary: (d) => d.story, sub: (d) => `1-й раунд: ${d.round1} → ${d.final ?? '?'}`,
        fields: [F('story', 'История', 'text', { required: true }), F('round1', 'Оценки 1-го раунда (через запятую)'), sel('final', 'Итог', FIB), F('reason', 'Причина расхождения', 'textarea')] },
      { type: 'doc', kind: 'slide', title: 'Слайд для заказчика', fields: [F('proposal', 'Предложение (например, сокращённый объём)', 'textarea'), F('assumptions', 'Допущения прогноза', 'textarea'), F('next', 'Дата следующего обновления', 'date')] },
    ],
    checks: (s) => [check(s.doc('mc').source_note, 'Указан источник данных'), check(s.doc('mc').seed, 'Зерно генератора зафиксировано'),
      check(s.doc('mc').why_diff, 'Объяснено расхождение с оценкой команды'), check(s.list('poker').length >= 10, `Историй в покере: ${s.list('poker').length} из 10`),
      check(s.list('poker').every((p) => p.reason), 'По каждой истории записана причина расхождения'), check(s.doc('slide').next, 'На слайде есть дата следующего обновления')],
  },
  {
    n: 7, icon: '🛡️', title: 'Риски, угрозы, соответствие', short: 'RAID, EMV, STRIDE, чек-лист ПДн',
    goal: 'Вести риски так, чтобы ими можно было управлять, и найти угрозы раньше других.',
    sections: [
      { type: 'list', kind: 'raid', title: 'RAID-лог', summary: (d) => d.text, sub: (d) => `${d.type} · ${d.owner ?? ''}${d.type === 'Риск' ? ` · EMV ${c.emv(d).toFixed(1)} ч` : ''}`,
        fields: [sel('type', 'Тип', ['Риск', 'Допущение', 'Проблема', 'Зависимость']), F('text', '«Если <событие>, то <последствие>»', 'textarea', { required: true }), F('probability', 'Вероятность, %', 'number'),
          F('impact_hours', 'Влияние, часов', 'number'), F('owner', 'Владелец (имя)'), sel('strategy', 'Стратегия', ['избежать', 'снизить', 'передать', 'принять']), F('trigger', 'Наблюдаемый триггер'),
          F('review', 'Дата пересмотра', 'date'), F('top', 'Входит в топ-5', 'bool'), F('plan', 'План реагирования (для топ-5)', 'textarea')] },
      { type: 'panel', id: 'l7-emv', title: 'EMV и резервы' },
      { type: 'doc', kind: 'reserve', title: 'Управленческий резерв', fields: [F('mgmt_pct', 'Управленческий резерв, % от трудоёмкости', 'number'), F('base_hours', 'Трудоёмкость проекта, ч', 'number')] },
      { type: 'list', kind: 'stride', title: 'Модель угроз STRIDE', summary: (d) => d.threat, sub: (d) => `${d.category} · ${d.component}`,
        fields: [F('component', 'Компонент / граница доверия'), sel('category', 'Категория', ['S — подмена', 'T — изменение', 'R — отказ от авторства', 'I — раскрытие', 'D — отказ в обслуживании', 'E — повышение прав']),
          F('threat', 'Угроза', 'textarea', { required: true }), F('mitigation', 'Мера', 'textarea'), sel('status', 'Статус', ['открыта', 'в работе', 'закрыта'])] },
      { type: 'doc', kind: 'scans', title: 'Сканеры Trivy и gitleaks', fields: [F('trivy', 'Что нашёл Trivy', 'textarea'), F('gitleaks', 'Что нашёл gitleaks', 'textarea'), F('revoked', 'Отозванные секреты', 'textarea')] },
      { type: 'list', kind: 'compliance', title: 'Чек-лист соответствия (ПДн)', summary: (d) => d.data, sub: (d) => `${d.basis} · хранится: ${d.storage}`,
        fields: [F('data', 'Какие данные', 'text', { required: true }), F('basis', 'Основание'), F('storage', 'Где хранятся'), F('access', 'Кто имеет доступ'), F('retention', 'Срок хранения'), F('kz', 'Хранятся в РК', 'bool')] },
      { type: 'list', kind: 'measure', title: 'Меры снижения → задачи на доске', summary: (d) => d.measure, sub: (d) => `${d.owner} · до ${d.due}`,
        fields: [F('measure', 'Мера', 'text', { required: true }), F('owner', 'Владелец'), F('due', 'Срок', 'date')] },
    ],
    checks: (s) => {
      const risks = s.list('raid').filter((r) => r.type === 'Риск');
      return [check(risks.length >= 20, `Рисков ${risks.length} из 20`), check(risks.length && risks.every((r) => c.isIfThen(r.text)), 'Каждый риск в формате «если …, то …»'),
        check(risks.every((r) => r.owner && !/команда/i.test(r.owner)), 'У каждого риска персональный владелец'), check(risks.filter((r) => r.top).length === 5 && risks.filter((r) => r.top).every((r) => r.plan), 'Топ-5 с планом реагирования'),
        check(s.list('stride').length >= 6, 'Модель угроз: по угрозе на каждую букву STRIDE'), check(s.doc('scans').trivy && s.doc('scans').gitleaks, 'Результаты Trivy и gitleaks занесены'),
        check(s.list('measure').length >= 3, 'Три меры снижения внесены как задачи')];
    },
  },
  {
    n: 8, icon: '📄', title: 'SoW, SLA/SLO, бюджет', short: 'Error budget, бюджет на 12 мес, размещение',
    goal: 'Описывать обязательства и считать деньги эксплуатации.',
    sections: [
      { type: 'doc', kind: 'sow', title: 'SoW', fields: [F('parties', 'Стороны и предмет', 'textarea'), F('deliverables', 'Перечень результатов', 'textarea'), F('in_scope', 'Входит', 'textarea'), F('out_scope', 'Не входит', 'textarea'),
        F('acceptance', 'Порядок приёмки', 'textarea'), F('review_days', 'Срок рассмотрения, рабочих дней', 'number'), F('not_obligations', 'Что не является обязательством', 'textarea'), F('changes', 'Порядок изменений (механика обмена)', 'textarea')] },
      { type: 'list', kind: 'slo', title: 'SLI / SLO / SLA (3 сценария)', summary: (d) => d.scenario, sub: (d) => `SLO ${d.slo}% · SLA ${d.sla}% · бюджет ${c.errorBudget(d.slo, d.window).minutes} мин`,
        fields: [F('scenario', 'Пользовательский сценарий', 'text', { required: true }), F('sli', 'SLI: что измеряем'), F('slo', 'SLO, %', 'number'), F('sla', 'SLA, % (мягче SLO)', 'number'), F('window', 'Окно, часов в месяц', 'number')] },
      { type: 'doc', kind: 'budget_rules', title: 'Правила error budget', fields: [F('half', 'При расходе половины бюджета', 'textarea'), F('full', 'При исчерпании', 'textarea')] },
      { type: 'list', kind: 'budget', title: 'Бюджет эксплуатации на 12 месяцев', summary: (d) => d.item, sub: (d) => `${d.monthly} ₸/мес × ${d.months || 12} · факт ${d.fact ?? '—'}`,
        fields: [F('item', 'Статья', 'text', { required: true }), F('monthly', 'В месяц, ₸', 'number'), F('months', 'Месяцев', 'number'), F('fact', 'Факт, ₸ (для дашборда ЛЗ 14)', 'number'), F('source', 'Источник')] },
      { type: 'doc', kind: 'unit', title: 'Юнит-экономика', fields: [F('users', 'Пользователей в месяц (пусто — из базы)', 'number'), F('works', 'Единиц работы в месяц — записей (пусто — из базы)', 'number')] },
      { type: 'panel', id: 'l8-money', title: 'Бюджет, юнит-экономика, размещение' },
      { type: 'list', kind: 'hosting', title: 'Варианты размещения (3)', summary: (d) => d.name, sub: (d) => `3 года: ${c.hostingCost(d).toLocaleString('ru-RU')} ₸${d.kz ? ' · данные в РК' : ''}`,
        fields: [F('name', 'Вариант', 'text', { required: true }), F('setup_kzt', 'Разовые затраты, ₸', 'number'), F('monthly_kzt', 'В месяц, ₸', 'number'), F('kz', 'Данные хранятся в РК', 'bool'), F('source', 'Источник цены с датой')] },
    ],
    checks: (s) => {
      const slo = s.list('slo');
      return [check(s.doc('sow').not_obligations, 'Раздел «что не является обязательством»'), check(/обмен|взамен|вместо/i.test(s.doc('sow').changes ?? ''), 'Порядок изменений — механика обмена'),
        check(slo.length >= 3, `Сценариев SLO: ${slo.length} из 3`), check(slo.every((x) => c.num(x.sla) < c.num(x.slo)), 'SLA мягче SLO в каждом сценарии'),
        check(s.doc('budget_rules').half && s.doc('budget_rules').full, 'Правила расхода error budget записаны'), check(s.list('hosting').length >= 3, 'Три варианта размещения'),
        check(s.list('hosting').some((h) => h.kz), 'Учтено требование хранить ПДн в РК')];
    },
  },
  {
    n: 9, icon: '📈', title: 'Симуляция двух спринтов', short: 'WIP, время цикла, Литтл, CFD, ретро',
    goal: 'Управлять потоком по данным, а не по ощущению занятости.',
    sections: [
      { type: 'doc', kind: 'wip', title: 'Лимиты WIP (действуют на доске)', fields: [F('Ready', 'Ready', 'number'), F('In progress', 'In progress', 'number'), F('Review', 'Review', 'number')] },
      { type: 'list', kind: 'policy', title: 'Политики столбцов', summary: (d) => d.column, sub: (d) => `вход: ${d.entry} · выход: ${d.exit}`,
        fields: [sel('column', 'Столбец', ['Backlog', 'Ready', 'In progress', 'Review', 'Blocked', 'Done']), F('entry', 'Политика входа', 'textarea'), F('exit', 'Политика выхода', 'textarea')] },
      { type: 'doc', kind: 'dod', title: 'DoR и DoD', fields: [F('dor', 'Определение готовности к работе (DoR)', 'textarea'), F('dod', 'Определение завершённости (DoD)', 'textarea')] },
      { type: 'panel', id: 'board', title: 'Доска задач' },
      { type: 'list', kind: 'sprint', title: 'Спринты', summary: (d) => `${d.name}: ${d.goal}`, sub: (d) => `${d.from} — ${d.to}`,
        fields: [F('name', 'Спринт', 'text', { required: true }), F('from', 'Начало', 'date'), F('to', 'Конец', 'date'), F('goal', 'Цель (результат для пользователя)', 'textarea')] },
      { type: 'panel', id: 'l9-flow', title: 'Метрики потока и CFD' },
      { type: 'list', kind: 'retro', title: 'Ретроспектива', summary: (d) => d.action, sub: (d) => `${d.owner} · до ${d.due} · метрика: ${d.metric}`,
        fields: [F('sprint', 'Спринт'), F('keep', 'Продолжать', 'textarea'), F('stop', 'Прекратить', 'textarea'), F('start', 'Начать', 'textarea'), F('action', 'Одно изменение процесса', 'text', { required: true }),
          F('owner', 'Владелец'), F('due', 'Срок', 'date'), F('metric', 'Метрика проверки')] },
    ],
    checks: (s) => [check(s.doc('wip')['In progress'], 'Лимиты WIP заданы'), check(s.list('policy').length >= 6, 'Политики входа/выхода для всех столбцов'),
      check(s.doc('dod').dor && s.doc('dod').dod, 'Записаны DoR и DoD'), check(s.list('sprint').length >= 2, 'Два спринта с целями'),
      check(s.list('retro').every((r) => r.owner && r.due && r.metric) && s.list('retro').length, 'Действие ретро с владельцем, сроком и метрикой')],
  },
  {
    n: 10, icon: '🚀', title: 'CI/CD и дашборд DORA', short: '4 метрики DORA, релиз и откат',
    goal: 'Настроить автоматические проверки и говорить с инженерами на языке метрик доставки.',
    sections: [
      { type: 'panel', id: 'l10-pipeline', title: 'Пайплайн проекта' },
      { type: 'doc', kind: 'definitions', title: 'Определения', fields: [F('deploy', 'Что считается развёртыванием', 'textarea'), F('incident', 'Что считается инцидентом', 'textarea'), F('coverage', 'Порог покрытия тестами, %', 'number'), F('branch_rule', 'Правило времени жизни ветки')] },
      { type: 'list', kind: 'deploy', title: 'Развёртывания', summary: (d) => `${d.date} · ${d.success ? 'успешно' : 'сбой'}`, sub: (d) => d.note,
        fields: [F('date', 'Дата и время развёртывания', 'datetime-local'), F('commit_date', 'Дата коммита', 'datetime-local'), F('success', 'Успешно', 'bool'), F('restore_minutes', 'Восстановление, минут (если сбой)', 'number'), F('note', 'Комментарий')] },
      { type: 'panel', id: 'l10-dora', title: 'Метрики DORA и уровень' },
      { type: 'list', kind: 'improvement', title: 'Два улучшения', summary: (d) => d.change, sub: (d) => `${d.metric} · пересчёт ${d.recheck}`,
        fields: [F('metric', 'Метрика'), F('change', 'Что меняем в системе', 'textarea', { required: true }), F('effect', 'Ожидаемый эффект в числах'), F('recheck', 'Дата пересчёта', 'date')] },
      { type: 'doc', kind: 'reliability', title: 'Доля capacity на надёжность', fields: [F('fix_hours', 'Часов на исправления после неудачных развёртываний', 'number'), F('capacity', 'Capacity за период, ч', 'number')] },
      { type: 'list', kind: 'window', title: 'Релизный план', summary: (d) => d.window, sub: (d) => `${d.owner} · ${d.comms}`,
        fields: [F('window', 'Окно релиза'), F('owner', 'Ответственный'), F('comms', 'Коммуникация заказчику')] },
      { type: 'doc', kind: 'checklists', title: 'Чек-листы', fields: [F('release', 'Чек-лист релиза (по строке)', 'textarea'), F('rollback', 'Чек-лист отката (первая строка — кто решает)', 'textarea')] },
    ],
    checks: (s) => [check(s.doc('definitions').deploy, 'Дано определение развёртывания'), check(s.list('deploy').length >= 3, 'Есть данные развёртываний'),
      check(s.list('improvement').length >= 2, 'Два улучшения системы'), check(s.list('window').length, 'Есть релизный план'),
      check(/реш/i.test(String(s.doc('checklists').rollback ?? '').split('\n')[0]), 'Первый пункт отката — кто принимает решение')],
  },
  {
    n: 11, icon: '✅', title: 'Тестирование, UAT, инцидент', short: 'План тестов, UAT, postmortem, runbook',
    goal: 'Спланировать приёмку и эксплуатацию заранее, а не после сдачи.',
    sections: [
      { type: 'list', kind: 'level', title: 'Стратегия тестирования', summary: (d) => `${d.level} — ${d.share}%`, sub: (d) => d.tools,
        fields: [sel('level', 'Уровень', ['модульные', 'интеграционные', 'сквозные', 'нагрузочные', 'ручные']), F('share', 'Доля, %', 'number'), F('tools', 'Инструменты'), F('what', 'Что проверяет', 'textarea'), F('nfr', 'Связь с НФТ (для нагрузочных)')] },
      { type: 'panel', id: 'l11-generator', title: 'Генератор тестовых данных' },
      { type: 'list', kind: 'env', title: 'Среды', summary: (d) => d.name, sub: (d) => d.purpose,
        fields: [F('name', 'Среда'), F('purpose', 'Назначение'), F('data', 'Какие данные'), F('who', 'Кто разворачивает')] },
      { type: 'doc', kind: 'defects', title: 'Дефект-менеджмент', fields: [F('blocker', 'Блокирующий: срок исправления'), F('high', 'Высокий'), F('medium', 'Средний'), F('low', 'Низкий'), F('acceptance', 'Влияние на приёмку', 'textarea')] },
      { type: 'doc', kind: 'uat_meta', title: 'UAT: дата и участники', fields: [F('date', 'Дата', 'date'), F('participants', 'Участники (другая команда)', 'textarea')] },
      { type: 'list', kind: 'uat', title: 'Сценарии UAT (≥ 8)', summary: (d) => d.title, sub: (d) => `${d.result || 'не проводился'}${d.negative ? ' · отрицательный' : ''}`,
        fields: [F('title', 'Сценарий языком заказчика', 'text', { required: true }), F('steps', 'Что делает пользователь', 'textarea'), F('expected', 'Что должно получиться', 'textarea'), F('negative', 'Отрицательный сценарий', 'bool'),
          sel('result', 'Результат', ['не проводился', 'пройден', 'не пройден']), sel('priority', 'Приоритет замечания', ['', 'блокирующий', 'высокий', 'средний', 'низкий']), F('notes', 'Замечания', 'textarea')] },
      { type: 'panel', id: 'l11-protocol', title: 'Протокол UAT' },
      { type: 'doc', kind: 'postmortem', title: 'Postmortem', fields: [F('summary', 'Что случилось', 'textarea'), F('timeline', 'Хронология', 'textarea'), F('users', 'Затронуто пользователей', 'number'),
        F('ops', 'Потеряно операций', 'number'), F('downtime', 'Недоступность, минут', 'number'), F('factors', 'Факторы (свойства системы, без фамилий)', 'textarea'), F('worked', 'Что сработало', 'textarea'),
        F('actions', '3 действия: владелец и срок', 'textarea')] },
      { type: 'doc', kind: 'runbook', title: 'Runbook', fields: [F('symptom', 'Признак проблемы', 'textarea'), F('diagnose', 'Диагностика (точные команды)', 'textarea'), F('recover', 'Восстановление', 'textarea'), F('contacts', 'Контакты'), F('verify', 'Проверка после восстановления', 'textarea')] },
    ],
    checks: (s) => {
      const u = s.list('uat');
      const sum = s.list('level').reduce((t, l) => t + c.num(l.share), 0);
      return [check(Math.round(sum) === 100, `Доли уровней тестов: ${sum}% (нужно 100%)`), check(u.length >= 8, `Сценариев UAT: ${u.length} из 8`), check(u.some((x) => x.negative), 'Есть отрицательные сценарии'),
        check(!u.some((x) => /эндпоинт|валидац|сущност/i.test(`${x.title} ${x.steps}`)), 'Сценарии без технических слов'), check(s.doc('postmortem').worked, 'В postmortem есть «что сработало»'),
        check(!/[А-Я][а-я]+ов\b|[А-Я][а-я]+ева\b/.test(s.doc('postmortem').factors ?? ''), 'Факторы без фамилий'), check(s.doc('runbook').diagnose, 'В runbook есть команды диагностики')];
    },
  },
  { n: 12, icon: '🤖', title: 'План ИИ-функции', short: 'Подсказка врача: evals, стоимость, риски', goal: 'Планировать функцию с ИИ и оценивать её честно.', sections: [{ type: 'panel', id: 'l12', title: 'ИИ-подсказка специалиста' }], checks: () => [] },
  { n: 13, icon: '🧑‍💼', title: 'ИИ-ассистент менеджера', short: 'Статус-отчёт по GitHub, журнал, экономия', goal: 'Автоматизировать процесс PM и честно измерить экономию.', sections: [{ type: 'panel', id: 'l13', title: 'PM-ассистент' }], checks: () => [] },
  {
    n: 14, icon: '🎯', title: 'Портфель и статус-отчёт', short: 'WSJF, дашборд, отчёт спонсору',
    goal: 'Приоритизировать по ценности и вести трудный разговор со спонсором.',
    sections: [
      { type: 'list', kind: 'initiative', title: 'Портфель (10 инициатив)', summary: (d) => d.name, sub: (d) => `ценность ${d.value} · срочность ${d.urgency} · риск ${d.risk} · размер ${d.size}`,
        fields: [F('name', 'Инициатива', 'text', { required: true }), sel('value', 'Ценность', FIB), sel('urgency', 'Срочность', FIB), sel('risk', 'Снижение риска', FIB), sel('size', 'Размер', FIB)] },
      { type: 'panel', id: 'l14-wsjf', title: 'WSJF и ранжирование' },
      { type: 'doc', kind: 'portfolio', title: 'Обоснование', fields: [F('wip', 'Портфельный лимит WIP', 'number'), F('top3', 'Почему топ-3 наверху', 'textarea'), F('big', 'Почему крупная инициатива внизу и как её разбить', 'textarea')] },
      { type: 'panel', id: 'l14-dashboard', title: 'Дашборд проекта (6 панелей)' },
      { type: 'doc', kind: 'status', title: 'Статус-отчёт на одну страницу', fields: [sel('color', 'Статус', ['зелёный', 'жёлтый', 'красный']), F('why', 'Почему такой цвет', 'textarea'), F('done', 'Что сделано', 'textarea'),
        F('ongoing', 'Что идёт', 'textarea'), F('problem', 'Проблема', 'textarea'), F('our', 'Что сделано с нашей стороны', 'textarea'), F('ask', 'Что нужно от спонсора', 'textarea'), F('deadline', 'К какой дате', 'date'),
        F('default', 'Что будет по умолчанию, если решения не будет', 'textarea')] },
      { type: 'panel', id: 'l14-report', title: 'Предпросмотр статус-отчёта' },
      { type: 'list', kind: 'delay', title: 'Срыв на 4 недели: 3 варианта', summary: (d) => d.option, sub: (d) => `${d.date} · ${d.cost} · теряем: ${d.lose}`,
        fields: [sel('option', 'Вариант', ['сдвинуть срок', 'сократить объём', 'добавить ресурс']), F('date', 'Новый срок'), F('cost', 'Стоимость (деньги или часы, из стоимости задержки ЛЗ 3)'), F('lose', 'Что теряем', 'textarea')] },
      { type: 'list', kind: 'change', title: 'План управления изменениями', summary: (d) => d.step, sub: (d) => `${d.group} · неделя ${d.week} · признак: ${d.signal}`,
        fields: [F('group', 'Группа людей'), F('week', 'Неделя'), F('step', 'Шаг', 'text', { required: true }), F('signal', 'Признак, что сработало')] },
    ],
    checks: (s) => [check(s.list('initiative').length >= 10, `Инициатив ${s.list('initiative').length} из 10`), check(s.doc('portfolio').wip, 'Назван портфельный лимит WIP'),
      check(s.doc('status').ask && s.doc('status').deadline && s.doc('status').default, 'В отчёте: просьба, срок и вариант по умолчанию'),
      check(s.list('delay').length === 3 && s.list('delay').every((d) => d.cost), 'Три варианта срыва с числами'), check(s.list('change').every((x) => x.signal) && s.list('change').length, 'У каждого шага внедрения есть признак успеха'),
      check(s.list('change').some((x) => /параллел/i.test(x.step)), 'Предусмотрена параллельная работа старого и нового способа')],
  },
  {
    n: 15, icon: '🏁', title: 'Защита и собеседование', short: 'Таймер защиты, прогноз/факт, уроки, резюме',
    goal: 'Показать результат и научиться о нём рассказывать.',
    sections: [
      { type: 'panel', id: 'l15-timer', title: 'Защита: 15 минут по плану' },
      { type: 'list', kind: 'forecast', title: 'Прогноз против факта', summary: (d) => d.metric, sub: (d) => { const x = c.deviation(d.plan, d.fact); return `план ${d.plan} · факт ${d.fact}${x ? ` · ${x.abs > 0 ? '+' : ''}${x.abs}${x.pct !== null ? ` (${x.pct}%)` : ''}` : ''}`; },
        fields: [F('metric', 'Показатель', 'text', { required: true }), F('plan', 'План'), F('fact', 'Факт'), F('reason', 'Причина отклонения', 'textarea')] },
      { type: 'list', kind: 'lesson', title: 'Извлечённые уроки', summary: (d) => d.change, sub: (d) => d.happened,
        fields: [F('happened', 'Что произошло', 'textarea'), F('understood', 'Что поняли', 'textarea'), F('change', 'Что делаем иначе', 'textarea', { required: true })] },
      { type: 'doc', kind: 'pitch', title: 'Рассказ на 90 секунд (STAR)', fields: [F('context', 'Контекст в цифрах', 'textarea'), F('task', 'Моя роль и задача', 'textarea'), F('actions', 'Что делал', 'textarea'), F('result', 'Результат в метриках', 'textarea')] },
      { type: 'list', kind: 'qa', title: 'Вопросы собеседования', summary: (d) => d.question, sub: (d) => (d.answer ? 'ответ готов' : 'нет ответа'),
        fields: [F('question', 'Вопрос', 'text', { required: true }), F('answer', 'Мой ответ', 'textarea')] },
      { type: 'list', kind: 'ask', title: '5 вопросов работодателю', summary: (d) => d.question, fields: [F('question', 'Вопрос', 'text', { required: true })] },
      { type: 'list', kind: 'resume', title: 'Резюме: «знаю» → «могу показать»', summary: (d) => d.show, sub: (d) => d.know,
        fields: [F('know', 'Что я про себя знаю'), F('show', 'Что могу показать (идёт в резюме)', 'textarea', { required: true })] },
      { type: 'list', kind: 'portfolio', title: 'Портфолио: 15 артефактов', summary: (d) => `ЛЗ ${d.lab}: ${d.title}`, sub: (d) => d.url,
        fields: [F('lab', 'ЛЗ', 'number'), F('title', 'Артефакт'), F('url', 'Ссылка', 'url'), F('checked', 'Открывается в режиме инкогнито', 'bool')] },
    ],
    checks: (s) => [check(s.list('forecast').some((f) => { const d = c.deviation(f.plan, f.fact); return d && d.abs !== 0 && f.reason; }), 'Есть отклонения с причинами'),
      check(s.list('lesson').length && !s.list('lesson').some((l) => c.VAGUE_LESSON.test(l.change)), 'Уроки — изменения поведения, а не «нужно лучше»'),
      check(['context', 'task', 'actions', 'result'].every((k) => s.doc('pitch')[k]), 'Рассказ по схеме STAR'), check(s.list('qa').length >= 4 && s.list('qa').every((q) => q.answer), '4 обязательных вопроса с ответами'),
      check(s.list('ask').length >= 5, 'Пять вопросов работодателю'), check(!s.list('resume').some((r) => c.WEAK_RESUME.test(r.show)), 'В резюме нет «знаком», «изучал», «интересуюсь»'),
      check(s.list('portfolio').length >= 15 && s.list('portfolio').every((p) => p.checked), 'Все 15 артефактов проверены в режиме инкогнито')],
  },
];

export const labByN = (n) => LABS.find((l) => l.n === Number(n));
