/** Границы доступа. Одна и та же проекция строится на сервере при каждом чтении и локально в демоверсии. */
import { emptyState, list, type Actor, type Rec, type State } from './types';

export const activePair = (p: Rec, today: string) => p.from <= today && (!p.to || p.to >= today);
export const mentorOf = (s: State, teacherId: string, today: string) => list(s, 'pairs').find((p) => p.teacherId === teacherId && activePair(p, today)) || null;

export interface Scope { teacher: Rec | null; teacherIds: Set<string>; cohortIds: Set<string>; orgIds: Set<string>; role: Rec | null }

export function scopeOf(s: State, a: Actor): Scope {
  const role = a.roleId ? s.roles[a.roleId] : null;
  const empty: Scope = { teacher: null, teacherIds: new Set(), cohortIds: new Set(), orgIds: new Set(), role: null };
  if (!role || role.userId !== a.userId || role.status !== 'approved' || role.role !== a.role) return empty;
  const teachers = list(s, 'teachers');
  if (a.role === 'teacher') {
    const mine = teachers.filter((t) => t.userId === a.userId);
    const t = mine.find((x) => x.status === 'active') || mine[0] || null;
    return { teacher: t, teacherIds: new Set(t ? [t.id] : []), cohortIds: new Set(t ? [t.cohortId] : []), orgIds: new Set(t ? [t.orgId] : []), role };
  }
  if (a.role === 'mentor') {
    const ids = new Set(list(s, 'pairs').filter((p) => p.mentorId === a.userId && activePair(p, a.today)).map((p) => p.teacherId));
    const ts = teachers.filter((t) => ids.has(t.id));
    return { teacher: null, teacherIds: ids, cohortIds: new Set(ts.map((t) => t.cohortId)), orgIds: new Set(ts.map((t) => t.orgId)), role };
  }
  if (a.role === 'methodist') {
    const cohortIds = new Set<string>(role.cohortIds || []);
    const ts = teachers.filter((t) => cohortIds.has(t.cohortId));
    const orgIds = new Set<string>(ts.map((t) => t.orgId)); list(s, 'cohorts').forEach((c) => cohortIds.has(c.id) && (c.orgIds || []).forEach((o: string) => orgIds.add(o)));
    return { teacher: null, teacherIds: new Set(ts.map((t) => t.id)), cohortIds, orgIds, role };
  }
  if (a.role === 'head') {
    const orgIds = new Set<string>(role.unitId ? s.units[role.unitId]?.orgIds || [] : [role.orgId].filter(Boolean));
    const ts = teachers.filter((t) => orgIds.has(t.orgId));
    // teacherIds руководителя используются только внутри агрегатов и никогда не попадают в проекцию
    return { teacher: null, teacherIds: new Set(ts.map((t) => t.id)), cohortIds: new Set(ts.map((t) => t.cohortId)), orgIds, role };
  }
  return { ...empty, role };
}

const omit = (r: Rec, keys: string[]): Rec => { const o: any = { ...r }; keys.forEach((k) => delete o[k]); return o; };
const stripUndo = (b: Rec) => omit(b, ['undo', 'parsed']);

