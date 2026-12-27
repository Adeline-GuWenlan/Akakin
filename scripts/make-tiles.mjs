// Makes src/client/tiles/*.svg from the public-domain tile faces by FluffyStuff. See docs/ASSETS.md.
//
//   git clone https://github.com/FluffyStuff/riichi-mahjong-tiles.git
//   node scripts/make-tiles.mjs riichi-mahjong-tiles/Regular
//
// The faces are cut down to plain shapes. Red and gold tiles have the ordinary ground, and only their pattern is red or gold.
// A red dot marks the two red tiles that can be wild.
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
const INK = { '#b93c3c': '#b51f2b', '#000037': '#10255c', '#004900': '#0c5a2c' };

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

/** The ordinary ground and the ordinary size. Special tiles differ in the color of their pattern only. */
const GROUND = '<path fill="#fbf6e7" d="M0 0H300V400H0Z"/>';
const placed = (drawing) => `<g transform="translate(17 24) scale(.88)">${drawing}</g>`;
const plain = (drawing) => GROUND + placed(drawing);

/** Every color becomes one ink. White stays, because it draws the lines inside coins and bamboo. */
const inked = (drawing, ink) => drawing.replace(/#(?!ffffff)[0-9a-f]{6}/g, ink);

const RED = '#e30613';
const red = (drawing) => plain(inked(drawing, RED));
/** The sign of the two red tiles that can be wild, which their color alone would not tell apart. */
const dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${RED}"/>`;

/**
 * Polished gold: one sheet of metal with bands of light, cut out by the drawing. The drawing is a mask, so the bands run
 * across the whole face and not across each shape. A thin dark edge keeps the bright metal readable on the light ground.
 */
const BANDS = [
  [0, '#ffc400'], [0.17, '#ffd21f'], [0.25, '#fff6b0'], [0.32, '#ffd21f'], [0.45, '#f7ae00'], [0.58, '#ffd21f'],
  [0.67, '#fff6b0'], [0.74, '#ffd21f'], [1, '#f2a100'],
];
const gold = (drawing) =>
  '<defs><linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="20" y1="20" x2="280" y2="380">' +
  BANDS.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('') +
  '</linearGradient>' +
  `<mask id="face" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="400">${placed(inked(drawing, '#fffffe').replaceAll('#ffffff', '#000000'))}</mask>` +
  '<filter id="edge" filterUnits="userSpaceOnUse" x="0" y="0" width="300" height="400" color-interpolation-filters="sRGB">' +
  // A blur made hard again. feMorphology would round its radius to whole pixels, and small tiles would lose their edge.
  '<feGaussianBlur in="SourceAlpha" stdDeviation="5.5"/><feComponentTransfer result="wide"><feFuncA type="linear" slope="8" intercept="-.4"/></feComponentTransfer>' +
  '<feFlood flood-color="#7a4a00"/><feComposite in2="wide" operator="in"/>' +
  '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>' +
  GROUND +
  '<g filter="url(#edge)"><path fill="url(#gold)" mask="url(#face)" d="M0 0H300V400H0Z"/></g>';

const RAINBOW = ['#e23b3b', '#f08a1d', '#e8c400', '#2fa84f', '#2b7de0', '#8a45d6'];
/** Striped edges and five coins of different colors: no other tile looks like this, not even in grey. */
function prismatic() {
  const stripes = Array.from({ length: 24 }, (_, i) => {
    const x = -400 + i * 32;
    return `<path fill="${RAINBOW[i % 6]}" d="M${x} 400 L${x + 400} 0h32L${x + 32} 400Z"/>`;
  }).join('');
  const coin = (x, y, color) =>
    `<g transform="translate(${x} ${y})"><circle r="42" fill="${color}"/><circle r="28" fill="none" stroke="#fff" stroke-width="7"/>` +
    '<circle r="11" fill="#fff"/></g>';
  return (
    stripes +
    '<path fill="#fffdf6" d="M66 30H234A30 30 0 0 1 264 60V340A30 30 0 0 1 234 370H66A30 30 0 0 1 36 340V60A30 30 0 0 1 66 30Z"/>' +
    coin(92, 92, RAINBOW[0]) + coin(208, 92, '#d06a00') + coin(150, 200, RAINBOW[3]) + coin(92, 308, RAINBOW[4]) +
    coin(208, 308, RAINBOW[5])
  );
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
file('7zr', red(faces['7z']) + dot(256, 46, 24));
file('5zr', GROUND + dot(150, 200, 46));
for (const name of ['5m', '5p', '5s', '7m', '7p', '7s', '4z', '6z']) file(`${name}g`, gold(faces[name]));
file('5px', prismatic());
