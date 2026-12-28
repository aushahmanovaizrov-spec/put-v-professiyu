/** Рабочий режим: все операции выполняет сервер. */
import { DomainError } from '../domain/types';
import type { Backend } from './lib';
import { storage } from './lib';
export async function api(path: string, body?: any, raw?: RequestInit): Promise<any> {
  let r: Response; try { r = await fetch(path, raw || (body === undefined ? { headers: head() } : { method: 'POST', headers: { 'content-type': 'application/json', ...head() }, body: JSON.stringify(body) })); } catch { throw new DomainError('network'); }
  const j = await r.json().catch(() => null); if (!r.ok || !j) throw new DomainError(j?.error?.code || (r.status >= 500 ? 'network' : 'unknown'), j?.error?.params || {}, r.status); return j;
}
const head = (): Record<string, string> => { const x = storage.get('pvp-role'); return x ? { 'x-role': x } : {}; };
export function workBackend(): Backend {
  return {
    mode: 'work', load: () => api('/api/state'), exec: (c) => api('/api/command', c), query: (name, p) => api('/api/query', { name, p }).then((x) => x.result),
    setRole: (id) => { storage.set('pvp-role', id); return api('/api/state'); },
    upload: async (f) => { const d = new FormData(); d.append('file', f); return api('/api/files', undefined, { method: 'POST', body: d, headers: head() }); },
    fileUrl: (id) => api('/api/files/link', { id }).then((x) => x.url),
    importFile: async (f, cohortId) => { const d = new FormData(); d.append('file', f); d.append('cohortId', cohortId); return api('/api/import', undefined, { method: 'POST', body: d, headers: head() }); },
    ai: (op, topic, text, l) => api('/api/ai', { op, topic, text, locale: l }).then((x) => x.text),
    logout: async (all) => { await api('/api/auth/logout', { all }); storage.del('pvp-role'); },
  };
}
