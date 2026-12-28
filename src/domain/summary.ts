/** Сводные показатели методиста и руководителя. Все графики и выгрузки строятся из этой структуры. */
import * as C from './calc';
import { scopeOf } from './policy';
import { activePair } from './policy';
import { activityOf, cardResult, currentCard, isPiloted, responseOf, taskShare, thresholdsOf } from './logic';
import { DomainError, list, PERIODS, type Actor, type Period, type Rec, type State } from './types';

export interface Filters { yearId?: string; cohortId?: string; orgId?: string; subject?: string; experience?: string; period?: 'year' | 'h1' | 'h2' }
export const EXPERIENCE = ['0-1', '2-3', '4+'] as const;
export const expBand = (n: number) => (n <= 1 ? '0-1' : n <= 3 ? '2-3' : '4+');
const HIDDEN = null;
type N = number | null;
export interface Summary {
  suppressed: boolean; smallGroup: number; n: number; mentored: number; byOrg: { id: string; n: N }[]; range: [string, string];
  measures: Record<Period, { approved: number; draft: number; missing: number }>; forms: { needs: number; tsesIn: number; tsesOut: number };
  monitored: number; insufficient: number;
  available: Record<Period, { n: number; criteria: N[]; overall: N; index: N }> | null;
  same: { n: number; hidden: boolean; periods: Record<Period, { criteria: N[]; overall: N; index: N }> } ;
  pairs: { n: number; hidden: boolean; in: { criteria: N[]; overall: N; index: N }; final: { criteria: N[]; overall: N; index: N }; stats: C.PairedStats | null; up: N; sameN: N; down: N; levelUp: N; levelDown: N; growthInside: N };
  levels: Record<Period, { n: number; low: N; mid: N; high: N; hidden: boolean }>; levelsPaired: boolean;
  needs: { n: number; hidden: boolean; counts: N[] };
  tses: { nIn: number; nOut: number; nPairs: number; in: N[]; out: N[]; hidden: boolean };
  activity: { meetings: number; participations: number; visits: number; openLessons: number; initiatives: number; authors: number; piloted: number; presented: number; materials: number; masterclasses: number; regional: number; reserve: number; groupEvents: number };
  imported: { n: number; totals: number[] } | null;
  tasks: { accepted: number; total: number }; attendance: { attended: number; required: number }; load: { mentors: number; max: number; avg: N };
  thresholds: string[]; rows: any[] | null;
}
const block = (rs: C.ExpertResult[]) => { const cr = [0, 1, 2, 3, 4].map((i) => C.mean(rs.map((r) => r.criteria[i]!))); const o = C.mean(rs.map((r) => r.overall!)); return { criteria: cr, overall: o, index: C.index3(o) }; };
const empty = { criteria: [null, null, null, null, null] as N[], overall: null, index: null };

