// Данные лабораторных с сервера и удобный доступ к ним: s.list(kind), s.doc(kind)
import { api } from '../api.js';

export function makeState(items, board = { tasks: [], events: [] }) {
  const byKind = new Map();
  for (const it of items) {
    if (!byKind.has(it.kind)) byKind.set(it.kind, []);
    byKind.get(it.kind).push(it);
  }
  return {
    items,
    raw: (kind) => byKind.get(kind) ?? [],
    list: (kind) => (byKind.get(kind) ?? []).map((i) => i.data),
    docItem: (kind) => (byKind.get(kind) ?? [])[0] ?? null,
    doc: (kind) => (byKind.get(kind) ?? [])[0]?.data ?? {},
    tasks: board.tasks, events: board.events, statuses: board.statuses,
  };
}

export async function loadLab(n, withBoard = true) {
  const [lab, board] = await Promise.all([api(`/api/labs/${n}`), withBoard ? api('/api/tasks') : null]);
  return makeState(lab.items, board ?? undefined);
}

export async function loadAll() {
  const [board, ...labs] = await Promise.all([api('/api/tasks'), ...Array.from({ length: 15 }, (_, i) => api(`/api/labs/${i + 1}`))]);
  return labs.map((l) => makeState(l.items, board));
}

export async function saveDoc(lab, kind, existing, data) {
  return existing ? api(`/api/labs/items/${existing.id}`, { method: 'PUT', body: { data } }) : api(`/api/labs/${lab}/${kind}`, { method: 'POST', body: { data } });
}
