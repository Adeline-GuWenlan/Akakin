"""Makes the three small fonts of the table in src/client/table/fonts: winds.woff2, furiten.woff2 and text.woff2.

    python3 scripts/make-fonts.py XuanheShoujin-Bold.ttf ARPHICPL.TXT ZCOOLXiaoWei-Regular.ttf OFL.txt src/client/table/fonts

Needs fontTools and brotli. docs/ASSETS.md says where the four files come from. The winds are in the slender
gold style (瘦金体), and so is the sign for furiten, which is drawn in furiten.svg beside this file.
Each font holds only the characters that the table needs, and its whole licence.
"""
import re
import sys
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

WINDS = '東南西北'
# The characters are small in their squares.
# 東 has most of its ink in a narrow middle, so at the same size it looks smaller than the others.
SIZE, LARGER, SIDE = 1.2, {'東': 1.18}, 0.05
FURITEN, FILLED = '振聴', 0.94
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
        size, side, middle = SIZE * LARGER.get(character, 1), round(SIDE * em), (glyph.yMin + glyph.yMax) / 2
        pen = TTGlyphPen(None)
        glyph.draw(TransformPen(pen, (size, 0, 0, size, side - glyph.xMin * size, middle * (SIZE - size))), glyphs)
        width = round((glyph.xMax - glyph.xMin) * size) + 2 * side
        middles.append(middle * SIZE)
        glyphs[names[ord(character)]] = pen.glyph()
        font['hmtx'][names[ord(character)]] = (width, side)
    # One em high, with the characters in the middle of the line
    top = round(sum(middles) / len(middles) + em / 2)
    font['hhea'].ascent, font['hhea'].descent, font['hhea'].lineGap = top, top - em, 0
    os2 = font['OS/2']
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = top, top - em, 0
    os2.usWinAscent, os2.usWinDescent = top, max(0, em - top)
    name(font, 'Akakin Winds', f'Changed on 2027-01-01 from Xuanhe Shoujin Bold 28.2: only {WINDS} kept, made larger, 東 most of all, '
         'spacing and line height changed. Free to copy and change under the Arphic Public License.', licence)
    return font


def furiten(licence):
    """振 and 聴 from the outlines in furiten.svg, each in the middle of a square of one em."""
    em, top, drawn = 1000, 880, Path(__file__).with_name('furiten.svg').read_text()
    glyphs, widths = {'.notdef': TTGlyphPen(None).glyph()}, {'.notdef': (em, 0)}
    for character in FURITEN:
        shape = re.search(f'id="{character}".*? d="([^"]+)"', drawn)[1]
        contours = [[tuple(map(float, point.split())) for point in part.strip('M').split('L')] for part in shape.split('Z') if part]
        xs, ys = zip(*(point for contour in contours for point in contour))
        x, y, size = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, FILLED * em / (max(xs) - min(xs))
        pen = TTGlyphPen(None)
        for contour in contours:
            points = [(round(em / 2 + (a - x) * size), round(top - em / 2 - (b - y) * size)) for a, b in contour]
            pen.moveTo(points[0])
            for point in points[1:]:
                pen.lineTo(point)
            pen.closePath()
        glyphs[f'uni{ord(character):04X}'] = glyph = pen.glyph()
        glyph.recalcBounds(None)
        widths[f'uni{ord(character):04X}'] = (em, glyph.xMin)
    font = FontBuilder(em, isTTF=True)
    font.setupGlyphOrder(list(glyphs))
    font.setupCharacterMap({ord(character): f'uni{ord(character):04X}' for character in FURITEN})
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics(widths)
    font.setupHorizontalHeader(ascent=top, descent=top - em)
    font.setupOS2(sTypoAscender=top, sTypoDescender=top - em, sTypoLineGap=0, usWinAscent=top, usWinDescent=em - top)
    font.setupNameTable({})
    font.setupPost()
    name(font.font, 'Akakin Furiten', 'The sign for furiten, from scripts/furiten.svg.', licence)
    return font.font


def text(path, licence):
    font = subset(path, TEXT)
    name(font, 'Akakin Text', 'Changed on 2026-12-29 from ZCOOL XiaoWei: only Latin letters, digits and signs kept.', licence)
    return font


shoujin, arphic, xiaowei, ofl, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=True)
for file, font in (('winds', winds(shoujin, arphic.read_text())), ('furiten', furiten('Part of this project.')), ('text', text(xiaowei, ofl.read_text()))):
    font.flavor = 'woff2'
    font.save(out / f'{file}.woff2')
(out / 'winds-ARPHICPL.TXT').write_bytes(arphic.read_bytes())
(out / 'text-OFL.txt').write_bytes(ofl.read_bytes())
