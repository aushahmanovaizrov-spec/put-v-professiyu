import { closePool, pool } from '../../src/server/db';
import { handle, resetLimits } from '../../src/server/api';
import { newAdmin } from '../../src/server/first-admin';
import { migrate } from '../../src/server/migrate';
import { startPg } from './pg';
export const APP = 'https://app.test';
export async function startWork() {
  const db = await startPg(); Object.assign(process.env, { DATABASE_URL: db.url, APP_URL: APP, SESSION_SECRET: 'x'.repeat(40), ANTHROPIC_API_KEY: '' }); await migrate(); return { stop: async () => { await closePool(); await db.stop(); } };
}
export interface Access { login: string; password: string }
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
  login(login: string, password: string) { return this.api('/api/auth/login', { login, password }) as Promise<{ mustChange: boolean }>; }
  /** Первый вход: временный пароль, свой пароль, согласие. */
  async first(x: Access) { this.access = { login: x.login, password: 'Свой-пароль-9137' }; await this.login(x.login, x.password); await this.api('/api/auth/password', { old: x.password, next: this.access.password }); await this.cmd('consent.give'); return this; }
  access: Access = { login: '', password: '' };
}
/** Администратор создаёт учётную запись и получает логин с временным паролем. */
export const account = async (admin: Agent, p: any): Promise<Access & { userId: string; code: string }> => (await admin.cmd('account.create', { experience: p.role === 'teacher' ? 1 : undefined, ...p })).result;
export { newAdmin, pool, resetLimits };
