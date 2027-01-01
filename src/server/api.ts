/** Все серверные адреса. Каждый запрос проверяет сеанс, источник и права; тексты записей в журнал сервера не выводятся. */
import { DomainError } from '../domain/types';
import { checkFile, MAX_FILE } from '../domain/files';
import { parseJournal } from '../export/parse';
import { askAi } from './ai';
import { changePassword, hashPassword, hmac, login, loginKey, logout, newLogin, same, session, setTemp, tempPassword } from './auth';
import { cfg, loginReady } from './config';
import { pool, tx } from './db';
import { loadState } from './repo';
import { actorOf, consent, getView, runCommand, runQuery } from './service';
import { project } from '../domain/engine';

const json = (x: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const hits = new Map<string, { n: number; till: number }>();
/** Счётчик в памяти процесса: при нескольких экземплярах нужен общий лимит на прокси. */
function limit(key: string, max: number, ms = 60000) { const t = Date.now(); if (hits.size > 20000) for (const [k, v] of hits) if (v.till < t) hits.delete(k); const h = hits.get(key); if (!h || h.till < t) { hits.set(key, { n: 1, till: t + ms }); return; } if (++h.n > max) throw new DomainError('rate_limit', {}, 429); }
/** Подбор пароля: не больше 10 попыток на логин за 15 минут, в том числе для несуществующего логина. */
const tries = (key: string) => { try { limit('try:' + key, 10, 15 * 60000); } catch { throw new DomainError('login_wait', {}, 429); } };
export const resetLimits = () => hits.clear();
function origin(req: Request) { const o = req.headers.get('origin'); const ok = cfg().appUrl ? new URL(cfg().appUrl).origin : new URL(req.url).origin; if (o !== ok) throw new DomainError('forbidden', {}, 403); }
async function body(req: Request): Promise<any> { if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new DomainError('bad_value', { field: 'body' }, 415); const s = await req.text(); if (s.length > 1048576) throw new DomainError('bad_value', { field: 'body' }, 413); try { const j = JSON.parse(s); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* ниже */ } throw new DomainError('bad_value', { field: 'body' }); }
async function upload(req: Request) {
  if (+(req.headers.get('content-length') || 0) > MAX_FILE + 65536) throw new DomainError('file_size', { mb: MAX_FILE / 1048576 }, 413); const d = await req.formData().catch(() => null); const f = d?.get('file'); if (!d || !f || typeof f === 'string') throw new DomainError('file_empty');
  const b = new Uint8Array(await f.arrayBuffer()); return { d, b, m: checkFile(f.name, b) };
}
const BLOCKED = new Set(['import.preview', 'file.add']); // у этих действий отдельные адреса с проверкой содержимого
const LINK_MS = 5 * 60000;

async function route(req: Request, path: string): Promise<Response> {
  const c = cfg(); const post = req.method === 'POST'; const url = new URL(req.url); if (post) origin(req); const ip = c.trustProxy ? (req.headers.get('x-forwarded-for') || '').split(',').pop()!.trim() : 'all';
  if (path === 'config' && !post) return json({ login: loginReady(), ai: !!(c.databaseUrl && c.aiKey), appUrl: c.appUrl, database: !!c.databaseUrl });
  if (!c.databaseUrl) throw new DomainError('not_found', {}, 404);
  if (path === 'health' && !post) { await pool().query('select 1'); return json({ ok: true }); }
  if (path === 'auth/login' && post) {
    if (!loginReady()) throw new DomainError('not_found', {}, 404); const d = await body(req); limit('login:' + ip, c.trustProxy ? 30 : 300); tries(loginKey(d.login)); const r = await login(req, d); return json({ ok: true, mustChange: r.mustChange }, 200, { 'set-cookie': r.cookie });
  }
  if (path === 'auth/logout' && post) { const { all } = await body(req); return json({ ok: true }, 200, { 'set-cookie': await logout(req, !!all) }); }
  const me = await session(req); limit('u:' + me.userId, 400); if (path === 'auth/password' && post) { const d = await body(req); tries('p:' + me.userId); await changePassword(me, d); return json({ ok: true }); } if (me.mustChange) throw new DomainError('pass_change', {}, 403); // временный пароль ничего не открывает
  const role = req.headers.get('x-role');
  if (path === 'state' && !post) return json(await getView(me, role));
  if (path === 'command' && post) {
    const cmd = await body(req); if (BLOCKED.has(cmd.type)) throw new DomainError('unknown_command'); const nu = cmd.type === 'account.create';
    if (nu || cmd.type === 'account.reset') { // пароль показывается один раз и в записи операций не попадает
      const password = tempPassword(), h = await hashPassword(password); cmd.login = nu ? newLogin(String(cmd.role)) : null; let login = ''; const r = await runCommand(me, role, cmd, async (q, res) => { login = await setTemp(q, res.userId, cmd.login, h); }); return json({ ...r, result: { ...r.result, ...(login ? { login, password } : {}) } });
    }
    return json(await runCommand(me, role, cmd));
  }
  if (path === 'query' && post) { const { name, p } = await body(req); return json({ result: await runQuery(me, role, String(name), p || {}) }); }
  if (path === 'files' && post) {
    if (!c.files) throw new DomainError('files_off', {}, 403);    limit('file:' + me.userId, 20); const { b, m } = await upload(req); const r = await runCommand(me, role, { type: 'file.add', ...m }, async (q, res) => { await q.query('insert into file_blobs (file_id, body) values ($1, $2)', [res.id, Buffer.from(b)]); }); return json({ id: r.result.id, view: r.view });
  }
  if (path === 'files/link' && post) { const { id } = await body(req); await allowedFile(me.userId, role, String(id)); const e = Date.now() + LINK_MS; const q = new URLSearchParams({ e: String(e), r: role || '', s: hmac(`file:${id}:${me.userId}:${role || ''}:${e}`) }); return json({ url: `/api/files/${encodeURIComponent(id)}?${q}` }); }
  if (path.startsWith('files/') && !post) {
    const id = decodeURIComponent(path.slice(6)); const e = url.searchParams.get('e') || '', r = url.searchParams.get('r') || ''; if (!(+e > Date.now()) || !same(url.searchParams.get('s') || '', hmac(`file:${id}:${me.userId}:${r}:${e}`))) throw new DomainError('forbidden', {}, 403);
    const f = await allowedFile(me.userId, r || null, id); const x = await pool().query('select body from file_blobs where file_id = $1', [id]); if (!x.rows[0]) throw new DomainError('not_found', {}, 404);
    return new Response(x.rows[0].body, { headers: { 'content-type': f.mime, 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'cache-control': 'private, no-store', 'content-security-policy': "sandbox; default-src 'none'" } });
  }
  if (path === 'import' && post) {
    limit('import:' + me.userId, 10); const { d, b, m } = await upload(req); if (!m.name.toLowerCase().endsWith('.xlsx')) throw new DomainError('import_file'); let parsed; try { parsed = await parseJournal(b, m.name); } catch (e) { if (e instanceof DomainError) throw e; throw new DomainError('import_file'); }
    const r = await runCommand(me, role, { type: 'import.preview', cohortId: String(d.get('cohortId') || ''), parsed }); return json({ id: r.result.id, view: r.view });
  }
  if (path === 'ai' && post) {
    limit('ai:' + me.userId, 6); const p = await body(req); const names = await tx('read', async (q) => { const { s, role: r } = await loadState(q, me.userId, role); if (!r || !['teacher', 'mentor'].includes(r.role)) throw new DomainError('forbidden', {}, 403); if (!consent(s, me.userId)) throw new DomainError('consent_required', {}, 403); return [...Object.values(s.users).flatMap((u) => [u.name, ...String(u.name || '').split(/\s+/)]), ...Object.values(s.orgs).flatMap((o) => [o.name, o.nameKk])].filter((x) => x && x.length > 3); });
    return json({ text: await askAi(p, names) });
  }
  throw new DomainError('not_found', {}, 404);
}
const allowedFile = (userId: string, role: string | null, id: string) => tx('read', async (q) => { const { s, role: r } = await loadState(q, userId, role); const f = consent(s, userId) ? project(s, actorOf(s, userId, r)).files[id] : null; if (!f) throw new DomainError('not_found', {}, 404); return f; });

export async function handle(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/^\/api\//, '').replace(/\/+$/, '');
  try { return await route(req, path); } catch (e: any) {
    if (e instanceof DomainError) return json({ error: { code: e.code, params: e.params } }, e.status);
    console.error(JSON.stringify({ at: new Date().toISOString(), path: path.replace(/^files\/.+/, 'files/…'), error: e?.name, code: e?.code, where: String(e?.stack || '').split('\n').filter((x) => /^\s+at /.test(x)).slice(0, 4).map((x) => x.trim()) })); // без текста ошибки: в нём могут быть данные
    return json({ error: { code: 'unknown', params: {} } }, 500);
  }
}
