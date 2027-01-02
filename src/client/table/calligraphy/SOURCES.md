# Where the brush writing comes from

The four winds and 振聴 are drawn after the handwriting of Zhao Ji, Emperor Huizong of Song (1082–1135), in his slender gold style
(瘦金體). No font, no modern copy and no generated picture was used for a shape. The files here are new drawings, not
parts of a photograph.

## Which characters he wrote, and which are put together

| File | Character | What it is |
| --- | --- | --- |
| `east.svg` | 東 | Traced stroke by stroke from his 東 in the Thousand Character Classic |
| `south.svg` | 南 | The same, from his 南 |
| `west.svg` | 西 | The same, from his 西 |
| `furiten-shin.svg` | 振 | The same, from his 振 |
| `north.svg` | 北 | Traced from his 北 in Auspicious Cranes. That was written with a wider range of pressure, so the thick strokes are eased here until it stands with the other three |
| `furiten-cho.svg` | 聴 | **A reconstruction, and not his writing.** It is the modern Japanese form, and the Classic has only 聽. 耳 is the left side of his 聆; 十, 罒 and 心 are from his 聽, without 壬 and without the level stroke above 心, and moved together |
| `furiten.svg` | 振聴 | The two above, one under the other. The word is a modern term of the game |

The traces are interpretations too. In the scan a character is only about 50 pixels high, so the exact edge of a stroke and
the finest points are not in it. What the scan shows is the course and the width of each stroke. Ends and edges follow from
the shape of the brush that explains the ink best.

Each has a second cut, `-small.svg`, whose thin strokes are firmer. The thin strokes of the original are about half a pixel wide on the table.
This change is ours. The game shows the small cuts only; the others are kept as the masters.

## The manuscripts

| | Thousand Character Classic (楷書千字文卷) | Auspicious Cranes (瑞鶴圖), the text beside the painting |
| --- | --- | --- |
| Date | 1104 | 1112 |
| Kept in | Shanghai Museum, [CI00000521](https://www.shanghaimuseum.net/mu/frontend/pg/article/id/CI00000521) | Liaoning Provincial Museum |
| Picture | [Wikimedia Commons, 赵佶 楷书千字文卷.jpg](https://commons.wikimedia.org/wiki/File:%E8%B5%B5%E4%BD%B6_%E6%A5%B7%E4%B9%A6%E5%8D%83%E5%AD%97%E6%96%87%E5%8D%B7.jpg) | [Wikimedia Commons, Songhuizong5.jpg](https://commons.wikimedia.org/wiki/File:Songhuizong5.jpg) |
| Size | 5554 × 532 | 9079 × 1846 |
| SHA-1 | `46a2bba3d330b315cf95d920b1a76b38f51be252` | `df2c9dd312a6d4d91e5681b55e0ccc4f5af82f81` |
| Licence on that page | Public domain | Public domain |

The picture of the Classic has the same size in bytes as the one that the museum shows, and no larger one with a known origin was found.
The places below are pixels of these files: left, top, right, bottom. The Classic has ten characters in a column, and
columns count from the right.

| Character | Column, place | Pixels | Used for |
| --- | --- | --- | --- |
| 東 | 42, 3 | 3322, 102, 3382, 162 | 東 |
| 西 | 42, 4 | 3326, 154, 3386, 214 | 西 |
| 南 | 66, 9 | 2090, 418, 2148, 476 | 南 |
| 振 | 52, 1 | 2812, 6, 2868, 66 | 振 |
| 聆 | 69, 9 | 1938, 422, 1994, 478 | 耳 of 聴 |
| 聽 | 23, 4 | 4288, 158, 4344, 214 | 十, 罒 and 心 of 聴 |
| 德 | 21, 9 | 4394, 414, 4454, 474 | Compared for the right side of 聴, not used |
| 背 | 42, 7 | 3324, 312, 3384, 377 | Compared for 北, not used |
| 北 | Auspicious Cranes, in 迤邐歸飛西北隅散 | 4984, 1328, 5110, 1428 | 北 |

## Rights

The writing is 900 years old and in the public domain, and Commons marks both pictures as public domain. The Shanghai Museum
claims rights in the contents of its website all the same, and its terms forbid changed and commercial copies of them. Whether a plain photograph of a flat old
work is protected depends on the country. So this repository has no part of either photograph, only these drawings and the
numbers they are made from. This is a description, not legal advice: whoever wants to sell the game should settle the point first.

## How to make them again

`scripts/calligraphy/build.py` writes all files of this folder from the strokes in `scripts/calligraphy/fits`, always the same ones. To begin
with the manuscripts, save the two pictures as `qianziwen.jpg` and `ruihe.jpg` in one folder and run `fit.py`: `ink.py` cuts
the character out and takes paper, seals and lines away, `strokes.py` has the course of each stroke, placed by hand, and the program
moves and presses a brush along them until the picture of the brush is the picture of the ink. `glyphs.py` puts characters
together, `draw.py` turns the brush into outlines, and `compare.py` tells how well an outline covers the ink. Six percent or so of the ink
is not explained by the finished outlines of 東, 南, 西 and 振, and nine percent of 北.
