"""Makes the two small fonts of the table, src/client/table/fonts/winds.woff2 and text.woff2.

    python3 scripts/make-fonts.py XuanheShoujin-Bold.ttf ARPHICPL.TXT ZCOOLXiaoWei-Regular.ttf OFL.txt src/client/table/fonts

Needs fontTools and brotli. docs/ASSETS.md says where the four files come from. The winds are in the slender gold style (瘦金体).
Each font holds only the characters that the table needs, and its whole licence.
"""
import sys
from pathlib import Path

from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

WINDS = '东南西北'
# The characters are small in their squares. 东 is also much narrower than the others.
SIZE, WIDER, SIDE = 1.2, {'东': 1.3}, 0.05
TEXT = [*range(0x20, 0x7f), *range(0xa0, 0x100), 0x2013, 0x2014, 0x2026, 0x2212]


def subset(path, characters):
    font = TTFont(path)
    options = Options(layout_features=['kern'], hinting=False, notdef_outline=True, name_IDs=[0])
    subsetter = Subsetter(options)
    subsetter.populate(unicodes=characters)
    subsetter.subset(font)
    return font


def name(font, family, change, licence):
    texts = {1: family, 2: 'Regular', 3: change, 4: family, 6: family.replace(' ', ''), 10: change, 13: licence}
    for number, text in texts.items():
        font['name'].setName(text, number, 3, 1, 0x409)


def winds(path, licence):
    font = subset(path, map(ord, WINDS))
    em, glyphs, names = font['head'].unitsPerEm, font['glyf'], font.getBestCmap()
    middles = []
    for character in WINDS:
        glyph = glyphs[names[ord(character)]]
        across, side = SIZE * WIDER.get(character, 1), round(SIDE * em)
        pen = TTGlyphPen(None)
        glyph.draw(TransformPen(pen, (across, 0, 0, SIZE, side - glyph.xMin * across, 0)), glyphs)
        width = round((glyph.xMax - glyph.xMin) * across) + 2 * side
        middles.append((glyph.yMin + glyph.yMax) / 2 * SIZE)
        glyphs[names[ord(character)]] = pen.glyph()
        font['hmtx'][names[ord(character)]] = (width, side)
    # One em high, with the characters in the middle of the line
    top = round(sum(middles) / len(middles) + em / 2)
    font['hhea'].ascent, font['hhea'].descent, font['hhea'].lineGap = top, top - em, 0
    os2 = font['OS/2']
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = top, top - em, 0
    os2.usWinAscent, os2.usWinDescent = top, max(0, em - top)
    name(font, 'Akakin Winds', f'Changed on 2026-12-29 from Xuanhe Shoujin Bold 28.2: only {WINDS} kept, made larger, 东 made wider, '
         'spacing and line height changed. Free to copy and change under the Arphic Public License.', licence)
    return font


def text(path, licence):
    font = subset(path, TEXT)
    name(font, 'Akakin Text', 'Changed on 2026-12-29 from ZCOOL XiaoWei: only Latin letters, digits and signs kept.', licence)
    return font


shoujin, arphic, xiaowei, ofl, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=True)
for file, font in (('winds', winds(shoujin, arphic.read_text())), ('text', text(xiaowei, ofl.read_text()))):
    font.flavor = 'woff2'
    font.save(out / f'{file}.woff2')
(out / 'winds-ARPHICPL.TXT').write_bytes(arphic.read_bytes())
(out / 'text-OFL.txt').write_bytes(ofl.read_bytes())
