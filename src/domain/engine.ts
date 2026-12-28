import { handlers } from './commands';
import { project, scopeOf } from './policy';
import { summary, surveyResults, type Filters } from './summary';
import { forkState, Tx } from './tx';
import { DomainError, type Actor, type Command, type State } from './types';

export function execute(state: State, actor: Actor, cmd: Command, newId: () => string): { state: State; tx: Tx; result: any } {
  const h = Object.prototype.hasOwnProperty.call(handlers, cmd.type) ? handlers[cmd.type] : null; if (!h) throw new DomainError('unknown_command');
  if (actor.mode === 'work' && !['consent.give', 'consent.withdraw', 'invite.accept', 'role.request', 'notification.read'].includes(cmd.type) && !Object.values(state.consents).some((c) => c.userId === actor.userId && c.status === 'active')) throw new DomainError('consent_required', {}, 403);
  const s = forkState(state); const tx = new Tx(s, actor, newId); const result = h(tx, cmd); return { state: s, tx, result: result ?? null };
}
export function query(state: State, actor: Actor, name: string, p: any): any {
  if (name === 'summary') return summary(state, actor, (p || {}) as Filters);
  if (name === 'survey') return surveyResults(state, actor, p.kind);
  if (name === 'headTable') { // сводная таблица по школам для руководителя: те же правила подавления
    const all = summary(state, actor, { yearId: p?.yearId, period: p?.period }); return { all, orgs: all.byOrg.map((o) => ({ id: o.id, s: summary(state, actor, { yearId: p?.yearId, period: p?.period, orgId: o.id }) })) };
  }
  if (name === 'coauthor') { // соавтор по коду: только педагог того же набора
    const me = scopeOf(state, actor).teacher; const x = actor.role === 'teacher' && me ? Object.values(state.teachers).find((q) => q.cohortId === me.cohortId && q.code === String(p?.code || '').trim().toUpperCase()) : null;
    if (!x) throw new DomainError('not_found', {}, 404); return { id: x.id };
  }
  throw new DomainError('unknown_query');
}
export { project };
