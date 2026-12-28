// Makes src/client/tiles/*.svg from the public-domain tile faces by FluffyStuff. See docs/ASSETS.md.
//
//   git clone https://github.com/FluffyStuff/riichi-mahjong-tiles.git
//   node scripts/make-tiles.mjs riichi-mahjong-tiles/Regular
//
// The faces are cut down to plain shapes. Red and gold tiles have the ordinary ground, and only their pattern is special:
// red on red tiles, gold and black on gold tiles. A dot marks the two red tiles that can be wild.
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

/** Every color becomes one ink. White stays, because it draws the lines inside coins and bamboo. */
const inked = (drawing, ink) => drawing.replace(/#(?!ffffff)[0-9a-f]{6}/g, ink);

const RED = '#e30613';
/** The Aka Chun leans to orange, because an ordinary Chun is red already. */
const ORANGE = '#f2590f';
const red = (drawing, ink = RED) => plain(inked(drawing, ink));
/** The sign of the two red tiles that can be wild. */
const dot = (x, y, r, ink = RED) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${ink}"/>`;

/**
 * Gold tiles are gold and black, without outlines: an outline fills the narrow gaps, and small tiles blur. One soft light
 * runs over the gold from the upper left. Its brightest part stays darker than the ground, or thin lines would break there.
 */
const BLACK = '#26211d';
const SHEEN = [[0, '#b0740a'], [0.26, '#c99618'], [0.46, '#dbb552'], [0.64, '#c99618'], [1, '#b0740a']];
const sheen = (x1, y1, x2, y2) =>
  `<linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">` +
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

/** A ring around a flower, lighter than an ordinary coin. */
const coin = (r) => {
  const part = (share) => +(r * share).toFixed(1);
  const petals = Array.from({ length: 8 }, (_, i) =>
    `<ellipse cy="${-part(0.45)}" rx="${part(0.115)}" ry="${part(0.2)}" transform="rotate(${i * 45})"/>`).join('');
  return `<circle r="${part(0.89)}" fill="none" stroke-width="${part(0.21)}"/><g stroke="none">${petals}<circle r="${part(0.13)}"/></g>`;
};
/** A slim stick of bamboo: two waisted joints, each with a slit. */
const stick = (width, height) => {
  const [a, b, end, top] = [width / 2, +(width * 0.33).toFixed(1), 7, 3.5];
  const [bottom, middle] = [height / 2, (top + height / 2) / 2];
  const bend = +((bottom - top) * 0.3).toFixed(1);
  const joint =
    `<path stroke="none" d="M${end - a} ${top}H${a - end}Q${a} ${top} ${a} ${top + end}C${a} ${top + bend} ${b} ${top + bend} ${b} ${middle}` +
    `C${b} ${bottom - bend} ${a} ${bottom - bend} ${a} ${bottom - end}Q${a} ${bottom} ${a - end} ${bottom}H${end - a}` +
    `Q${-a} ${bottom} ${-a} ${bottom - end}C${-a} ${bottom - bend} ${-b} ${bottom - bend} ${-b} ${middle}` +
    `C${-b} ${top + bend} ${-a} ${top + bend} ${-a} ${top + end}Q${-a} ${top} ${end - a} ${top}Z"/>` +
    `<path fill="none" stroke="${IVORY}" stroke-width="4.5" stroke-linecap="round" d="M0 ${top + bend}V${bottom - bend}"/>`;
  return `${joint}<g transform="scale(1 -1)">${joint}</g>`;
};
/** The same shape in several places. The light starts again in each, so that all of them look alike. */
const goldPattern = (shape, light, gold, black) =>
  `<defs>${light}<g id="shape">${shape}</g></defs>${GROUND}` +
  [...gold.map((at) => [at, 'url(#gold)']), ...black.map((at) => [at, BLACK])]
    .map(([[x, y], ink]) => `<use xlink:href="#shape" x="${x}" y="${y}" fill="${ink}" stroke="${ink}"/>`).join('');
const COIN_LIGHT = sheen(-26, -44, 26, 44);
const STICK_LIGHT = sheen(-16, -62, 16, 62);
/** Black takes the places that are dark red on an ordinary tile. No two shapes touch, not even on the 7p. */
const GOLD_PATTERNS = {
  '5p': goldPattern(coin(54), COIN_LIGHT, [[80, 94], [220, 94], [80, 306], [220, 306]], [[150, 200]]),
  '7p': goldPattern(coin(45), COIN_LIGHT, [[62, 64], [150, 104], [238, 144]], [[101, 232], [199, 232], [101, 334], [199, 334]]),
  '5s': goldPattern(stick(46, 146), STICK_LIGHT, [[70, 105], [230, 105], [70, 295], [230, 295]], [[150, 200]]),
  '7s': goldPattern(stick(42, 112), STICK_LIGHT, [[60, 200], [150, 200], [240, 200], [60, 324], [150, 324], [240, 324]], [[150, 74]]),
};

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
file('7zr', red(faces['7z'], ORANGE) + dot(256, 46, 24, ORANGE));
file('5zr', GROUND + dot(150, 200, 46));
for (const name of ['5m', '7m']) file(`${name}g`, goldNumber(faces[name]));
for (const name of ['4z', '6z']) file(`${name}g`, goldHonor(faces[name]));
for (const [name, content] of Object.entries(GOLD_PATTERNS)) file(`${name}g`, content);
file('5px', prismatic());
