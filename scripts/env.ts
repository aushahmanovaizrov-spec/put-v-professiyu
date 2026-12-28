import { existsSync } from 'node:fs';
for (const f of ['.env.local', '.env']) if (existsSync(f)) process.loadEnvFile(f);
if (!process.env.DATABASE_URL) { console.error('Не задана переменная DATABASE_URL. Заполните файл .env.local по образцу .env.example.'); process.exit(1); }
