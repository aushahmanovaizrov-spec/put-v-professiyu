import { COLLECTIONS, DomainError, type Actor, type Coll, type Rec, type State } from './types';
/** Единица работы: накапливает изменения поверх состояния. Сервер сохраняет их одной транзакцией. */
export class Tx {
  changed = new Map<string, { coll: Coll; rec: Rec | null; id: string; before: Rec | null }>();
  constructor(public s: State, public actor: Actor, public newId: () => string) {}
  get(c: Coll, id: string | undefined | null): Rec | null { return (id && this.s[c][id]) || null; }
  must(c: Coll, id: string): Rec { const r = this.get(c, id); if (!r) throw new DomainError('not_found', {}, 404); return r; }
  list(c: Coll, f: (r: Rec) => boolean = () => true): Rec[] { return Object.values(this.s[c]).filter(f); }
  one(c: Coll, f: (r: Rec) => boolean): Rec | null { return Object.values(this.s[c]).find(f) || null; }
  put(c: Coll, rec: Record<string, any>): Rec {
    const id = rec.id || this.newId(); const prev = this.s[c][id] || null;
    const next = { createdAt: this.actor.now, ...prev, ...rec, id, rev: (prev?.rev || 0) + 1, updatedAt: this.actor.now } as Rec;
    const key = c + ':' + id;
    this.changed.set(key, { coll: c, id, rec: next, before: this.changed.has(key) ? this.changed.get(key)!.before : prev });
    this.s[c][id] = next; return next;
  }
  del(c: Coll, id: string) {
    const key = c + ':' + id; const prev = this.s[c][id]; if (!prev) return;
    this.changed.set(key, { coll: c, id, rec: null, before: this.changed.get(key)?.before ?? prev }); delete this.s[c][id];
  }
  /** Оптимистическая блокировка: если запись изменилась после открытия — вернуть обе версии. */
  fresh(rec: Rec | null, rev: number | undefined) {
    if (rec && rev !== undefined && rec.rev !== rev) throw new DomainError('conflict', { current: rec, yourRev: rev }, 409);
  }
  audit(action: string, objType: string, objId: string, meta: Record<string, any> = {}) {
    this.put('audit', { at: this.actor.now, userId: this.actor.userId, role: this.actor.role, action, objType, objId, meta });
  }
  notify(userId: string | null | undefined, kind: string, ref: { type: string; id: string } | null, params: Record<string, any> = {}) {
    if (!userId || userId === this.actor.userId) return;
    this.put('notifications', { userId, kind, ref, params, at: this.actor.now, read: false });
  }
}
/** Поверхностная копия коллекций: записи неизменяемы, поэтому этого достаточно для отката при ошибке. */
export const forkState = (s: State): State => Object.fromEntries(COLLECTIONS.map((c) => [c, { ...s[c] }])) as State;
