/** Загрузка журнала: предварительный просмотр, подтверждение, отмена с проверкой последующих правок. */
import * as C from './calc';
import { activeInstrument, currentCard, responseOf, thresholdsOf } from './logic';
import { DomainError, type Command, type Period, type Rec } from './types';
import type { Tx } from './tx';

export interface Issue { level: 'error' | 'warning'; code: string; sheet: string; cell: string; value?: string }
export interface ParsedJournal {
  fileName: string; hash: string; demo: string[]; issues: Issue[];
  roster: { row: number; code: string; org: string; subject: string; experience: number | null; mentor: string }[];
  measures: Record<'in' | 'mid' | 'final' | 'tsesIn' | 'tsesOut' | 'needs', Record<number, C.Answers>>;
  activity: Record<number, (number | null)[]>;
}
const CODE = /^[ПP]-?\d{1,4}$/i;
const same = (a: C.Answers = {}, b: C.Answers = {}, n = 30) => { for (let i = 1; i <= n; i++) if ((a[i] ?? null) !== (b[i] ?? null)) return false; return true; };
const MEASURES = [['in', 'expert', 'in'], ['mid', 'expert', 'mid'], ['final', 'expert', 'final'], ['tsesIn', 'tses', 'in'], ['tsesOut', 'tses', 'final'], ['needs', 'needs', 'in']] as const;

