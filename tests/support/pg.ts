/** Временный PostgreSQL для проверок. TEST_DATABASE_URL позволяет взять готовую пустую базу. */
import { execFileSync, spawn } from 'node:child_process';
import { chownSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const bin = () => { const d = '/usr/lib/postgresql'; const v = existsSync(d) ? readdirSync(d).sort((a, b) => +b - +a)[0] : null; return v ? join(d, v, 'bin') + '/' : ''; };
export const freePort = () => new Promise<number>((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(() => res(p)); }); });
export async function startPg(): Promise<{ url: string; stop: () => Promise<void> }> {
  if (process.env.TEST_DATABASE_URL) return { url: process.env.TEST_DATABASE_URL, stop: async () => {} };
  const dir = mkdtempSync(join(tmpdir(), 'pvp-pg-')); const root = process.getuid?.() === 0; const as = (c: string, a: string[]): [string, string[]] => (root ? ['runuser', ['-u', 'postgres', '--', c, ...a]] : [c, a]); if (root) chownSync(dir, +execFileSync('id', ['-u', 'postgres']), +execFileSync('id', ['-g', 'postgres']));
  const data = join(dir, 'data'); execFileSync(...as(bin() + 'initdb', ['-D', data, '-U', 'pvp', '-A', 'trust', '-E', 'UTF8', '--locale=C.UTF-8']), { stdio: 'pipe', cwd: dir }); const port = await freePort();
  const p = spawn(...as(bin() + 'postgres', ['-D', data, '-p', String(port), '-h', '127.0.0.1', '-k', dir, '-c', 'fsync=off']), { stdio: 'ignore', cwd: dir });
  const ok = () => { try { execFileSync(bin() + 'pg_isready', ['-h', '127.0.0.1', '-p', String(port)], { stdio: 'pipe' }); return true; } catch { return false; } }; for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); if (!ok()) throw new Error('PostgreSQL не запустился');
  return { url: `postgres://pvp@127.0.0.1:${port}/postgres`, stop: async () => { execFileSync(...as(bin() + 'pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']), { stdio: 'pipe', cwd: dir }); if (p.exitCode === null) await new Promise((r) => { p.once('exit', r); setTimeout(r, 3000); }); rmSync(dir, { recursive: true, force: true }); } };
}
