import './env';
import { closePool } from '../src/server/db';
import { adminInvite } from '../src/server/first-admin';
const i = process.argv.indexOf('--email');
try { const code = await adminInvite(i > 0 ? process.argv[i + 1] || '' : ''); console.log(`Код приглашения администратора: ${code}\nДействует 3 дня. Войдите через Google с этим адресом, дайте согласие и введите код.`); } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
await closePool();
