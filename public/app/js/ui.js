// Общие элементы интерфейса: экранирование, формы, шторки, уведомления.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = (n) => `${Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/\s/g, ' ')} ₸`;
export const fmt = (n, d = 1) => (n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('ru-RU', { maximumFractionDigits: d }).replace(/\s/g, ' '));
export const pct = (x, d = 0) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(d)}%`);

const root = () => document.getElementById('app');

export function toast(text, bad = false) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = `toast${bad ? ' bad' : ''}`;
  t.setAttribute('role', 'status');
  t.textContent = text;
  root().append(t);
  setTimeout(() => t.remove(), 2600);
}

// Поле формы по описанию из schema.js
export function field(f, value) {
  const v = value ?? '';
  const id = `f_${f.k.replace(/\W/g, '_')}`;
  if (f.type === 'bool') {
    return `<label class="check"><input type="checkbox" name="${esc(f.k)}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
  }
  let input;
  if (f.type === 'textarea') input = `<textarea id="${id}" name="${esc(f.k)}" ${f.required ? 'required' : ''}>${esc(v)}</textarea>`;
  else if (f.type === 'select') input = `<select id="${id}" name="${esc(f.k)}">${['', ...f.options.filter((o) => o !== '')].map((o) => `<option${String(o) === String(v) ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else input = `<input id="${id}" name="${esc(f.k)}" type="${f.type === 'number' ? 'text' : f.type}" ${f.type === 'number' ? 'inputmode="decimal"' : ''} value="${esc(v)}" ${f.required ? 'required' : ''}>`;
  return `<label class="field" for="${id}"><span>${esc(f.label)}${f.required ? ' *' : ''}</span>${input}</label>`;
}

export function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.k];
    if (!el) continue;
    out[f.k] = f.type === 'bool' ? el.checked : el.value.trim();
  }
  return out;
}

// Нижняя шторка с формой. onSave(data) → true закрывает шторку.
export function sheet(title, html, { onSubmit, onOpen } = {}) {
  close();
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  const s = document.createElement('div');
  s.className = 'sheet';
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-label', title);
  s.innerHTML = `<div class="grab"></div><h2>${esc(title)}</h2>${html}`;
  bg.addEventListener('click', close);
  root().append(bg, s);
  const form = s.querySelector('form');
  if (form && onSubmit) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('[type=submit]');
      if (btn) btn.disabled = true;
      try { if (await onSubmit(form)) close(); } catch (err) { toast(err.message, true); } finally { if (btn) btn.disabled = false; }
    });
  }
  onOpen?.(s);
  s.querySelector('input,select,textarea')?.focus({ preventScroll: true });
  return s;
}
export function close() {
  document.querySelectorAll('.sheet, .sheet-bg').forEach((e) => e.remove());
}

export const confirmAsk = (text) => window.confirm(text);