export function project(s: State, a: Actor): State {
  const v = emptyState(); const sc = scopeOf(s, a);
  const put = (c: keyof State, r: Rec) => { v[c][r.id] = r; };
  // Справочники без персональных данных
  list(s, 'years').forEach((r) => put('years', r)); list(s, 'instruments').forEach((r) => put('instruments', r));
  if (s.users[a.userId]) put('users', s.users[a.userId]);
  list(s, 'roles').filter((r) => r.userId === a.userId).forEach((r) => put('roles', r));
  list(s, 'consents').filter((r) => r.userId === a.userId).forEach((r) => put('consents', r));
  list(s, 'notifications').filter((r) => r.userId === a.userId && (!r.roles || r.roles.includes(a.role))).forEach((r) => put('notifications', r));
  list(s, 'savedMaterials').filter((r) => r.userId === a.userId).forEach((r) => put('savedMaterials', r));
  list(s, 'materials').filter((m) => m.status === 'published').forEach((r) => put('materials', r));
  if (!sc.role) { list(s, 'orgs').forEach((o) => put('orgs', o)); return v; } // нужен только список организаций для заявки

  const addUser = (id?: string | null) => { if (id && s.users[id] && !v.users[id]) { const u = s.users[id]; put('users', { id: u.id, rev: u.rev, code: u.code, name: u.name }); } };
  if (a.role === 'admin') {
    (['orgs', 'units', 'cohorts', 'users', 'roles', 'invites', 'consents', 'materials'] as const).forEach((c) => list(s, c).forEach((r) => put(c, c === 'invites' ? omit(r, ['codeHash']) : r)));
    // Привязка «пользователь — участник» нужна для ролей; содержимое анкет и дневников администратору не выдаётся.
    list(s, 'teachers').forEach((t) => put('teachers', { id: t.id, rev: t.rev, code: t.code, orgId: t.orgId, cohortId: t.cohortId, userId: t.userId, status: t.status }));
    list(s, 'audit').forEach((r) => put('audit', r));
    return v;
  }
  const inT = (r: Rec) => sc.teacherIds.has(r.teacherId);
  list(s, 'orgs').filter((o) => sc.orgIds.has(o.id)).forEach((o) => put('orgs', o));
  list(s, 'cohorts').filter((c) => sc.cohortIds.has(c.id)).forEach((c) => put('cohorts', c));
  if (a.role === 'head') {
    if (sc.role.unitId && s.units[sc.role.unitId]) put('units', s.units[sc.role.unitId]);
    list(s, 'assignments').filter((r) => r.byId === a.userId).forEach((r) => { put('assignments', r); addUser(r.assigneeId); });
    list(s, 'roles').filter((r) => r.role === 'methodist' && r.status === 'approved' && (r.cohortIds || []).some((c: string) => sc.cohortIds.has(c)))
      .forEach((r) => { put('roles', { id: r.id, rev: r.rev, userId: r.userId, role: r.role, cohortIds: r.cohortIds, status: r.status }); addUser(r.userId); });
    return v;
  }

  list(s, 'teachers').filter((t) => sc.teacherIds.has(t.id)).forEach((t) => { put('teachers', t); addUser(t.userId); });
  list(s, 'pairs').filter((p) => inT(p) && (a.role !== 'mentor' || p.mentorId === a.userId)).forEach((p) => { put('pairs', p); addUser(p.mentorId); });
  (['routes', 'routeVersions', 'tasks', 'completions'] as const).forEach((c) => list(s, c).filter(inT).forEach((r) => put(c, r)));
  if (a.role === 'methodist') list(s, 'importedActivity').filter(inT).forEach((r) => put('importedActivity', r));

  list(s, 'responses').filter(inT).forEach((r) => {
    if (a.role === 'teacher' || r.status === 'submitted') put('responses', r);
    else put('responses', { ...omit(r, ['answers', 'open']), answers: {}, open: {}, hidden: true } as Rec); // чужой черновик: только статус
  });
  list(s, 'cards').filter(inT).forEach((r) => put('cards', r));
  if (a.role !== 'teacher') list(s, 'ratings').filter(inT).forEach((r) => {
    const own = r.raterId === a.userId;
    // Независимость экспертов: чужие баллы видны только после отправки собственной карты.
    const mineDone = list(s, 'ratings').some((x) => x.raterId === a.userId && x.teacherId === r.teacherId && x.period === r.period && (x.status === 'submitted' || x.status === 'waived'));
    if (own || (mineDone && r.status !== 'draft')) put('ratings', r);
    else put('ratings', { ...omit(r, ['scores', 'notes']), scores: {}, notes: {}, hidden: true } as Rec);
    addUser(r.raterId);
  });
  list(s, 'events').filter((e) => sc.cohortIds.has(e.cohortId)).forEach((e) => {
    const mine = (e.participantIds || []).filter((id: string) => sc.teacherIds.has(id));
    if (a.role !== 'methodist' && !mine.length && e.hostId !== a.userId) return;
    const att = Object.fromEntries(Object.entries(e.attendance || {}).filter(([k]) => sc.teacherIds.has(k)));
    put('events', { ...e, participantIds: mine, participantCount: (e.participantIds || []).length, attendance: att }); addUser(e.hostId);
  });
  list(s, 'observations').filter((o) => inT(o) && (o.status === 'published' || o.observerId === a.userId)).forEach((r) => { put('observations', r); addUser(r.observerId); });
  list(s, 'selfAnalyses').filter((r) => inT(r) && (a.role === 'teacher' || r.status === 'submitted')).forEach((r) => put('selfAnalyses', r));
  list(s, 'diary').forEach((d) => {
    if (a.role === 'teacher' && sc.teacher && d.teacherId === sc.teacher.id) put('diary', d);
    else if (a.role === 'mentor' && inT(d) && d.sharedWith === a.userId) put('diary', d);
  });
  list(s, 'initiatives').forEach((i) => {
    const mine = i.authors.some((x: any) => sc.teacherIds.has(x.teacherId)); if (!mine) return;
    if (i.status === 'draft' && a.role !== 'teacher') { put('initiatives', { id: i.id, rev: i.rev, title: i.title, status: i.status, authors: i.authors, cohortId: i.cohortId, versions: [], comments: [], reviews: [], indicators: [], hidden: true }); return; }
    put('initiatives', i);
    i.authors.forEach((x: any) => { const t = s.teachers[x.teacherId]; if (t && !v.teachers[t.id]) put('teachers', { id: t.id, rev: t.rev, code: t.code, foreign: true, cohortId: t.cohortId }); });
  });
  list(s, 'leadership').filter(inT).forEach((r) => put('leadership', r));
  list(s, 'portfolios').filter((r) => inT(r) && (a.role === 'teacher' || r.ready)).forEach((r) => put('portfolios', r));
  if (a.role === 'methodist') {
    list(s, 'assignments').filter((r) => r.assigneeId === a.userId && r.status !== 'draft').forEach((r) => { put('assignments', r); addUser(r.byId); });
    list(s, 'materials').forEach((m) => put('materials', m));
    list(s, 'importBatches').filter((b) => sc.cohortIds.has(b.cohortId)).forEach((b) => put('importBatches', stripUndo(b)));
    list(s, 'roles').filter((r) => r.role === 'mentor' && r.status === 'approved' && (!r.orgId || sc.orgIds.has(r.orgId))).forEach((r) => { put('roles', r); addUser(r.userId); });
  }
  // Файл доступен тогда и только тогда, когда доступна запись, к которой он приложен.
  const refs = new Set<string>();
  Object.values(v.tasks).forEach((t) => (t.versions || []).forEach((x: any) => (x.files || []).forEach((f: string) => refs.add(f))));
  Object.values(v.initiatives).forEach((t) => (t.versions || []).forEach((x: any) => (x.files || []).forEach((f: string) => refs.add(f))));
  Object.values(v.observations).forEach((t) => (t.replyFiles || []).forEach((f: string) => refs.add(f)));
  list(s, 'files').filter((f) => refs.has(f.id) || f.ownerId === a.userId).forEach((f) => put('files', f));
  return v;
}
