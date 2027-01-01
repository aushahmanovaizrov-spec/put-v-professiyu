import './env';
import { closePool } from '../src/server/db';
import { newAdmin } from '../src/server/first-admin';
const a = await newAdmin(); console.log(`Администратор создан.\nЛогин: ${a.login}\nВременный пароль: ${a.password}\nПароль действует 14 дней. При первом входе нужно задать свой.`);
await closePool();
