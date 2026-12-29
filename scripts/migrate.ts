import './env';
import { closePool } from '../src/server/db';
import { firstAdmin } from '../src/server/first-admin';
import { migrate } from '../src/server/migrate';
const x = await migrate(); console.log(x.length ? 'Применено: ' + x.join(', ') : 'Схема уже актуальна.'); const mail = (process.env.FIRST_ADMIN_EMAIL || '').trim();
if (mail) { const code = await firstAdmin(mail); if (code) console.log(`Код первого администратора: ${code} (3 дня, только для адреса из FIRST_ADMIN_EMAIL)`); }
await closePool();
