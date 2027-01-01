import './env';
import { closePool } from '../src/server/db';
import { seedAdmin } from '../src/server/first-admin';
import { migrate } from '../src/server/migrate';
const x = await migrate(); console.log(x.length ? 'Применено: ' + x.join(', ') : 'Схема уже актуальна.'); const p = (process.env.ADMIN_PASSWORD || '').trim();
if (p) { const r = await seedAdmin(p); if (r !== 'same') console.log(`${r === 'created' ? 'Создан администратор' : 'Пароль администратора заменён'}: логин admin, временный пароль из ADMIN_PASSWORD.`); }
await closePool();
