/**
 * Единый модуль вычислений. Используется экранами, отчётами PDF/XLSX, импортом и тестами.
 * Правило: пропуск (null/undefined) никогда не превращается в ноль. Округление — только при показе.
 */
import { SHAPE, type InstrumentId } from '../content';

export type Answers = Record<string, number | null | undefined>;
export type Level = 'low' | 'mid' | 'high';
export interface Thresholds { version: string; low: number; high: number }
export const DEFAULT_THRESHOLDS: Thresholds = { version: '1', low: 5 / 3, high: 7 / 3 };
export const BAND5 = { system: 2.5, own: 3.8 };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const mean = (a: number[]): number | null => (a.length ? sum(a) / a.length : null);

export function vector(inst: InstrumentId, a: Answers): (number | null)[] {
  return Array.from({ length: SHAPE[inst].n }, (_, i) => { const v = a[i + 1]; return num(v) ? v : null; });
}
export const answeredCount = (inst: InstrumentId, a: Answers) => vector(inst, a).filter((v) => v !== null).length;
export const isComplete = (inst: InstrumentId, a: Answers) => answeredCount(inst, a) === SHAPE[inst].n;

/** Среднее блока считается только для полностью заполненного блока. */
export function blockMeans(inst: InstrumentId, a: Answers): (number | null)[] {
  const { n, per } = SHAPE[inst]; const v = vector(inst, a); const out: (number | null)[] = [];
  for (let i = 0; i < n; i += per) { const part = v.slice(i, i + per); out.push(part.every(num) ? sum(part as number[]) / per : null); }
  return out;
}
export function overallMean(inst: InstrumentId, a: Answers): number | null {
  const v = vector(inst, a); return v.every(num) ? sum(v as number[]) / v.length : null;
}

export type Band = 'system' | 'consult' | 'own';
export const band5 = (x: number | null): Band | null => (x === null ? null : x < BAND5.system ? 'system' : x < BAND5.own ? 'consult' : 'own');

export interface Priorities { blocks: [number, number]; tie: boolean; allHigh: boolean; means: number[] }
/** Два разных блока с минимальными средними; при равенстве — исходный порядок блоков. */
export function proposePriorities(a: Answers): Priorities | null {
  const m = blockMeans('needs', a); if (!m.every(num)) return null;
  const means = m as number[];
  const order = means.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  const second = order[1][0];
  // Равенство важно, если оно влияет на выбор: значение второго места повторяется за пределами пары.
  const tie = order.length > 2 && order[2][0] === second || order[0][0] === second;
  return { blocks: [order[0][1], order[1][1]], tie, allHigh: means.every((v) => v >= BAND5.own), means };
}

export const levelOf = (x: number | null, t: Thresholds = DEFAULT_THRESHOLDS): Level | null => (x === null ? null : x < t.low ? 'low' : x < t.high ? 'mid' : 'high');
/** Индекс развития, %: (балл − 1) / 2 × 100 */
export const index3 = (x: number | null): number | null => (x === null ? null : ((x - 1) / 2) * 100);

export interface ExpertResult { criteria: (number | null)[]; overall: number | null; index: number | null; level: Level | null; answered: number; complete: boolean }
export function expertResult(a: Answers, t: Thresholds = DEFAULT_THRESHOLDS): ExpertResult {
  const criteria = blockMeans('expert', a);
  const overall = criteria.every(num) ? sum(criteria as number[]) / 5 : null;
  const answered = answeredCount('expert', a);
  return { criteria, overall, index: index3(overall), level: levelOf(overall, t), answered, complete: overall !== null };
}

export type Trend = 'up' | 'same' | 'down';
export const trend = (d: number | null): Trend | null => (d === null ? null : d > 1e-9 ? 'up' : d < -1e-9 ? 'down' : 'same');
export const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : b - a);

export function observationTotal(a: Answers) { const m = overallMean('observation', a); return m === null ? null : { sum: sum(vector('observation', a) as number[]), mean: m }; }
export function initiativeTotal(a: Answers): { sum: number; level: Level } | null {
  const v = vector('initiative', a); if (!v.every(num)) return null;
  const s = sum(v as number[]); return { sum: s, level: s <= 11 ? 'low' : s <= 16 ? 'mid' : 'high' };
}
/** Для карты готовности к лидерству методика задаёт границы 1,67 и 2,33 (включительно снизу). */
export const LEADERSHIP_THRESHOLDS: Thresholds = { version: 'leadership-1', low: 1.67, high: 2.33 };
export function leadershipResult(a: Answers) { const m = overallMean('leadership', a); return m === null ? null : { mean: m, level: levelOf(m, LEADERSHIP_THRESHOLDS)! }; }

export type AttendanceCheck = { state: 'ok' | 'fail' | 'clarify'; attended: number; required: number };
export function attendanceCheck(attended: number, required: number): AttendanceCheck {
  if (required === 0) return { state: 'clarify', attended, required };
  return { state: attended * 100 >= required * 80 ? 'ok' : 'fail', attended, required };
}

// ---------- Парная статистика ----------
function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015;
  for (const k of c) s += k / ++y; return -t + Math.log((2.5066282746310005 * s) / x);
}
function betacf(a: number, b: number, x: number): number {
  const E = 1e-15, F = 1e-300; let c = 1, d = 1 - ((a + b) * x) / (a + 1); if (Math.abs(d) < F) d = F; d = 1 / d; let h = d;
  for (let m = 1; m <= 500; m++) {
    const m2 = 2 * m; let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < E) break;
  }
  return h;
}
export function betai(a: number, b: number, x: number): number {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
export const tTwoSided = (t: number, df: number) => betai(df / 2, 0.5, df / (df + t * t));

export interface PairedStats { n: number; meanDiff: number | null; sd: number | null; t: number | null; df: number | null; p: number | null; dz: number | null; reason: null | 'n' | 'variance' }
export function pairedStats(pairs: [number, number][]): PairedStats {
  const n = pairs.length; const d = pairs.map(([a, b]) => b - a); const m = mean(d);
  if (n < 2) return { n, meanDiff: m, sd: null, t: null, df: null, p: null, dz: null, reason: 'n' };
  const sd = Math.sqrt(sum(d.map((x) => (x - m!) ** 2)) / (n - 1));
  if (sd < 1e-12) return { n, meanDiff: m, sd: 0, t: null, df: n - 1, p: null, dz: null, reason: 'variance' };
  const t = m! / (sd / Math.sqrt(n));
  return { n, meanDiff: m, sd, t, df: n - 1, p: tTwoSided(t, n - 1), dz: m! / sd, reason: null };
}

// ---------- Подавление малых групп ----------
/**
 * Для разбиения группы на ячейки возвращает маску скрытых ячеек.
 * Скрываются ячейки 1…k−1 и дополнительно наименьшие соседние, пока скрытое нельзя восстановить вычитанием из итога.
 */
export function suppress(cells: number[], k: number): boolean[] {
  const hide = cells.map((c) => c > 0 && c < k);
  if (!hide.some(Boolean)) return hide;
  const hidden = () => cells.reduce((s, c, i) => s + (hide[i] ? c : 0), 0);
  const cnt = () => hide.filter(Boolean).length;
  while (cnt() < 2 || hidden() < k) {
    let best = -1; cells.forEach((c, i) => { if (!hide[i] && c > 0 && (best < 0 || c < cells[best])) best = i; });
    if (best < 0) return cells.map(() => true);
    hide[best] = true;
  }
  return hide;
}
