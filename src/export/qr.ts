import qrcode from 'qrcode-generator';
/** Открытый код ведёт только в демоверсию: без идентификаторов, ключей и токенов. */
export function demoUrl(base: string): string { const u = new URL(base); if (!/^https?:$/.test(u.protocol)) throw new Error('bad url'); return `${u.origin}${u.pathname.replace(/\/$/, '')}/#demo`; }
export function qrSvg(url: string): string { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 6, margin: 24, scalable: true }); }
