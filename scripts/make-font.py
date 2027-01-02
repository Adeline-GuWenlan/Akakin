"""Makes the small font of the table in src/client/table/fonts: text.woff2.

    python3 scripts/make-font.py ZCOOLXiaoWei-Regular.ttf OFL.txt src/client/table/fonts

Needs fontTools and brotli. docs/ASSETS.md says where the two files come from. The font holds only the characters that the
table needs, and its whole licence. The winds and the sign for furiten are no font: scripts/calligraphy makes them.
"""
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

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


def text(path, licence):
    font = subset(path, TEXT)
    name(font, 'Akakin Text', 'Changed on 2026-12-29 from ZCOOL XiaoWei: only Latin letters, digits and signs kept.', licence)
    return font


xiaowei, ofl, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=True)
font = text(xiaowei, ofl.read_text())
font.flavor = 'woff2'
font.save(out / 'text.woff2')
(out / 'text-OFL.txt').write_bytes(ofl.read_bytes())
