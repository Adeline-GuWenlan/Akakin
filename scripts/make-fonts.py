"""Makes the three small fonts of the table in src/client/table/fonts: winds.woff2, furiten.woff2 and text.woff2.

    python3 scripts/make-fonts.py XuanheShoujin-Bold.ttf ARPHICPL.TXT ZCOOLXiaoWei-Regular.ttf OFL.txt src/client/table/fonts

Needs fontTools and brotli. docs/ASSETS.md says where the four files come from. The winds and the sign for furiten are in the slender
gold style (瘦金体).
Each font holds only the characters that the table needs, and its whole licence.
"""
import sys
from pathlib import Path

from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen, TTGlyphPointPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

WINDS = '東南西北'
# The characters are small in their squares.
SIZE, SIDE = 1.2, 0.05
FURITEN, LARGER = '振聴', 1.1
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
        side = round(SIDE * em)
        pen = TTGlyphPen(None)
        glyph.draw(TransformPen(pen, (SIZE, 0, 0, SIZE, side - glyph.xMin * SIZE, 0)), glyphs)
        width = round((glyph.xMax - glyph.xMin) * SIZE) + 2 * side
        middles.append((glyph.yMin + glyph.yMax) / 2 * SIZE)
        glyphs[names[ord(character)]] = pen.glyph()
        font['hmtx'][names[ord(character)]] = (width, side)
    # One em high, with the characters in the middle of the line
    top = round(sum(middles) / len(middles) + em / 2)
    font['hhea'].ascent, font['hhea'].descent, font['hhea'].lineGap = top, top - em, 0
    os2 = font['OS/2']
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = top, top - em, 0
    os2.usWinAscent, os2.usWinDescent = top, max(0, em - top)
    name(font, 'Akakin Winds', f'Changed on 2027-01-01 from Xuanhe Shoujin Bold 28.2: only {WINDS} kept, made larger, '
         'spacing and line height changed. Free to copy and change under the Arphic Public License.', licence)
    return font


def draw(pen, contours, up=0, right=0):
    for contour in contours:
        pen.beginPath()
        for x, y, on in contour:
            pen.addPoint((x + right, y + up), 'line' if on else None)
        pen.endPath()


def furiten(path, licence):
    """The font has 振, but not 聴, the Japanese form of 聽. So it is put together from strokes of the same font."""
    font = TTFont(path)
    em, glyphs, names = font['head'].unitsPerEm, font['glyf'], font.getBestCmap()

    def strokes(character):
        points, ends, flags = glyphs[names[ord(character)]].getCoordinates(glyphs)
        starts = [0, *(end + 1 for end in ends)]
        return [[(x, y, on & 1) for (x, y), on in zip(points[start:end + 1], flags[start:end + 1])] for start, end in zip(starts, ends)]

    # The left side of 聪 is as heavy as 振. The tip of its rising stroke would run into the right side, so it ends at the upright one.
    ear = [[(x, y, on) for x, y, on in strokes('聪')[0] if x < 395 or y > 500]]
    # The right side of 聽 without the lower one of its two level strokes. What is above and below closes up.
    right = strokes('聽')
    above, heart = [right[i] for i in (0, 5, 9)], [right[i] for i in (3, 6, 8, 10)]
    pen = TTGlyphPointPen(None)
    draw(pen, ear)
    draw(pen, above, -25, 10)
    draw(pen, heart, 20, 10)
    made = names[ord('聽')]
    glyphs[made] = pen.glyph()
    for table in font['cmap'].tables:
        if table.isUnicode():
            table.cmap[ord('聴')] = made
    subsetter = Subsetter(Options(layout_features=[], hinting=False, notdef_outline=True, name_IDs=[0]))
    subsetter.populate(unicodes=map(ord, FURITEN))
    subsetter.subset(font)
    # Each in the middle of a square of one em
    glyphs, names, top = font['glyf'], font.getBestCmap(), round(0.88 * em)
    for character in FURITEN:
        glyph, pen = glyphs[names[ord(character)]], TTGlyphPen(None)
        glyph.recalcBounds(glyphs)
        x, y = em / 2 - (glyph.xMin + glyph.xMax) / 2 * LARGER, top - em / 2 - (glyph.yMin + glyph.yMax) / 2 * LARGER
        glyph.draw(TransformPen(pen, (LARGER, 0, 0, LARGER, x, y)), glyphs)
        glyphs[names[ord(character)]] = glyph = pen.glyph()
        glyph.recalcBounds(glyphs)
        font['hmtx'][names[ord(character)]] = (em, glyph.xMin)
    for table, ascent, descent in (('hhea', 'ascent', 'descent'), ('OS/2', 'sTypoAscender', 'sTypoDescender')):
        setattr(font[table], ascent, top)
        setattr(font[table], descent, top - em)
    font['hhea'].lineGap = font['OS/2'].sTypoLineGap = 0
    font['OS/2'].usWinAscent, font['OS/2'].usWinDescent = top, em - top
    name(font, 'Akakin Furiten', 'Changed on 2027-01-01 from Xuanhe Shoujin Bold 28.2: only 振 kept, and 聴 added, which is put together from '
         'strokes of its 聪 and 聽; both made larger, spacing and line height changed. Free to copy and change under the Arphic Public License.', licence)
    return font


def text(path, licence):
    font = subset(path, TEXT)
    name(font, 'Akakin Text', 'Changed on 2026-12-29 from ZCOOL XiaoWei: only Latin letters, digits and signs kept.', licence)
    return font


shoujin, arphic, xiaowei, ofl, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=True)
for file, font in (('winds', winds(shoujin, arphic.read_text())), ('furiten', furiten(shoujin, arphic.read_text())), ('text', text(xiaowei, ofl.read_text()))):
    font.flavor = 'woff2'
    font.save(out / f'{file}.woff2')
(out / 'winds-ARPHICPL.TXT').write_bytes(arphic.read_bytes())
(out / 'text-OFL.txt').write_bytes(ofl.read_bytes())
