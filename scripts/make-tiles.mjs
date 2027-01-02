// Makes src/client/tiles/*.svg from the public-domain tile faces by FluffyStuff. See docs/ASSETS.md.
//
//   git clone https://github.com/FluffyStuff/riichi-mahjong-tiles.git
//   node scripts/make-tiles.mjs riichi-mahjong-tiles/Regular
//
// The faces are cut down to plain shapes. Special tiles have the ordinary ground and the ordinary drawing, and only its
// colors are special: red on red tiles, gold and black on gold tiles, five colors on the Prismatic 5p, red and gold among them. A dot marks the two
// red tiles that can be wild.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2];
if (!source) throw new Error('Name the folder with the original SVG files.');
const target = fileURLToPath(new URL('../src/client/tiles/', import.meta.url));

const SHAPES = new Set(['g', 'path', 'circle', 'ellipse', 'rect', 'use']);
const GEOMETRY = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'transform', 'xlink:href'];
const DEFAULTS = {
  'fill-opacity': '1', 'fill-rule': 'nonzero', opacity: '1', stroke: 'none', 'stroke-dasharray': 'none',
  'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'stroke-miterlimit': '4', 'stroke-opacity': '1',
};
const PAINT = ['fill', 'stroke-width', ...Object.keys(DEFAULTS)];
const DARK_RED = '#b51f2b';
const INK = { '#b93c3c': DARK_RED, '#000037': '#10255c', '#004900': '#0c5a2c' };

/** The drawing inside an Inkscape file: shapes only, with plain attributes and two decimals. */
function shapes(name) {
  const text = readFileSync(join(source, `${name}.svg`), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(defs|metadata|sodipodi:namedview)\b[\s\S]*?<\/\1>/g, '');
  const linked = new Set([...text.matchAll(/xlink:href="#([^"]+)"/g)].map((m) => m[1]));
  let out = '';
  for (const [, close, tag, body, end] of text.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>/g)) {
    if (!SHAPES.has(tag)) continue;
    if (close) {
      out += `</${tag}>`;
      continue;
    }
    const given = Object.fromEntries([...body.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));
    const style = Object.fromEntries((given.style ?? '').split(';').filter(Boolean).map((s) => s.split(':')));
    const attributes = GEOMETRY.filter((key) => given[key]).map((key) => [
      key,
      key === 'xlink:href' ? given[key] : given[key].replace(/-?\d*\.\d+(e-?\d+)?/g, (n) => String(+(+n).toFixed(key === 'transform' ? 4 : 2))),
    ]);
    for (const key of PAINT) {
      const value = style[key] ?? given[key];
      if (value === undefined || value === DEFAULTS[key]) continue;
      if (key.startsWith('stroke') && (style.stroke ?? given.stroke ?? 'none') === 'none' && tag !== 'g') continue;
      attributes.push([key, INK[value] ?? value]);
    }
    if (linked.has(given.id)) attributes.push(['id', given.id]);
    out += `<${tag}${attributes.map(([key, value]) => ` ${key}="${value}"`).join('')}${end}>`;
  }
  return out.replace(/<g><\/g>/g, '');
}

const file = (name, content) =>
  writeFileSync(
    join(target, `${name}.svg`),
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 300 400">${content}</svg>\n`,
  );

/** The ordinary ground and the ordinary size. */
const IVORY = '#fbf6e7';
const GROUND = `<path fill="${IVORY}" d="M0 0H300V400H0Z"/>`;
const placed = (drawing) => `<g transform="translate(17 24) scale(.88)">${drawing}</g>`;
const plain = (drawing) => GROUND + placed(drawing);

