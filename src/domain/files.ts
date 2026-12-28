/** Проверка вложений: размер, расширение, сигнатура, состав офисного контейнера. Одинакова на сервере и в демоверсии. */
import { DomainError } from './types';
export const MAX_FILE = 10 * 1024 * 1024;
export const MIME: Record<string, string> = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const starts = (b: Uint8Array, s: number[]) => s.every((x, i) => b[i] === x);
/** Имена файлов из центрального каталога ZIP. Содержимое не распаковывается. */
export function zipNames(b: Uint8Array): { name: string; size: number }[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; } if (e < 0) return [];
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out: { name: string; size: number }[] = [];
  for (let i = 0; i < n && p + 46 <= b.length && dv.getUint32(p, true) === 0x02014b50; i++) { const l = dv.getUint16(p + 28, true); out.push({ name: new TextDecoder().decode(b.subarray(p + 46, p + 46 + l)), size: dv.getUint32(p + 24, true) }); p += 46 + l + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true); } return out;
}
export function checkFile(name: string, b: Uint8Array): { name: string; mime: string; size: number } {
  const ext = (name.split('.').pop() || '').toLowerCase(); if (!Object.prototype.hasOwnProperty.call(MIME, ext) || !name.includes('.')) throw new DomainError('file_type'); if (!b.length) throw new DomainError('file_empty'); if (b.length > MAX_FILE) throw new DomainError('file_size', { mb: MAX_FILE / 1048576 }, 413);
  let ok = false; if (ext === 'pdf') ok = starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d]); else if (ext === 'png') ok = starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); else if (ext.startsWith('jp')) ok = starts(b, [0xff, 0xd8, 0xff]);
  else if (starts(b, [0x50, 0x4b, 0x03, 0x04])) { const z = zipNames(b); const root = { docx: 'word/', xlsx: 'xl/', pptx: 'ppt/' }[ext]!; ok = z.some((f) => f.name === '[Content_Types].xml') && z.some((f) => f.name.startsWith(root)); if (z.some((f) => /vbaProject\.bin$/i.test(f.name))) throw new DomainError('file_macro'); if (z.reduce((n, f) => n + f.size, 0) > 200 * 1048576) throw new DomainError('file_size', { mb: 200 }, 413); }
  if (!ok) throw new DomainError('file_format', { ext: ext.toUpperCase() }); return { name: name.replace(/[\u0000-\u001f/\\:*?"<>|]/g, '_').slice(-180), mime: MIME[ext], size: b.length };
}
