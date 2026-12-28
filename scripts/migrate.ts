import './env';
import { closePool } from '../src/server/db';
import { migrate } from '../src/server/migrate';
const x = await migrate(); console.log(x.length ? 'Применено: ' + x.join(', ') : 'Схема уже актуальна.'); await closePool();
