/** Демонстрационный режим: тот же доменный модуль, данные только в браузере посетителя. Рабочий сервер не вызывается. */
import type { Locale } from '../content';
import { localize } from '../demo/kk';
import { buildSeed, DEMO_PERSONAS, DEMO_TODAY } from '../demo/seed';
import { execute, project, query } from '../domain/engine';
import { checkFile } from '../domain/files';
import { DomainError, list, type Actor, type Command, type Role, type State } from '../domain/types';
import type { Backend, View } from './lib';
import { storage } from './lib';
const KEY = 'pvp-demo-v1', WHO = 'pvp-demo-who';
export interface DemoBackend extends Backend { users(): { userId: string; roleId: string; role: Role; code: string }[]; persona(role: Role): Promise<View>; persisted(): boolean }
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const toB64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function demoBackend(appUrl = '', standalone = false): DemoBackend {
  let s: State; let who = { userId: DEMO_PERSONAS.teacher, roleId: 'r-' + DEMO_PERSONAS.teacher }; let saved = true; let lang: Locale = storage.get('pvp-lang') === 'kk' ? 'kk' : 'ru';
  try { s = JSON.parse(storage.get(KEY) || 'null') || buildSeed(); if (!s.teachers?.t07) s = buildSeed(); } catch { s = buildSeed(); }
  try { const w = JSON.parse(storage.get(WHO) || 'null'); if (w && s.roles[w.roleId]?.status === 'approved') who = w; } catch { /* по умолчанию */ }
  const actor = (): Actor => { const r = s.roles[who.roleId]; return { userId: who.userId, role: r?.status === 'approved' ? r.role : null, roleId: who.roleId, mode: 'demo', now: `${DEMO_TODAY}T${new Date().toTimeString().slice(0, 8)}`, today: DEMO_TODAY, surveyEnabled: true }; };
  const view = (): View => { const a = actor(); return { state: localize(project(s, a), lang), me: { userId: a.userId, code: s.users[a.userId]?.code || '', role: a.role, roleId: a.roleId }, today: a.today, now: a.now, config: { ai: false, survey: true, appUrl, standalone } }; };
  const keep = () => { const raw = JSON.stringify(s); storage.set(KEY, raw); saved = storage.get(KEY)?.length === raw.length; storage.set(WHO, JSON.stringify(who)); };
  const exec = async (c: Command) => { const r = execute(s, actor(), localize(copy(c), 'ru'), () => 'x' + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 13).replace(/-/g, '')); s = r.state; keep(); return { view: view(), result: copy(r.result) }; };
  return {
    mode: 'demo', load: async () => view(), exec, setLang: (l) => { const x = lang !== l; lang = l; return x; }, query: async (n, p) => localize(query(s, actor(), n, p), lang), persisted: () => saved,
    users: () => list(s, 'roles').filter((r) => r.status === 'approved').map((r) => ({ userId: r.userId, roleId: r.id, role: r.role, code: s.users[r.userId]?.code || '' })),
    setRole: async (roleId, userId) => { const r = s.roles[roleId]; if (r?.status !== 'approved') throw new DomainError('forbidden'); who = { roleId, userId: userId || r.userId }; keep(); return view(); },
    persona: async (role) => { const u = DEMO_PERSONAS[role]; const r = list(s, 'roles').find((x) => x.userId === u && x.role === role && x.status === 'approved'); if (!r) throw new DomainError('forbidden'); who = { userId: u, roleId: r.id }; keep(); return view(); },
    upload: async (f) => { const b = new Uint8Array(await f.arrayBuffer()); if (b.length > 1048576) throw new DomainError('file_size', { mb: 1 }); const m = checkFile(f.name, b); const r = await exec({ type: 'file.add', ...m, data: toB64(b) }); return { id: r.result.id, view: r.view }; },
    fileUrl: async (id) => { const f = project(s, actor()).files[id]; if (!f?.data) throw new DomainError('not_found'); return URL.createObjectURL(new Blob([fromB64(f.data)], { type: f.mime })); },
    importFile: async (f, cohortId) => { const { parseJournal } = await import('../export/parse'); const b = new Uint8Array(await f.arrayBuffer()); checkFile(f.name, b); const parsed = await parseJournal(b, f.name); const r = await exec({ type: 'import.preview', cohortId, parsed }); return { id: r.result.id, view: r.view }; },
    ai: async () => { throw new DomainError('ai_off'); },
    reset: async () => { storage.del(KEY); s = buildSeed(); who = { userId: DEMO_PERSONAS.teacher, roleId: 'r-' + DEMO_PERSONAS.teacher }; keep(); return view(); },
  };
}
