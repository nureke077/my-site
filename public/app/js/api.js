// Запросы к серверу. Сессия — cookie, изменяющие запросы несут CSRF-токен.
export const state = { user: null };

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && state.user?.csrf) headers['X-CSRF-Token'] = state.user.csrf;
  const r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
  let data = null;
  try { data = await r.json(); } catch { /* пустой ответ */ }
  if (!r.ok) {
    const e = new Error(data?.error || `Ошибка ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return data;
}

// Свободное время врача — тот же расчёт, что на сайте (/api/slots)
export const slots = (vet, date, service, exclude) => api(`/api/slots?vet=${vet}&date=${date}&service=${service}${exclude ? `&exclude=${exclude}` : ''}`);

// /api/triage принимает форму (как на сайте) — отправляем форму с токеном
export async function triage(text) {
  const r = await fetch('/api/triage', { method: 'POST', body: new URLSearchParams({ _csrf: state.user.csrf, text }), credentials: 'same-origin' });
  return r.ok ? r.json() : null;
}
