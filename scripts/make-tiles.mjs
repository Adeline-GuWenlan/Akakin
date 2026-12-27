// Makes src/client/tiles/*.svg from the public-domain tile faces by FluffyStuff. See docs/ASSETS.md.
//
//   git clone https://github.com/FluffyStuff/riichi-mahjong-tiles.git
//   node scripts/make-tiles.mjs riichi-mahjong-tiles/Regular
//
// The faces are cut down to plain shapes. The 17 special tiles get their own colors, ground and corner mark, so that each
// can be told apart by shape as well as by color.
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

/** Every color becomes one ink. White stays, because it draws the lines inside coins and bamboo. */
const inked = (drawing, ink) => drawing.replace(/#(?!ffffff)[0-9a-f]{6}/g, ink);
/** Special faces are a little smaller, which leaves the corner for the mark. */
const lowered = (drawing) => `<g transform="translate(16 66) scale(.82)">${drawing}</g>`;

const STAR = 'M0-34 9-11 33-11 14 4 21 28 0 14-21 28-14 4-33-11-9-11Z';
const corner = (fill, mark) =>
  `<path fill="${fill}" d="M140 0H300V160Z"/><g transform="translate(247 53)">${mark}</g>`;

const red = (drawing) =>
  '<path fill="#ffe1d9" d="M0 0H300V400H0Z"/>' +
  lowered(inked(drawing, '#cf1020')) +
  corner('#cf1020', '<path fill="#fff" d="M0-36 28 0 0 36-28 0Z"/>');

const gold = (drawing) =>
  '<defs><linearGradient id="gold" x2="1" y2="1"><stop stop-color="#fff0a8"/><stop offset=".5" stop-color="#f0c040"/>' +
  '<stop offset="1" stop-color="#d99b1c"/></linearGradient></defs>' +
  '<path fill="url(#gold)" d="M0 0H300V400H0Z"/><path fill="none" stroke="#7a4d00" stroke-width="12" d="M14 14H286V386H14Z"/>' +
  lowered(inked(drawing, '#4d2f00').replaceAll('#ffffff', '#ffe795')) +
  corner('#4d2f00', `<path fill="#ffe27a" transform="scale(1.15)" d="${STAR}"/>`);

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
faces['5z'] = '<path fill="none" stroke="#2a56a8" stroke-width="14" d="M44 44H256V356H44Z"/><path fill="none" stroke="#2a56a8" stroke-width="5" d="M68 68H232V332H68Z"/>';

const plain = (drawing) => `<path fill="#fbf6e7" d="M0 0H300V400H0Z"/><g transform="translate(17 24) scale(.88)">${drawing}</g>`;
for (const [name, drawing] of Object.entries(faces)) file(name, plain(drawing));
for (const name of ['3m', '3p', '3s', '5m', '5p', '5s', '7z']) file(`${name}r`, red(faces[name]));
file('5zr', red('<circle cx="150" cy="190" r="104" fill="#cf1020"/><circle cx="150" cy="190" r="132" fill="none" stroke="#cf1020" stroke-width="10"/>'));
for (const name of ['5m', '5p', '5s', '7m', '7p', '7s', '4z', '6z']) file(`${name}g`, gold(faces[name]));
file('5px', prismatic());
