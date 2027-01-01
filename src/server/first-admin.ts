import { randomUUID } from 'node:crypto';
import { nowIn } from '../domain/logic';
import { checkPassword, hashPassword, MIN_PASSWORD, newLogin, setTemp, tempPassword } from './auth';
import { tx, type Client } from './db';
import { insertRec } from './repo';
const audit = (c: Client, action: string, id: string) => insertRec(c, 'audit', { id: randomUUID(), rev: 1, at: nowIn('Asia/Almaty'), userId: null, role: null, action, objType: 'user', objId: id, meta: {} });
async function create(c: Client, login: string, hash: string): Promise<string> {
  const at = nowIn('Asia/Almaty'), id = 'u-' + randomUUID(); const n = (await c.query("select count(*)::int n from users where code like 'А-%'")).rows[0].n;
  await insertRec(c, 'users', { id, rev: 1, code: 'А-' + String(n + 1).padStart(2, '0'), login, locale: 'ru', createdAt: at });
  await insertRec(c, 'roles', { id: randomUUID(), rev: 1, userId: id, role: 'admin', orgId: null, unitId: null, cohortIds: [], status: 'approved', approvedBy: null, approvedAt: at }); await setTemp(c, id, login, hash); await audit(c, 'account.create', id); return id;
}
/** Администратор с логином admin. Пароль задаётся в настройках хостинга; новое значение применяется один раз: это же способ восстановить доступ. */
export async function seedAdmin(password: string): Promise<'created' | 'reset' | 'same'> {
  if (password.length < MIN_PASSWORD) throw new Error(`ADMIN_PASSWORD: нужно не меньше ${MIN_PASSWORD} знаков`); const h = await hashPassword(password);
  return tx('write', async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtext('pvp-admin'))"); const r = (await c.query("select user_id, seed_hash from accounts where login = 'admin'")).rows[0];
    if (r?.seed_hash && (await checkPassword(password, r.seed_hash))) return 'same'; const id = r?.user_id ?? (await create(c, 'admin', h)); if (r) { await setTemp(c, id, null, h); await audit(c, 'account.reset', id); }
    await c.query('update accounts set seed_hash = $2 where user_id = $1', [id, h]); return r ? 'reset' : 'created';
  });
}
/** Ещё один администратор для своего сервера: логин и временный пароль показываются один раз. */
export async function newAdmin(): Promise<{ login: string; password: string }> { const login = newLogin('admin'), password = tempPassword(), h = await hashPassword(password); await tx('write', (c) => create(c, login, h)); return { login, password }; }
