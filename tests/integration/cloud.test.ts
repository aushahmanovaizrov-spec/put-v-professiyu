import { afterAll, beforeAll, expect, it } from 'vitest';
import { cfg } from '../../src/server/config';
import { connection } from '../../src/server/db';
import { seedAdmin } from '../../src/server/first-admin';
import { Agent, pool, startWork } from '../support/work';
let w: Awaited<ReturnType<typeof startWork>>; beforeAll(async () => { w = await startWork(); }, 60000); afterAll(async () => { await w.stop(); });
it('первый администратор: пароль из настроек применяется один раз, новое значение восстанавливает доступ', async () => {
  const P = 'Пароль-из-Render-1', Q = 'Пароль-из-Render-2'; await expect(seedAdmin('короткий')).rejects.toThrow('ADMIN_PASSWORD'); expect(await seedAdmin(P)).toBe('created'); expect(await seedAdmin(P)).toBe('same');
  const x = await new Agent().first({ login: 'admin', password: P }); expect((await x.api('/api/state')).me.role).toBe('admin'); expect(await seedAdmin(P)).toBe('same'); await x.state(); expect((await new Agent().login('admin', x.access.password)).mustChange).toBe(false);
  expect(await seedAdmin(Q)).toBe('reset'); await expect(x.state()).rejects.toThrow('session'); expect((await new Agent().login('admin', Q)).mustChange).toBe(true); expect((await pool().query('select count(*)::int n from accounts')).rows[0].n).toBe(1);
});
it('все таблицы, включая служебную, закрыты для открытого API облачной базы', async () => { expect((await pool().query("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relkind = 'r' and not relrowsecurity")).rows).toEqual([]); });
it('подключение к Supabase всегда проверяет сертификат', () => {
  const x = connection('postgresql://postgres.ref:p%40ss@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=no-verify'); expect((x.ssl as any).rejectUnauthorized).toBe(true); expect((x.ssl as any).ca).toContain('BEGIN CERTIFICATE'); expect(x.connectionString).not.toContain('sslmode'); expect(x.connectionString).toContain('p%40ss');
  expect(connection('postgresql://a@127.0.0.1/b').ssl).toBeUndefined();
});
it('адрес берётся у хостинга, если свой не задан', () => { const o = process.env.APP_URL; delete process.env.APP_URL; process.env.RENDER_EXTERNAL_URL = 'https://x.onrender.com'; expect(cfg().appUrl).toBe('https://x.onrender.com'); expect(cfg().secure).toBe(true); process.env.APP_URL = o; delete process.env.RENDER_EXTERNAL_URL; });
