import { closePool, pool } from '../../src/server/db';
import { handle, resetLimits } from '../../src/server/api';
import { adminInvite } from '../../src/server/first-admin';
import { sha } from '../../src/server/auth';
import { migrate } from '../../src/server/migrate';
import { startOidc, type Person } from './oidc';
import { startPg } from './pg';
export const APP = 'https://app.test';
export async function startWork() {
  const db = await startPg(); const oidc = await startOidc(); Object.assign(process.env, { DATABASE_URL: db.url, APP_URL: APP, SESSION_SECRET: 'x'.repeat(40), GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', OIDC_ISSUER: oidc.box.issuer, ANTHROPIC_API_KEY: '' }); await migrate(); return { oidc, stop: async () => { await closePool(); await oidc.stop(); await db.stop(); } };
}
/** Клиент ведёт себя как браузер: хранит cookie и отправляет Origin. */
export class Agent {
  jar = new Map<string, string>(); role = '';
  async raw(path: string, o: { method?: string; body?: any; headers?: Record<string, string> } = {}) {
    const h: Record<string, string> = { cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(this.role ? { 'x-role': this.role } : {}), ...(o.method === 'POST' ? { origin: APP } : {}), ...o.headers }; let body = o.body; if (body && !(body instanceof FormData)) { h['content-type'] ??= 'application/json'; body = typeof body === 'string' ? body : JSON.stringify(body); }
    const r = await handle(new Request(path.startsWith('http') ? path : APP + path, { method: o.method || 'GET', headers: h, body, redirect: 'manual' })); for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split(/=(.*)/s); if (/Max-Age=0/.test(c)) this.jar.delete(k); else this.jar.set(k, v); } return r;
  }
  async api(path: string, body?: any) { const r = await this.raw(path, body === undefined ? {} : { method: 'POST', body }); const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error.code), { code: j.error.code, status: r.status, params: j.error.params }); return j; }
  cmd(type: string, p: any = {}) { return this.api('/api/command', { type, opId: crypto.randomUUID(), ...p }); }
  async state() { return (await this.api('/api/state')).state; }
  async login(oidc: Awaited<ReturnType<typeof startOidc>>, p: Person) { const a = await this.raw('/api/auth/google'); oidc.box.next = p; const b = await fetch(a.headers.get('location')!, { redirect: 'manual' }); return this.raw(b.headers.get('location')!); }
}
export const invite = async (admin: Agent, p: any) => { const code = 'C' + Math.random().toString(36).slice(2, 12).toUpperCase(); await admin.cmd('invite.create', { ...p, codeHash: sha(code) }); return code; };
export { adminInvite, pool, resetLimits };
