import ExcelJS from 'exceljs';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildSeed, DEMO_TODAY } from '../../src/demo/seed';
import * as C from '../../src/domain/calc';
import { execute, project, query } from '../../src/domain/engine';
import { currentCard } from '../../src/domain/logic';
import type { Actor, State } from '../../src/domain/types';
import { pdfFile, xlsxFile, type ExportCtx } from '../../src/export';
import { setFontLoader } from '../../src/export/fonts';
import { parseJournal } from '../../src/export/parse';
import { makeJournal } from '../support/make-journal';
import { world } from '../support/world';
const act = (role: any, u: string): Actor => ({ userId: u, role, roleId: 'r-' + u, mode: 'demo', now: DEMO_TODAY + 'T10:00:00', today: DEMO_TODAY, surveyEnabled: true });
const ctx = (s: State, role: any, u: string, filters: any = {}, l: 'ru' | 'kk' = 'ru'): ExportCtx => ({ state: project(s, act(role, u)), me: { userId: u, code: s.users[u].code, role }, today: DEMO_TODAY, l, demo: true, filters, filterText: '', summary: ['methodist', 'head'].includes(role) ? query(s, act(role, u), 'summary', filters) : null });
/** Текст PDF читает внешняя программа pdftotext (poppler). */
const pdfText = (b: Uint8Array) => execFileSync('pdftotext', ['-layout', '-', '-'], { input: b }).toString();
beforeAll(() => setFontLoader(async (n) => readFileSync(`public/fonts/NotoSans-${n}.ttf`).toString('base64')));
describe('загрузка', () => {
  it('ошибка балла видна с адресом ячейки до подтверждения', async () => { const b = await makeJournal((wb) => { wb.getWorksheet('Вход')!.getCell('E5').value = 7; wb.getWorksheet('Список')!.getCell('B6').value = 'П-11'; }); const j = await parseJournal(b, 'журнал.xlsx'); expect(j.issues).toEqual(expect.arrayContaining([expect.objectContaining({ level: 'error', code: 'bad_score', sheet: 'Вход', cell: 'E5' }), expect.objectContaining({ code: 'duplicate_code', cell: 'B6' })])); const w = world(1); const { id } = w.run('meth', { type: 'import.preview', cohortId: 'c1', parsed: j }); expect(w.code(() => w.run('meth', { type: 'import.commit', id }))).toBe('import_errors'); });
  it('посторонняя формула не выполняется', async () => { const j = await parseJournal(await makeJournal((wb) => { wb.getWorksheet('Вход')!.getCell('C4').value = { formula: 'HYPERLINK("http://x")', result: 3 } as any; }), 'a.xlsx'); expect(j.issues.some((i) => i.code === 'unknown_formula' && i.cell === 'C4')).toBe(true); });
  it('исходный шаблон автора с диаграммой читается', async () => { const j = await parseJournal(new Uint8Array(readFileSync('tests/fixtures/template.xlsx')), 'a.xlsx'); expect(j.issues.map((i) => i.code)).toEqual(['empty']); });
  it('демонстрационная выгрузка распознаётся и в рабочий режим не проходит', async () => { const x = await xlsxFile(ctx(buildSeed(), 'methodist', 'u-meth')); const j = await parseJournal(x.bytes, 'Журнал.xlsx'); expect(j.demo.length).toBeGreaterThan(0); const w = world(1); expect(w.code(() => w.run('meth', { type: 'import.preview', cohortId: 'c1', parsed: j }))).toBe('import_demo'); });
});
describe('выгрузка', () => {
  it('выгруженные баллы совпадают с базой ячейка в ячейку', async () => { const s = buildSeed(); const x = await xlsxFile(ctx(s, 'methodist', 'u-meth')); const j = await parseJournal(x.bytes, 'a.xlsx'); expect(j.issues).toEqual([]); expect(j.roster).toHaveLength(30); let n = 0; for (const r of j.roster) { const t = Object.values(s.teachers).find((q) => q.code === r.code)!; for (const p of ['in', 'mid', 'final'] as const) { const c = currentCard(s, t.id, p); const a = j.measures[p][r.row] || {}; for (let i = 1; i <= 20; i++) { expect(a[i] ?? null).toBe(c?.scores[i] ?? null); n++; } } } expect(n).toBe(1800); });
  it('фильтр школы ограничивает строки', async () => { const s = buildSeed(); const org = Object.values(s.teachers)[0].orgId; const j = await parseJournal((await xlsxFile(ctx(s, 'methodist', 'u-meth', { orgId: org }))).bytes, 'a.xlsx'); expect(j.roster.map((r) => r.code).sort()).toEqual(Object.values(s.teachers).filter((t) => t.orgId === org).map((t) => t.code).sort()); });
  it('руководитель получает только сводку без строк участников', async () => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load((await xlsxFile(ctx(buildSeed(), 'head', 'u-head'))).bytes.slice().buffer as any); expect(wb.worksheets.map((w) => w.name)).toEqual(['Инструкция', 'Сводка']); const all: string[] = []; wb.eachSheet((ws) => ws.eachRow((r) => r.eachCell((c) => { all.push(String(c.value)); }))); expect(all.join(' ')).not.toMatch(/П-\d\d/); });
});
describe('сценарий П-07', () => {
  it('индексы 25, 50 и 75 % рассчитаны из баллов; исправленный замер меняет сводку и PDF', async () => {
    let s = buildSeed(); const ix = () => (['in', 'mid', 'final'] as const).map((p) => C.expertResult(currentCard(s, 't07', p)!.scores).index); expect(ix()).toEqual([25, 50, 75]); const before = query(s, act('methodist', 'u-meth'), 'summary', {}).pairs.final.index; const pdf = async () => pdfText((await pdfFile('individual', 't07', ctx(s, 'teacher', 'u-t07'))).bytes); const a = await pdf(); expect(a).toMatch(/Индекс, %\s+25,0\s+50,0\s+75,0/); expect(a).toMatch(/Демонстрация/);
    const cur = currentCard(s, 't07', 'final')!; const next: any = { ...cur.scores }; const low = Object.keys(next).filter((k) => next[k] < 3).slice(0, 4); low.forEach((k) => next[k]++); s = execute(s, act('methodist', 'u-meth'), { type: 'card.approve', teacherId: 't07', period: 'final', scores: next, notes: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, 'Уточнено'])), basis: 'Проверка', rev: cur.rev }, () => 'new-card').state;
    expect(ix()[2]).toBeCloseTo(85, 8); expect(query(s, act('methodist', 'u-meth'), 'summary', {}).pairs.final.index).toBeGreaterThan(before); const b = await pdf(); expect(b).toMatch(/Индекс, %\s+25,0\s+50,0\s+85,0/); expect(Object.values(s.cards).filter((c) => c.teacherId === 't07' && c.period === 'final')).toHaveLength(2);
  });
  it('в демоданных нет почты, телефонов и полных имён', () => { const x = JSON.stringify(buildSeed()); expect(x).not.toMatch(/[\w.]+@[\w-]+\.\w+/); expect(x).not.toMatch(/\+7\s?\(?\d{3}/); expect(Object.values(buildSeed().users).every((u) => !u.name)).toBe(true); });
  it('казахские буквы в PDF читаются', async () => { const s = buildSeed(); for (const k of ['route', 'portfolio', 'individual'] as const) { const x = pdfText((await pdfFile(k, 't07', ctx(s, 'teacher', 'u-t07', {}, 'kk'))).bytes); expect(x, k).toMatch(/[әғқңөұүһі]/); expect(x, k).not.toMatch(/[\uFFFD□⟦]/); } });
});
