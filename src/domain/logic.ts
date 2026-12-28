/** Производные состояния, общие для команд, сводок и экранов. */
import * as C from './calc';
import { list, type Period, type Rec, type State } from './types';

export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
/** Дата «сегодня» в часовом поясе организации. */
export const nowIn = (tz: string, at = new Date()) => { try { return new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'medium' }).format(at).replace(' ', 'T'); } catch { return at.toISOString().slice(0, 19); } };
export const todayIn = (tz: string, at = new Date()) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at); } catch { return at.toISOString().slice(0, 10); } };

export const thresholdsOf = (s: State, cohortId: string): C.Thresholds => s.cohorts[cohortId]?.thresholds || C.DEFAULT_THRESHOLDS;
export const currentCard = (s: State, teacherId: string, period: Period) => list(s, 'cards').find((c) => c.teacherId === teacherId && c.period === period && c.current) || null;
export const cardResult = (s: State, card: Rec | null) => (card ? C.expertResult(card.scores, card.thresholds || thresholdsOf(s, card.cohortId)) : null);
export const responseOf = (s: State, teacherId: string, inst: string, period: string) => list(s, 'responses').find((r) => r.teacherId === teacherId && r.instrument === inst && r.period === period) || null;
export const activeInstrument = (s: State, kind: string) => list(s, 'instruments').filter((i) => i.kind === kind && i.status === 'active').sort((a, b) => b.version - a.version)[0] || null;

export function attendanceOf(s: State, teacherId: string) {
  const req = list(s, 'events').filter((e) => e.required && e.status === 'held' && (e.participantIds || []).includes(teacherId));
  return C.attendanceCheck(req.filter((e) => e.attendance?.[teacherId]).length, req.length);
}
export function taskShare(s: State, teacherId: string) {
  const all = list(s, 'tasks').filter((t) => t.teacherId === teacherId); return { accepted: all.filter((t) => t.status === 'accepted').length, total: all.length };
}
export function completionOf(s: State, teacherId: string) {
  const route = list(s, 'routes').find((r) => r.teacherId === teacherId);
  const req = list(s, 'tasks').filter((t) => t.teacherId === teacherId && t.required);
  const routeOk = !!route?.agreed?.teacher && !!route?.agreed?.mentor && req.length > 0 && req.every((t) => t.status === 'accepted');
  const att = attendanceOf(s, teacherId);
  const presented = list(s, 'initiatives').some((i) => i.status === 'presented' && i.authors.some((x: any) => x.teacherId === teacherId));
  const fin = cardResult(s, currentCard(s, teacherId, 'final')); const tsesOut = responseOf(s, teacherId, 'tses', 'final');
  const finalOk = !!fin?.complete && tsesOut?.status === 'submitted';
  return { route: routeOk, attendance: att, initiative: presented, final: finalOk, all: routeOk && att.state === 'ok' && presented && finalOk, confirmed: list(s, 'completions').find((c) => c.teacherId === teacherId) || null };
}
/** Фактические счётчики из детального календаря. Групповое событие считается один раз. */
export function activityOf(s: State, teacherId: string) {
  const ev = list(s, 'events').filter((e) => e.status === 'held' && e.attendance?.[teacherId]); const n = (t: string[]) => ev.filter((e) => t.includes(e.type)).length;
  const t = s.teachers[teacherId]; const route = list(s, 'routes').find((r) => r.teacherId === teacherId);
  const inits = list(s, 'initiatives').filter((i) => i.authors.some((x: any) => x.teacherId === teacherId));
  return [
    route?.agreed?.teacher && route?.agreed?.mentor ? 1 : 0, list(s, 'pairs').some((p) => p.teacherId === teacherId) ? 1 : 0,
    n(['meeting', 'consultation']), n(['visit']), n(['open_lesson']), inits.some((i) => isPiloted(i)) ? 1 : 0,
    list(s, 'tasks').filter((x) => x.teacherId === teacherId && x.status === 'accepted' && x.isMaterial).length,
    ev.filter((e) => ['masterclass', 'seminar'].includes(e.type) && e.presenterId === teacherId).length, t?.flags?.regional ? 1 : 0, t?.flags?.reserve ? 1 : 0,
  ];
}
export const isPiloted = (i: Rec) => ['reviewed', 'presented'].includes(i.status) || (i.indicators || []).some((x: any) => x.before !== null && x.before !== undefined && x.before !== '' && x.after !== null && x.after !== undefined && x.after !== '');

export type NextStep = { key: string; route: string; date?: string; text?: string; params?: Record<string, any> };
/** Одно конкретное ближайшее действие педагога. */
export function nextStep(s: State, teacherId: string, today: string): NextStep {
  const needs = responseOf(s, teacherId, 'needs', 'in'); if (needs?.status !== 'submitted') return { key: 'needs', route: 'form--needs-in' };
  const tses = responseOf(s, teacherId, 'tses', 'in'); if (tses?.status !== 'submitted') return { key: 'tses_in', route: 'form--tses-in' };
  const tasks = list(s, 'tasks').filter((t) => t.teacherId === teacherId);
  const byDue = (a: Rec, b: Rec) => (a.due || '9') < (b.due || '9') ? -1 : 1;
  const rework = tasks.filter((t) => t.status === 'rework').sort(byDue)[0]; if (rework) return { key: 'rework', route: 'task--' + rework.id, date: rework.due, text: rework.title };
  const route = list(s, 'routes').find((r) => r.teacherId === teacherId); if (!route?.agreed?.teacher) return { key: 'route', route: 'route' };
  const open = tasks.filter((t) => ['planned', 'in_progress'].includes(t.status)).sort(byDue)[0]; if (open) return { key: 'task', route: 'task--' + open.id, date: open.due, text: open.title };
  const out = responseOf(s, teacherId, 'tses', 'final'); const year = s.years[s.teachers[teacherId]?.yearId];
  if (out?.status !== 'submitted' && year && today >= year.end.slice(0, 4) + '-04-15') return { key: 'tses_out', route: 'form--tses-final' };
  const ev = list(s, 'events').filter((e) => ['planned', 'moved'].includes(e.status) && e.start.slice(0, 10) >= today).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
  if (ev) return { key: 'event', route: 'event--' + ev.id, date: ev.start.slice(0, 10), text: ev.title };
  return { key: 'add_task', route: 'route' };
}
/** Месяцы учебного года без состоявшейся встречи пары (ориентир: одна встреча в месяц). */
export function meetingGaps(s: State, teacherId: string, today: string) {
  const y = s.years[s.teachers[teacherId]?.yearId]; if (!y) return [];
  const months: string[] = []; let d = y.start.slice(0, 7); const end = today < y.end ? today.slice(0, 7) : y.end.slice(0, 7);
  while (d <= end) { months.push(d); const [a, b] = d.split('-').map(Number); d = b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, '0')}`; }
  const ev = list(s, 'events').filter((e) => e.attendance?.[teacherId] && e.status === 'held' && ['meeting', 'consultation'].includes(e.type));
  return months.map((m) => ({ month: m, held: ev.filter((e) => e.start.startsWith(m)).length }));
}
