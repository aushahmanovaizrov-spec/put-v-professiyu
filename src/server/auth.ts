/** Вход через OpenID Connect (по умолчанию Google) и серверные сеансы. */
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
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

interface Meta { authorization_endpoint: string; token_endpoint: string; jwks_uri: string; issuer: string }
const cache = new Map<string, { meta: Meta; jwks: ReturnType<typeof createRemoteJWKSet> }>();
async function provider() {
  const { issuer } = cfg(); const hit = cache.get(issuer); if (hit) return hit;
  const r = await fetch(issuer + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('discovery ' + r.status);
  const meta = (await r.json()) as Meta; if (meta.issuer.replace(/\/+$/, '') !== issuer) throw new Error('issuer mismatch'); const x = { meta, jwks: createRemoteJWKSet(new URL(meta.jwks_uri)) }; cache.set(issuer, x); return x;
}
const redirectUri = () => cfg().appUrl + '/api/auth/callback';
export async function startLogin(): Promise<Response> {
  const { meta } = await provider(); const state = token(), nonce = token(), verifier = token(48); const exp = Math.floor(Date.now() / 1000) + 600; const flow = [state, nonce, verifier, exp].join('.');
  const u = new URL(meta.authorization_endpoint); Object.entries({ client_id: cfg().googleId, redirect_uri: redirectUri(), response_type: 'code', scope: 'openid email', state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account' }).forEach(([k, v]) => u.searchParams.set(k, v));
  return new Response(null, { status: 302, headers: { location: u.toString(), 'set-cookie': cookie('pvp-flow', flow + '.' + hmac('flow:' + flow), 600), 'cache-control': 'no-store' } });
}
const back = (err: string | null, cookies: string[] = []) => { const h = new Headers({ location: cfg().appUrl + '/' + (err ? `?login=${err}` : ''), 'cache-control': 'no-store' }); [cookie('pvp-flow', '', 0), ...cookies].forEach((c) => h.append('set-cookie', c)); return new Response(null, { status: 302, headers: h }); };
export async function finishLogin(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams; const p = readCookie(req, 'pvp-flow').split('.'); if (p.length !== 5) return back('expired');
  const [state, nonce, verifier, exp, sig] = p; if (!same(sig, hmac('flow:' + [state, nonce, verifier, exp].join('.'))) || +exp * 1000 < Date.now() || !same(state, q.get('state') || '')) return back('expired'); if (q.get('error') || !q.get('code')) return back('cancelled');
  const { meta, jwks } = await provider();
  const r = await fetch(meta.token_endpoint, { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code')!, redirect_uri: redirectUri(), client_id: cfg().googleId, client_secret: cfg().googleSecret, code_verifier: verifier }) });
  if (!r.ok) return back('failed'); const { id_token } = (await r.json()) as { id_token?: string }; if (!id_token) return back('failed');
  let claims: Record<string, unknown>; try { claims = (await jwtVerify(id_token, jwks, { issuer: meta.issuer, audience: cfg().googleId, algorithms: ['RS256', 'ES256'], clockTolerance: 30, requiredClaims: ['exp', 'iat', 'sub'] })).payload; } catch { return back('failed'); }
  if (claims.nonce !== nonce) return back('failed'); if (claims.email_verified !== true || typeof claims.email !== 'string') return back('email');
  const raw = await tx('write', async (c) => signIn(c, meta.issuer, String(claims.sub), String(claims.email).toLowerCase()));
  return back(null, [cookie('pvp-session', raw, SESSION_DAYS * DAY)]);
}
export async function signIn(c: Client, issuer: string, subject: string, email: string): Promise<string> {
  await c.query('select pg_advisory_xact_lock(hashtext($1))', [issuer + subject]);
  const old = await c.query('select user_id from identities where issuer = $1 and subject = $2', [issuer, subject]); let userId = old.rows[0]?.user_id as string | undefined;
  if (!userId) {
    userId = 'u-' + randomUUID(); await insertRec(c, 'users', { id: userId, rev: 1, code: '', name: '', email, locale: 'ru', createdAt: new Date().toISOString() });
    await c.query('insert into identities (issuer, subject, user_id, email) values ($1, $2, $3, $4)', [issuer, subject, userId, email]);
  } else await c.query('update identities set email = $3, last_login = now() where issuer = $1 and subject = $2', [issuer, subject, email]);
  await c.query("delete from sessions where expires_at < now() or last_seen < now() - interval '30 days'"); const raw = token();
  await c.query(`insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '${SESSION_DAYS} days')`, [sha(raw), userId]); return raw;
}
/** Возвращает пользователя сеанса. Простой дольше 12 часов завершает сеанс. */
export async function session(req: Request): Promise<{ userId: string; hash: string; email: string }> {
  const raw = readCookie(req, 'pvp-session'); const no = () => new DomainError('session', {}, 401); if (!raw) throw no(); const hash = sha(raw);
  const r = await pool().query(`update sessions s set last_seen = now() from identities i where s.token_hash = $1 and i.user_id = s.user_id and s.expires_at > now() and s.last_seen > now() - interval '${IDLE_HOURS} hours' returning s.user_id, i.email`, [hash]);
  if (!r.rows[0]) throw no(); return { userId: r.rows[0].user_id, hash, email: r.rows[0].email };
}
export async function logout(req: Request, all: boolean): Promise<string> {
  const me = await session(req).catch(() => null);
  if (me) await tx('write', async (c) => { await c.query(all ? 'delete from sessions where user_id = $1' : 'delete from sessions where token_hash = $1', [all ? me.userId : me.hash]); if (all) { const at = nowIn('Asia/Almaty'); await insertRec(c, 'audit', { id: randomUUID(), rev: 1, at, userId: me.userId, role: null, action: 'session.logoutAll', objType: 'user', objId: me.userId, meta: {} }); } });
  return cookie('pvp-session', '', 0);
}
