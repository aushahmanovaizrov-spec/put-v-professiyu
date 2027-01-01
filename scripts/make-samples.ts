/** Образцы отчётов из условных данных: samples/*.pdf и samples/*.xlsx */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { localize } from '../src/demo/kk';
import { buildSeed, DEMO_PERSONAS, DEMO_TODAY } from '../src/demo/seed';
import { project, query } from '../src/domain/engine';
import type { Actor, Role } from '../src/domain/types';
import { setFontLoader } from '../src/export/fonts';
import { pdfFile, xlsxFile, type ExportCtx } from '../src/export';
import { makeT } from '../src/i18n';
setFontLoader(async (n) => readFileSync(`public/fonts/NotoSans-${n}.ttf`).toString('base64'));
const s = buildSeed(); const out = process.argv[2] || 'samples'; mkdirSync(out, { recursive: true });
const ctx = (role: Role, l: 'ru' | 'kk'): ExportCtx => { const u = DEMO_PERSONAS[role]; const r = Object.values(s.roles).find((x) => x.userId === u && x.role === role)!; const a: Actor = { userId: u, role, roleId: r.id, mode: 'demo', now: DEMO_TODAY + 'T10:00:00', today: DEMO_TODAY, surveyEnabled: true }; return { state: localize(project(s, a), l), me: { userId: u, code: s.users[u].code, role }, today: DEMO_TODAY, l, demo: true, filters: {}, filterText: makeT(l)('flt.none'), summary: ['methodist', 'head'].includes(role) ? query(s, a, 'summary', {}) : null }; };
const save = (r: { name: string; bytes: Uint8Array; pages?: number }) => { writeFileSync(`${out}/${r.name}`, r.bytes); console.log(r.name, r.bytes.length, r.pages ?? ''); };
for (const l of ['ru', 'kk'] as const) {
  save(await pdfFile('route', 't07', ctx('teacher', l))); save(await pdfFile('individual', 't07', ctx('teacher', l))); save(await pdfFile('observation', 'obs-07', ctx('teacher', l))); save(await pdfFile('portfolio', 't07', ctx('teacher', l)));
  save(await pdfFile('summary', '', ctx('methodist', l))); save(await pdfFile('summary', '', ctx('head', l))); save(await xlsxFile(ctx('methodist', l))); save(await xlsxFile(ctx('head', l)));
}
