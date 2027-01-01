/** Команды домена. Каждая проверяет роль, принадлежность записи и данные. Сервер и демоверсия вызывают один и тот же код. */
import * as C from './calc';
import { itemKey, SHAPE, type InstrumentId } from '../content';
import { activePair, mentorOf, scopeOf } from './policy';
import { activeInstrument, addDays, completionOf, currentCard, isPiloted, responseOf, thresholdsOf } from './logic';
import { ASSIGN_STATUS, deny, DIRECTIONS, DomainError, EVENT_TYPES, PERIODS, PRODUCT_TYPES, ROLES, type Command, type Period, type Rec, type Role } from './types';
import type { Tx } from './tx';
import { commitImport, previewImport, undoImport } from './import';

export type Handler = (t: Tx, p: Command) => any;
const bad = (code: string, params = {}) => new DomainError(code, params);
const str = (v: any, field: string, max = 4000, req = false): string => {
  const x = typeof v === 'string' ? v.trim() : v == null ? '' : String(v);
  if (req && !x) throw bad('required', { field }); if (x.length > max) throw bad('too_long', { field, max }); return x;
};
const date = (v: any, field: string, req = false): string | null => {
  if (!v) { if (req) throw bad('required', { field }); return null; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw bad('bad_date', { field }); return v;
};
const oneOf = <T extends string>(v: any, set: readonly T[], field: string): T => { if (!set.includes(v)) throw bad('bad_value', { field }); return v; };
const period = (v: any): Period => oneOf(v, PERIODS, 'period');
const strList = (v: any, max = 50): string[] => (Array.isArray(v) ? v : []).slice(0, max).map((x) => String(x).slice(0, 80));
export function cleanAnswers(inst: InstrumentId, a: any): C.Answers {
  const { n, max } = SHAPE[inst]; const out: C.Answers = {};
  for (const [k, v] of Object.entries(a || {})) {
    const i = Number(k); if (!Number.isInteger(i) || i < 1 || i > n) throw bad('bad_item', { item: k });
    if (v === null || v === undefined || v === '') continue;
    if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > max) throw bad('bad_score', { item: itemKey(inst, i - 1), max });
    out[i] = v as number;
  }
  return out;
}
const notesOf = (a: any, n: number) => Object.fromEntries(Object.entries(a || {}).filter(([k]) => +k >= 1 && +k <= n).map(([k, v]) => [k, str(v, 'note', 1500)]).filter(([, v]) => v));
const allow = (t: Tx, ...r: Role[]) => { if (!t.actor.role || !r.includes(t.actor.role)) throw deny(); };
const access = (t: Tx, teacherId: string): Rec => { if (!['teacher', 'mentor', 'methodist'].includes(t.actor.role || '') || !scopeOf(t.s, t.actor).teacherIds.has(teacherId)) throw deny(); return t.must('teachers', teacherId); };
const myself = (t: Tx): Rec => { allow(t, 'teacher'); const x = scopeOf(t.s, t.actor).teacher; if (!x) throw deny(); return x; };
const cohortAccess = (t: Tx, id: string): Rec => { allow(t, 'methodist'); if (!scopeOf(t.s, t.actor).cohortIds.has(id)) throw deny(); return t.must('cohorts', id); };
const mentorUser = (t: Tx, teacherId: string) => mentorOf(t.s, teacherId, t.actor.today)?.mentorId as string | undefined;
const methodistsOf = (t: Tx, cohortId: string) => t.list('roles', (r) => r.role === 'methodist' && r.status === 'approved' && (r.cohortIds || []).includes(cohortId)).map((r) => r.userId);
const keysOf = (x: Rec) => ({ teacherId: x.id, cohortId: x.cohortId, orgId: x.orgId });
/** Файлы можно приложить только свои. */
const ownFiles = (t: Tx, ids: any) => strList(ids, 5).map((id) => { const f = t.must('files', id); if (f.ownerId !== t.actor.userId) throw deny(); return id; });
const snapshotRoute = (t: Tx, r: Rec, reason: string) => t.put('routeVersions', { teacherId: r.teacherId, cohortId: r.cohortId, orgId: r.orgId, routeId: r.id, ver: r.ver || 1, reason, snapshot: { goal: r.goal, tasksText: r.tasksText, stages: r.stages, strengths: r.strengths, difficulties: r.difficulties }, at: t.actor.now, byId: t.actor.userId });

export const defaultStages = (yearStart: string) => { const y = +yearStart.slice(0, 4); return [[`${y}-08-15`, `${y}-09-30`], [`${y}-09-15`, `${y}-12-31`], [`${y + 1}-01-10`, `${y + 1}-04-10`], [`${y + 1}-04-01`, `${y + 1}-05-31`]].map(([from, to]) => ({ from, to })); };

