import { describe, expect, it } from 'vitest';
import { CONTENT, SHAPE, type InstrumentId } from '../../src/content';
import { DICT, fixed, makeT, signed } from '../../src/i18n';
// @ts-expect-error сценарий без типов
import { usedKeys } from '../../scripts/i18n-keys.mjs';
const base = (k: string) => k.replace(/\.(one|few|many|other)$/, '');
describe('словари', () => {
  it('наборы ключей RU и KK совпадают', () => { const a = new Set(Object.keys(DICT.ru).map(base)), b = new Set(Object.keys(DICT.kk).map(base)); expect([...a].filter((k) => !b.has(k))).toEqual([]); expect([...b].filter((k) => !a.has(k))).toEqual([]); });
  it('все ключи из интерфейса переведены', () => { const have = (l: 'ru' | 'kk', k: string) => k in DICT[l] || `${k}.other` in DICT[l] || `${k}.many` in DICT[l]; for (const l of ['ru', 'kk'] as const) expect(usedKeys().keys.filter((k: string) => !have(l, k))).toEqual([]); });
  it('подстановки одинаковы', () => { const v = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(); for (const [k, s] of Object.entries(DICT.ru)) { const x = DICT.kk[k] ?? DICT.kk[base(k) + '.other']; expect(v(x), k).toBe(v(s)); } });
  it('казахские строки не остались русскими', () => { const same = Object.keys(DICT.ru).filter((k) => DICT.kk[k] === DICT.ru[k] && /[а-яё]{4,}\s+[а-яё]{4,}/i.test(DICT.ru[k])); expect(same).toEqual([]); });
});
describe('формы', () => {
  it.each(['ru', 'kk'] as const)('%s: у каждого пункта есть текст', (l) => { for (const k of Object.keys(SHAPE) as InstrumentId[]) { expect(CONTENT[l][k].items, k).toHaveLength(SHAPE[k].n); expect(CONTENT[l][k].items.every((x) => x.trim().length > 3), k).toBe(true); } });
  it('в казахских пунктах есть казахские буквы', () => { for (const k of Object.keys(SHAPE) as InstrumentId[]) expect(CONTENT.kk[k].items.filter((x) => !/[әғқңөұүһі]/i.test(x)), k).toEqual([]); });
});
it('множественное число', () => { const ru = makeT('ru'); expect([1, 2, 5, 11, 21].map((n) => ru('people', { n }))).toEqual(['1 участник', '2 участника', '5 участников', '11 участников', '21 участник']); });
it('числа и знак', () => { expect(fixed(1.005, 1)).toBe('1,0'); expect(signed(25, 1)).toBe('+25,0'); expect(signed(-0.5)).toBe('−0,50'); expect(signed(0)).toBe('0,00'); expect(fixed(null)).toBe('—'); });
