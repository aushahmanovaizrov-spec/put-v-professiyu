import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { referenceData } from '../domain/reference';
import { tx } from './db';
import { insertRec } from './repo';
/** Применяет новые файлы из db/migrations и загружает справочники. Демонстрационные записи в рабочую базу не попадают. */
export async function migrate(dir = join(process.cwd(), 'db/migrations')): Promise<string[]> {
  return tx('write', async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtext('pvp-migrate'))"); await c.query('create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())'); await c.query('alter table schema_migrations enable row level security');
    const done = new Set((await c.query('select name from schema_migrations')).rows.map((r) => r.name)); const out: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) if (!done.has(f)) { await c.query(readFileSync(join(dir, f), 'utf8')); await c.query('insert into schema_migrations (name) values ($1)', [f]); out.push(f); }
    const ref = referenceData(new Date().toISOString().slice(0, 19)); for (const r of ref.instruments) await insertRec(c, 'instruments', r, 'on conflict (id) do nothing'); for (const r of ref.materials) await insertRec(c, 'materials', r, 'on conflict (id) do nothing'); return out;
  });
}
