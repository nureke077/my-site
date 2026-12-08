// Графики на SVG без библиотек.
import { esc } from './ui.js';

const W = 340;

// Столбцы: data [{label, value, tip}]
export function bars(data, { height = 160, color = '#14a394', fmt = (v) => v } = {}) {
  if (!data.length) return '<p class="muted small">Нет данных</p>';
  const max = Math.max(...data.map((d) => d.value), 1);
  const left = 28; const bottom = 20; const plotH = height - bottom - 8; const slot = (W - left) / data.length;
  const every = Math.ceil(data.length / 8);
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img">
    ${[0, 0.5, 1].map((f) => `<line class="grid" x1="${left}" x2="${W}" y1="${8 + plotH * (1 - f)}" y2="${8 + plotH * (1 - f)}"/><text class="tick" x="${left - 4}" y="${12 + plotH * (1 - f)}" text-anchor="end">${esc(fmt(Math.round(max * f)))}</text>`).join('')}
    ${data.map((d, i) => { const h = (d.value / max) * plotH; const x = left + i * slot + 1; return `<g><title>${esc(d.tip ?? `${d.label}: ${fmt(d.value)}`)}</title>
      <rect x="${x}" y="${8 + plotH - h}" width="${Math.max(slot - 2, 1)}" height="${h}" rx="${Math.min(3, slot / 3)}" fill="${color}"/></g>
      ${i % every === 0 ? `<text class="tick" x="${x + slot / 2}" y="${height - 5}" text-anchor="middle">${esc(d.label)}</text>` : ''}`; }).join('')}
  </svg>`;
}

// Линия (например, кумулятивная кривая): points [{x, y}], y в [0..1] если share
// min — нижняя граница оси Y (по умолчанию 0); dots — точки на линии
export function line(points, { height = 170, color = '#0b7d70', yFmt = (v) => `${Math.round(v * 100)}%`, xLabel = (x) => x, marks = [], min = 0, dots = false } = {}) {
  if (!points.length) return '';
  const left = 34; const bottom = 20; const plotH = height - bottom - 8;
  const xs = points.map((p) => p.x); const minX = Math.min(...xs); const maxX = Math.max(...xs);
  const maxY = Math.max(...points.map((p) => p.y), min + 1e-9);
  const sx = (x) => left + ((x - minX) / Math.max(maxX - minX, 1)) * (W - left - 6);
  const sy = (y) => 8 + plotH - ((y - min) / (maxY - min)) * plotH;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const xt = [minX, Math.round((minX + maxX) / 2), maxX];
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img">
    ${[0, 0.5, 1].map((f) => { const v = min + (maxY - min) * f; return `<line class="grid" x1="${left}" x2="${W}" y1="${sy(v)}" y2="${sy(v)}"/><text class="tick" x="${left - 4}" y="${sy(v) + 4}" text-anchor="end">${esc(yFmt(v))}</text>`; }).join('')}
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
    ${dots ? points.map((p) => `<circle cx="${sx(p.x).toFixed(1)}" cy="${sy(p.y).toFixed(1)}" r="3.5" fill="${color}"/>`).join('') : ''}
    ${marks.map((m) => `<line x1="${sx(m.x)}" x2="${sx(m.x)}" y1="8" y2="${8 + plotH}" stroke="#cc4218" stroke-dasharray="3 3"/><text class="tick" x="${sx(m.x) + 3}" y="16" fill="#cc4218">${esc(m.label)}</text>`).join('')}
    ${xt.map((x, i) => `<text class="tick" x="${sx(x)}" y="${height - 5}" text-anchor="${['start', 'middle', 'end'][i]}">${esc(xLabel(x))}</text>`).join('')}
  </svg>`;
}

// Накопительная диаграмма потока (CFD): rows [{day, Backlog, Ready, ...}], keys снизу вверх
export function stacked(rows, keys, colors, { height = 190 } = {}) {
  if (!rows.length) return '';
  const left = 26; const bottom = 20; const plotH = height - bottom - 8;
  const totals = rows.map((r) => keys.reduce((s, k) => s + (r[k] || 0), 0));
  const max = Math.max(...totals, 1);
  const sx = (i) => left + (i / Math.max(rows.length - 1, 1)) * (W - left - 6);
  const sy = (v) => 8 + plotH - (v / max) * plotH;
  let below = rows.map(() => 0);
  const layers = keys.map((k, ki) => {
    const top = rows.map((r, i) => below[i] + (r[k] || 0));
    const path = `M${rows.map((_, i) => `${sx(i)},${sy(top[i])}`).join('L')}L${rows.map((_, i) => `${sx(rows.length - 1 - i)},${sy(below[rows.length - 1 - i])}`).join('L')}Z`;
    below = top;
    return `<path d="${path}" fill="${colors[ki]}" opacity=".9"><title>${esc(k)}</title></path>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${height}" role="img">${layers.join('')}
    <text class="tick" x="${left}" y="${height - 5}">${esc(rows[0].day.slice(5))}</text><text class="tick" x="${W - 6}" y="${height - 5}" text-anchor="end">${esc(rows.at(-1).day.slice(5))}</text>
    <text class="tick" x="${left - 4}" y="14" text-anchor="end">${max}</text></svg>
    <div class="legend">${keys.map((k, i) => `<span><i style="background:${colors[i]}"></i>${esc(k)}</span>`).join('')}</div>`;
}

// Матрица 2×2 «влияние — интерес»: points [{x 1..5, y 1..5, label}]
export function quadrant(points, { xLabel = 'Интерес', yLabel = 'Влияние' } = {}) {
  const S = 300; const pad = 26;
  const sc = (v) => pad + ((Number(v) - 1) / 4) * (S - pad * 2);
  return `<svg class="chart" viewBox="0 0 ${S} ${S}" role="img">
    <rect x="${pad}" y="${pad}" width="${S - pad * 2}" height="${S - pad * 2}" fill="#fff" stroke="#e3ecea"/>
    <line x1="${S / 2}" x2="${S / 2}" y1="${pad}" y2="${S - pad}" stroke="#e3ecea"/><line y1="${S / 2}" y2="${S / 2}" x1="${pad}" x2="${S - pad}" stroke="#e3ecea"/>
    <text class="tick" x="${S - pad - 4}" y="${pad + 12}" text-anchor="end">Управлять плотно</text>
    <text class="tick" x="${pad + 4}" y="${pad + 12}">Держать удовлетв.</text>
    <text class="tick" x="${S - pad - 4}" y="${S - pad - 6}" text-anchor="end">Информировать</text>
    <text class="tick" x="${pad + 4}" y="${S - pad - 6}">Наблюдать</text>
    <text class="tick" x="${S / 2}" y="${S - 6}" text-anchor="middle">${esc(xLabel)} →</text>
    <text class="tick" x="10" y="${S / 2}" transform="rotate(-90 10 ${S / 2})" text-anchor="middle">${esc(yLabel)} →</text>
    ${points.map((p, i) => { const x = sc(p.x) + ((i % 3) - 1) * 6; const y = S - sc(p.y) + ((i % 2) * 6 - 3); return `<g><title>${esc(p.label)}</title><circle cx="${x}" cy="${y}" r="7" fill="${p.color ?? '#14a394'}" stroke="#fff" stroke-width="2"/></g>`; }).join('')}
  </svg>`;
}