export function selectTeachers(s: State, base: Rec[], f: Filters): Rec[] {
  return base.filter((t) => (!f.yearId || t.yearId === f.yearId) && (!f.cohortId || t.cohortId === f.cohortId) && (!f.orgId || t.orgId === f.orgId) && (!f.subject || (t.subjects || []).includes(f.subject)) && (!f.experience || expBand(t.experience) === f.experience));
}
export function rangeOf(s: State, f: Filters): [string, string] {
  const ys = list(s, 'years').sort((a, b) => (a.start < b.start ? 1 : -1)); const y = (f.yearId && s.years[f.yearId]) || ys[0]; if (!y) return ['0000-01-01', '9999-12-31']; const jan = `${+y.start.slice(0, 4) + 1}-01-01`;
  return f.period === 'h1' ? [y.start, `${y.start.slice(0, 4)}-12-31`] : f.period === 'h2' ? [jan, y.end] : [y.start, y.end];
}
function compute(s: State, a: Actor, ts: Rec[], f: Filters, withRows: boolean): Summary {
  const range = rangeOf(s, f); const inR = (d?: string | null) => !!d && d.slice(0, 10) >= range[0] && d.slice(0, 10) <= range[1]; const ids = new Set(ts.map((t) => t.id));
  const res = ts.map((t) => { const m: any = {}; PERIODS.forEach((p) => { const c = currentCard(s, t.id, p); const r = c && inR(c.date) ? cardResult(s, c) : null; m[p] = r?.complete ? r : null; }); return { t, m: m as Record<Period, C.ExpertResult | null> }; });
  const draft = (id: string, p: Period) => list(s, 'ratings').some((r) => r.teacherId === id && r.period === p && r.status !== 'waived') || (currentCard(s, id, p) && !cardResult(s, currentCard(s, id, p))!.complete);
  const measures: any = {}; PERIODS.forEach((p) => { const ap = res.filter((r) => r.m[p]).length; const dr = res.filter((r) => !r.m[p] && draft(r.t.id, p)).length; measures[p] = { approved: ap, draft: dr, missing: ts.length - ap - dr }; });
  const available: any = {}; PERIODS.forEach((p) => { const rs = res.map((r) => r.m[p]).filter(Boolean) as C.ExpertResult[]; available[p] = { n: rs.length, ...(rs.length ? block(rs) : empty) }; });
  const all3 = res.filter((r) => r.m.in && r.m.mid && r.m.final); const pr = res.filter((r) => r.m.in && r.m.final);
  const deltas = pr.map((r) => C.diff(r.m.in!.overall, r.m.final!.overall)!); const rank = { low: 0, mid: 1, high: 2 }; const lv = pr.map((r) => rank[r.m.final!.level!] - rank[r.m.in!.level!]);
  const levels: any = {}; PERIODS.forEach((p) => { const rs = res.map((r) => r.m[p]).filter(Boolean) as C.ExpertResult[]; const c = (l: string) => rs.filter((r) => r.level === l).length; levels[p] = { n: rs.length, low: c('low'), mid: c('mid'), high: c('high'), hidden: false }; });
  const needsR = ts.map((t) => responseOf(s, t.id, 'needs', 'in')).filter((r) => r?.status === 'submitted' && inR(r.date)) as Rec[]; const counts = [0, 0, 0, 0, 0, 0]; needsR.forEach((r) => (r.priorities?.chosen || []).forEach((b: number) => counts[b]++));
  const tIn = ts.map((t) => { const r = responseOf(s, t.id, 'tses', 'in'); return r?.status === 'submitted' && inR(r.date) ? r : null; }), tOut = ts.map((t) => { const r = responseOf(s, t.id, 'tses', 'final'); return r?.status === 'submitted' && inR(r.date) ? r : null; });
  const both = ts.map((_, i) => [tIn[i], tOut[i]]).filter(([x, y]) => x && y) as Rec[][]; const tm = (k: number) => [0, 1, 2].map((b) => C.mean(both.map((x) => C.blockMeans('tses', x[k].answers)[b]!)));
  const ev = list(s, 'events').filter((e) => e.status === 'held' && inR(e.start) && (e.participantIds || []).some((i: string) => ids.has(i))); const cnt = (k: string[]) => ev.filter((e) => k.includes(e.type)).length;
  const inits = list(s, 'initiatives').filter((i) => i.status !== 'draft' && i.authors.some((x: any) => ids.has(x.teacherId)) && inR(i.history?.[0]?.at)); const req = ev.filter((e) => e.required); let attended = 0, required = 0; req.forEach((e) => e.participantIds.forEach((i: string) => { if (ids.has(i)) { required++; if (e.attendance?.[i]) attended++; } }));
  const imp = ts.map((t) => s.importedActivity[t.id]).filter(Boolean); const mentorIds = ts.map((t) => list(s, 'pairs').find((p) => p.teacherId === t.id && activePair(p, a.today))?.mentorId).filter(Boolean) as string[]; const loads = Object.values(mentorIds.reduce((m, id) => ({ ...m, [id]: (m[id] || 0) + 1 }), {} as Record<string, number>));
  const tasks = ts.map((t) => taskShare(s, t.id)); const orgIds = [...new Set(ts.map((t) => t.orgId))];
  return {
    suppressed: false, smallGroup: 5, n: ts.length, mentored: mentorIds.length, byOrg: orgIds.map((id) => ({ id, n: ts.filter((t) => t.orgId === id).length })), range, measures,
    forms: { needs: needsR.length, tsesIn: tIn.filter(Boolean).length, tsesOut: tOut.filter(Boolean).length }, monitored: pr.length, insufficient: ts.length - pr.length, available,
    same: { n: all3.length, hidden: false, periods: Object.fromEntries(PERIODS.map((p) => [p, all3.length ? block(all3.map((r) => r.m[p]!)) : empty])) as any },
    pairs: { n: pr.length, hidden: false, in: pr.length ? block(pr.map((r) => r.m.in!)) : empty, final: pr.length ? block(pr.map((r) => r.m.final!)) : empty, stats: C.pairedStats(pr.map((r) => [r.m.in!.overall!, r.m.final!.overall!])), up: deltas.filter((d) => C.trend(d) === 'up').length, sameN: deltas.filter((d) => C.trend(d) === 'same').length, down: deltas.filter((d) => C.trend(d) === 'down').length, levelUp: lv.filter((x) => x > 0).length, levelDown: lv.filter((x) => x < 0).length, growthInside: lv.filter((x, i) => x === 0 && C.trend(deltas[i]) === 'up').length },
    levels, levelsPaired: false, needs: { n: needsR.length, hidden: false, counts }, tses: { nIn: tIn.filter(Boolean).length, nOut: tOut.filter(Boolean).length, nPairs: both.length, in: tm(0), out: tm(1), hidden: false },
    activity: { meetings: cnt(['meeting', 'consultation']), participations: ev.reduce((n, e) => n + e.participantIds.filter((i: string) => ids.has(i) && e.attendance?.[i]).length, 0), visits: cnt(['visit']), openLessons: cnt(['open_lesson']), initiatives: inits.length, authors: new Set(inits.flatMap((i) => i.authors.map((x: any) => x.teacherId)).filter((i) => ids.has(i))).size, piloted: inits.filter(isPiloted).length, presented: inits.filter((i) => i.status === 'presented').length, materials: list(s, 'tasks').filter((t) => ids.has(t.teacherId) && t.status === 'accepted' && t.isMaterial && inR(t.acceptedAt)).length, masterclasses: cnt(['masterclass', 'seminar']), regional: ts.filter((t) => t.flags?.regional).length, reserve: ts.filter((t) => t.flags?.reserve).length, groupEvents: ev.filter((e) => e.participantIds.length > 1).length },
    imported: imp.length ? { n: imp.length, totals: Array.from({ length: 10 }, (_, i) => C.sum(imp.map((r) => r.values[i] || 0))) } : null,
    tasks: { accepted: C.sum(tasks.map((x) => x.accepted)), total: C.sum(tasks.map((x) => x.total)) }, attendance: { attended, required }, load: { mentors: loads.length, max: Math.max(0, ...loads), avg: C.mean(loads) },
    thresholds: [...new Set(ts.map((t) => { const h = thresholdsOf(s, t.cohortId); return `${h.version}:${h.low.toFixed(4)}:${h.high.toFixed(4)}`; }))],
    rows: withRows ? res.map((r) => ({ id: r.t.id, code: r.t.code, orgId: r.t.orgId, subjects: r.t.subjects, experience: r.t.experience, mentorId: list(s, 'pairs').find((p) => p.teacherId === r.t.id && activePair(p, a.today))?.mentorId || null, in: r.m.in?.overall ?? null, mid: r.m.mid?.overall ?? null, final: r.m.final?.overall ?? null, lin: r.m.in?.level ?? null, lfin: r.m.final?.level ?? null, needs: responseOf(s, r.t.id, 'needs', 'in')?.priorities?.chosen ?? null, activity: activityOf(s, r.t.id) })) : null,
  };
}
/** Защита малых групп: скрываем значения, которые можно восстановить вычитанием. */
function protect(sum: Summary, k: number, show: { people: boolean; pairs: boolean; needs: boolean }): Summary {
  const o: Summary = { ...sum, smallGroup: k, rows: null, available: null };
  if (!show.people) return { ...o, suppressed: true, n: 0, mentored: 0, byOrg: [], measures: null as any, forms: null as any, monitored: 0, insufficient: 0, same: { n: 0, hidden: true, periods: { in: empty, mid: empty, final: empty } }, pairs: { ...o.pairs, n: 0, hidden: true, in: empty, final: empty, stats: null, up: null, sameN: null, down: null, levelUp: null, levelDown: null, growthInside: null }, levels: null as any, needs: { n: 0, hidden: true, counts: [null, null, null, null, null, null] }, tses: { nIn: 0, nOut: 0, nPairs: 0, in: [], out: [], hidden: true }, activity: null as any, imported: null, tasks: null as any, attendance: null as any, load: null as any };
  const mask = (v: number[]) => { const h = C.suppress(v, k); return v.map((x, i) => (h[i] ? HIDDEN : x)); };
  o.byOrg = ((m) => sum.byOrg.map((b, i) => ({ id: b.id, n: m[i] })))(mask(sum.byOrg.map((b) => b.n!)));
  if (!show.pairs || sum.pairs.n < k) { o.pairs = { ...sum.pairs, hidden: true, in: empty, final: empty, stats: null, up: null, sameN: null, down: null, levelUp: null, levelDown: null, growthInside: null }; o.same = { ...sum.same, hidden: true, periods: { in: empty, mid: empty, final: empty } }; o.levels = { in: hid(sum, 'in'), mid: hid(sum, 'mid'), final: hid(sum, 'final') }; o.tses = { ...sum.tses, in: [], out: [], hidden: true }; }
  else {
    const p = sum.pairs; const [u, s, d] = mask([p.up!, p.sameN!, p.down!]); const lvl = mask([p.levelUp!, p.levelDown!, p.growthInside!, p.n - p.levelUp! - p.levelDown! - p.growthInside!]); o.pairs = { ...p, up: u, sameN: s, down: d, levelUp: lvl[0], levelDown: lvl[1], growthInside: lvl[2] };
    // Вход и итог руководитель видит только на сопоставимых парах; промежуточный замер — на тех из них, у кого он есть.
    const midOk = sum.same.n >= k; o.same = { n: sum.same.n, hidden: !midOk, periods: { in: empty, mid: midOk ? sum.same.periods.mid : empty, final: empty } }; if (sum.tses.nPairs < k) o.tses = { ...sum.tses, in: [], out: [], hidden: true };
  }
  if (!show.needs || sum.needs.n < k) o.needs = { n: sum.needs.n, hidden: true, counts: [null, null, null, null, null, null] }; else o.needs = { ...sum.needs, counts: mask(sum.needs.counts as number[]) };
  o.activity = { ...sum.activity, regional: null as any, reserve: null as any }; o.imported = null; return o;
}
const hid = (s: Summary, p: Period) => ({ n: s.levels[p].n, low: null, mid: null, high: null, hidden: true });

