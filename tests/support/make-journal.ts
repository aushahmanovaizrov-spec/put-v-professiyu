/** Собирает учебный журнал из пустого шаблона: три вымышленных кода, без отметки «демо». npx tsx tests/support/make-journal.ts */
import { readFileSync } from 'node:fs';
import type ExcelJS from 'exceljs';
import { readBook } from '../../src/export/parse';
export async function makeJournal(fill?: (wb: ExcelJS.Workbook) => void): Promise<Uint8Array> {
  const wb = await readBook(new Uint8Array(readFileSync('tests/fixtures/template.xlsx'))); const S = (n: string) => wb.getWorksheet(n)!;
  ['П-11', 'П-12', 'П-13'].forEach((c, i) => { const r = 4 + i; const L = S('Список'); [[2, c], [3, 'Школа А'], [4, 'История'], [5, i], [6, 'Н-01']].forEach(([k, v]) => (L.getCell(r, k as number).value = v as string)); });
  const { SHEETS } = await import('../../src/export/layout'); const put = (name: string, r: number, n: number, v: number) => { for (let k = 0; k < n; k++) S(name).getCell(r, 3 + k).value = v; };
  const m = SHEETS; put(m.in, 4, 20, 1); put(m.in, 5, 20, 2); put(m.in, 6, 20, 1); put(m.final, 4, 20, 2); put(m.final, 5, 20, 3); fill?.(wb); return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}
if (process.argv[1]?.endsWith('make-journal.ts')) { const { writeFileSync } = await import('node:fs'); writeFileSync('tests/fixtures/journal.xlsx', await makeJournal()); }