function plan(t: Tx, j: ParsedJournal, cohort: Rec) {
  return j.roster.map((r) => {
    const byCode = CODE.test(r.code); const ex = byCode ? t.one('teachers', (x) => x.cohortId === cohort.id && x.code === r.code.toUpperCase()) : null; const items: { key: string; state: string; answered: number; n: number }[] = [];
    for (const [k, inst, per] of MEASURES) {
      const a = j.measures[k][r.row]; const answered = a ? C.answeredCount(inst, a) : 0; const n = inst === 'expert' ? 20 : inst === 'tses' ? 24 : 30; if (!answered) continue;
      let state = 'new'; if (ex) { const old = inst === 'expert' ? currentCard(t.s, ex.id, per as Period)?.scores : responseOf(t.s, ex.id, inst, per)?.answers; if (old && Object.keys(old).length) state = same(old, a) ? 'same' : 'change'; }
      items.push({ key: k, state, answered, n });
    }
    const act = j.activity[r.row]; if (act?.some((v) => v !== null)) { const old = ex ? t.s.importedActivity[ex.id] : null; items.push({ key: 'activity', state: !old ? 'new' : JSON.stringify(old.values) === JSON.stringify(act) ? 'same' : 'change', answered: act.filter((v) => v !== null).length, n: 10 }); }
    return { row: r.row, code: r.code, org: r.org, needsMatch: !byCode, teacherId: ex?.id || null, items };
  });
}
export function previewImport(t: Tx, p: Command) {
  const j = p.parsed as ParsedJournal; const cohort = t.must('cohorts', p.cohortId);
  if (t.actor.mode === 'work' && j.demo.length) throw new DomainError('import_demo', { cells: j.demo.slice(0, 3).join(', ') });
  const known = t.list('orgs', (o) => cohort.orgIds.includes(o.id)); const rows = plan(t, j, cohort);
  const orgs = [...new Set(j.roster.map((r) => r.org).filter(Boolean))].map((name) => ({ name, orgId: known.find((o) => o.name === name || o.nameKk === name)?.id || null }));
  const b = t.put('importBatches', { cohortId: cohort.id, fileName: String(j.fileName).slice(0, 200), hash: j.hash, demo: j.demo.length > 0, status: 'preview', at: t.actor.now, byId: t.actor.userId, parsed: j, issues: j.issues, rows, orgs });
  return { id: b.id };
}
export function commitImport(t: Tx, b: Rec, p: Command) {
  if (b.status === 'committed') return { id: b.id, repeated: true }; if (b.status !== 'preview') throw new DomainError('bad_state');
  const j = b.parsed as ParsedJournal; if (j.issues.some((i) => i.level === 'error')) throw new DomainError('import_errors', { n: j.issues.filter((i) => i.level === 'error').length });
  const cohort = t.must('cohorts', b.cohortId); const rows = plan(t, j, cohort); const before = new Set(t.changed.keys()); const proto = { created: 0, added: 0, same: 0, changed: 0, skipped: 0 };
  const orgOf = (name: string) => { const id = (b.orgs as any[]).find((o) => o.name === name)?.orgId || p.orgMap?.[name]; if (!id || !cohort.orgIds.includes(id)) throw new DomainError('import_org', { name: name || '—' }); return id as string; };
  const used = new Set<string>();
  for (const r of rows) {
    const src = j.roster.find((x) => x.row === r.row)!; let x: Rec | null = r.teacherId ? t.must('teachers', r.teacherId) : null; let code = src.code.toUpperCase();
    if (r.needsMatch) { // в журнале указаны Ф. И. О.: соответствие подтверждает человек
      const m = p.rowMap?.[r.row]; if (!m) throw new DomainError('import_match', { row: r.row });
      if (m.startsWith('new:')) { code = m.slice(4).toUpperCase(); if (!CODE.test(code)) throw new DomainError('import_match', { row: r.row }); x = t.one('teachers', (q) => q.cohortId === cohort.id && q.code === code); if (x) throw new DomainError('import_match', { row: r.row }); }
      else { x = t.must('teachers', m); if (x.cohortId !== cohort.id) throw new DomainError('import_match', { row: r.row }); }
    }
    if (!x) { x = t.put('teachers', { code, cohortId: cohort.id, orgId: orgOf(src.org), yearId: cohort.yearId, userId: null, subjects: src.subject ? [src.subject] : [], lang: 'ru', experience: src.experience ?? 0, mentorLabel: CODE.test(src.mentor.replace(/^[НH]/i, 'П')) ? src.mentor : '', status: 'active' }); proto.created++; }
    if (used.has(x.id)) throw new DomainError('import_match', { row: r.row }); used.add(x.id);
    const keys = { teacherId: x.id, cohortId: x.cohortId, orgId: x.orgId };
    for (const [k, inst, per] of MEASURES) {
      const a = j.measures[k][r.row]; if (!a || !C.answeredCount(inst, a)) continue;
      if (inst === 'expert') {
        const cur = currentCard(t.s, x.id, per as Period); if (cur && same(cur.scores, a)) { proto.same++; continue; } if (cur && !p.overwrite) { proto.skipped++; continue; }
        if (cur) { t.put('cards', { ...cur, current: false, supersededAt: t.actor.now }); proto.changed++; } else proto.added++;
        t.put('cards', { ...keys, yearId: x.yearId, instrument: 'expert', instrumentId: activeInstrument(t.s, 'expert')?.id, period: per, ver: (cur?.ver || 0) + 1, scores: a, notes: {}, ratingIds: [], thresholds: cur?.thresholds || thresholdsOf(t.s, x.cohortId), basis: cur ? `import:${b.id}` : '', supersedes: cur?.id || null, current: true, source: 'import', batchId: b.id, date: cohort.measures?.[per]?.to || t.actor.today, byId: t.actor.userId, at: t.actor.now });
      } else {
        const cur = responseOf(t.s, x.id, inst, per); if (cur && Object.keys(cur.answers || {}).length) { if (same(cur.answers, a)) { proto.same++; continue; } if (!p.overwrite || cur.source !== 'import') { proto.skipped++; continue; } proto.changed++; } else proto.added++;
        const full = C.isComplete(inst, a); const q = inst === 'needs' && full ? C.proposePriorities(a)! : null;
        t.put('responses', { ...cur, id: cur?.id, ...keys, yearId: x.yearId, authorId: null, instrument: inst, instrumentId: activeInstrument(t.s, inst)?.id, period: per, answers: a, open: cur?.open || {}, status: full ? 'submitted' : 'draft', submittedAt: full ? t.actor.now : null, date: cohort.measures?.[per]?.to || t.actor.today, source: 'import', batchId: b.id, priorities: q ? { proposed: q.blocks, chosen: q.blocks, tie: q.tie, allHigh: q.allHigh, reason: '' } : null });
      }
    }
    const act = j.activity[r.row]; if (act?.some((v) => v !== null)) { const old = t.get('importedActivity', x.id); if (old && JSON.stringify(old.values) === JSON.stringify(act)) proto.same++; else if (old && !p.overwrite) proto.skipped++; else { t.put('importedActivity', { ...old, id: x.id, ...keys, values: act, batchId: b.id }); old ? proto.changed++ : proto.added++; } }
  }
  const undo = [...t.changed.entries()].filter(([k, c]) => !before.has(k) && !['audit', 'notifications', 'importBatches'].includes(c.coll)).map(([, c]) => ({ coll: c.coll, id: c.id, before: c.before, afterRev: c.rec!.rev }));
  t.put('importBatches', { ...b, status: 'committed', committedAt: t.actor.now, protocol: proto, undo, parsed: null }); t.audit('import.commit', 'import', b.id, proto); return { id: b.id, protocol: proto };
}
export function undoImport(t: Tx, b: Rec, _p: Command) {
  if (b.status !== 'committed') throw new DomainError('bad_state');
  const last = t.list('importBatches', (x) => x.cohortId === b.cohortId && x.status === 'committed').sort((x, y) => (x.committedAt < y.committedAt ? 1 : -1))[0]; if (last.id !== b.id) throw new DomainError('import_not_last');
  const conflicts: any[] = []; let reverted = 0; const list = [...(b.undo as any[])].reverse();
  for (const u of list) {
    const cur = t.s[u.coll as 'cards'][u.id];
    if (!cur || cur.rev !== u.afterRev) { conflicts.push({ coll: u.coll, id: u.id }); continue; }
    if (u.coll === 'teachers' && !u.before && Object.values({ ...t.s.cards, ...t.s.responses, ...t.s.pairs, ...t.s.tasks, ...t.s.routes }).some((r: any) => r.teacherId === u.id && !list.some((q) => q.id === r.id && !conflicts.some((c) => c.id === q.id)))) { conflicts.push({ coll: u.coll, id: u.id }); continue; }
    if (u.before) t.put(u.coll, u.before); else t.del(u.coll, u.id); reverted++;
  }
  t.put('importBatches', { ...b, status: 'undone', undoneAt: t.actor.now, undo: null, conflicts: conflicts.length, reverted }); t.audit('import.undo', 'import', b.id, { reverted, conflicts: conflicts.length }); return { reverted, conflicts: conflicts.length };
}