export const handlers: Record<string, Handler> = {
  // ---------- Учётная запись ----------
  'profile.save'(t, p) {
    const u = t.must('users', t.actor.userId); const patch: any = { ...u };
    if (p.locale) patch.locale = oneOf(p.locale, ['ru', 'kk'], 'locale'); 
    t.put('users', patch);
    if (p.teacher) {
      const me = myself(t); const c = t.must('cohorts', me.cohortId); const exp = Number(p.teacher.experience);
      if (!Number.isInteger(exp) || exp < 0 || exp > (c.experienceMax ?? 5)) throw bad('experience_range', { max: c.experienceMax ?? 5 });
      t.put('teachers', { ...me, subjects: strList(p.teacher.subjects, 6), lang: oneOf(p.teacher.lang, ['ru', 'kk', 'both'], 'lang'), experience: exp, speciality: str(p.teacher.speciality, 'speciality', 200) });
    }
  },
  'consent.give'(t) { const old = t.one('consents', (c) => c.userId === t.actor.userId && c.status === 'active'); if (!old) { t.put('consents', { userId: t.actor.userId, status: 'active', version: '1', at: t.actor.now }); t.audit('consent.give', 'user', t.actor.userId); } },
  'consent.withdraw'(t, p) {
    const c = t.one('consents', (x) => x.userId === t.actor.userId && x.status === 'active'); if (!c) throw bad('not_found');
    t.put('consents', { ...c, status: 'withdraw_requested', reason: str(p.reason, 'reason', 500), requestedAt: t.actor.now });
    t.audit('consent.withdraw', 'user', t.actor.userId);
    t.list('roles', (r) => r.role === 'admin' && r.status === 'approved').forEach((r) => t.notify(r.userId, 'consent_request', { type: 'admin', id: 'consents' }));
  },
  'consent.process'(t, p) {
    allow(t, 'admin'); const c = t.must('consents', p.id); if (c.status !== 'withdraw_requested') throw bad('bad_state');
    t.put('consents', { ...c, status: 'withdrawn', processedBy: t.actor.userId, processedAt: t.actor.now, decision: str(p.decision, 'decision', 1000, true) }); t.audit('consent.process', 'user', c.userId);
  },
  'role.request'(t, p) {
    const role = oneOf(p.role, ROLES, 'role'); const org = t.must('orgs', p.orgId);
    if (t.one('roles', (r) => r.userId === t.actor.userId && r.role === role && r.orgId === org.id && ['requested', 'approved'].includes(r.status))) throw bad('duplicate');
    t.put('roles', { userId: t.actor.userId, role, orgId: org.id, status: 'requested', requestedAt: t.actor.now, comment: str(p.comment, 'comment', 500) });
    t.list('roles', (r) => r.role === 'admin' && r.status === 'approved').forEach((r) => t.notify(r.userId, 'role_request', { type: 'admin', id: 'requests' }));
  },
  'role.approve'(t, p) {
    allow(t, 'admin'); const r = t.must('roles', p.id); if (r.status !== 'requested') throw bad('bad_state');
    t.put('roles', { ...r, status: 'rejected', replaced: true });
    grantRole(t, { userId: r.userId, role: r.role, orgId: r.orgId, unitId: p.unitId || null, cohortIds: p.cohortIds, code: p.code, experience: experienceOf(t, r.role, p) }, t.actor.userId);
  },
  'role.reject'(t, p) { allow(t, 'admin'); const r = t.must('roles', p.id); if (r.status !== 'requested') throw bad('bad_state'); t.put('roles', { ...r, status: 'rejected' }); t.audit('role.reject', 'role', r.id); t.notify(r.userId, 'role_rejected', null); },
  'role.revoke'(t, p) {
    allow(t, 'admin'); const r = t.must('roles', p.id); if (r.status !== 'approved') throw bad('bad_state');
    if (r.role === 'admin' && t.list('roles', (x) => x.role === 'admin' && x.status === 'approved').length < 2) throw bad('last_admin');
    t.put('roles', { ...r, status: 'revoked', revokedAt: t.actor.now, revokedBy: t.actor.userId, reason: str(p.reason, 'reason', 500, true) }); t.audit('role.revoke', 'role', r.id, { role: r.role });
  },
  /** Учётная запись без имени и почты: роль, место работы и условный код. Логин и временный пароль выдаёт сервер. */
  'account.create'(t, p) {
    allow(t, 'admin'); const u = t.put('users', { code: '', login: str(p.login, 'login', 40) || null, locale: 'ru', createdAt: t.actor.now });
    grantRole(t, { ...scopeFor(t, p), userId: u.id }, t.actor.userId); t.audit('account.create', 'user', u.id); return { userId: u.id, code: t.must('users', u.id).code };
  },
  'role.add'(t, p) {
    allow(t, 'admin'); const u = t.must('users', p.userId); const g = scopeFor(t, p);
    if (t.one('roles', (r) => r.userId === u.id && r.role === g.role && r.status === 'approved' && (g.role === 'teacher' ? (r.cohortIds || []).includes(g.cohortIds[0]) : r.orgId === g.orgId && r.unitId === g.unitId && JSON.stringify(r.cohortIds || []) === JSON.stringify(g.cohortIds)))) throw bad('duplicate');
    grantRole(t, { ...g, userId: u.id }, t.actor.userId); return { userId: u.id, code: t.must('users', u.id).code };
  },
  /** Новый временный пароль. Человек узнаёт об этом из уведомления: доступ не меняется незаметно. */
  'account.reset'(t, p) {
    allow(t, 'admin'); const u = t.must('users', p.userId); if (u.id === t.actor.userId) throw deny(); t.audit('account.reset', 'user', u.id); t.notify(u.id, 'password_reset', null); return { userId: u.id, code: u.code };
  },
  'org.save'(t, p) {
    allow(t, 'admin'); const old = p.id ? t.must('orgs', p.id) : null; t.fresh(old, p.rev); const tz = str(p.tz || 'Asia/Almaty', 'tz', 60);
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { throw bad('bad_value', { field: 'tz' }); }
    const o = t.put('orgs', { ...old, id: old?.id, name: str(p.name, 'name', 200, true), nameKk: str(p.nameKk, 'nameKk', 200), tz }); t.audit('org.save', 'org', o.id); return { id: o.id };
  },
  'unit.save'(t, p) { allow(t, 'admin'); const ids = strList(p.orgIds); ids.forEach((i) => t.must('orgs', i)); const u = t.put('units', { ...(p.id ? t.must('units', p.id) : {}), id: p.id, name: str(p.name, 'name', 200, true), nameKk: str(p.nameKk, 'nameKk', 200), orgIds: ids }); t.audit('unit.save', 'unit', u.id); },
  'year.save'(t, p) { allow(t, 'admin'); const start = date(p.start, 'start', true)!, end = date(p.end, 'end', true)!; if (end <= start) throw bad('bad_date', { field: 'end' }); const y = t.put('years', { ...(p.id ? t.must('years', p.id) : {}), id: p.id, label: str(p.label, 'label', 20, true), start, end }); t.audit('year.save', 'year', y.id); return { id: y.id }; },
  'retention.save'(t, p) { allow(t, 'admin'); const m = Number(p.months); if (!Number.isInteger(m) || m < 1 || m > 120) throw bad('bad_value', { field: 'months' }); const o = t.must('orgs', p.orgId); t.put('orgs', { ...o, retentionMonths: m }); t.audit('retention.save', 'org', o.id, { months: m }); },
  'instrument.publish'(t, p) {
    allow(t, 'admin', 'methodist'); const cur = activeInstrument(t.s, p.kind); if (!cur) throw bad('not_found', {}); t.fresh(cur, p.rev);
    const n = SHAPE[p.kind as InstrumentId].n; if (p.items?.length !== n) throw bad('bad_items', { n });
    const items = p.items.map((x: any) => ({ ru: str(x.ru, 'ru', 400, true), kk: str(x.kk, 'kk', 400, true) }));
    t.put('instruments', { ...cur, status: 'archived' });
    const v = t.put('instruments', { id: `${p.kind}-${cur.version + 1}`, kind: p.kind, version: cur.version + 1, status: 'active', items, basis: str(p.basis, 'basis', 500, true), byId: t.actor.userId, createdAt: t.actor.now });
    t.audit('instrument.publish', 'instrument', v.id);
  },

  // ---------- Набор, пары ----------
  'cohort.save'(t, p) {
    allow(t, 'methodist', 'admin'); const old = p.id ? (t.actor.role === 'admin' ? t.must('cohorts', p.id) : cohortAccess(t, p.id)) : null; t.fresh(old, p.rev);
    const year = t.must('years', p.yearId || old?.yearId); const orgIds = strList(p.orgIds || old?.orgIds); if (!orgIds.length) throw bad('required', { field: 'org' }); orgIds.forEach((o) => t.must('orgs', o));
    if (t.actor.role === 'methodist') { const mine = scopeOf(t.s, t.actor); const own = new Set([...mine.orgIds, mine.role?.orgId]); if (!orgIds.every((o) => own.has(o))) throw deny(); }
    let thresholds = old?.thresholds || C.DEFAULT_THRESHOLDS;
    if (p.thresholds) {
      const low = Number(p.thresholds.low), high = Number(p.thresholds.high); if (!(low > 1 && low < high && high <= 3)) throw bad('bad_value', { field: 'thresholds' });
      if (Math.abs(low - thresholds.low) > 1e-9 || Math.abs(high - thresholds.high) > 1e-9) {
        if (old && t.one('cards', (c) => c.cohortId === old.id)) throw bad('thresholds_locked');
        thresholds = { version: String(Number(thresholds.version) + 1), low, high };
      }
    }
    const measures = p.measures || old?.measures || {}; PERIODS.forEach((k) => { if (measures[k]) { date(measures[k].from, 'from', true); date(measures[k].to, 'to', true); } });
    const em = Number(p.experienceMax ?? old?.experienceMax ?? 5); if (!Number.isInteger(em) || em < 0 || em > 40) throw bad('bad_value', { field: 'experienceMax' });
    const c = t.put('cohorts', { ...old, id: old?.id, name: str(p.name ?? old?.name, 'name', 200, true), yearId: year.id, orgIds, thresholds, measures, experienceMax: em, smallGroup: Math.max(5, Number(p.smallGroup ?? old?.smallGroup ?? 5) || 5), stages: p.stages || old?.stages || defaultStages(year.start), required: old?.required });
    if (!old && t.actor.role === 'methodist') { const r = t.must('roles', t.actor.roleId!); t.put('roles', { ...r, cohortIds: [...(r.cohortIds || []), c.id] }); }
    t.audit('cohort.save', 'cohort', c.id); return { id: c.id };
  },
  'teacher.add'(t, p) {
    const c = cohortAccess(t, p.cohortId); const code = str(p.code, 'code', 20, true).toUpperCase(); if (!c.orgIds.includes(p.orgId)) throw bad('bad_value', { field: 'org' });
    if (t.one('teachers', (x) => x.cohortId === c.id && x.code === code)) throw bad('duplicate'); const exp = Number(p.experience ?? 0);
    if (!Number.isInteger(exp) || exp < 0 || exp > c.experienceMax) throw bad('experience_range', { max: c.experienceMax });
    const x = t.put('teachers', { code, cohortId: c.id, orgId: p.orgId, yearId: c.yearId, userId: null, subjects: strList(p.subjects), lang: 'ru', experience: exp, status: 'active' }); t.audit('teacher.add', 'teacher', x.id); return { id: x.id };
  },
  'teacher.flags'(t, p) { allow(t, 'methodist'); const x = access(t, p.teacherId); t.put('teachers', { ...x, flags: { regional: !!p.regional, reserve: !!p.reserve } }); t.audit('teacher.flags', 'teacher', x.id); },
  'pair.assign'(t, p) {
    allow(t, 'methodist'); const x = access(t, p.teacherId); const from = date(p.from, 'from', true)!;
    if (!t.one('roles', (r) => r.userId === p.mentorId && r.role === 'mentor' && r.status === 'approved')) throw bad('not_mentor');
    const cur = t.list('pairs', (q) => q.teacherId === x.id && (!q.to || q.to >= from)); if (cur.some((q) => q.mentorId === p.mentorId && !q.to)) throw bad('duplicate');
    if (cur.some((q) => q.from >= from)) throw bad('pair_overlap');
    if (cur.length && !str(p.reason, 'reason', 500)) throw bad('required', { field: 'reason' });
    cur.forEach((q) => { t.put('pairs', { ...q, to: addDays(from, -1), endReason: str(p.reason, 'reason', 500) }); t.notify(q.mentorId, 'pair_ended', null, { code: x.code }); });
    const r = t.put('pairs', { ...keysOf(x), mentorId: p.mentorId, from, to: null, byId: t.actor.userId });
    // Доступ к записям дневника прежнему наставнику не переносится новому: педагог решает заново.
    if (cur.length) t.list('diary', (d) => d.teacherId === x.id && d.sharedWith).forEach((d) => t.put('diary', { ...d, sharedWith: null }));
    t.notify(x.userId, 'mentor_assigned', { type: 'mentoring', id: '' }); t.notify(p.mentorId, 'teacher_assigned', { type: 'teacher', id: x.id }, { code: x.code });
    t.audit('pair.assign', 'teacher', x.id); return { id: r.id };
  },
  'pair.end'(t, p) { allow(t, 'methodist'); const q = t.must('pairs', p.id); access(t, q.teacherId); if (q.to) throw bad('bad_state'); const to = date(p.to, 'to', true)!; if (to < q.from) throw bad('bad_date', { field: 'to' }); t.put('pairs', { ...q, to, endReason: str(p.reason, 'reason', 500, true) }); t.audit('pair.end', 'teacher', q.teacherId); },

  // ---------- Анкеты ----------
  'response.save'(t, p) { const me = myself(t); return saveResponse(t, me, p, false); },
  'response.submit'(t, p) { const me = myself(t); return saveResponse(t, me, p, true); },
  'priorities.set'(t, p) {
    const me = myself(t); const r = responseOf(t.s, me.id, 'needs', 'in'); if (r?.status !== 'submitted') throw bad('bad_state'); t.fresh(r, p.rev);
    const b = p.blocks; if (!Array.isArray(b) || b.length !== 2 || b[0] === b[1] || !b.every((x: any) => Number.isInteger(x) && x >= 0 && x < 6)) throw bad('two_blocks');
    const changed = [...b].sort().join() !== [...r.priorities.proposed].sort().join(); const reason = str(p.reason, 'reason', 500, changed);
    t.put('responses', { ...r, priorities: { ...r.priorities, chosen: b, reason, changedAt: changed ? t.actor.now : null } });
  },

  // ---------- Экспертные карты ----------
  'rating.save'(t, p) { return saveRating(t, p, false); },
  'rating.submit'(t, p) { return saveRating(t, p, true); },
  'rating.waive'(t, p) {
    allow(t, 'methodist'); const x = access(t, p.teacherId); const per = period(p.period); if (t.one('ratings', (r) => r.teacherId === x.id && r.period === per && r.raterId === t.actor.userId)) throw bad('bad_state');
    t.put('ratings', { ...keysOf(x), period: per, raterId: t.actor.userId, raterRole: 'methodist', status: 'waived', scores: {}, notes: {}, at: t.actor.now }); t.audit('rating.waive', 'teacher', x.id, { period: per });
  },
  'card.approve'(t, p) {
    allow(t, 'methodist'); const x = access(t, p.teacherId); const per = period(p.period); const scores = cleanAnswers('expert', p.scores);
    const missing = Array.from({ length: 20 }, (_, i) => i + 1).filter((i) => !scores[i]); if (missing.length) throw bad('incomplete', { n: missing.length });
    const rs = t.list('ratings', (r) => r.teacherId === x.id && r.period === per && r.status === 'submitted'); if (!rs.length) throw bad('no_ratings');
    const notes = notesOf(p.notes, 20);
    for (let i = 1; i <= 20; i++) { const vals = rs.map((r) => r.scores[i]); if (Math.max(...vals) - Math.min(...vals) >= 2 && !notes[i]) throw bad('justify', { item: itemKey('expert', i - 1), i }); }
    const cur = currentCard(t.s, x.id, per); t.fresh(cur, p.rev);
    let basis = ''; if (cur) { basis = str(p.basis, 'basis', 1000, true); t.put('cards', { ...cur, current: false, supersededAt: t.actor.now }); }
    const inst = activeInstrument(t.s, 'expert');
    const card = t.put('cards', { ...keysOf(x), yearId: x.yearId, instrument: 'expert', instrumentId: cur?.instrumentId || inst?.id, period: per, ver: (cur?.ver || 0) + 1, scores, notes, ratingIds: rs.map((r) => r.id), thresholds: cur?.thresholds || thresholdsOf(t.s, x.cohortId), basis, supersedes: cur?.id || null, current: true, source: 'approval', date: date(p.date, 'date') || t.actor.today, byId: t.actor.userId, at: t.actor.now });
    t.notify(x.userId, 'card_approved', { type: 'results', id: '' }, { period: per }); t.notify(mentorUser(t, x.id), 'card_approved', { type: 'teacher', id: x.id }, { period: per, code: x.code });
    t.audit(cur ? 'card.correct' : 'card.approve', 'card', card.id, { period: per, ver: card.ver }); return { id: card.id };
  },

  // ---------- Маршрут ----------
  'route.save'(t, p) {
    const x = p.teacherId ? access(t, p.teacherId) : myself(t); allow(t, 'teacher', 'mentor'); const old = t.one('routes', (r) => r.teacherId === x.id); t.fresh(old, p.rev);
    const c = t.must('cohorts', x.cohortId);
    const next: any = { ...keysOf(x), ...old, goal: str(p.goal ?? old?.goal, 'goal', 1000), tasksText: str(p.tasksText ?? old?.tasksText, 'tasksText', 2000), strengths: str(p.strengths ?? old?.strengths, 'strengths', 1500), difficulties: str(p.difficulties ?? old?.difficulties, 'difficulties', 1500), stages: old?.stages || (c.stages || defaultStages(t.must('years', c.yearId).start)).map((s: any) => ({ ...s, result: '', done: false })), ver: old?.ver || 1 };
    if (t.actor.role === 'teacher' && p.reflection) next.reflection = Object.fromEntries(['learned', 'achievement', 'overcome', 'continue', 'nextGoal'].map((k) => [k, str(p.reflection[k], k, 1500)]));
    const core = (r: any) => JSON.stringify([r?.goal, r?.tasksText, r?.strengths, r?.difficulties]);
    if (old && core(old) !== core(next) && old.agreed?.teacher && old.agreed?.mentor) { snapshotRoute(t, old, str(p.reason, 'reason', 500) || 'edit'); next.ver = old.ver + 1; next.agreed = {}; }
    else next.agreed = core(old) !== core(next) ? {} : old?.agreed || {};
    return { id: t.put('routes', next).id };
  },
  'route.agree'(t, p) {
    const x = p.teacherId ? access(t, p.teacherId) : myself(t); allow(t, 'teacher', 'mentor'); const r = t.one('routes', (q) => q.teacherId === x.id); if (!r) throw bad('route_goal'); t.fresh(r, p.rev);
    if (!r.goal) throw bad('route_goal'); const k = t.actor.role as 'teacher' | 'mentor';
    t.put('routes', { ...r, agreed: { ...r.agreed, [k]: { at: t.actor.now, byId: t.actor.userId } } });
    t.notify(k === 'teacher' ? mentorUser(t, x.id) : x.userId, 'route_agreed', k === 'teacher' ? { type: 'teacher', id: x.id } : { type: 'route', id: '' }, { code: x.code });
  },
  'route.stage'(t, p) {
    const x = p.teacherId ? access(t, p.teacherId) : myself(t); const r = t.one('routes', (q) => q.teacherId === x.id); if (!r) throw bad('route_goal'); t.fresh(r, p.rev);
    const i = Number(p.stage); if (!(i >= 0 && i < 4)) throw bad('bad_value', { field: 'stage' }); const st = r.stages[i]; const from = date(p.from ?? st.from, 'from', true)!, to = date(p.to ?? st.to, 'to', true)!; if (to < from) throw bad('bad_date', { field: 'to' });
    const history = [...(st.history || [])]; if (from !== st.from || to !== st.to) history.push({ from: st.from, to: st.to, at: t.actor.now, byId: t.actor.userId });
    const done = p.done === undefined ? !!st.done : !!p.done; if (done && !str(p.result ?? st.result, 'result', 1500)) throw bad('required', { field: 'result' });
    const stages = r.stages.map((s: any, j: number) => (j === i ? { ...s, from, to, history, result: str(p.result ?? s.result, 'result', 1500), done, doneAt: done ? s.doneAt || t.actor.today : null } : s));
    t.put('routes', { ...r, stages }); if (done && !st.done) t.notify(t.actor.role === 'teacher' ? mentorUser(t, x.id) : x.userId, 'stage_done', t.actor.role === 'teacher' ? { type: 'teacher', id: x.id } : { type: 'route', id: '' }, { stage: i + 1, code: x.code });
  },
  'route.conclusion'(t, p) {
    allow(t, 'mentor'); const x = access(t, p.teacherId); const r = t.one('routes', (q) => q.teacherId === x.id); if (!r) throw bad('not_found'); t.fresh(r, p.rev);
    t.put('routes', { ...r, conclusion: { dynamics: str(p.dynamics, 'dynamics', 2000, true), strengths: str(p.strengths, 'strengths', 2000, true), recommendations: str(p.recommendations, 'recommendations', 2000, true), directions: strList(p.directions).filter((d) => (DIRECTIONS as readonly string[]).includes(d)), byId: t.actor.userId, at: t.actor.now } });
    t.notify(x.userId, 'conclusion', { type: 'route', id: '' });
  },
  'task.create'(t, p) {
    allow(t, 'teacher', 'mentor'); const x = t.actor.role === 'teacher' ? myself(t) : access(t, p.teacherId);
    const k = t.put('tasks', { ...keysOf(x), stage: Math.min(4, Math.max(1, Number(p.stage) || 1)), title: str(p.title, 'title', 300, true), description: str(p.description, 'description', 2000), area: Number.isInteger(p.area) ? p.area : null, authorId: t.actor.userId, assigneeId: x.userId, due: date(p.due, 'due', true), support: str(p.support, 'support', 500), product: str(p.product, 'product', 500), check: str(p.check, 'check', 500), required: !!p.required, status: 'planned', versions: [], comments: [], dueHistory: [], materialId: p.materialId || null, source: p.source || null, isMaterial: !!p.isMaterial });
    t.notify(t.actor.role === 'teacher' ? mentorUser(t, x.id) : x.userId, 'task_new', { type: 'task', id: k.id }, { title: k.title }); return { id: k.id };
  },
  'task.update'(t, p) {
    allow(t, 'teacher', 'mentor'); const k = t.must('tasks', p.id); access(t, k.teacherId); t.fresh(k, p.rev); if (k.status === 'accepted') throw bad('bad_state');
    const due = date(p.due ?? k.due, 'due', true); const dueHistory = due !== k.due ? [...k.dueHistory, { due: k.due, at: t.actor.now, byId: t.actor.userId, reason: str(p.reason, 'reason', 300) }] : k.dueHistory;
    const status = p.status ? oneOf(p.status, ['planned', 'in_progress'], 'status') : k.status; if (p.status && !['planned', 'in_progress'].includes(k.status)) throw bad('bad_state');
    t.put('tasks', { ...k, due, dueHistory, status, title: str(p.title ?? k.title, 'title', 300, true), description: str(p.description ?? k.description, 'description', 2000), support: str(p.support ?? k.support, 'support', 500), product: str(p.product ?? k.product, 'product', 500), check: str(p.check ?? k.check, 'check', 500), materialId: p.materialId ?? k.materialId });
  },
  'task.submit'(t, p) {
    const me = myself(t); const k = t.must('tasks', p.id); if (k.teacherId !== me.id) throw deny(); t.fresh(k, p.rev); if (!['planned', 'in_progress', 'rework'].includes(k.status)) throw bad('bad_state');
    const files = ownFiles(t, p.files); const text = str(p.text, 'text', 10000); if (!text && !files.length) throw bad('required', { field: 'text' });
    t.put('tasks', { ...k, status: 'review', versions: [...k.versions, { v: k.versions.length + 1, text, files, note: str(p.note, 'note', 1000), at: t.actor.now, byId: t.actor.userId }] });
    t.notify(mentorUser(t, me.id), 'work_sent', { type: 'task', id: k.id }, { title: k.title, code: me.code });
  },
  'task.review'(t, p) {
    allow(t, 'mentor', 'methodist'); const k = t.must('tasks', p.id); const x = access(t, k.teacherId); t.fresh(k, p.rev); if (k.status !== 'review') throw bad('bad_state');
    const text = str(p.text, 'comment', 3000, !p.accept);
    t.put('tasks', { ...k, status: p.accept ? 'accepted' : 'rework', acceptedAt: p.accept ? t.actor.now : null, comments: [...k.comments, { byId: t.actor.userId, at: t.actor.now, text, v: k.versions.length, verdict: p.accept ? 'accepted' : 'rework' }] });
    t.notify(x.userId, p.accept ? 'work_accepted' : 'work_returned', { type: 'task', id: k.id }, { title: k.title });
  },
  'task.comment'(t, p) {
    allow(t, 'teacher', 'mentor'); const k = t.must('tasks', p.id); const x = access(t, k.teacherId); t.put('tasks', { ...k, comments: [...k.comments, { byId: t.actor.userId, at: t.actor.now, text: str(p.text, 'comment', 3000, true), v: k.versions.length }] });
    t.notify(t.actor.role === 'teacher' ? mentorUser(t, x.id) : x.userId, 'comment', { type: 'task', id: k.id }, { title: k.title });
  },

  // ---------- Календарь ----------
  'event.save'(t, p) {
    allow(t, 'mentor', 'methodist'); const sc = scopeOf(t.s, t.actor); const old = p.id ? eventAccess(t, p.id) : null; t.fresh(old, p.rev); if (old && ['held', 'cancelled'].includes(old.status)) throw bad('bad_state');
    const ids = [...new Set(strList(p.participantIds ?? old?.participantIds, 500))]; if (!ids.length) throw bad('required', { field: 'participants' }); if (!ids.every((i) => sc.teacherIds.has(i))) throw deny();
    const ts = ids.map((i) => t.must('teachers', i)); const cohortId = old?.cohortId || p.cohortId || ts[0].cohortId; if (!ts.every((x) => x.cohortId === cohortId)) throw bad('one_cohort');
    const start = str(p.start ?? old?.start, 'start', 16, true); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start)) throw bad('bad_date', { field: 'start' });
    const moved = old && old.start !== start; const status = old?.status === 'requested' ? 'planned' : moved ? 'moved' : old?.status || 'planned';
    const e = t.put('events', { ...old, id: old?.id, cohortId, orgId: ts.every((x) => x.orgId === ts[0].orgId) ? ts[0].orgId : null, type: oneOf(p.kind ?? old?.type, EVENT_TYPES, 'type'), format: oneOf(p.format ?? old?.format ?? 'offline', ['offline', 'online'], 'format'), title: str(p.title ?? old?.title, 'title', 300, true), purpose: str(p.purpose ?? old?.purpose, 'purpose', 1000), start, place: str(p.place ?? old?.place, 'place', 500), hostId: old?.hostId || t.actor.userId, participantIds: ids, presenterId: p.presenterId ?? old?.presenterId ?? null, required: p.required ?? old?.required ?? false, area: Number.isInteger(p.area) ? p.area : old?.area ?? null, status, attendance: old?.attendance || {}, result: old?.result || '', next: old?.next || '', history: [...(old?.history || []), ...(moved ? [{ at: t.actor.now, byId: t.actor.userId, from: old!.start, to: start, reason: str(p.reason, 'reason', 300) }] : [])] });
    ts.forEach((x) => t.notify(x.userId, old ? 'event_changed' : 'event_new', { type: 'event', id: e.id }, { title: e.title, start }));
    if (p.assignmentId && t.actor.role === 'methodist') { const a = t.must('assignments', p.assignmentId); if (a.assigneeId !== t.actor.userId) throw deny(); t.put('assignments', { ...a, status: 'in_progress', eventId: e.id }); t.notify(a.byId, 'assignment_progress', { type: 'assignment', id: a.id }, { title: a.topic }); }
    return { id: e.id };
  },
  'event.request'(t, p) {
    const me = myself(t); const mentorId = mentorUser(t, me.id); if (!mentorId) throw bad('no_mentor'); const start = str(p.start, 'start', 16, true);
    const e = t.put('events', { cohortId: me.cohortId, orgId: me.orgId, type: 'consultation', format: 'offline', title: str(p.title, 'title', 300, true), purpose: str(p.purpose, 'purpose', 1000), start, place: '', hostId: mentorId, participantIds: [me.id], required: false, status: 'requested', attendance: {}, result: '', next: '', history: [], area: null, presenterId: null });
    t.notify(mentorId, 'consult_request', { type: 'event', id: e.id }, { title: e.title, code: me.code }); return { id: e.id };
  },
  'event.cancel'(t, p) { allow(t, 'mentor', 'methodist'); const e = eventAccess(t, p.id); t.fresh(e, p.rev); if (['held', 'cancelled'].includes(e.status)) throw bad('bad_state'); t.put('events', { ...e, status: 'cancelled', cancelReason: str(p.reason, 'reason', 500, true), history: [...e.history, { at: t.actor.now, byId: t.actor.userId, cancelled: true }] }); e.participantIds.forEach((i: string) => t.notify(t.s.teachers[i]?.userId, 'event_cancelled', { type: 'event', id: e.id }, { title: e.title })); },
  'event.hold'(t, p) {
    allow(t, 'mentor', 'methodist'); const e = eventAccess(t, p.id); t.fresh(e, p.rev); if (e.status === 'cancelled') throw bad('bad_state'); if (e.start.slice(0, 10) > t.actor.today) throw bad('event_future');
    const attendance = Object.fromEntries(e.participantIds.map((i: string) => [i, !!p.attendance?.[i]]));
    t.put('events', { ...e, status: 'held', attendance, result: str(p.result, 'result', 2000), next: str(p.next, 'next', 1000) });
  },

  // ---------- Уроки ----------
  'observation.save'(t, p) {
    allow(t, 'mentor', 'methodist'); const x = access(t, p.teacherId); const old = p.id ? t.must('observations', p.id) : null; if (old && (old.observerId !== t.actor.userId || old.teacherId !== x.id)) throw deny(); if (old?.status === 'published') throw bad('bad_state'); t.fresh(old, p.rev);
    const scores = cleanAnswers('observation', p.scores); const publish = !!p.publish; const changes = (Array.isArray(p.changes) ? p.changes : []).slice(0, 2).map((c: any) => str(c, 'changes', 1000)).filter(Boolean);
    if (publish) { const n = 10 - C.answeredCount('observation', scores); if (n) throw bad('incomplete', { n }); if (!changes.length) throw bad('required', { field: 'changes' }); }
    const o = t.put('observations', { ...old, id: old?.id, ...keysOf(x), observerId: t.actor.userId, instrumentId: old?.instrumentId || activeInstrument(t.s, 'observation')?.id, subject: str(p.subject, 'subject', 100, publish), grade: str(p.grade, 'grade', 20, publish), date: date(p.date, 'date', true), topic: str(p.topic, 'topic', 300, publish), goal: str(p.goal, 'goal', 500, publish), scores, notes: notesOf(p.notes, 10), strength: str(p.strength, 'strength', 1500, publish), changes, agreement: str(p.agreement, 'agreement', 1000, publish), status: publish ? 'published' : 'draft', publishedAt: publish ? t.actor.now : null, replies: old?.replies || [], replyFiles: old?.replyFiles || [], repeatAgreed: null });
    if (publish) t.notify(x.userId, 'observation', { type: 'observation', id: o.id }, { title: o.topic }); return { id: o.id, rev: o.rev };
  },
  'observation.reply'(t, p) {
    const me = myself(t); const o = t.must('observations', p.id); if (o.teacherId !== me.id || o.status !== 'published') throw deny();
    t.put('observations', { ...o, replies: [...o.replies, { at: t.actor.now, text: str(p.text, 'text', 3000, true), byId: t.actor.userId }], replyFiles: [...o.replyFiles, ...ownFiles(t, p.files)], repeatAgreed: date(p.repeatDate, 'repeatDate') || o.repeatAgreed });
    t.notify(o.observerId, 'comment', { type: 'observation', id: o.id }, { title: o.topic });
  },
  'self.save'(t, p) {
    const me = myself(t); const old = p.id ? t.must('selfAnalyses', p.id) : null; if (old && old.teacherId !== me.id) throw deny(); if (old?.status === 'submitted') throw bad('bad_state'); t.fresh(old, p.rev);
    if (p.observationId) { const o = t.must('observations', p.observationId); if (o.teacherId !== me.id || o.status !== 'published') throw deny(); }
    const answers = notesOf(p.answers, 8); const goal = p.goalScore == null || p.goalScore === '' ? null : Number(p.goalScore); if (goal !== null && ![1, 2, 3].includes(goal)) throw bad('bad_score', { item: 'goal', max: 3 });
    if (p.submit && (goal === null || Object.keys(answers).length < 8)) throw bad('incomplete', { n: 8 - Object.keys(answers).length + (goal === null ? 1 : 0) });
    const r = t.put('selfAnalyses', { ...old, id: old?.id, ...keysOf(me), instrumentId: old?.instrumentId || activeInstrument(t.s, 'selfAnalysis')?.id, observationId: p.observationId || old?.observationId || null, date: date(p.date, 'date', true), topic: str(p.topic, 'topic', 300, !!p.submit), answers, goalScore: goal, status: p.submit ? 'submitted' : 'draft' });
    if (p.submit) t.notify(mentorUser(t, me.id), 'self_analysis', { type: 'teacher', id: me.id }, { code: me.code, title: r.topic }); return { id: r.id, rev: r.rev };
  },

  // ---------- Дневник ----------
  'diary.save'(t, p) {
    const me = myself(t); const old = p.id ? t.must('diary', p.id) : null; if (old && old.teacherId !== me.id) throw deny(); t.fresh(old, p.rev); const tpl = Number(p.template ?? old?.template); if (!(tpl >= 0 && tpl < 9)) throw bad('bad_value', { field: 'template' });
    const data: any = {}; for (const [k, v] of Object.entries(p.data || {})) { if (tpl === 6 && +k < 7) { if (v === null || v === '') continue; if (![1, 2, 3, 4, 5].includes(v as number)) throw bad('bad_score', { item: k, max: 5 }); data[k] = v; } else data[k] = str(v, 'text', 4000); }
    if (!Object.values(data).some(Boolean)) throw bad('required', { field: 'text' });
    const r = t.put('diary', { ...old, id: old?.id, ...keysOf(me), template: tpl, data, date: date(p.date, 'date') || old?.date || t.actor.today, sharedWith: old?.sharedWith || null, comments: old?.comments || [] }); return { id: r.id, rev: r.rev };
  },
  'diary.share'(t, p) { const me = myself(t); const d = t.must('diary', p.id); if (d.teacherId !== me.id) throw deny(); const m = mentorUser(t, me.id); if (!m) throw bad('no_mentor'); t.put('diary', { ...d, sharedWith: m, sharedAt: t.actor.now }); t.notify(m, 'diary_shared', { type: 'diary', id: d.id }, { code: me.code }); },
  'diary.unshare'(t, p) { const me = myself(t); const d = t.must('diary', p.id); if (d.teacherId !== me.id) throw deny(); t.put('diary', { ...d, sharedWith: null }); t.list('notifications', (n) => n.ref?.type === 'diary' && n.ref.id === d.id).forEach((n) => t.del('notifications', n.id)); },
  'diary.delete'(t, p) { const me = myself(t); const d = t.must('diary', p.id); if (d.teacherId !== me.id) throw deny(); t.list('notifications', (n) => n.ref?.type === 'diary' && n.ref.id === d.id).forEach((n) => t.del('notifications', n.id)); t.del('diary', d.id); },
  'diary.comment'(t, p) { allow(t, 'mentor'); const d = t.must('diary', p.id); access(t, d.teacherId); if (d.sharedWith !== t.actor.userId) throw deny(); t.put('diary', { ...d, comments: [...d.comments, { byId: t.actor.userId, at: t.actor.now, text: str(p.text, 'text', 2000, true) }] }); t.notify(t.s.teachers[d.teacherId].userId, 'comment', { type: 'diary', id: d.id }, { title: '' }); },

  // ---------- Опрос конца года ----------
  'survey.submit'(t, p) {
    if (!t.actor.surveyEnabled) throw bad('survey_disabled'); allow(t, 'teacher', 'mentor'); const kind = t.actor.role === 'teacher' ? 'surveyTeacher' : 'surveyMentor'; const cohortId = [...scopeOf(t.s, t.actor).cohortIds][0]; if (!cohortId) throw deny();
    if (t.one('surveyBallots', (b) => b.userId === t.actor.userId && b.kind === kind && b.cohortId === cohortId)) throw bad('already_answered');
    const answers = cleanAnswers(kind, p.answers); if (!C.isComplete(kind, answers)) throw bad('incomplete', { n: SHAPE[kind].n - C.answeredCount(kind, answers) });
    // Отметка об участии и ответ — разные записи без общих ключей и без времени ответа.
    t.put('surveyBallots', { userId: t.actor.userId, kind, cohortId, createdAt: null }); const r = t.put('surveyAnswers', { kind, cohortId, answers, open: notesOf(p.open, 3), createdAt: null }); r.updatedAt = null; const b = t.one('surveyBallots', (x) => x.userId === t.actor.userId && x.kind === kind && x.cohortId === cohortId)!; b.updatedAt = null;
  },

  // ---------- Инициатива ----------
  'initiative.save'(t, p) {
    const me = myself(t); const old = p.id ? t.must('initiatives', p.id) : null; if (old && !isAuthor(old, me.id)) throw deny(); t.fresh(old, p.rev); if (old && ['reviewed', 'presented', 'sent'].includes(old.status)) throw bad('bad_state');
    let authors = old?.authors || [{ teacherId: me.id, contribution: '' }];
    if (p.authors) { authors = p.authors.slice(0, 10).map((a: any) => { const x = t.must('teachers', a.teacherId); if (x.cohortId !== me.cohortId) throw bad('one_cohort'); return { teacherId: x.id, contribution: str(a.contribution, 'contribution', 500) }; }); if (!authors.some((a: any) => a.teacherId === me.id)) throw bad('author_self'); if (new Set(authors.map((a: any) => a.teacherId)).size !== authors.length) throw bad('duplicate'); }
    const indicators = (p.indicators ?? old?.indicators ?? []).slice(0, 3).map((i: any) => ({ name: str(i.name, 'indicator', 300), unit: str(i.unit, 'unit', 40), before: numOrNull(i.before), after: numOrNull(i.after), nBefore: numOrNull(i.nBefore), nAfter: numOrNull(i.nAfter) }));
    const f: any = {}; ['problem', 'baseline', 'target', 'goal', 'expected', 'method', 'analysis', 'limits', 'revision', 'sharing'].forEach((k) => { f[k] = str(p[k] ?? old?.[k], k, 3000); });
    const i = t.put('initiatives', { ...old, id: old?.id, cohortId: me.cohortId, orgId: me.orgId, title: str(p.title ?? old?.title, 'title', 300, true), productType: oneOf(p.productType ?? old?.productType ?? 'other', PRODUCT_TYPES, 'productType'), ...f, authors, indicators, trialFrom: date(p.trialFrom ?? old?.trialFrom, 'trialFrom'), trialTo: date(p.trialTo ?? old?.trialTo, 'trialTo'), status: old?.status || 'draft', versions: old?.versions || [], comments: old?.comments || [], reviews: old?.reviews || [], history: old?.history || [{ status: 'draft', at: t.actor.now }] });
    return { id: i.id, rev: i.rev };
  },
  'initiative.version'(t, p) { const me = myself(t); const i = t.must('initiatives', p.id); if (!isAuthor(i, me.id)) throw deny(); if (i.status === 'presented') throw bad('bad_state'); const files = ownFiles(t, p.files); const text = str(p.text, 'text', 10000); if (!text && !files.length) throw bad('required', { field: 'text' }); t.put('initiatives', { ...i, versions: [...i.versions, { v: i.versions.length + 1, text, files, note: str(p.note, 'note', 1000), at: t.actor.now, byId: t.actor.userId }] }); },
  'initiative.status'(t, p) {
    const i = t.must('initiatives', p.id); const to = p.status; t.fresh(i, p.rev); let ok = false;
    if (t.actor.role === 'teacher') { const me = myself(t); if (!isAuthor(i, me.id)) throw deny(); ok = (to === 'sent' && ['draft', 'rework', 'pilot'].includes(i.status)) || (to === 'pilot' && i.status === 'rework'); if (to === 'sent') { if (!i.problem || !i.goal || (i.indicators || []).filter((x: any) => x.name).length < 2) throw bad('initiative_incomplete'); if (!i.versions.length) throw bad('initiative_product'); i.authors.forEach((a: any) => t.notify(mentorUser(t, a.teacherId), 'initiative_sent', { type: 'initiative', id: i.id }, { title: i.title })); } }
    else { initiativeAccess(t, i); if (t.actor.role === 'mentor') ok = i.status === 'sent' && ['rework', 'pilot'].includes(to); if (t.actor.role === 'methodist') { ok = (['sent', 'pilot'].includes(i.status) && ['rework', 'pilot'].includes(to)) || (to === 'presented' && i.status === 'reviewed'); if (to === 'presented' && !isPiloted(i)) throw bad('not_piloted'); } if (to === 'rework' && !str(p.text, 'comment', 3000)) throw bad('required', { field: 'comment' }); }
    if (!ok) throw bad('bad_state');
    const comments = p.text ? [...i.comments, { byId: t.actor.userId, at: t.actor.now, text: str(p.text, 'comment', 3000), v: i.versions.length }] : i.comments;
    t.put('initiatives', { ...i, status: to, comments, history: [...i.history, { status: to, at: t.actor.now, byId: t.actor.userId }] }); if (t.actor.role !== 'teacher') i.authors.forEach((a: any) => t.notify(t.s.teachers[a.teacherId]?.userId, 'initiative_status', { type: 'initiative', id: i.id }, { title: i.title }));
  },
  'initiative.review'(t, p) {
    allow(t, 'methodist'); const i = t.must('initiatives', p.id); initiativeAccess(t, i); t.fresh(i, p.rev); if (['draft', 'presented'].includes(i.status)) throw bad('bad_state'); const scores = cleanAnswers('initiative', p.scores); const total = C.initiativeTotal(scores);
    const rev = { byId: t.actor.userId, at: t.actor.now, scores, strength: str(p.strength, 'strength', 2000, !!total), improve: str(p.improve, 'improve', 2000, !!total), due: date(p.due, 'due'), complete: !!total };
    const status = total ? 'reviewed' : i.status; t.put('initiatives', { ...i, reviews: [...i.reviews.filter((r: any) => r.complete || r.byId !== t.actor.userId), rev], status, history: total ? [...i.history, { status, at: t.actor.now, byId: t.actor.userId }] : i.history });
    if (total) i.authors.forEach((a: any) => t.notify(t.s.teachers[a.teacherId]?.userId, 'initiative_status', { type: 'initiative', id: i.id }, { title: i.title }));
  },
  'leadership.save'(t, p) {
    allow(t, 'mentor', 'methodist'); const x = access(t, p.teacherId); const old = t.one('leadership', (l) => l.teacherId === x.id); t.fresh(old, p.rev); const scores = cleanAnswers('leadership', p.scores);
    t.put('leadership', { ...old, id: old?.id, ...keysOf(x), scores, recommendation: str(p.recommendation, 'recommendation', 2000), directions: strList(p.directions).filter((d) => (DIRECTIONS as readonly string[]).includes(d)), byId: t.actor.userId, at: t.actor.now }); if (C.isComplete('leadership', scores)) t.notify(x.userId, 'leadership', { type: 'results', id: '' });
  },

  // ---------- Портфолио, завершение ----------
  'portfolio.save'(t, p) {
    const me = myself(t); const old = t.one('portfolios', (r) => r.teacherId === me.id); t.fresh(old, p.rev);
    const items = (p.items || []).slice(0, 60).map((x: any) => { const kind = oneOf(x.kind, ['task', 'initiative', 'observation', 'self', 'conclusion'], 'kind'); const map: any = { task: 'tasks', initiative: 'initiatives', observation: 'observations', self: 'selfAnalyses', conclusion: 'routes' }; const r = t.must(map[kind] as any, x.id); if (kind === 'initiative' ? !isAuthor(r, me.id) : r.teacherId !== me.id) throw deny(); return { kind, id: r.id, share: !!x.share && !!x.checked, checked: !!x.checked, sharedAt: x.share && x.checked ? t.actor.now : null }; });
    if ((p.items || []).some((x: any) => x.share && !x.checked)) throw bad('check_personal');
    t.put('portfolios', { ...old, id: old?.id, ...keysOf(me), items, about: str(p.about, 'about', 2000), ready: !!p.ready });
  },
  'completion.confirm'(t, p) { allow(t, 'methodist'); const x = access(t, p.teacherId); const c = completionOf(t.s, x.id); if (!c.all) throw bad('conditions'); if (c.confirmed) throw bad('duplicate'); t.put('completions', { ...keysOf(x), byId: t.actor.userId, at: t.actor.now }); t.notify(x.userId, 'completed', { type: 'portfolio', id: '' }); t.audit('completion.confirm', 'teacher', x.id); },

  // ---------- Материалы ----------
  'material.save'(t, p) {
    allow(t, 'methodist'); const old = p.id ? t.must('materials', p.id) : null; t.fresh(old, p.rev); const body = str(p.body, 'body', 20000, true);
    const m = t.put('materials', { ...old, id: old?.id, title: str(p.title, 'title', 300, true), lang: oneOf(p.lang, ['ru', 'kk'], 'lang'), area: Number.isInteger(p.area) ? p.area : null, subject: str(p.subject, 'subject', 50) || null, kind: old?.kind || 'guide', body, status: oneOf(p.status || 'published', ['published', 'archived'], 'status'), ver: (old?.ver || 0) + 1, versions: old ? [...(old.versions || []), { ver: old.ver, title: old.title, body: old.body, at: old.updatedAt }] : [], byId: t.actor.userId }); t.audit('material.save', 'material', m.id, { ver: m.ver }); return { id: m.id };
  },
  'material.toggle'(t, p) { t.must('materials', p.id); const s = t.one('savedMaterials', (x) => x.userId === t.actor.userId && x.materialId === p.id); if (s) t.del('savedMaterials', s.id); else t.put('savedMaterials', { userId: t.actor.userId, materialId: p.id }); },

  // ---------- Поручения ----------
  'assignment.save'(t, p) {
    allow(t, 'head'); const old = p.id ? t.must('assignments', p.id) : null; if (old && old.byId !== t.actor.userId) throw deny(); t.fresh(old, p.rev); if (old && old.status !== 'draft') throw bad('bad_state'); const sc = scopeOf(t.s, t.actor);
    const m = t.one('roles', (r) => r.userId === p.assigneeId && r.role === 'methodist' && r.status === 'approved' && (r.cohortIds || []).some((c: string) => sc.cohortIds.has(c))); if (!m) throw bad('required', { field: 'assignee' });
    const send = !!p.send; const a = t.put('assignments', { ...old, id: old?.id, byId: t.actor.userId, assigneeId: m.userId, orgId: sc.role!.orgId || null, topic: str(p.topic, 'topic', 300, true), area: Number.isInteger(p.area) ? p.area : null, due: date(p.due, 'due', send), expected: str(p.expected, 'expected', 1000, send), reviewDate: date(p.reviewDate, 'reviewDate'), status: send ? 'sent' : 'draft', report: '', eventId: null });
    if (send) t.notify(m.userId, 'assignment', { type: 'assignment', id: a.id }, { title: a.topic }); return { id: a.id };
  },
  'assignment.progress'(t, p) { allow(t, 'methodist'); const a = t.must('assignments', p.id); if (a.assigneeId !== t.actor.userId || a.status === 'draft') throw deny(); t.fresh(a, p.rev); const status = oneOf(p.status, ASSIGN_STATUS.slice(2), 'status'); t.put('assignments', { ...a, status, report: str(p.report, 'report', 2000, status === 'done') }); t.notify(a.byId, 'assignment_progress', { type: 'assignment', id: a.id }, { title: a.topic }); },

  // ---------- Прочее ----------
  'notification.read'(t, p) { t.list('notifications', (n) => n.userId === t.actor.userId && !n.read && (!p.id || n.id === p.id)).forEach((n) => t.put('notifications', { ...n, read: true })); },
  'file.add'(t, p) {
    if (!['teacher', 'mentor', 'methodist'].includes(t.actor.role || '')) throw deny(); const sc = scopeOf(t.s, t.actor);
    const f = t.put('files', { ownerId: t.actor.userId, teacherId: sc.teacher?.id || null, cohortId: [...sc.cohortIds][0] || null, orgId: sc.teacher?.orgId || null, name: str(p.name, 'name', 200, true), mime: str(p.mime, 'mime', 100, true), size: Number(p.size), data: p.data || null, replaces: p.replaces || null }); return { id: f.id };
  },
  'file.delete'(t, p) { const f = t.must('files', p.id); if (f.ownerId !== t.actor.userId) throw deny(); const used = [...t.list('tasks'), ...t.list('initiatives')].some((r) => (r.versions || []).some((v: any) => (v.files || []).includes(f.id))) || t.list('observations').some((o) => (o.replyFiles || []).includes(f.id)); if (used) throw bad('file_used'); t.del('files', f.id); },
  'export.log'(t, p) { if (!t.actor.role) throw deny(); t.audit('export', str(p.kind, 'kind', 40, true), str(p.objId, 'objId', 80) || '-', { format: str(p.format, 'format', 10) }); },
  'import.preview'(t, p) { cohortAccess(t, p.cohortId); return previewImport(t, p); },
  'import.commit'(t, p) { const b = t.must('importBatches', p.id); cohortAccess(t, b.cohortId); return commitImport(t, b, p); },
  'import.undo'(t, p) { const b = t.must('importBatches', p.id); cohortAccess(t, b.cohortId); return undoImport(t, b, p); },
};

