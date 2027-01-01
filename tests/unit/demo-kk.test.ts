import { expect, it } from 'vitest';
import { localize } from '../../src/demo/kk';
import { buildSeed } from '../../src/demo/seed';
const texts = (x: any, out = new Set<string>()): Set<string> => { if (typeof x === 'string') out.add(x); else if (x && typeof x === 'object') Object.values(x).forEach((y) => texts(y, out)); return out; };
const { instruments: _i, materials: _m, orgs: _o, units: _u, ...seed } = buildSeed() as any;
it('у каждого русского текста демонабора есть казахский вариант', () => { expect([...texts(seed)].filter((x) => /[а-яё]{3}/i.test(x) && !/[әғқңөұүһі]/i.test(x) && x !== 'Автор' && localize(x, 'kk') === x)).toEqual([]); });
it('обратный перевод возвращает русский набор, текст посетителя не меняется', () => { expect(localize(localize(seed, 'kk'), 'ru')).toEqual(localize(seed, 'ru')); expect(localize({ text: 'Моя запись о встрече' }, 'kk')).toEqual({ text: 'Моя запись о встрече' }); });
