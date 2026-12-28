"""Какие символы интерфейса и содержимого отсутствуют в шрифте PDF. Запуск: python scripts/check-font.py (нужен fonttools)."""
import glob, sys
from fontTools.ttLib import TTFont
fix = '--fix' in sys.argv
used = set(''.join(open(f, encoding='utf-8').read() for f in glob.glob('src/**/*.*', recursive=True) if f.endswith(('.json', '.ts', '.tsx'))))
for w in ('Regular', 'Bold'):
    p = f'public/fonts/NotoSans-{w}.ttf'; f = TTFont(p); cm = f.getBestCmap()
    if fix:  # в этой сборке Noto Sans нет знака минуса: берём начертание среднего тире той же ширины
        for t in f['cmap'].tables:
            if t.isUnicode() and 0x2212 not in t.cmap: t.cmap[0x2212] = cm[0x2013]
        f.save(p); cm = f.getBestCmap()
    print(w, 'нет:', ' '.join(f'{c}(U+{ord(c):04X})' for c in sorted(used) if ord(c) > 32 and ord(c) not in cm))
