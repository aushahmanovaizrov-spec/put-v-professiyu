/** Графики в виде строк SVG: одна реализация для экрана и для PDF. Подписи — цветом текста, серии подписаны и дублированы таблицей. */
import { fixed, fmtNum, type T } from '../i18n';
import type { Locale } from '../content';
export const PERIOD_COLORS = { in: '#8CC7C0', mid: '#2F958B', final: '#0A4F49' } as const;
export const LEVEL_COLORS = { low: '#D98A0B', mid: '#2F958B', high: '#142B40' } as const;
const INK = '#142B40', MUTE = '#4A5D6E', GRID = '#DDE4EA', FONT = 'NotoSans, "Noto Sans Variable", "Noto Sans", sans-serif';
const e = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const txt = (x: number, y: number, s: string, o: { size?: number; fill?: string; anchor?: string; bold?: boolean } = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family='${FONT}' font-size="${o.size || 14}" fill="${o.fill || INK}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.bold ? ' font-weight="700"' : ''}>${e(s)}</text>`;
const open = (w: number, h: number, title: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${e(title)}">`;
const bar = (x: number, y: number, w: number, h: number, fill: string, tip: string) => `<path d="M${x} ${y}h${Math.max(0, w - 4).toFixed(1)}q4 0 4 4v${h - 8}q0 4 -4 4h-${Math.max(0, w - 4).toFixed(1)}z" fill="${fill}"><title>${e(tip)}</title></path>`;
export interface Series { name: string; color: string; values: (number | null)[] }

export function legend(series: { name: string; color: string }[], w: number, y = 14) { let x = 0, row = 0, s = ''; for (const q of series) { const len = q.name.length * 7.6 + 30; if (x + len > w && x > 0) { x = 0; row++; } s += `<rect x="${x}" y="${y - 11 + row * 22}" width="12" height="12" rx="3" fill="${q.color}"/>` + txt(x + 18, y + row * 22, q.name, { size: 13, fill: MUTE }); x += len; } return { svg: s, h: (row + 1) * 22 }; }

/** Группы горизонтальных столбцов 0–100 % */
export function groupedBars(title: string, labels: string[], series: Series[], w: number, none: string): string {
  const lg = legend(series, w); const bh = 14, gap = 3, head = 22, block = head + series.length * (bh + gap) + 12; const h = lg.h + labels.length * block + 24; const plot = w - 64; let s = open(w, h, title) + lg.svg;
  [0, 25, 50, 75, 100].forEach((g) => { const x = (g / 100) * plot; s += `<line x1="${x}" x2="${x}" y1="${lg.h + 4}" y2="${h - 20}" stroke="${GRID}"/>` + txt(x, h - 5, String(g), { size: 12, fill: MUTE, anchor: g === 0 ? 'start' : 'middle' }); });
  labels.forEach((l, i) => { const y = lg.h + i * block; s += `<rect x="0" y="${y + 4}" width="${Math.min(plot, l.length * 8 + 8)}" height="18" fill="#fff"/>` + txt(0, y + 18, l, { bold: true }); series.forEach((q, j) => { const v = q.values[i], by = y + head + 3 + j * (bh + gap); if (v === null || v === undefined) s += txt(0, by + 12, `${q.name}: ${none}`, { size: 12, fill: MUTE }); else { const bw = Math.max(3, (v / 100) * plot); s += bar(0, by, bw, bh, q.color, `${l}. ${q.name}: ${fixed(v, 1)} %`) + txt(bw + 6, by + 12, `${fixed(v, 1)} %`, { size: 12 }); } }); }); return s + '</svg>';
}
/** Распределение по уровням: доли внутри периода, подписи — число участников. */
export function stackedLevels(title: string, rows: { label: string; n: number; parts: { name: string; color: string; value: number | null }[]; hidden?: boolean }[], w: number, hiddenText: string, masked: string): string {
  const lg = legend(rows[0].parts, w); const h = lg.h + rows.length * 58; let s = open(w, h, title) + lg.svg;
  rows.forEach((r, i) => { const y = lg.h + i * 58; s += txt(0, y + 18, `${r.label}, n = ${r.n}`, { bold: true }); const vis = r.parts.every((p) => p.value !== null); if (r.hidden || !r.n) { s += txt(0, y + 42, hiddenText, { size: 13, fill: MUTE }); return; }
    if (!vis) { s += txt(0, y + 42, r.parts.map((p) => `${p.name}: ${p.value === null ? masked : p.value}`).join(' · '), { size: 13, fill: MUTE }); return; }
    let x = 0; r.parts.forEach((p) => { if (!p.value) return; const bw = (p.value / r.n) * w; s += `<rect x="${x.toFixed(1)}" y="${y + 26}" width="${Math.max(2, bw - 2).toFixed(1)}" height="22" rx="3" fill="${p.color}"><title>${e(`${r.label}. ${p.name}: ${p.value} (${fixed((p.value / r.n) * 100, 1)} %)`)}</title></rect>`; if (bw > 26) s += txt(x + bw / 2 - 1, y + 42, String(p.value), { size: 13, fill: p.color === LEVEL_COLORS.low ? INK : '#fff', anchor: 'middle', bold: true }); x += bw; }); });
  return s + '</svg>';
}
export function hbars(title: string, rows: { label: string; value: number | null }[], w: number, l: Locale, masked: string, color = '#087C72'): string {
  const max = Math.max(1, ...rows.map((r) => r.value || 0)); const h = rows.length * 44 + 4; let s = open(w, h, title); rows.forEach((r, i) => { const y = i * 44; s += txt(0, y + 15, r.label); if (r.value === null) s += txt(0, y + 34, masked, { size: 13, fill: MUTE }); else { const bw = Math.max(r.value ? 4 : 0, (r.value / max) * (w - 60)); s += (r.value ? bar(0, y + 21, bw, 14, color, `${r.label}: ${fmtNum(r.value, l, 2)}`) : '') + txt(bw + 6, y + 33, fmtNum(r.value, l, 2), { size: 13, bold: true }); } }); return s + '</svg>';
}
/** Линия по замерам. Отсутствующие наблюдения не соединяются. */
export function line(title: string, pts: { label: string; sub: string; value: number | null }[], w: number, none: string): string {
  const h = 210, L = 34, R = 34, T0 = 26, B = 46; const X = (i: number) => L + (pts.length === 1 ? (w - L - R) / 2 : (i * (w - L - R)) / (pts.length - 1)), Y = (v: number) => T0 + (1 - v / 100) * (h - T0 - B); let s = open(w, h, title);
  [0, 50, 100].forEach((g) => { s += `<line x1="${L}" x2="${w - R}" y1="${Y(g)}" y2="${Y(g)}" stroke="${GRID}"/>` + txt(L - 6, Y(g) + 4, String(g), { size: 12, fill: MUTE, anchor: 'end' }); });
  for (let i = 1; i < pts.length; i++) if (pts[i].value !== null && pts[i - 1].value !== null) s += `<line x1="${X(i - 1)}" y1="${Y(pts[i - 1].value!)}" x2="${X(i)}" y2="${Y(pts[i].value!)}" stroke="#087C72" stroke-width="2"/>`;
  pts.forEach((p, i) => { const a = i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'; const x = i === 0 ? X(i) - 20 : i === pts.length - 1 ? X(i) + 20 : X(i); s += txt(x, h - 24, p.label, { size: 13, bold: true, anchor: a }) + txt(x, h - 7, p.value === null ? none : p.sub, { size: 12, fill: MUTE, anchor: a }); if (p.value !== null) s += `<circle cx="${X(i)}" cy="${Y(p.value)}" r="6" fill="#087C72" stroke="#fff" stroke-width="2"><title>${e(`${p.label}: ${fixed(p.value, 1)} %`)}</title></circle>` + txt(X(i), Y(p.value) - 12, `${fixed(p.value, p.value % 1 ? 1 : 0)} %`, { size: 14, bold: true, anchor: 'middle' }); }); return s + '</svg>';
}
export type { T };