const numOrNull = (v: any) => { if (v === '' || v === null || v === undefined) return null; const n = Number(String(v).replace(',', '.')); if (!Number.isFinite(n)) throw bad('bad_value', { field: 'indicator' }); return n; };
const isAuthor = (i: Rec, teacherId: string) => i.authors.some((a: any) => a.teacherId === teacherId);
const initiativeAccess = (t: Tx, i: Rec) => { allow(t, 'mentor', 'methodist'); const ids = scopeOf(t.s, t.actor).teacherIds; if (!i.authors.some((a: any) => ids.has(a.teacherId))) throw deny(); };
function eventAccess(t: Tx, id: string): Rec { const e = t.must('events', id); const sc = scopeOf(t.s, t.actor); if (t.actor.role === 'methodist' ? !sc.cohortIds.has(e.cohortId) : e.hostId !== t.actor.userId) throw deny(); return e; }

function saveResponse(t: Tx, me: Rec, p: Command, submit: boolean) {
  const inst = oneOf(p.instrument, ['tses', 'needs'] as const, 'instrument'); const per = inst === 'needs' ? 'in' : oneOf(p.period, ['in', 'final'] as const, 'period');
  const old = responseOf(t.s, me.id, inst, per); if (old?.status === 'submitted') throw bad('already_submitted'); t.fresh(old, p.rev);
  const answers = cleanAnswers(inst, p.answers); const n = SHAPE[inst].n - C.answeredCount(inst, answers); if (submit && n) throw bad('incomplete', { n });
  const ver = old?.instrumentId ? t.must('instruments', old.instrumentId) : activeInstrument(t.s, inst); let priorities = null;
  if (submit && inst === 'needs') { const q = C.proposePriorities(answers)!; priorities = { proposed: q.blocks, chosen: q.blocks, tie: q.tie, allHigh: q.allHigh, reason: '' }; }
  const r = t.put('responses', { ...old, id: old?.id, ...keysOf(me), yearId: me.yearId, authorId: t.actor.userId, instrument: inst, instrumentId: ver?.id, period: per, answers, open: notesOf(p.open, 5), status: submit ? 'submitted' : 'draft', submittedAt: submit ? t.actor.now : null, date: t.actor.today, priorities });
  if (submit) t.notify(mentorUser(t, me.id), 'form_done', { type: 'teacher', id: me.id }, { code: me.code, form: inst });
  return { id: r.id, rev: r.rev };
}
function saveRating(t: Tx, p: Command, submit: boolean) {
  allow(t, 'mentor', 'methodist'); const x = access(t, p.teacherId); const per = period(p.period); const old = t.one('ratings', (r) => r.teacherId === x.id && r.period === per && r.raterId === t.actor.userId); if (old && old.status !== 'draft') throw bad('already_submitted'); t.fresh(old, p.rev);
  const scores = cleanAnswers('expert', p.scores); const n = 20 - C.answeredCount('expert', scores); if (submit && n) throw bad('incomplete', { n });
  const r = t.put('ratings', { ...old, id: old?.id, ...keysOf(x), period: per, instrumentId: old?.instrumentId || activeInstrument(t.s, 'expert')?.id, raterId: t.actor.userId, raterRole: t.actor.role, scores, notes: notesOf(p.notes, 20), status: submit ? 'submitted' : 'draft', at: t.actor.now });
  if (submit) methodistsOf(t, x.cohortId).forEach((u) => t.notify(u, 'rating_done', { type: 'rating', id: `${x.id}-${per}` }, { code: x.code, period: per })); return { id: r.id, rev: r.rev };
}
const PREFIX: Record<Role, string> = { teacher: 'П', mentor: 'Н', methodist: 'М', head: 'Р', admin: 'А' };
const freeCode = (prefix: string, used: Set<string>) => { let n = 1; while (used.has(`${prefix}-${String(n).padStart(2, '0')}`)) n++; return `${prefix}-${String(n).padStart(2, '0')}`; };
/** У педагога обязательны школа, набор и стаж. */
function experienceOf(t: Tx, role: Role, p: any): number | null {
  if (role !== 'teacher') return null; const c = t.must('cohorts', strList(p.cohortIds)[0]); if (p.experience === '' || p.experience == null) throw bad('required', { field: 'experience' });
  const n = Number(p.experience), max = c.experienceMax ?? 5; if (!Number.isInteger(n) || n < 0 || n > max) throw bad('experience_range', { max }); return n;
}
function scopeFor(t: Tx, p: any) {
  const role = oneOf(p.role, ROLES, 'role'); const cohortIds = ['teacher', 'methodist'].includes(role) ? strList(p.cohortIds) : []; const unitId = role === 'head' && p.unitId ? t.must('units', p.unitId).id : null;
  if (role !== 'admin' && !unitId && !p.orgId) throw bad('required', { field: 'org' }); const orgId = role === 'admin' ? null : p.orgId ? t.must('orgs', p.orgId).id : null;
  if (['teacher', 'methodist'].includes(role) && !cohortIds.length) throw bad('required', { field: 'cohort' }); const cs = cohortIds.map((id) => t.must('cohorts', id));
  if (role === 'teacher' && !cs[0].orgIds.includes(orgId)) throw bad('bad_value', { field: 'org' });
  return { role, orgId, unitId, cohortIds, code: str(p.teacherCode, 'teacherCode', 20) || null, experience: experienceOf(t, role, p) };
}
export function grantRole(t: Tx, g: { userId: string; role: Role; orgId?: string | null; unitId?: string | null; cohortIds?: string[]; code?: string | null; experience?: number | null }, byId: string) {
  const cohortIds = strList(g.cohortIds);
  if (g.role === 'teacher') {
    const c = t.must('cohorts', cohortIds[0]); const code = (g.code || '').toUpperCase(); const ex = code ? t.one('teachers', (x) => x.cohortId === c.id && x.code === code) : null;
    if (ex?.userId && ex.userId !== g.userId) throw bad('code_taken');
    t.put('teachers', { ...(ex || { code: code || freeCode('П', new Set(t.list('teachers', (x) => x.cohortId === c.id).map((x) => x.code))), cohortId: c.id, orgId: g.orgId, yearId: c.yearId, subjects: [], lang: 'ru', experience: 0 }), ...(g.experience == null ? {} : { experience: g.experience }), userId: g.userId, status: 'active' });
  }
  if (g.role === 'methodist' && !cohortIds.length && !g.orgId) throw bad('required', { field: 'cohort' });
  const u = t.must('users', g.userId); // условный код пользователя: в интерфейсе и отчётах он заменяет почту
  const own = g.role === 'teacher' ? t.one('teachers', (x) => x.userId === g.userId && x.cohortId === cohortIds[0])!.code : null;
  if (!u.code) t.put('users', { ...u, code: own || freeCode(PREFIX[g.role], new Set(t.list('users').map((x) => x.code))) });
  const r = t.put('roles', { userId: g.userId, role: g.role, orgId: g.orgId || null, unitId: g.unitId || null, cohortIds, status: 'approved', approvedBy: byId, approvedAt: t.actor.now });
  t.audit('role.grant', 'role', r.id, { role: g.role }); t.notify(g.userId, 'role_granted', null, { role: g.role }); return r;
}
export { activePair };
