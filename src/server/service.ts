/** Рабочие операции: одна транзакция на команду, повтор по opId, повторная проверка роли при каждом запросе. */
import { randomUUID } from 'node:crypto';
import { execute, project, query } from '../domain/engine';
import { nowIn, todayIn } from '../domain/logic';
import { DomainError, type Actor, type Command, type Rec, type State } from '../domain/types';
import { cfg } from './config';
import { tx, type Client } from './db';
import { loadState, persist } from './repo';

export interface Me { userId: string; hash: string; email: string }
const tzOf = (s: State, userId: string, role: Rec | null) => { const org = role?.role === 'teacher' ? Object.values(s.teachers).find((t) => t.userId === userId && t.status === 'active')?.orgId : role?.orgId || s.units[role?.unitId]?.orgIds?.[0]; return s.orgs[org]?.tz || 'Asia/Almaty'; };
export const actorOf = (s: State, userId: string, role: Rec | null): Actor => { const tz = tzOf(s, userId, role); return { userId, role: role?.role || null, roleId: role?.id || null, mode: 'work', now: nowIn(tz), today: todayIn(tz), surveyEnabled: false }; };
/** В рабочем режиме опрос закрыт: связь ответа с пользователем в журнале базы не исключена, поэтому анонимность не обещается. */
const view = (s: State, a: Actor) => ({ state: project(s, a), me: { userId: a.userId, code: s.users[a.userId]?.code || s.users[a.userId]?.name || '', role: a.role, roleId: a.roleId }, today: a.today, now: a.now, config: { ai: !!cfg().aiKey, survey: false, appUrl: cfg().appUrl, standalone: false } });
export const getView = (me: Me, role: string | null) => tx('read', async (c) => { const { s, role: r } = await loadState(c, me.userId, role); return view(s, actorOf(s, me.userId, r)); });
export const runQuery = (me: Me, role: string | null, name: string, p: any) => tx('read', async (c) => {
  const { s, role: r } = await loadState(c, me.userId, role); const a = actorOf(s, me.userId, r); if (!consent(s, me.userId)) throw new DomainError('consent_required', {}, 403); return query(s, a, name, p);
});
export const consent = (s: State, userId: string) => Object.values(s.consents).some((x) => x.userId === userId && x.status === 'active');

const RETRY = new Set(['40001', '40P01', '23505']);
export async function runCommand(me: Me, role: string | null, cmd: Command, extra?: (c: Client, result: any) => Promise<void>) {
  const opId = typeof cmd.opId === 'string' && cmd.opId.length <= 80 ? cmd.opId : null;
  for (let n = 0; ; n++) {
    try {
      return await tx('write', async (c) => {
        await c.query("select pg_advisory_xact_lock(hashtext('pvp-commands'))"); // записи идут по одной: проверки «нет пересечений» и «последний администратор» остаются верными
        const load = () => loadState(c, me.userId, role, { invites: cmd.type === 'invite.accept', cardsOf: cmd.type === 'cohort.save' ? cmd.id : undefined }); const { s, role: r } = await load(); const a = actorOf(s, me.userId, r);
        if (opId) { const old = await c.query('select result from processed_ops where user_id = $1 and op_id = $2', [me.userId, opId]); if (old.rows[0]) return { view: view(s, a), result: old.rows[0].result }; }
        const x = execute(s, a, cmd, () => randomUUID()); await persist(c, x.tx); await extra?.(c, x.result);
        if (opId) { await c.query('insert into processed_ops (user_id, op_id, result) values ($1, $2, $3)', [me.userId, opId, JSON.stringify(x.result)]); await c.query("delete from processed_ops where user_id = $1 and at < now() - interval '7 days'", [me.userId]); }
        const fresh = await load(); return { view: view(fresh.s, actorOf(fresh.s, me.userId, fresh.role)), result: x.result }; // роль могла измениться самой командой
      });
    } catch (e: any) {
      if ((e?.code === 'stale' || RETRY.has(e?.code)) && n < 3) continue; if (e?.code === '23505') throw new DomainError('duplicate', {}, 409); if (e?.code === 'stale') throw new DomainError('bad_state', {}, 409); throw e;
    }
  }
}
