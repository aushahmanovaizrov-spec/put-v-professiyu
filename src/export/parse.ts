/** Чтение журнала XLSX. Формулы не вычисляются: допускаются только ссылки на лист «Список» в столбце кода. */
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { SUBJECTS } from '../content';
import type { Issue, ParsedJournal } from '../domain/import';
import { DomainError } from '../domain/types';
import { col, DEMO_RE, FIRST, FLAGS, MEASURE_SHEETS, SHEETS } from './layout';

const MAX_ROWS = 1000;
type Raw = { empty: true } | { empty: false; v: string | number; f?: string };
function raw(c: ExcelJS.Cell): Raw {
  const v: any = c.value; if (v === null || v === undefined || v === '') return { empty: true };
  if (typeof v === 'object') {
    if (v instanceof Date) return { empty: false, v: v.toISOString().slice(0, 10) };
    if ('formula' in v || 'sharedFormula' in v) { let f = ''; try { f = c.formula || ''; } catch { /* сломанная общая формула */ } return { empty: false, v: '', f: f || '?' }; }
    if (v.richText) return { empty: false, v: v.richText.map((r: any) => r.text).join('') }; if (v.text !== undefined) return { empty: false, v: String(v.text?.richText ? v.text.richText.map((r: any) => r.text).join('') : v.text) }; if (v.error) return { empty: false, v: String(v.error) }; return { empty: false, v: String(v) };
  }
  if (typeof v === 'string') { const s = v.trim(); return s ? { empty: false, v: s } : { empty: true }; } if (typeof v === 'boolean') return { empty: false, v: String(v) }; return { empty: false, v };
}
const asNum = (x: string | number) => (typeof x === 'number' ? x : /^-?\d+([.,]\d+)?$/.test(x) ? Number(x.replace(',', '.')) : NaN);
/** П-7, П07 и P-07 означают один код. */
export const normCode = (s: string) => { const m = /^[ПP]\s*[-–]?\s*(\d{1,4})$/i.exec(s.trim()); return m ? 'П-' + m[1].padStart(2, '0') : s.trim(); };
const refRow = (f: string): number | null => { const s = f.replace(/\s|\$/g, '').replace(/'Список'/g, 'Список'); const m = /^=?IF\(Список!B(\d+)="","",Список!B(\d+)\)$/i.exec(s); if (m) return m[1] === m[2] ? +m[1] : null; const q = /^=?Список!B(\d+)$/i.exec(s); return q ? +q[1] : null; };
const subjectCode = (s: string) => { const k = Object.entries(SUBJECTS).find(([, n]) => n.some((x) => x.toLowerCase() === s.toLowerCase())); return k ? k[0] : s; };
async function sha(b: Uint8Array) { if (globalThis.crypto?.subtle) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as any))].map((x) => x.toString(16).padStart(2, '0')).join(''); let h = 0x811c9dc5; for (const x of b) h = Math.imul(h ^ x, 0x01000193) >>> 0; return `fnv-${h.toString(16)}-${b.length}`; }

