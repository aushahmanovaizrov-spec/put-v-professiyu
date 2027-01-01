/** Вход по логину и паролю и серверные сеансы. Почта и имена для входа не нужны и не хранятся. */
import { createHash, createHmac, randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { nowIn } from '../domain/logic';
import { DomainError } from '../domain/types';
import { cfg } from './config';
import { pool, tx, type Client } from './db';
import { insertRec } from './repo';

export const sha = (x: string) => createHash('sha256').update(x).digest('hex');
export const token = (n = 32) => randomBytes(n).toString('base64url');
export const hmac = (x: string) => createHmac('sha256', cfg().sessionSecret).update(x).digest('base64url');
export const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const DAY = 86400; const SESSION_DAYS = 7, IDLE_HOURS = 12;
const name = (n: string) => (cfg().secure ? '__Host-' : '') + n;
export const cookie = (n: string, v: string, age: number) => `${name(n)}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${cfg().secure ? '; Secure' : ''}`;
export const readCookie = (r: Request, n: string) => { const k = name(n) + '='; return (r.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(k))?.slice(k.length) || ''; };

/** Пароль хранится только как scrypt-отпечаток со своей солью. */
const kdf = (p: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(p.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 5 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(p: string): Promise<string> { const salt = randomBytes(16); return `s1.${salt.toString('base64url')}.${(await kdf(p, salt)).toString('base64url')}`; }
export async function checkPassword(p: string, hash: string): Promise<boolean> { const [v, salt, key] = hash.split('.'); return v === 's1' && same((await kdf(p, Buffer.from(salt, 'base64url'))).toString('base64url'), key); }
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789'; const word = (n: number) => Array.from({ length: n }, () => ABC[randomInt(ABC.length)]).join('');
/** Временный пароль: 12 случайных знаков без похожих букв и цифр. */
export const tempPassword = () => [word(4), word(4), word(4)].join('-');
const PRE: Record<string, string> = { teacher: 'ped', mentor: 'nas', methodist: 'met', head: 'ruk', admin: 'adm' };
/** Логин случайный и ничего не говорит о человеке. */
export const newLogin = (role: string) => `${PRE[role] || 'usr'}-${word(5)}`;
export const TEMP_DAYS = 14, MIN_PASSWORD = 10;
const clean = (x: unknown) => (typeof x === 'string' ? x : '').trim().toLowerCase().slice(0, 60);
export const loginKey = (x: unknown) => sha(clean(x));
const secret = (x: unknown) => { const p = typeof x === 'string' ? x : ''; if (p.length > 200) throw new DomainError('login_bad', {}, 401); return p; };
let dummy: Promise<string> | null = null;

export async function login(req: Request, d: any): Promise<{ cookie: string; mustChange: boolean }> {
  const pass = secret(d.password); const r = (await pool().query('select user_id, pass_hash, must_change, temp_until < now() as expired from accounts where login = $1', [clean(d.login)])).rows[0];
  const ok = await checkPassword(pass, r?.pass_hash || (await (dummy ??= hashPassword(token())))); // неизвестный логин проверяется столько же времени
  if (!r || !ok) throw new DomainError('login_bad', {}, 401); if (r.must_change && r.expired) throw new DomainError('login_temp', {}, 401);
  const old = readCookie(req, 'pvp-session'); const raw = token();
  await tx('write', async (c) => {
    if (old) await c.query('delete from sessions where token_hash = $1', [sha(old)]); await c.query("delete from sessions where expires_at < now() or last_seen < now() - interval '30 days'"); await c.query('update accounts set last_login = now() where user_id = $1', [r.user_id]);
    await c.query(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '${SESSION_DAYS} days')`, [sha(raw), r.user_id]);
  });
  return { cookie: cookie('pvp-session', raw, SESSION_DAYS * DAY), mustChange: r.must_change };
}
/** Свой пароль человек задаёт сам. Остальные его сеансы закрываются. */
export async function changePassword(me: Session, d: any): Promise<void> {
  const next = typeof d.next === 'string' ? d.next : ''; const r = (await pool().query('select login, pass_hash from accounts where user_id = $1', [me.userId])).rows[0];
  if (!r || !(await checkPassword(secret(d.old), r.pass_hash))) throw new DomainError('pass_old', {}, 400);
  if (next.length < MIN_PASSWORD || next.length > 200 || next === d.old || next.toLowerCase().includes(r.login) || new Set(next).size < 4) throw new DomainError('pass_weak', { n: MIN_PASSWORD });
  const h = await hashPassword(next);
  await tx('write', async (c) => {
    const x = await c.query('update accounts set pass_hash = $2, must_change = false, temp_until = null where user_id = $1 and pass_hash = $3', [me.userId, h, r.pass_hash]); if (!x.rowCount) throw new DomainError('pass_old');
    await c.query('delete from sessions where user_id = $1 and token_hash <> $2', [me.userId, me.hash]); await log(c, me.userId, 'password.change');
  });
}
const log = (c: Client, userId: string, action: string) => insertRec(c, 'audit', { id: randomUUID(), rev: 1, at: nowIn('Asia/Almaty'), userId, role: null, action, objType: 'user', objId: userId, meta: {} });
/** Записывает временный пароль: создаёт доступ новому пользователю либо заменяет забытый пароль и закрывает сеансы. */
export async function setTemp(c: Client, userId: string, login: string | null, hash: string): Promise<string> {
  if (login) { await c.query(`insert into accounts (user_id, login, pass_hash, temp_until) values ($1, $2, $3, now() + interval '${TEMP_DAYS} days')`, [userId, login, hash]); return login; }
  const r = await c.query(`update accounts set pass_hash = $2, must_change = true, temp_until = now() + interval '${TEMP_DAYS} days' where user_id = $1 returning login`, [userId, hash]); if (!r.rows[0]) throw new DomainError('not_found', {}, 404);
  await c.query('delete from sessions where user_id = $1', [userId]); return r.rows[0].login;
}
export interface Session { userId: string; hash: string; mustChange: boolean }
/** Возвращает пользователя сеанса. Простой дольше 12 часов завершает сеанс. */
export async function session(req: Request): Promise<Session> {
  const raw = readCookie(req, 'pvp-session'); const no = () => new DomainError('session', {}, 401); if (!raw) throw no(); const hash = sha(raw);
  const r = await pool().query(`update sessions s set last_seen = now() from accounts i where s.token_hash = $1 and i.user_id = s.user_id and s.expires_at > now() and s.last_seen > now() - interval '${IDLE_HOURS} hours' returning s.user_id, i.must_change`, [hash]);
  if (!r.rows[0]) throw no(); return { userId: r.rows[0].user_id, hash, mustChange: r.rows[0].must_change };
}
export async function logout(req: Request, all: boolean): Promise<string> {
  const me = await session(req).catch(() => null);
  if (me) await tx('write', async (c) => { await c.query(all ? 'delete from sessions where user_id = $1' : 'delete from sessions where token_hash = $1', [all ? me.userId : me.hash]); if (all) await log(c, me.userId, 'session.logoutAll'); });
  return cookie('pvp-session', '', 0);
}
