/** Настройки сервера читаются только здесь. Секреты не попадают в клиентский код. */
const v = (k: string) => (process.env[k] || '').trim();
export const cfg = () => {
  const appUrl = (v('APP_URL') || v('RENDER_EXTERNAL_URL')).replace(/\/+$/, '');
  return {
    appUrl, databaseUrl: v('DATABASE_URL'), sessionSecret: v('SESSION_SECRET'), files: v('FILES') !== '0',
    aiKey: v('ANTHROPIC_API_KEY'), aiModel: v('AI_MODEL') || 'claude-opus-5-6', trustProxy: v('TRUST_PROXY') === '1', secure: appUrl.startsWith('https://'),
  };
};
export const loginReady = () => { const c = cfg(); return !!(c.databaseUrl && c.appUrl && c.sessionSecret.length >= 32); };
