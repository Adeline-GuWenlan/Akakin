/** The files of the brush writing: whole, on their own, and exactly the six characters. */
import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

const FOLDER = new URL('../../src/client/table/calligraphy/', import.meta.url);
const GLYPHS = ['east', 'south', 'west', 'north', 'furiten-shin', 'furiten-cho'];
const read = (name: string) => readFileSync(new URL(`${name}.svg`, FOLDER), 'utf8');
const shapeOf = (name: string) => / d="([^"]+)"/.exec(read(name))![1]!;
/** The closed curves of a shape, each as its points */
const curves = (shape: string) => shape.split('Z').slice(0, -1).map((part) => part.slice(1).split(/[C ]/).map(Number));

test('there are six characters and the sign, each in two cuts', () => {
  const files = readdirSync(FOLDER).filter((file) => file.endsWith('.svg'));
  expect(files.sort()).toEqual([...GLYPHS, 'furiten'].flatMap((name) => [`${name}.svg`, `${name}-small.svg`]).sort());
  expect(new Set(GLYPHS.flatMap((name) => [shapeOf(name), shapeOf(`${name}-small`)])).size).toBe(12);
});

for (const name of [...GLYPHS, 'furiten'].flatMap((glyph) => [glyph, `${glyph}-small`]))
  test(`${name}.svg is one shape in the color of the text, and needs nothing else`, () => {
    const height = name.startsWith('furiten') && !/shin|cho/.test(name) ? 1984 : 1024;
    expect(read(name)).toMatch(new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 ${height}" fill="currentColor"><path d="(M-?[\\d.]+ -?[\\d.]+(C-?[\\d.]+( -?[\\d.]+){5})+Z)+"/></svg>\n$`));
    for (const points of curves(shapeOf(name))) {
      expect(points.length % 6).toBe(2);
      // Closed without a gap, and nowhere outside of its square
      expect(points.slice(-2)).toEqual(points.slice(0, 2));
      points.forEach((value, i) => {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(i % 2 ? height : 1024);
      });
    }
  });

test('the sign is 振 above 聴', () => {
  for (const cut of ['', '-small']) {
    const shin = curves(shapeOf(`furiten-shin${cut}`)), cho = curves(shapeOf(`furiten-cho${cut}`)), sign = curves(shapeOf(`furiten${cut}`));
    expect(sign.length).toBe(shin.length + cho.length);
    expect(sign.slice(0, shin.length)).toEqual(shin);
    const down = sign[shin.length]![1]! - cho[0]![1]!;
    sign.slice(shin.length).forEach((points, i) => points.forEach((value, j) => expect(value).toBeCloseTo(cho[i]![j]! + (j % 2 ? down : 0), 0)));
  }
});
