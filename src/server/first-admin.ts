import { randomInt, randomUUID } from 'node:crypto';
import { addDays, nowIn } from '../domain/logic';
import { sha } from './auth';
import { tx } from './db';
import { insertRec } from './repo';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Одноразовое приглашение администратора, привязанное к подтверждённому адресу. Письмо не отправляется. */
export async function adminInvite(email: string): Promise<string> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Укажите адрес: npm run admin:create -- --email адрес'); const code = Array.from({ length: 12 }, () => ABC[randomInt(ABC.length)]).join(''); const at = nowIn('Asia/Almaty'); const id = randomUUID();
  await tx('write', async (c) => { await insertRec(c, 'invites', { id, rev: 1, role: 'admin', orgId: null, unitId: null, cohortIds: [], email: email.toLowerCase(), teacherCode: null, codeHash: sha(code), expires: addDays(at.slice(0, 10), 3), byId: null, createdAt: at }); await insertRec(c, 'audit', { id: randomUUID(), rev: 1, at, userId: null, role: null, action: 'admin.create', objType: 'invite', objId: id, meta: {} }); }); return code;
}
