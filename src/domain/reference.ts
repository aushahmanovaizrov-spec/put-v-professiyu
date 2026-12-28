import { CONTENT, LOCALES, type InstrumentId } from '../content';
import type { Rec } from './types';
/** Начальные версии инструментов и памяток. Загружаются и в демонстрацию, и в рабочую базу (npm run db:migrate). */
export function referenceData(at: string) {
  const instruments: Rec[] = (['tses', 'needs', 'expert', 'observation', 'selfAnalysis', 'surveyTeacher', 'surveyMentor', 'initiative', 'leadership'] as InstrumentId[]).map((k) => ({ id: `${k}-1`, rev: 1, kind: k, version: 1, status: 'active', createdAt: at, items: CONTENT.ru[k].items.map((ru: string, i: number) => ({ ru, kk: CONTENT.kk[k].items[i] })) }));
  const memoArea = [0, null, null, null], tplArea = [1, null, null]; const materials: Rec[] = [];
  LOCALES.forEach((l) => {
    CONTENT[l].memos.forEach((m, i) => materials.push({ id: `memo-${i + 1}-${l}`, rev: 1, ver: 1, versions: [], title: m.title, lang: l, area: memoArea[i], subject: null, kind: 'memo', body: m.items.join('\n'), status: 'published', createdAt: at }));
    CONTENT[l].templates.forEach((m, i) => materials.push({ id: `tpl-${i + 1}-${l}`, rev: 1, ver: 1, versions: [], title: m.title, lang: l, area: tplArea[i], subject: null, kind: 'template', body: m.items.join('\n'), status: 'published', createdAt: at }));
  });
  return { instruments, materials };
}
