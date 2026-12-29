import { afterAll, beforeAll, expect, it } from 'vitest';
import { cfg } from '../../src/server/config';
import { connection } from '../../src/server/db';
import { firstAdmin } from '../../src/server/first-admin';
import { Agent, pool, startWork } from '../support/work';
let w: Awaited<ReturnType<typeof startWork>>; beforeAll(async () => { w = await startWork(); }, 60000); afterAll(async () => { await w.stop(); });
it('первый администратор: при новом запуске действует только последний код, после входа код не создаётся', async () => {
  const a = await firstAdmin('admin@example.org'), b = await firstAdmin('admin@example.org'); expect(a).not.toBe(b); expect((await pool().query("select count(*)::int n from invites where data->>'role' = 'admin'")).rows[0].n).toBe(1);
  const x = new Agent(); await x.login(w.oidc, { sub: 'a', email: 'admin@example.org', name: '' }); await x.cmd('consent.give'); await expect(x.cmd('invite.accept', { code: a })).rejects.toThrow('invite_invalid'); await x.cmd('invite.accept', { code: b }); expect(await firstAdmin('admin@example.org')).toBeNull();
});
it('все таблицы, включая служебную, закрыты для открытого API облачной базы', async () => { expect((await pool().query("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relkind = 'r' and not relrowsecurity")).rows).toEqual([]); });
it('подключение к Supabase всегда проверяет сертификат', () => {
  const x = connection('postgresql://postgres.ref:p%40ss@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=no-verify'); expect((x.ssl as any).rejectUnauthorized).toBe(true); expect((x.ssl as any).ca).toContain('BEGIN CERTIFICATE'); expect(x.connectionString).not.toContain('sslmode'); expect(x.connectionString).toContain('p%40ss');
  expect(connection('postgresql://a@127.0.0.1/b').ssl).toBeUndefined();
});
it('адрес берётся у хостинга, если свой не задан', () => { const o = process.env.APP_URL; delete process.env.APP_URL; process.env.RENDER_EXTERNAL_URL = 'https://x.onrender.com'; expect(cfg().appUrl).toBe('https://x.onrender.com'); expect(cfg().secure).toBe(true); process.env.APP_URL = o; delete process.env.RENDER_EXTERNAL_URL; });
