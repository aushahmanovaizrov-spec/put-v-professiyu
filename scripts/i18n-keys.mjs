/** Находит все ключи перевода в исходниках. Составные ключи ('st.' + x) возвращаются как префиксы. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
export function usedKeys(root = 'src') {
  const keys = new Set(), prefixes = new Set(); const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) scan(readFileSync(p, 'utf8')); } };
  const scan = (s) => { for (const m of s.matchAll(/\bt\(((?:[^()'"`]|\([^()]*\)|'[^']*'|`[^`]*`)*)/g)) { const a = m[1]; for (const q of a.matchAll(/'([a-z][A-Za-z0-9]*\.[A-Za-z0-9_.]*)'(\s*\+)?/g)) (q[2] || q[1].endsWith('.') ? prefixes : keys).add(q[1]); for (const q of a.matchAll(/`([a-z]+\.[A-Za-z0-9.]*)\$\{/g)) prefixes.add(q[1]); }
    for (const m of s.matchAll(/, 'ok\.[A-Za-z]+'|\? 'ok\.[A-Za-z]+' : 'ok\.[A-Za-z]+'/g)) for (const q of m[0].matchAll(/ok\.[A-Za-z]+/g)) keys.add(q[0]); };
  walk(root); return { keys: [...keys].sort(), prefixes: [...prefixes].sort() };
}
if (process.argv[1]?.endsWith('i18n-keys.mjs')) { const r = usedKeys(); console.log(r.keys.join(' ')); console.log('PREFIX', r.prefixes.join(' ')); }
