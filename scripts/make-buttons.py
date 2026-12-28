"""Draws the call buttons in src/client/buttons/ from scratch: a dark slanted plate with a colored edge and a colored word.

    npm pack @fontsource/noto-sans-sc@6.0.0 && tar xzf fontsource-noto-sans-sc-6.0.0.tgz
    python3 scripts/make-buttons.py package/files/noto-sans-sc-latin-900-normal.woff2 src/client/buttons

Needs fontTools and brotli. The words are outlines of Noto Sans SC Black (SIL Open Font License 1.1), so no font is bundled.
"""
import math
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

SLANT = math.tan(math.radians(13))
HEIGHT, SHORTEST, EDGE, CORNER = 68, 224, 5, 8
SIZE, TRACKING, BASELINE = 48, 0.5, 50.5
KERNING = {('T', 's'): -70, ('P', 'a'): -25, ('P', 'o'): -25, ('R', 'o'): -8, ('K', 'a'): -20}
GOLD, RED, GREY = ('#f6c557', '#43301f', '#f9d992'), ('#e8625b', '#391817', '#ffe99c'), ('#84a0b6', '#22323c', '#afc1d0')
# name: word, (edge, plate, word)
LOOKS = {
    'chi': ('Chii', ('#8fd85c', '#1b351b', '#b6e695')),
    'pon': ('Pon', ('#58b7f9', '#142d46', '#92d0fb')),
    'kan': ('Kan', ('#ad82f7', '#2b224e', '#caaefa')),
    'riichi': ('Riichi', GOLD),
    'open-riichi': ('Open Riichi', GOLD),
    'ron': ('Ron', RED),
    'tsumo': ('Tsumo', RED),
    'nine-terminals': ('Ryuukyoku', GREY),
    'pass': ('Pass', GREY),
    'cancel': ('Cancel', GREY),
}

number = lambda value: f'{value:.1f}'.rstrip('0').rstrip('.')


class Letters:
    def __init__(self, path):
        font = TTFont(path)
        self.glyphs, self.names, self.widths = font.getGlyphSet(), font.getBestCmap(), font['hmtx']
        self.scale = SIZE / font['head'].unitsPerEm

    def steps(self, word):
        for letter, after in zip(word, [*word[1:], None]):
            glyph = self.names[ord(letter)]
            yield glyph, (self.widths[glyph][0] + KERNING.get((letter, after), 0)) * self.scale + TRACKING

    def width(self, word):
        return sum(step for _, step in self.steps(word)) - TRACKING

    def outline(self, word, x):
        path = ''
        for glyph, step in self.steps(word):
            pen = SVGPathPen(self.glyphs, ntos=number)
            self.glyphs[glyph].draw(TransformPen(pen, (self.scale, 0, SLANT * self.scale, -self.scale, x, BASELINE)))
            path += pen.getCommands()
            x += step
        return path


def plate(width):
    """A slanted plate whose four corners are equally round. Its edge lies inside the picture."""
    inset, bottom = 2 + EDGE / 2, HEIGHT - 2 - EDGE / 2
    lean = (bottom - inset) * SLANT
    corners = [(inset + lean, inset), (width - inset, inset), (width - inset - lean, bottom), (inset, bottom)]
    path = ''
    for i, corner in enumerate(corners):
        ends = []
        for other in (corners[i - 1], corners[(i + 1) % 4]):
            part = CORNER / math.dist(corner, other)
            ends.append(' '.join(number(a + (b - a) * part) for a, b in zip(corner, other)))
        path += f"{'L' if path else 'M'}{ends[0]}Q{number(corner[0])} {number(corner[1])} {ends[1]}"
    return path + 'Z'


def main(font, folder):
    letters = Letters(font)
    # Every word has at least as much room at its sides as the shortest ones have.
    side = max((SHORTEST - letters.width(word)) / 2 for word in ('Chii', 'Pon'))
    for name, (word, (edge, ground, ink)) in LOOKS.items():
        text = letters.width(word)
        width = max(SHORTEST, math.ceil(text + 2 * side))
        x = (width - text) / 2 - SLANT * SIZE * 0.36
        Path(folder, f'{name}.svg').write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{HEIGHT}" viewBox="0 0 {width} {HEIGHT}">'
            f'<path d="{plate(width)}" fill="{ground}" stroke="{edge}" stroke-width="{EDGE}"/>'
            f'<path d="{letters.outline(word, x)}" fill="{ink}"/></svg>\n'
        )
        print(f'{name}: {width} x {HEIGHT}')


main(*sys.argv[1:])
