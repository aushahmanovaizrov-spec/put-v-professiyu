/** Шрифты PDF. Автономный файл показа держит их внутри себя, сервер отдаёт из /fonts, сценарии Node читают с диска. */
let loader = async (n: string): Promise<string> => {
  const own = (globalThis as any).__PVP_FONTS?.[n]; if (own) return own;
  const r = await fetch(`/fonts/NotoSans-${n}.ttf`); if (!r.ok) throw new Error('font'); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s);
};
export const setFontLoader = (f: typeof loader) => { loader = f; };
export const loadFont = (n: 'Regular' | 'Bold') => loader(n);
