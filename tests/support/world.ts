import { execute, project, query } from '../../src/domain/engine';
import { referenceData } from '../../src/domain/reference';
import { emptyState, type Actor, type Command, type State } from '../../src/domain/types';
export const scores = (n: number, v: number | ((i: number) => number)) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, typeof v === 'number' ? v : v(i + 1)]));
/** Небольшой мир: n педагогов одного набора, наставники, методист и руководитель. */
export function world(n = 6) {
  const at = '2026-09-01T09:00:00'; let s: State = emptyState(); const put = (c: keyof State, r: any) => { s[c][r.id] = { rev: 1, createdAt: at, ...r }; };
  const ref = referenceData(at); ref.instruments.forEach((r) => put('instruments', r)); ref.materials.forEach((r) => put('materials', r)); put('orgs', { id: 'o1', name: 'Школа А', nameKk: 'А мектебі', tz: 'Asia/Almaty' }); put('years', { id: 'y1', label: '2026–2027', start: '2026-08-15', end: '2027-06-15' });
  put('cohorts', { id: 'c1', name: 'Набор', yearId: 'y1', orgIds: ['o1'], thresholds: { version: '1', low: 5 / 3, high: 7 / 3 }, experienceMax: 5, smallGroup: 5 });
  const user = (id: string, role: string, x: any = {}) => { put('users', { id, code: id.toUpperCase(), name: '', locale: 'ru' }); put('roles', { id: 'r-' + id, userId: id, role, status: 'approved', orgId: 'o1', cohortIds: ['c1'], approvedAt: at, ...x }); put('consents', { id: 'k-' + id, userId: id, status: 'active' }); };
  user('meth', 'methodist'); user('head', 'head'); user('adm', 'admin'); user('m1', 'mentor'); user('m2', 'mentor'); const K = (t: string) => ({ teacherId: t, cohortId: 'c1', orgId: 'o1' });
  for (let i = 1; i <= n; i++) { user('u' + i, 'teacher'); put('teachers', { id: 't' + i, userId: 'u' + i, code: 'П-0' + i, cohortId: 'c1', orgId: 'o1', yearId: 'y1', subjects: ['history'], lang: 'ru', experience: 1, status: 'active' }); put('pairs', { id: 'p' + i, ...K('t' + i), mentorId: i === n && n > 1 ? 'm2' : 'm1', from: '2026-09-01', to: null }); }
  let k = 0; const actor = (u: string, now = '2027-05-14T10:00:00', mode: 'demo' | 'work' = 'work'): Actor => ({ userId: u, roleId: 'r-' + u, role: s.roles['r-' + u].role, mode, now, today: now.slice(0, 10), surveyEnabled: mode === 'demo' });
  return {
    get s() { return s; }, put, K, actor, view: (u: string) => project(s, actor(u)), q: (u: string, name = 'summary', p: any = {}) => query(s, actor(u), name, p), run: (u: string, cmd: Command, now?: string) => { const r = execute(s, actor(u, now), cmd, () => 'x' + ++k); s = r.state; return r.result; }, code: (f: () => any) => { try { f(); return 'ok'; } catch (e: any) { return e.code as string; } },
    card: (t: string, period: string, v: number | ((i: number) => number)) => put('cards', { id: `cd-${t}-${period}`, ...K(t), yearId: 'y1', instrument: 'expert', instrumentId: 'expert-1', period, ver: 1, scores: scores(20, v), notes: {}, current: true, thresholds: s.cohorts.c1.thresholds, date: period === 'in' ? '2026-09-10' : period === 'mid' ? '2026-12-20' : '2027-05-10' }),
  };
}