/** В исходном журнале есть встроенная диаграмма, на которой ExcelJS останавливается. Для чтения ячеек рисунки не нужны: убираем их до разбора. */
export async function readBook(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const z = await JSZip.loadAsync(bytes); Object.keys(z.files).filter((n) => /^xl\/(drawings|charts|media|embeddings)\//.test(n)).forEach((n) => z.remove(n));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await z.generateAsync({ type: 'arraybuffer' })) as any, { ignoreNodes: ['drawing', 'legacyDrawing', 'picture'] } as any); return wb;
}
export async function parseJournal(bytes: Uint8Array, fileName: string): Promise<ParsedJournal> {
  let wb: ExcelJS.Workbook; try { wb = await readBook(bytes); } catch { throw new DomainError('import_file'); }
  const issues: Issue[] = []; const add = (level: Issue['level'], code: string, sheet: string, cell: string, value?: any) => { if (issues.length < 500) issues.push({ level, code, sheet, cell, value: value === undefined ? undefined : String(value).slice(0, 120) }); };
  const demo: string[] = []; if (/демо|demo/i.test(fileName)) demo.push(fileName); if (/демо|demo/i.test(String(wb.keywords || ''))) demo.push('keywords');
  wb.eachSheet((ws) => { const top = ws.name === SHEETS.help || ws.name === SHEETS.sum ? 60 : 2; ws.eachRow((row, n) => { if (n > top) return; row.eachCell((c) => { const r = raw(c); if (!r.empty && typeof r.v === 'string' && DEMO_RE.test(r.v)) demo.push(`${ws.name}!${c.address}`); }); }); });
  const out: ParsedJournal = { fileName, hash: await sha(bytes), demo, issues, roster: [], measures: { in: {}, mid: {}, final: {}, tsesIn: {}, tsesOut: {}, needs: {} }, activity: {} };
  const list = wb.getWorksheet(SHEETS.list); if (!list) { add('error', 'missing_sheet', SHEETS.list, '', SHEETS.list); return out; }
  const last = Math.min(list.rowCount, FIRST + MAX_ROWS - 1); const seen = new Set<string>(); let names = false;
  for (let r = FIRST; r <= last; r++) {
    const g = (c: number) => { const x = raw(list.getCell(r, c)); if (!x.empty && x.f) { add('error', 'unknown_formula', SHEETS.list, col(c) + r, x.f); return ''; } return x.empty ? '' : x.v; };
    const code = String(g(2)); const org = String(g(3)), subject = String(g(4)), exp = g(5), mentor = String(g(6)); if (!code) { if (org || subject || mentor) add('error', 'no_id', SHEETS.list, 'B' + r); continue; }
    const id = normCode(code); if (seen.has(id.toLowerCase())) add('error', 'duplicate_code', SHEETS.list, 'B' + r, code); seen.add(id.toLowerCase()); if (!/^П-\d+$/.test(id)) { if (!names) add('warning', 'names_only', SHEETS.list, 'B' + r); names = true; }
    let experience: number | null = null; if (exp !== '') { const n = asNum(exp); if (Number.isFinite(n) && n >= 0 && n <= 60) experience = n; else add('error', 'bad_experience', SHEETS.list, 'E' + r, exp); }
    out.roster.push({ row: r, code: id, org, subject: subjectCode(subject), experience, mentor });
  }
  if (!out.roster.length) add('error', 'empty', SHEETS.list, 'B' + FIRST);
  const byRow = new Map(out.roster.map((x) => [x.row, x])), byCode = new Map(out.roster.map((x) => [x.code.toLowerCase(), x]));
  /** Строка листа с баллами сопоставляется с участником по ссылке или коду, а не по порядку. */
  const target = (ws: ExcelJS.Worksheet, r: number, hasData: boolean): number | null => {
    const x = raw(ws.getCell(r, 2)); if (x.empty) { if (hasData) add('error', 'no_id', ws.name, 'B' + r); return null; }
    if (x.f) { const k = refRow(x.f); if (k === null) { if (hasData) add('error', 'unknown_formula', ws.name, 'B' + r, x.f); return null; } if (byRow.has(k)) return k; if (hasData) add('error', 'no_id', ws.name, 'B' + r); return null; }
    const m = byCode.get(normCode(String(x.v)).toLowerCase()); if (m) return m.row; if (hasData) add('error', 'id_mismatch', ws.name, 'B' + r, x.v); return null;
  };
  for (const [k, n, max] of MEASURE_SHEETS) {
    const ws = wb.getWorksheet(SHEETS[k]); if (!ws) { add('warning', 'missing_sheet', SHEETS[k], '', SHEETS[k]); continue; } const used = new Set<number>();
    for (let r = FIRST; r <= Math.min(ws.rowCount, FIRST + MAX_ROWS - 1); r++) {
      const a: Record<string, number> = {}; const empty: string[] = []; let any = false;
      for (let i = 1; i <= n; i++) { const c = i + 2, x = raw(ws.getCell(r, c)), at = col(c) + r; if (x.empty) { empty.push(at); continue; } any = true; if (x.f) { add('error', 'unknown_formula', ws.name, at, x.f); continue; } const v = asNum(x.v); if (!Number.isInteger(v) || v < 1 || v > max) { add('error', 'bad_score', ws.name, at, x.v); continue; } a[i] = v; }
      const to = target(ws, r, any); if (to === null || !any) continue; if (used.has(to)) { add('error', 'duplicate_code', ws.name, 'B' + r, byRow.get(to)!.code); continue; } used.add(to);
      if (empty.length) add('warning', 'missing', ws.name, empty[0], empty.length > 8 ? `${empty.slice(0, 8).join(', ')}… (${empty.length})` : empty.join(', ')); out.measures[k][to] = a;
    }
  }
  const ws = wb.getWorksheet(SHEETS.act); if (!ws) add('warning', 'missing_sheet', SHEETS.act, '', SHEETS.act);
  else { const used = new Set<number>(); for (let r = FIRST; r <= Math.min(ws.rowCount, FIRST + MAX_ROWS - 1); r++) {
    const a: (number | null)[] = []; for (let i = 0; i < 10; i++) { const x = raw(ws.getCell(r, i + 3)), at = col(i + 3) + r; if (x.empty) { a.push(null); continue; } if (x.f) { add('error', 'unknown_formula', ws.name, at, x.f); a.push(null); continue; } const v = asNum(x.v); const flag = FLAGS.includes(i); if (!Number.isInteger(v) || v < 0 || v > (flag ? 1 : 999)) { add('error', flag ? 'bad_flag' : 'bad_int', ws.name, at, x.v); a.push(null); continue; } a.push(v); }
    const any = a.some((v) => v !== null); const to = target(ws, r, any); if (to === null || !any) continue; if (used.has(to)) { add('error', 'duplicate_code', ws.name, 'B' + r, byRow.get(to)!.code); continue; } used.add(to); out.activity[to] = a;
  } }
  return out;
}