export function summary(s: State, a: Actor, f: Filters): Summary {
  const sc = scopeOf(s, a); if (!sc.role || !['methodist', 'head'].includes(a.role || '')) throw new DomainError('forbidden', {}, 403);
  if (f.orgId && !sc.orgIds.has(f.orgId)) throw new DomainError('forbidden', {}, 403); if (f.cohortId && !sc.cohortIds.has(f.cohortId)) throw new DomainError('forbidden', {}, 403);
  const base = list(s, 'teachers').filter((t) => sc.teacherIds.has(t.id) && t.status !== 'left'); const sel = selectTeachers(s, base, f);
  if (a.role === 'methodist') return compute(s, a, sel, f, true);
  const dims = (['orgId', 'cohortId', 'subject', 'experience'] as const).filter((d) => f[d]); if (dims.length > 1) throw new DomainError('head_one_filter');
  const k = Math.max(5, ...list(s, 'cohorts').filter((c) => sc.cohortIds.has(c.id)).map((c) => c.smallGroup || 5)); const yr = base.filter((t) => !f.yearId || t.yearId === f.yearId); const full = compute(s, a, sel, f, false);
  let show = { people: sel.length >= k, pairs: true, needs: true };
  if (dims.length) {
    const d = dims[0]; const key = (t: Rec): string => (d === 'subject' ? (t.subjects || [])[0] || '-' : d === 'experience' ? expBand(t.experience) : t[d]); const cells = [...new Set(yr.map(key))].sort(); const at = cells.indexOf(f[d]!); if (at < 0) return protect(full, k, { people: false, pairs: false, needs: false });
    // Предмет у руководителя — основной, чтобы ячейки не пересекались и вычитание было невозможно.
    const groups = cells.map((c) => compute(s, a, yr.filter((t) => key(t) === c), { yearId: f.yearId, period: f.period }, false)); const vis = (v: number[]) => !C.suppress(v, k)[at] && v[at] >= k;
    show = { people: vis(groups.map((g) => g.n)), pairs: vis(groups.map((g) => g.pairs.n)) && vis(groups.map((g) => g.same.n)), needs: vis(groups.map((g) => g.needs.n)) }; return finalize(protect(groups[at], k, show), k);
  }
  return finalize(protect(full, k, show), k);
}
/** Распределение по уровням для руководителя: только сопоставимые пары, ячейки 1…k−1 скрыты. */
function finalize(o: Summary, k: number): Summary {
  if (o.suppressed || o.pairs.hidden) return o; const lv: any = {};
  PERIODS.forEach((p) => { const x = o.levels[p]; if (x.n < k) { lv[p] = { ...x, low: null, mid: null, high: null, hidden: true }; return; } const v = [x.low!, x.mid!, x.high!]; const h = C.suppress(v, k); lv[p] = { n: x.n, low: h[0] ? null : v[0], mid: h[1] ? null : v[1], high: h[2] ? null : v[2], hidden: false }; }); o.levels = lv; return o;
}
export function surveyResults(s: State, a: Actor, kind: 'surveyTeacher' | 'surveyMentor') {
  const sc = scopeOf(s, a); if (!sc.role || !['methodist', 'head'].includes(a.role || '')) throw new DomainError('forbidden', {}, 403);
  if (a.role === 'head' && !sc.role.unitId) return { n: 0, hidden: true, means: [], open: [] }; // опрос хранится по группе, без школы — выделить одну школу нельзя
  const rs = list(s, 'surveyAnswers').filter((r) => r.kind === kind && sc.cohortIds.has(r.cohortId)); const n = rs.length; if (n < 5) return { n, hidden: true, means: [], open: [] };
  const q = kind === 'surveyTeacher' ? 8 : 6; const means = Array.from({ length: q }, (_, i) => C.mean(rs.map((r) => r.answers[i + 1])));
  const open = a.role === 'methodist' ? [1, 2, 3].map((i) => rs.map((r) => r.open?.[i]).filter(Boolean).sort()) : []; return { n, hidden: false, means, open };
}
