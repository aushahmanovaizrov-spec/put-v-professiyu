/** Соответствие коллекций домена таблицам PostgreSQL. Ключи вынесены в столбцы с внешними ключами, содержание хранится в data. */
import type { Coll } from '../domain/types';
export interface Col { col: string; key: string; type: 'text' | 'integer' | 'boolean' | 'date'; ref?: string; req?: boolean }
const c = (col: string, key: string, o: Partial<Col> = {}): Col => ({ col, key, type: 'text', ...o });
const TEACHER = c('teacher_id', 'teacherId', { ref: 'teachers', req: true }), COHORT = c('cohort_id', 'cohortId', { ref: 'cohorts', req: true }), ORG = c('org_id', 'orgId', { ref: 'orgs', req: true });
const K = [TEACHER, COHORT, ORG];
const u = (col: string, key: string, req = false) => c(col, key, { ref: 'users', req });
export const TABLES: Record<Coll, { table: string; cols: Col[] }> = {
  orgs: { table: 'orgs', cols: [] }, units: { table: 'units', cols: [] }, years: { table: 'school_years', cols: [] },
  cohorts: { table: 'cohorts', cols: [c('year_id', 'yearId', { ref: 'school_years', req: true })] },
  instruments: { table: 'instruments', cols: [c('kind', 'kind', { req: true }), c('version', 'version', { type: 'integer', req: true }), c('status', 'status', { req: true })] },
  users: { table: 'users', cols: [c('code', 'code'), c('email', 'email')] },
  roles: { table: 'user_roles', cols: [u('user_id', 'userId', true), c('role', 'role', { req: true }), c('status', 'status', { req: true }), { ...ORG, req: false }, c('unit_id', 'unitId', { ref: 'units' })] },
  invites: { table: 'invites', cols: [c('code_hash', 'codeHash', { req: true }), u('used_by', 'usedBy')] },
  consents: { table: 'consents', cols: [u('user_id', 'userId', true), c('status', 'status', { req: true })] },
  teachers: { table: 'teachers', cols: [c('code', 'code', { req: true }), COHORT, ORG, u('user_id', 'userId')] },
  pairs: { table: 'mentor_pairs', cols: [...K, u('mentor_id', 'mentorId', true), c('date_from', 'from', { type: 'date', req: true }), c('date_to', 'to', { type: 'date' })] },
  responses: { table: 'responses', cols: [...K, c('instrument', 'instrument', { req: true }), c('instrument_id', 'instrumentId', { ref: 'instruments' }), c('period', 'period', { req: true }), c('status', 'status', { req: true })] },
  ratings: { table: 'expert_ratings', cols: [...K, u('rater_id', 'raterId', true), c('period', 'period', { req: true }), c('status', 'status', { req: true })] },
  cards: { table: 'approved_cards', cols: [...K, c('year_id', 'yearId', { ref: 'school_years', req: true }), c('instrument', 'instrument', { req: true }), c('period', 'period', { req: true }), c('ver', 'ver', { type: 'integer', req: true }), c('current', 'current', { type: 'boolean', req: true })] },
  routes: { table: 'routes', cols: K }, routeVersions: { table: 'route_versions', cols: K },
  tasks: { table: 'tasks', cols: [...K, c('status', 'status', { req: true }), c('due', 'due', { type: 'date' })] },
  events: { table: 'events', cols: [COHORT, { ...ORG, req: false }, u('host_id', 'hostId'), c('status', 'status', { req: true })] },
  observations: { table: 'observations', cols: [...K, u('observer_id', 'observerId', true), c('status', 'status', { req: true })] },
  selfAnalyses: { table: 'self_analyses', cols: K }, diary: { table: 'diary_entries', cols: [...K, u('shared_with', 'sharedWith')] },
  surveyBallots: { table: 'survey_ballots', cols: [u('user_id', 'userId', true), COHORT, c('kind', 'kind', { req: true })] },
  surveyAnswers: { table: 'survey_answers', cols: [COHORT, c('kind', 'kind', { req: true })] },
  initiatives: { table: 'initiatives', cols: [COHORT, ORG, c('status', 'status', { req: true })] },
  leadership: { table: 'leadership_cards', cols: K }, portfolios: { table: 'portfolios', cols: K },
  materials: { table: 'materials', cols: [c('status', 'status', { req: true })] },
  savedMaterials: { table: 'saved_materials', cols: [u('user_id', 'userId', true), c('material_id', 'materialId', { ref: 'materials', req: true })] },
  assignments: { table: 'assignments', cols: [u('by_id', 'byId', true), u('assignee_id', 'assigneeId'), c('status', 'status', { req: true })] },
  notifications: { table: 'notifications', cols: [u('user_id', 'userId', true)] },
  files: { table: 'files', cols: [u('owner_id', 'ownerId', true), { ...COHORT, req: false }] },
  importBatches: { table: 'import_batches', cols: [COHORT, c('status', 'status', { req: true })] },
  importedActivity: { table: 'imported_activity', cols: K }, completions: { table: 'completions', cols: K },
  audit: { table: 'audit_log', cols: [u('user_id', 'userId'), c('action', 'action', { req: true }), c('at', 'at', { req: true })] },
};
/** Порядок не важен: внешние ключи проверяются в конце транзакции. */
export function createSql(): string {
  const o = Object.values(TABLES); const out = o.map(({ table, cols }) => `create table ${table} (\n  id text primary key,\n  rev integer not null check (rev > 0),\n${cols.map((x) => `  ${x.col} ${x.type}${x.req ? ' not null' : ''},\n`).join('')}  data jsonb not null,\n  created_at timestamptz not null default now(),\n  updated_at timestamptz not null default now()\n);`);
  for (const { table, cols } of o) for (const x of cols) {
    if (x.ref) out.push(`alter table ${table} add constraint ${table}_${x.col}_fk foreign key (${x.col}) references ${x.ref} (id) deferrable initially deferred;`);
    if (/_id$|_by$|_with$/.test(x.col)) out.push(`create index ${table}_${x.col}_ix on ${table} (${x.col});`);
  }
  return out.join('\n');
}