/** Every color becomes one ink, or what a function makes of it. White stays: it draws the lines inside coins and bamboo. */
const inked = (drawing, ink) => drawing.replace(/#(?!ffffff)[0-9a-f]{6}/g, ink);

const RED = '#e30613';
/** The Aka Chun leans to orange, because an ordinary Chun is red already. */
const ORANGE = '#f2590f';
const red = (drawing, ink = RED) => plain(inked(drawing, ink));
/** The sign of the two red tiles that can be wild. */
const dot = (x, y, r, ink = RED) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${ink}"/>`;

/**
 * Gold tiles are gold and black, without extra outlines: those fill the narrow gaps, and small tiles blur. One soft light
 * runs over the gold from the upper left. Its brightest part stays darker than the ground, or thin lines would break there.
 */
const BLACK = '#26211d';
const SHEEN = [[0, '#b0740a'], [0.26, '#c99618'], [0.46, '#dbb552'], [0.64, '#c99618'], [1, '#b0740a']];
const sheen = (x1, y1, x2, y2, units = 'userSpaceOnUse') =>
  `<linearGradient id="gold" gradientUnits="${units}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">` +
  SHEEN.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('') + '</linearGradient>';

/** A character in gold. It is a mask on one sheet of gold, because the light must not start again in each stroke. */
const goldSheet = (drawing, light) =>
  `<defs>${light}<mask id="face" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="400">${placed(inked(drawing, '#fffffe'))}</mask></defs>` +
  GROUND + '<path fill="url(#gold)" mask="url(#face)" d="M0 0H300V400H0Z"/>';
const goldHonor = (drawing) => goldSheet(drawing, sheen(70, 20, 230, 380));
/** The number is black. The 萬, which is dark red on an ordinary tile, is gold. */
const goldNumber = (drawing) =>
  goldSheet(drawing.replace(/#[0-9a-f]{6}/g, (color) => (color === DARK_RED ? color : 'none')), sheen(95, 180, 215, 370)) +
  placed(inked(drawing.replaceAll(DARK_RED, 'none'), BLACK));

/** Every ordinary coin has a black ring. On special tiles the ring has the color of its coin. */
const RING = '#000000';
const CIRCLE = /<circle cx="([^"]+)" cy="([^"]+)" r="[^"]+" fill="(#[0-9a-f]{6})"/g;
/** The ink of a coin is the next color with the same centre, because each coin is drawn from the outside in. */
const coloredRings = (drawing) =>
  drawing.replace(CIRCLE, (circle, x, y, color, at) => {
    if (color !== RING) return circle;
    const inside = [...drawing.slice(at).matchAll(CIRCLE)].find((c) => c[1] === x && c[2] === y && ![RING, '#ffffff'].includes(c[3]));
    return circle.replace(RING, inside[3]);
  });
/** The ordinary coins or sticks in gold. Black takes the places that are dark red on an ordinary tile. */
const goldPattern = (drawing, light) =>
  `<defs>${light}</defs>${plain(inked(coloredRings(drawing), (color) => (color === DARK_RED ? BLACK : 'url(#gold)')))}`;
/**
 * The light starts again in each coin and stick, so that all of them look alike. A coin's light is relative to the coin. A
 * stick's is in the stick's own coordinates, because a straight line has no width that a light could be relative to.
 */
const COIN_LIGHT = sheen(0.26, 0.09, 0.74, 0.91, 'objectBoundingBox');
const STICK_LIGHTS = { '5s': sheen(130, 661, 169, 849), '7s': sheen(389, 527, 411, 625) };

/**
 * The colors of the Prismatic 5p in the order of the drawing: the upper two coins, the lower two, and the middle one. The upper two are
 * the red of the red tiles and the gold of the gold ones, because this tile counts in a closed hand, as those do, and in an open one.
 */
const RAINBOW = [RED, 'url(#gold)', '#2b7de0', '#8a45d6', '#2fa84f'];
/** The ordinary 5p with a color of its own for each coin. Each coin in the drawing begins with its ring. */
function prismatic(drawing) {
  let coin = -1;
  return `<defs>${COIN_LIGHT}</defs>` + plain(inked(drawing, (color) => RAINBOW[color === RING ? ++coin : coin]));
}

mkdirSync(target, { recursive: true });
const HONORS = ['Ton', 'Nan', 'Shaa', 'Pei', 'Haku', 'Hatsu', 'Chun'];
const faces = { ...Object.fromEntries(HONORS.map((name, i) => [`${i + 1}z`, shapes(name)])) };
for (const [suit, name] of [['m', 'Man'], ['p', 'Pin'], ['s', 'Sou']]) {
  for (let rank = 1; rank <= 9; rank++) faces[rank + suit] = shapes(name + rank);
}
faces['5z'] = '';

for (const [name, drawing] of Object.entries(faces)) file(name, plain(drawing));
for (const name of ['3m', '3p', '3s', '5m', '5p', '5s']) file(`${name}r`, red(faces[name]));
file('7zr', red(faces['7z'], ORANGE) + dot(256, 46, 24, ORANGE));
file('5zr', GROUND + dot(150, 200, 46));
for (const name of ['5m', '7m']) file(`${name}g`, goldNumber(faces[name]));
for (const name of ['4z', '6z']) file(`${name}g`, goldHonor(faces[name]));
for (const name of ['5p', '7p']) file(`${name}g`, goldPattern(faces[name], COIN_LIGHT));
for (const name of ['5s', '7s']) file(`${name}g`, goldPattern(faces[name], STICK_LIGHTS[name]));
file('5px', prismatic(faces['5p']));
