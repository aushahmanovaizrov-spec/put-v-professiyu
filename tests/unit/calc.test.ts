import { describe, expect, it } from 'vitest';
import * as C from '../../src/domain/calc';
import { SHAPE, type InstrumentId } from '../../src/content';
import { scores } from '../support/world';
const sumTo = (n: number, total: number, lo = 1) => { const a = Array(n).fill(lo); let r = total - n * lo; for (let i = 0; r > 0; i = (i + 1) % n) { a[i]++; r--; } return Object.fromEntries(a.map((v, i) => [i + 1, v])); };
describe('экспертная карта', () => {
  it.each([[20, 0], [30, 25], [40, 50], [50, 75], [60, 100]])('сумма %i даёт индекс %i %%', (s, ix) => { expect(C.expertResult(sumTo(20, s)).index).toBeCloseTo(ix, 10); });
  it('изменение среднего на 0,5 равно +25 п. п.', () => { const a = C.expertResult(sumTo(20, 30)), b = C.expertResult(sumTo(20, 40)); expect(b.index! - a.index!).toBeCloseTo(25, 10); });
  it('точные границы уровней: 33 и 34, 46 и 47 из 60', () => { expect([33, 34, 46, 47].map((s) => C.expertResult(sumTo(20, s)).level)).toEqual(['low', 'mid', 'mid', 'high']); expect(C.levelOf(5 / 3)).toBe('mid'); expect(C.levelOf(7 / 3)).toBe('high'); expect(C.levelOf(5 / 3 - 1e-12)).toBe('low'); });
  it('пропуск не считается нулём: итог появляется только после двадцати ответов', () => { const a: any = scores(20, 3); delete a[7]; const r = C.expertResult(a); expect(r.complete).toBe(false); expect(r.overall).toBeNull(); expect(r.index).toBeNull(); expect(r.answered).toBe(19); });
});
describe('пятибалльные анкеты', () => {
  it('границы 2,5 и 3,8 не округляются', () => { expect([2.499999, 2.5, 3.799999, 3.8].map(C.band5)).toEqual(['system', 'consult', 'consult', 'own']); expect(C.band5(null)).toBeNull(); });
  it('приоритеты: две области с наименьшим средним, равенство отмечается', () => { const by = (m: number[]) => scores(30, (i) => m[Math.floor((i - 1) / 5)]); const p = C.proposePriorities(by([3, 2, 1, 4, 5, 5]))!; expect(p.blocks).toEqual([2, 1]); expect(p.tie).toBe(false); const q = C.proposePriorities(by([4, 2, 2, 2, 5, 5]))!; expect(q.tie).toBe(true); expect(q.blocks).toHaveLength(2); expect(C.proposePriorities(by([5, 5, 5, 5, 5, 5]))!.allHigh).toBe(true); });
  it('неполная анкета не даёт приоритетов', () => { const a: any = scores(30, 3); delete a[30]; expect(C.proposePriorities(a)).toBeNull(); });
});
describe('инициатива и посещаемость', () => {
  it.each([[7, 'low'], [11, 'low'], [12, 'mid'], [16, 'mid'], [17, 'high'], [21, 'high']])('сумма %i — уровень %s', (s, l) => expect(C.initiativeTotal(sumTo(7, s as number))).toEqual({ sum: s, level: l }));
  it('без одного критерия суммы нет', () => { const a: any = scores(7, 3); delete a[1]; expect(C.initiativeTotal(a)).toBeNull(); });
  it('граница 80 %: 4 из 5 засчитано, 79 из 100 нет, без событий нужен план', () => { expect(C.attendanceCheck(4, 5).state).toBe('ok'); expect(C.attendanceCheck(8, 10).state).toBe('ok'); expect(C.attendanceCheck(79, 100).state).toBe('fail'); expect(C.attendanceCheck(0, 0).state).toBe('clarify'); });
});
describe('парная статистика', () => {
  it('совпадает с известным примером', () => { const r = C.pairedStats([[1, 2], [2, 4], [3, 4], [4, 7], [5, 6]]); expect(r.meanDiff).toBeCloseTo(1.6, 10); expect(r.sd).toBeCloseTo(0.894427, 5); expect(r.t).toBeCloseTo(4, 6); expect(r.df).toBe(4); expect(r.p).toBeCloseTo(0.016130, 4); expect(r.dz).toBeCloseTo(1.788854, 5); });
  it('одна пара и нулевой разброс не дают выдуманного t', () => { expect(C.pairedStats([[1, 2]])).toMatchObject({ t: null, reason: 'n' }); expect(C.pairedStats([[1, 2], [2, 3], [1, 2]])).toMatchObject({ t: null, reason: 'variance' }); });
});
describe('малые группы', () => {
  it('единственная скрытая ячейка не остаётся одна', () => { const h = C.suppress([12, 9, 3], 5); expect(h[2]).toBe(true); expect(h.filter(Boolean).length).toBeGreaterThan(1); expect(C.suppress([12, 9, 8], 5)).toEqual([false, false, false]); });
});
it('формы имеют нужное число пунктов', () => { const n: Record<InstrumentId, number> = { tses: 24, needs: 30, expert: 20, observation: 10, selfAnalysis: 8, surveyTeacher: 8, surveyMentor: 6, initiative: 7, leadership: 8 }; for (const k of Object.keys(n) as InstrumentId[]) expect(SHAPE[k].n, k).toBe(n[k]); });
