import pg from 'pg';
import { cfg } from './config';
export type Client = pg.PoolClient;
const g = globalThis as unknown as { __pvpPool?: { url: string; pool: pg.Pool } };
export function pool(): pg.Pool {
  const url = cfg().databaseUrl; if (g.__pvpPool?.url === url) return g.__pvpPool.pool;
  const p = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 5000 }); p.on('error', () => { /* разрыв простаивающего соединения: пул создаст новое */ });
  g.__pvpPool = { url, pool: p }; return p;
}
export async function closePool() { const p = g.__pvpPool; g.__pvpPool = undefined; await p?.pool.end(); }
export async function tx<T>(mode: 'read' | 'write', f: (c: Client) => Promise<T>): Promise<T> {
  const c = await pool().connect(); let broken: Error | undefined;
  try {
    await c.query(mode === 'read' ? 'begin isolation level repeatable read read only' : 'begin');
    const r = await f(c); await c.query('commit'); return r;
  } catch (e) { await c.query('rollback').catch((x) => { broken = x; }); throw e; } finally { c.release(broken); }
}
