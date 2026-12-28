import ru from './ru.json';
import kk from './kk.json';
import type { Locale } from '../content';
export const DICT: Record<Locale, Record<string, string>> = { ru, kk };
export type T = (key: string, params?: Record<string, any>) => string;
/** Множественное число: ключи key.one / key.few / key.many для русского, key.other для казахского (после числительного форма не меняется). */
const plural = (l: Locale, n: number) => { if (l === 'kk') return 'other'; const a = Math.abs(n) % 100, b = a % 10; return Number.isInteger(n) ? (a > 10 && a < 20 ? 'many' : b === 1 ? 'one' : b > 1 && b < 5 ? 'few' : 'many') : 'few'; };
export function makeT(l: Locale): T {
  const d = DICT[l];
  return (key, p) => {
    let s = d[key]; if (s === undefined && p && typeof p.n === 'number') s = d[`${key}.${plural(l, p.n)}`]; if (s === undefined) s = `⟦${key}⟧`;
    return p ? s.replace(/\{(\w+)\}/g, (_, k) => (p[k] === undefined || p[k] === null ? '' : typeof p[k] === 'number' ? fmtNum(p[k], l, 2) : String(p[k]))) : s;
  };
}
export function fmtNum(x: number | null | undefined, _l: Locale, digits = 0): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—'; const f = Number(x.toFixed(digits)); const [a, b] = String(Math.abs(f)).split('.'); return (f < 0 ? '−' : '') + a.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + (b ? ',' + b : '');
}
export const fixed = (x: number | null | undefined, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : (x < 0 ? '−' : '') + Math.abs(x).toFixed(d).replace('.', ','));
export const signed = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? '—' : (Number(x.toFixed(d)) > 0 ? '+' : '') + fixed(Number(x.toFixed(d)) === 0 ? 0 : x, d));
const M: Record<Locale, string[]> = { ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'], kk: ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'] };
const MN: Record<Locale, string[]> = { ru: ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], kk: ['қаң', 'ақп', 'нау', 'сәу', 'мам', 'мау', 'шіл', 'там', 'қыр', 'қаз', 'қар', 'жел'] };
export function fmtDate(d: string | null | undefined, l: Locale, long = false): string {
  if (!d) return '—'; const [y, m, x] = d.slice(0, 10).split('-').map(Number); if (!y) return '—';
  if (!long) return `${String(x).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`; return l === 'ru' ? `${x} ${M.ru[m - 1]} ${y} г.` : `${y} ж. ${x} ${M.kk[m - 1]}`;
}
export const fmtDay = (d: string, l: Locale) => { const [, m, x] = d.slice(0, 10).split('-').map(Number); return `${x} ${M[l][m - 1]}`; };
export const fmtMonth = (d: string, l: Locale) => `${MN[l][+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
export const fmtTime = (d: string | null | undefined, l: Locale) => (d ? `${fmtDate(d, l)}${d.length > 10 ? ', ' + d.slice(11, 16) : ''}` : '—');
