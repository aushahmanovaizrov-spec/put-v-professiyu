/** Чтение и запись состояния. Загружаются только наборы, доступные роли; итоговую границу проводит проекция домена. */
import { DomainError, emptyState, type Coll, type Rec, type Role, type State } from '../domain/types';
import type { Tx } from '../domain/tx';
import type { Client } from './db';
import { TABLES } from './schema';

const read = async (q: Client, s: State, c: Coll, where = '', args: any[] = []) => { const r = await q.query(`select data from ${TABLES[c].table} ${where}`, args); for (const x of r.rows) s[c][x.data.id] = x.data as Rec; };
const SHARED: Coll[] = ['orgs', 'units', 'years', 'cohorts', 'instruments', 'users', 'roles', 'teachers', 'pairs', 'materials'];
const BY_COHORT: Coll[] = ['responses', 'ratings', 'cards', 'routes', 'routeVersions', 'tasks', 'events', 'observations', 'selfAnalyses', 'initiatives', 'leadership', 'portfolios', 'files', 'importedActivity', 'completions', 'surveyBallots', 'surveyAnswers'];

export function pickRole(s: State, userId: string, wanted?: string | null): Rec | null {
  const mine = Object.values(s.roles).filter((r) => r.userId === userId && r.status === 'approved'); return mine.find((r) => r.id === wanted) || mine.sort((a, b) => (String(a.approvedAt) < String(b.approvedAt) ? 1 : -1))[0] || null;
}
export async function loadState(q: Client, userId: string, wantedRole?: string | null, need: { invites?: boolean; cardsOf?: string } = {}): Promise<{ s: State; role: Rec | null }> {
  const s = emptyState(); for (const c of SHARED) await read(q, s, c);
  const role = pickRole(s, userId, wantedRole); const R = (role?.role || null) as Role | null; const admin = R === 'admin';
  await read(q, s, 'consents', ...(admin ? [] : ['where user_id = $1', [userId]]) as [string?, any[]?]);
  await read(q, s, 'notifications', 'where user_id = $1 order by created_at desc limit 300', [userId]); await read(q, s, 'savedMaterials', 'where user_id = $1', [userId]);
  if (admin || need.invites) await read(q, s, 'invites');
  if (admin) { await read(q, s, 'audit', 'order by at desc limit 500'); if (need.cardsOf) await read(q, s, 'cards', 'where cohort_id = $1 limit 1', [need.cardsOf]); }
  if (!R || admin) return { s, role };
  const ts = Object.values(s.teachers); const ids = new Set<string>();
  if (R === 'teacher') ts.filter((t) => t.userId === userId).forEach((t) => ids.add(t.cohortId));
  if (R === 'mentor') Object.values(s.pairs).filter((p) => p.mentorId === userId).forEach((p) => ids.add(p.cohortId));
  if (R === 'methodist') (role!.cohortIds || []).forEach((x: string) => ids.add(x));
  if (R === 'head') { const orgs = new Set<string>(role!.unitId ? s.units[role!.unitId]?.orgIds || [] : [role!.orgId]); ts.filter((t) => orgs.has(t.orgId)).forEach((t) => ids.add(t.cohortId)); }
  const cohorts = [[...ids]]; for (const c of BY_COHORT) await read(q, s, c, 'where cohort_id = any($1)', cohorts);
  if (R === 'teacher' || R === 'mentor') await read(q, s, 'diary', 'where cohort_id = any($1)', cohorts); // методист и руководитель дневники не читают совсем
  if (R === 'teacher') await read(q, s, 'notifications', "where data->'ref'->>'type' = 'diary' and data->'ref'->>'id' = any($1)", [Object.values(s.diary).filter((d) => s.teachers[d.teacherId]?.userId === userId).map((d) => d.id)]); // закрывая запись, педагог убирает и уведомление о ней
  if (R === 'methodist') await read(q, s, 'importBatches', 'where cohort_id = any($1)', cohorts);
  await read(q, s, 'assignments', 'where by_id = $1 or assignee_id = $1', [userId]);
  const refs = new Set<string>(); [...Object.values(s.tasks), ...Object.values(s.initiatives)].forEach((r) => (r.versions || []).forEach((v: any) => (v.files || []).forEach((f: string) => refs.add(f)))); Object.values(s.observations).forEach((o) => (o.replyFiles || []).forEach((f: string) => refs.add(f)));
  await read(q, s, 'files', 'where owner_id = $1 or id = any($2)', [userId, [...refs]]); return { s, role };
}
const cells = (coll: Coll, r: Rec) => TABLES[coll].cols.map((c) => (r[c.key] === undefined || r[c.key] === '' ? null : r[c.key]));
export async function insertRec(q: Client, coll: Coll, r: Rec, onConflict = '') {
  const { table, cols } = TABLES[coll]; const vals = [r.id, r.rev, JSON.stringify(r), ...cells(coll, r)];
  return q.query(`insert into ${table} (id, rev, data${cols.map((c) => ', ' + c.col).join('')}) values (${vals.map((_, i) => '$' + (i + 1)).join(', ')}) ${onConflict}`, vals);
}
/** Сохраняет изменения одной операции. Ревизия сверяется построчно: чужая правка между чтением и записью отменяет транзакцию. */
export async function persist(q: Client, t: Tx) {
  const all = [...t.changed.values()]; const stale = () => new DomainError('stale', {}, 409);
  for (const x of all) if (!x.rec && x.before) { const r = await q.query(`delete from ${TABLES[x.coll].table} where id = $1 and rev = $2`, [x.id, x.before.rev]); if (r.rowCount !== 1) throw stale(); }
  for (const x of all) if (x.rec && x.before) {
    const { table, cols } = TABLES[x.coll]; const vals = [x.id, x.before.rev, x.rec.rev, JSON.stringify(x.rec), ...cells(x.coll, x.rec)];
    const r = await q.query(`update ${table} set rev = $3, data = $4, updated_at = now()${cols.map((c, i) => `, ${c.col} = $${i + 5}`).join('')} where id = $1 and rev = $2`, vals); if (r.rowCount !== 1) throw stale();
  }
  for (const x of all) if (x.rec && !x.before) await insertRec(q, x.coll, x.rec);
}
