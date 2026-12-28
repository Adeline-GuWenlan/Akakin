// Draws the grounds for the middle of the table: node scripts/looks.mjs <folder> [look,look] [blue,blue]
// The first look and the first blue are the ones in src/client/table/looks. The game only shows the pictures, so none of this costs anything while playing.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const LOOKS = ['pine-bough', 'pine-clouds', 'asanoha', 'kikko', 'leather', 'inden', 'wood', 'kumiko'];
const BLUES = ['kachi', 'sea', 'ink'];

/** Runs in the page. One unit is a pixel of the table, and the picture has `K` of its own for each. */
function draw(look, blue, K) {
  const S = 206, D = 40, N = S * K;
  // The shade in the folds, the blue itself, and the tone of the light on it
  const [dark, base, light] = {
    kachi: [[8, 20, 27], [32, 55, 68], [104, 142, 160]],
    sea: [[5, 17, 31], [24, 53, 80], [94, 138, 172]],
    ink: [[4, 11, 17], [17, 35, 49], [84, 116, 136]],
  }[blue];
  const GOLD = [201, 162, 88];

  // --- Tools ---
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const between = (a, b) => a + (b - a) * random();
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 974634777) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const noise = (x, y, s) => {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
    return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v;
  };
  const cloudy = (x, y, s, n = 4) => { let sum = 0, a = 0.5; for (let i = 0; i < n; i++, a /= 2) { sum += a * noise(x, y, s + i); x *= 2.03; y *= 2.03; } return sum / (1 - 2 * a + a); };
  /** Distances to the nearest and the second point of a scattered grid, for the cells of a grain. */
  const cells = (x, y, s) => {
    const i = Math.floor(x), j = Math.floor(y); let one = 9, two = 9, id = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const d = Math.hypot(i + a + hash(i + a, j + b, s) - x, j + b + hash(i + a, j + b, s + 1) - y);
      if (d < one) { two = one; one = d; id = hash(i + a, j + b, s + 2); } else if (d < two) two = d;
    }
    return [one, two, id];
  };
  const canvas = (size = N) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(K, K); g.lineCap = g.lineJoin = 'round'; return g; };
  const rgb = (c, a = 1) => `rgba(${c.map(Math.round)},${a})`;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  /** How bright a drawing on a transparent ground is at each pixel, 0 to 1. */
  const alpha = (g) => { const d = g.getImageData(0, 0, N, N).data, out = new Float32Array(N * N); for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255; return out; };
  const soften = (g, r) => { const h = canvas(); h.resetTransform(); h.filter = `blur(${r * K}px)`; h.drawImage(g.canvas, 0, 0); return h; };
  const field = (f) => { const out = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) out[j * N + i] = f((i + 0.5) / K, (j + 0.5) / K, j * N + i); return out; };
  /** Light from above the middle, a little towards the top, as on the felt. */
  const glow = (x, y) => 1 - smooth(0, 150, Math.hypot(x - 103, (y - 92) * 1.05));

  /** Which side a place belongs to: 0 bottom, 1 left, 2 top, 3 right, or -1 for the centre. And how far it is from the next line. */
  const place = (x, y) => {
    const side = y > S - D && x < S - D ? 0 : x < D && y < S - D ? 1 : y < D && x > D ? 2 : x > S - D && y > D ? 3 : -1;
    const [u, v] = side < 0 ? [x - D, y - D] : side === 0 ? [x, S - y] : side === 1 ? [y, x] : side === 2 ? [S - x, y] : [S - y, S - x];
    const line = side < 0 ? Math.min(u, v, S - 2 * D - u, S - 2 * D - v) : Math.min(D - v, S - D - u);
    return [side, u, v, Math.max(0, line)];
  };
  const rim = (x, y) => Math.min(x, y, S - x, S - y);

  const out = canvas();
  /** Paint each pixel from its shade (0 is the blue itself, -1 the dark, 1 the light), the gloss on it, and a color of its own. */
  const paint = (f) => {
    const image = out.getImageData(0, 0, N, N), d = image.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const n = j * N + i, [shade, gloss = 0, own = null, much = 0] = f((i + 0.5) / K, (j + 0.5) / K, n);
      const grain = (hash(i, j, 99) - 0.5) * 3;
      for (let c = 0; c < 3; c++) {
        let v = shade < 0 ? base[c] + (dark[c] - base[c]) * Math.min(1, -shade) : base[c] + (light[c] - base[c]) * Math.min(1, shade);
        if (own) v += (own[c] - v) * much;
        d[n * 4 + c] = v + gloss * (light[c] * 0.75 + 60) + grain;
      }
      d[n * 4 + 3] = 255;
    }
    out.putImageData(image, 0, 0);
  };
  /** How a height field takes the light: the slope towards it, and the gloss. `hard` is how small the gloss is. */
  const lighting = (height, depth, hard) => {
    const diffuse = new Float32Array(N * N), gloss = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const n = j * N + i, l = height[j * N + Math.max(0, i - 1)], r = height[j * N + Math.min(N - 1, i + 1)], t = height[Math.max(0, j - 1) * N + i], b = height[Math.min(N - 1, j + 1) * N + i];
      let nx = (l - r) * depth * K / 2, ny = (t - b) * depth * K / 2, nz = 1; const m = Math.hypot(nx, ny, nz); nx /= m; ny /= m; nz /= m;
      let lx = 103 - i / K, ly = 40 - j / K, lz = 95; const q = Math.hypot(lx, ly, lz); lx /= q; ly /= q; lz /= q;
      diffuse[n] = nx * lx + ny * ly + nz * lz;
      const h = Math.hypot(lx, ly, lz + 1);
      gloss[n] = Math.max(0, (nx * lx + ny * ly + nz * (lz + 1)) / h) ** hard;
    }
    return [diffuse, gloss];
  };
  /** Keeps every spot behind a number dark enough to read it: 4.5 to 1 for the gold winds at the sides, and for the words in the centre. */
  const calm = () => {
    const image = out.getImageData(0, 0, N, N), d = image.data, bent = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    for (let n = 0; n < N * N; n++) {
      const most = place(((n % N) + 0.5) / K, (Math.floor(n / N) + 0.5) / K)[0] < 0 ? 0.112 : 0.076, from = most * 0.6;
      const is = bent[d[n * 4]] * 0.2126 + bent[d[n * 4 + 1]] * 0.7152 + bent[d[n * 4 + 2]] * 0.0722;
      if (is <= from) continue;
      const less = ((from + (most - from) * (1 - Math.exp((from - is) / (most - from)))) / is) ** (1 / 2.3);
      for (let c = 0; c < 3; c++) d[n * 4 + c] *= less;
    }
    out.putImageData(image, 0, 0);
  };
  /** The four sides are only hinted at: a fine dark line, and light on its edge. */
  const lines = (tone = 0.55) => {
    const path = () => { out.beginPath(); out.moveTo(0, S - D); out.lineTo(S - D, S - D); out.moveTo(D, 0); out.lineTo(D, S - D); out.moveTo(S, D); out.lineTo(D, D); out.moveTo(S - D, S); out.lineTo(S - D, D); out.stroke(); };
    out.lineWidth = 1; out.strokeStyle = rgb(dark, tone); path();
    out.save(); out.translate(0.7, 0.8); out.lineWidth = 0.5; out.strokeStyle = rgb(light, tone * 0.3); path(); out.restore();
  };
  const edge = (gold = 0.5) => {
    const frame = (inset, width, color) => { out.lineWidth = width; out.strokeStyle = color; out.beginPath(); out.roundRect(inset, inset, S - 2 * inset, S - 2 * inset, 7 - inset); out.stroke(); };
    frame(0.5, 1.6, rgb(dark, 0.9));
    if (gold) frame(1.7, 0.6, rgb(GOLD, gold));
  };

  // --- Pines ---
  /** A shoot: needles stand along it in pairs and point forward, long at its foot and closed at its tip. */
  const shoot = (g, x, y, angle, length, needle, ink, tips) => {
    const bend = between(-0.25, 0.25), count = Math.round(length * 2.3);
    for (let i = 0; i < count; i++) {
      const t = i / count, a = angle + bend * t, px = x + Math.cos(a) * length * t, py = y + Math.sin(a) * length * t;
      for (const side of [-1, 1]) {
        const open = (1.05 - 0.75 * t) * between(0.65, 1.1), far = needle * between(0.8, 1.1) * (1 - 0.15 * t), to = a + side * open;
        const ex = px + Math.cos(to) * far, ey = py + Math.sin(to) * far, mx = px + Math.cos(to - side * 0.16) * far * 0.55, my = py + Math.sin(to - side * 0.16) * far * 0.55;
        g.strokeStyle = random() < tips ? rgb(GOLD, 0.75) : ink(random()); g.lineWidth = between(0.36, 0.56);
        g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      }
    }
    g.strokeStyle = ink(0.9); g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(angle + bend * 0.4) * length * 0.8, y + Math.sin(angle + bend * 0.4) * length * 0.8); g.stroke();
  };
  /** A pad of needles, as pines carry them: flat below, and wider than high, because all its shoots grow up to the light. */
  const pad = (g, x, y, angle, size, ink, tips) => {
    const turn = Math.atan2(Math.sin(angle + Math.PI / 2), Math.cos(angle + Math.PI / 2)) * 0.13, wide = size * 1.05;
    const spots = [-1, 1, -0.68, 0.7, -0.36, 0.38, 0.02].map((o) => [x + o * wide * Math.cos(turn) , y + o * wide * Math.sin(turn) + o * o * size * 0.2 - size * 0.1, o]);
    g.lineWidth = 1; g.strokeStyle = ink(0.45); g.beginPath(); for (const i of [0, 2, 4, 6, 5, 3, 1]) g.lineTo(spots[i][0], spots[i][1]); g.stroke();
    for (const [px, py, o] of spots) shoot(g, px, py, -Math.PI / 2 + turn + o * 0.95 + between(-0.12, 0.12), size * between(0.5, 0.62), size * between(0.56, 0.66), ink, tips);
  };
  /** Wood that gets thinner and bends a little at each knot, with scales of bark on it. */
  const bough = (g, points, from, to, ink) => {
    const spine = [];
    for (let i = 0; i < points.length - 1; i++) {
      const p = points[Math.max(0, i - 1)], a = points[i], b = points[i + 1], q = points[Math.min(points.length - 1, i + 2)];
      for (let t = 0; t < 1; t += 0.04) spine.push([0, 1].map((c) => 0.5 * (2 * a[c] + (b[c] - p[c]) * t + (2 * p[c] - 5 * a[c] + 4 * b[c] - q[c]) * t * t + (3 * a[c] - p[c] - 3 * b[c] + q[c]) * t ** 3)));
    }
    const wide = (i) => (from + (to - from) * (i / spine.length) ** 0.8) * (1 + 0.22 * (noise(i * 0.16, from, 5) - 0.5) * 2);
    const at = (i, off) => { const a = spine[Math.max(0, i - 1)], b = spine[Math.min(spine.length - 1, i + 1)], m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [spine[i][0] - ((b[1] - a[1]) / m) * off, spine[i][1] + ((b[0] - a[0]) / m) * off]; };
    g.beginPath();
    for (let i = 0; i < spine.length; i++) g.lineTo(...at(i, wide(i) / 2));
    for (let i = spine.length - 1; i >= 0; i--) g.lineTo(...at(i, -wide(i) / 2));
    g.closePath(); g.save(); g.fillStyle = ink(0.28); g.fill(); g.clip();
    // Light on the upper side, and the bark
    g.lineWidth = from * 0.2; g.strokeStyle = ink(0.55); g.beginPath(); for (let i = 0; i < spine.length; i++) g.lineTo(...at(i, -wide(i) * 0.42)); g.stroke();
    for (let i = 2; i < spine.length - 2; i += 2) {
      const w = wide(i); if (w < 2.2) break;
      for (let o = -w / 2; o < w / 2; o += 2.1) { const [cx, cy] = at(i, o + between(-0.6, 0.6)); g.strokeStyle = random() < 0.5 ? rgb(dark, 0.75) : ink(0.75); g.lineWidth = 0.42; g.beginPath(); g.ellipse(cx, cy, between(1, 1.9), between(0.6, 1.1), between(0, 3), 0.3, between(2.4, 4.4)); g.stroke(); }
    }
    g.restore();
    g.lineWidth = 0.45; g.strokeStyle = ink(0.8); g.stroke();
    return spine;
  };
  /** Silk or lacquer under a drawing: smooth, with light on it and a breath of cloud. */
  const ground = (weave = 0) => paint((x, y) => {
    const g = glow(x, y), threads = weave * (((x * K) % (K * 1.5) < K * 0.75) !== ((y * K) % (K * 1.5) < K * 0.75) ? 1 : -1);
    return [-0.34 + 0.5 * g + (cloudy(x / 46, y / 46, 3) - 0.5) * 0.16 + threads - 0.4 * (1 - smooth(0, 5, rim(x, y)))];
  });
  /** Puts a drawing on the ground, weaker where the numbers of the round stand. */
  const lay = (g, strength, centre) => {
    const mask = canvas(); mask.drawImage(g.canvas, 0, 0, S, S);
    const fade = mask.createRadialGradient(103, 103, 18, 103, 103, 96);
    fade.addColorStop(0, `rgba(0,0,0,${centre})`); fade.addColorStop(1, '#000');
    mask.globalCompositeOperation = 'destination-in'; mask.fillStyle = fade; mask.fillRect(0, 0, S, S);
    out.save(); out.globalAlpha = strength; out.drawImage(mask.canvas, 0, 0, S, S); out.restore();
  };
  const ink = (t) => rgb(mix(base, light, 0.35 + 0.65 * t), 0.5 + 0.4 * t);

  const looks = {
    'pine-bough'() {
      ground();
      const g = canvas();
      const main = [[218, 22], [186, 34], [164, 58], [132, 66], [106, 90], [74, 98], [52, 122], [26, 128]];
      const twigs = [
        [[164, 58], [168, 84], [160, 104], [166, 126]], [[132, 66], [116, 48], [92, 42], [76, 26]], [[106, 90], [112, 116], [100, 138], [104, 160]],
        [[74, 98], [56, 82], [36, 78], [22, 62]], [[186, 34], [168, 20], [146, 18]], [[52, 122], [54, 146], [44, 164]], [[160, 104], [178, 118], [186, 140]],
      ];
      for (const t of twigs) bough(g, t, 3.4, 1, ink);
      bough(g, main, 13, 2.2, ink);
      const pads = [[76, 26, -2.2, 17], [98, 40, -1.5, 15], [120, 46, -1.2, 13], [146, 18, -2.4, 15], [22, 62, -2.3, 17], [42, 78, -1.6, 14], [26, 128, 2.9, 18], [48, 116, -2, 13], [44, 164, 2.2, 17], [54, 146, 0.6, 12],
        [104, 160, 1.9, 17], [101, 138, 2.7, 13], [110, 118, 0.3, 12], [166, 126, 1.6, 15], [186, 140, 1.1, 17], [176, 114, -0.3, 13], [80, 94, -1.2, 13], [140, 62, -1.2, 13], [186, 30, 0.9, 14]];
      for (const [x, y, a, s] of pads) pad(g, x, y, a, s, ink, 0.06);
      lay(g, 0.62, 0.42); calm(); lines(0.5); edge(0.55);
    },
    'pine-clouds'() {
      ground();
      const twig = (g, x, y, angle, size) => {
        const go = (d, a) => [x + Math.cos(angle + a) * d * size, y + Math.sin(angle + a) * d * size];
        bough(g, [go(-14, 0.2), [x, y], go(16, 0.18), go(32, -0.12), go(46, 0.06)], 5 * size, 1.3, ink);
        bough(g, [go(8, 0.1), go(20, 0.62), go(32, 0.72)], 2.4 * size, 1, ink); bough(g, [go(18, 0.15), go(28, -0.5), go(38, -0.62)], 2.2 * size, 0.9, ink);
        for (const [d, a, turn, s] of [[46, 0.06, 0, 15], [32, 0.72, 0.8, 14], [38, -0.62, -0.75, 14], [30, 0.05, -0.35, 11], [20, 0.5, 1.2, 10]]) pad(g, ...go(d, a), angle + turn, s * size, ink, 0.05);
      };
      const g = canvas();
      twig(g, -2, 58, -0.35, 1.05); twig(g, 208, 150, Math.PI - 0.3, 1.05); twig(g, 152, -2, 2.0, 0.9); twig(g, 50, 208, -1.05, 0.9);
      lay(g, 0.66, 0.4);
      // Bands of mist with round ends, as on folding screens
      const bands = [[[-20, 84, 84, 13], [-20, 96, 52, 11], [22, 74, 56, 11]], [[138, 108, 90, 13], [164, 97, 60, 12], [122, 120, 58, 11]], [[76, 182, 84, 12], [104, 172, 72, 11], [60, 193, 60, 10]], [[44, 12, 78, 12], [30, 23, 62, 11], [70, 2, 60, 11]]];
      for (const group of bands) {
        const h = canvas(); h.fillStyle = rgb(mix(base, light, 0.16), 0.93); h.beginPath(); for (const [x, y, w, t] of group) h.roundRect(x, y, w, t, t / 2); h.fill();
        // A gold hairline around the whole cloud: the outline drawn first, and the cloud over it
        const line = canvas(); line.strokeStyle = rgb(GOLD, 0.62); line.lineWidth = 1.1; for (const [x, y, w, t] of group) { line.beginPath(); line.roundRect(x, y, w, t, t / 2); line.stroke(); }
        line.globalCompositeOperation = 'destination-out'; line.fillStyle = '#000'; for (const [x, y, w, t] of group) { line.beginPath(); line.roundRect(x, y, w, t, t / 2); line.fill(); }
        out.save(); out.globalAlpha = 0.72; out.drawImage(h.canvas, 0, 0, S, S); out.globalAlpha = 0.62; out.drawImage(line.canvas, 0, 0, S, S); out.restore();
      }
      calm(); lines(0.45); edge(0.55);
    },
    asanoha() {
      ground(0.012);
      const g = canvas(), a = 25.75, h = (a * Math.sqrt(3)) / 2;
      const star = (x, y) => { // One hemp leaf: six diamonds around a point
        for (let i = 0; i < 6; i++) {
          const t = (i * Math.PI) / 3 + Math.PI / 6, p = (r, u) => [x + Math.cos(u) * r, y + Math.sin(u) * r], long = a / Math.sqrt(3);
          g.beginPath(); g.moveTo(x, y); g.lineTo(...p(a, t - Math.PI / 6)); g.stroke();
          g.beginPath(); g.moveTo(x, y); g.lineTo(...p(long, t)); g.lineTo(...p(a, t - Math.PI / 6)); g.moveTo(...p(long, t)); g.lineTo(...p(a, t + Math.PI / 6)); g.stroke();
        }
      };
      for (const [width, color] of [[1.5, rgb(dark, 0.55)], [0.72, rgb(light, 0.72)]]) {
        g.lineWidth = width; g.strokeStyle = color; g.save(); if (width < 1) g.translate(-0.25, -0.3);
        for (let r = -1; r < 11; r++) for (let c = -1; c < 10; c++) star(c * a + (r % 2 ? a / 2 : 0), 103 + (r - 5) * h);
        g.restore();
      }
      lay(g, 0.52, 0.22); calm(); lines(0.75); edge(0.55);
    },
    kikko() {
      ground(0.015);
      const g = canvas(), R = 13.73, w = R * Math.sqrt(3), hex = (x, y, r) => { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + Math.cos((i + 0.5) * Math.PI / 3) * r, y + Math.sin((i + 0.5) * Math.PI / 3) * r); g.closePath(); };
      for (let r = -1; r < 11; r++) for (let c = -1; c < 11; c++) {
        const x = 103 + (c - 5) * w + (r % 2 ? w / 2 : 0), y = 103 + (r - 5) * R * 1.5;
        hex(x, y, R); g.lineWidth = 1.25; g.strokeStyle = rgb(light, 0.62); g.stroke();
        hex(x, y, R * 0.8); g.lineWidth = 0.5; g.strokeStyle = rgb(light, 0.5); g.stroke();
        // A flower of four petals, each cut twice at its end
        for (let i = 0; i < 4; i++) {
          g.save(); g.translate(x, y); g.rotate((i * Math.PI) / 2); g.beginPath(); g.moveTo(0, -1.3);
          g.bezierCurveTo(-3.6, -2.6, -4.2, -5, -2.5, -6.1); g.quadraticCurveTo(-1.3, -6.1, -1.1, -7.3); g.quadraticCurveTo(0, -8.2, 1.1, -7.3); g.quadraticCurveTo(1.3, -6.1, 2.5, -6.1); g.bezierCurveTo(4.2, -5, 3.6, -2.6, 0, -1.3);
          g.fillStyle = rgb(light, 0.42); g.fill(); g.lineWidth = 0.4; g.strokeStyle = rgb(dark, 0.6); g.beginPath(); g.moveTo(0, -2.2); g.lineTo(0, -6); g.stroke(); g.restore();
        }
        g.beginPath(); g.arc(x, y, 1.15, 0, 7); g.fillStyle = rgb(GOLD, 0.95); g.fill();
      }
      lay(g, 0.5, 0.25); calm(); lines(0.75); edge(0.55);
    },
    leather() { hide(false); },
    inden() { hide(true); },
    wood() { timber(false); },
    kumiko() { timber(true); },
  };

  /** Leather. `lacquer` puts raised dragonflies of lacquer on a finer, softer skin. */
  function hide(lacquer) {
    const seam = field((x, y) => { const [, , , line] = place(x, y); return smooth(0, 1.6, line); });
    const size = lacquer ? 1.7 : 3.1;
    const height = field((x, y, n) => {
      // Cells of different size, pulled a little in one direction, with creases between them
      const wx = x + (cloudy(x / 9, y / 9, 21, 3) - 0.5) * 7, wy = y + (cloudy(x / 9, y / 9, 31, 3) - 0.5) * 7;
      const [one, two, id] = cells(wx / size, (wy / size) * 1.18, 11), [a, b] = cells(wx / size / 0.42, wy / size / 0.42, 17);
      const crease = smooth(0, 0.34, two - one), fine = smooth(0, 0.5, b - a);
      const soft = cloudy(x / 26, y / 26, 41);
      return (crease * (0.75 + 0.35 * id) + 0.22 * fine) * (lacquer ? 0.2 : 0.5) + soft * 1.1 + seam[n] * 0.7 + smooth(0, 5, rim(x, y)) * 1.5;
    });
    let raised = null;
    if (lacquer) {
      const g = canvas(); g.fillStyle = '#fff';
      const wing = (len, wide, turn) => { g.save(); g.rotate(turn); g.beginPath(); g.moveTo(0.5, 0); g.bezierCurveTo(len * 0.35, -wide * 0.7, len * 0.85, -wide, len, -wide * 0.15); g.bezierCurveTo(len * 0.95, wide * 0.65, len * 0.4, wide * 0.55, 0.5, 0); g.fill(); g.restore(); };
      const dragonfly = (x, y, turn, s) => {
        g.save(); g.translate(x, y); g.rotate(turn); g.scale(s, s);
        for (const m of [1, -1]) { g.save(); g.scale(m, 1); g.translate(0.5, -1.6); wing(8, 2.3, -0.24); g.translate(0, 1.5); wing(7.3, 2.3, 0.3); g.restore(); }
        g.beginPath(); g.ellipse(0, -1.4, 1.15, 2.1, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(-0.85, -4.1, 0.95, 0.95, 0, 0, 7); g.ellipse(0.85, -4.1, 0.95, 0.95, 0, 0, 7); g.fill();
        for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(0, 1.5 + i * 1.55, 0.72 - i * 0.05, 0.82, 0, 0, 7); g.fill(); }
        g.restore();
      };
      // Set like tiles of a roof, each row half a step on. They fly in both directions, and a few dots stand between them.
      const wide = 29.43, high = 14.71;
      for (let r = -1; r < 15; r++) for (let c = -1; c < 8; c++) {
        const x = c * wide + (r % 2 ? wide / 2 : 0) + 7.36, y = r * high + 7.36;
        dragonfly(x, y, Math.PI * (r % 2) + 0.42, 1.12);
        for (const m of [-1, 0, 1]) { g.beginPath(); g.arc(x + wide / 2 + m * 2.5, y - m * 1.1, 0.72, 0, 7); g.fill(); }
      }
      raised = [alpha(soften(g, 0.12)), alpha(soften(g, 0.75))];
      for (let n = 0; n < height.length; n++) height[n] = height[n] * (1 - 0.8 * raised[0][n]) + raised[1][n] * 2.4;
    }
    const [diffuse, gloss] = lighting(height, lacquer ? 0.85 : 0.9, 26), sharp = lacquer ? lighting(height, 0.6, 34)[1] : null;
    paint((x, y, n) => {
      const g = glow(x, y), rub = smooth(0, 6, rim(x, y)), tone = (cloudy(x / 34, y / 34, 51) - 0.5) * 0.22;
      const shade = (lacquer ? -0.5 : -0.52) + 0.46 * g + 0.75 * (diffuse[n] - 0.72) + tone - 0.4 * (1 - rub) - 0.45 * (1 - seam[n]);
      const calm = 0.55 + 0.45 * smooth(20, 80, Math.hypot(x - 103, y - 103));
      if (!lacquer) return [shade, gloss[n] * (0.04 + 0.36 * smooth(0.25, 1, g))];
      const m = raised[0][n];
      return [shade * (1 - m) + (-0.88 + 0.35 * (diffuse[n] - 0.7)) * m, gloss[n] * 0.12 * g * (1 - m) + sharp[n] * m * 0.62 * calm * (0.45 + 0.55 * g)];
    });
    calm();
    // Two rows of thread would be too much next to the sticks: one, close to the edge
    const inset = 4.2, pitch = 5.15, n = Math.floor((S - 2 * inset - 3) / pitch);
    const stitch = (x, y, turn) => {
      out.save(); out.translate(x, y); out.rotate(turn - 0.12);
      out.lineWidth = 2; out.strokeStyle = rgb(dark, 0.8); out.beginPath(); out.moveTo(-1.7, 0.5); out.lineTo(1.7, 0.5); out.stroke();
      out.lineWidth = 1.15; out.strokeStyle = rgb(mix(mix(base, light, 0.6), GOLD, 0.6), 0.9); out.beginPath(); out.moveTo(-1.6, 0); out.lineTo(1.6, 0); out.stroke();
      out.lineWidth = 0.35; out.strokeStyle = 'rgba(255,240,205,.3)'; out.beginPath(); out.moveTo(-1.3, -0.3); out.lineTo(1.2, -0.3); out.stroke(); out.restore();
    };
    for (let i = 0; i <= n; i++) { const t = inset + 1.5 + (i + 0.5) * ((S - 2 * inset - 3) / (n + 1)); stitch(t, inset, 0); stitch(t, S - inset, 0); stitch(inset, t, Math.PI / 2); stitch(S - inset, t, Math.PI / 2); }
    edge(0);
  }

  /** Stained wood: four rails that hold each other at the corners, around a panel or, with `lattice`, thin strips over a dark ground. */
  function timber(lattice) {
    const strips = canvas();
    if (lattice) { // Kagome, the weave of a bamboo basket: strips in three directions that never meet three at a time
      strips.beginPath(); strips.rect(D, D, S - 2 * D, S - 2 * D); strips.clip(); strips.strokeStyle = '#fff'; strips.lineWidth = 1.9;
      for (const turn of [0, 1, 2]) for (let c = -8; c < 8; c++) {
        const a = (turn * 2 * Math.PI) / 3 + Math.PI / 2, off = (c + 0.5) * 15.75, x = 103 + Math.cos(a) * off, y = 103 + Math.sin(a) * off;
        // A strip lies over the one before it: its shadow cuts that one
        strips.globalCompositeOperation = 'destination-out'; strips.lineWidth = 3; strips.beginPath(); strips.moveTo(x - Math.sin(a) * 200, y + Math.cos(a) * 200); strips.lineTo(x + Math.sin(a) * 200, y - Math.cos(a) * 200); strips.stroke();
        strips.globalCompositeOperation = 'source-over'; strips.lineWidth = 1.9; strips.stroke();
      }
    }
    const lath = alpha(strips), lathSoft = alpha(soften(strips, 0.35)), below = lattice ? alpha(soften(strips, 1.3)) : null;
    const tone = new Float32Array(N * N);
    const height = field((x, y, n) => {
      const [side, u, v, line] = place(x, y);
      // Grain runs along each rail. The panel is cut flat, so that its rings open into arches.
      const along = side < 0 ? y : u + side * 300, across = side < 0 ? x - 96 : v + side * 90;
      const sway = (cloudy(along / 60, across / 30, 61 + side, 3) - 0.5) * (side < 0 ? 30 : 13);
      const ring = side < 0 ? Math.sqrt(((across + sway * 0.5) * 1.0) ** 2 + ((along - 250) * 0.2) ** 2) * 0.36 + (along - 100) * 0.03 + (cloudy(along / 40, across / 6, 67, 2) - 0.5) * 0.9 : (across + sway) * 0.2 + cloudy(along / 90, across / 7, 65 + side, 2) * 1.7;
      const f = ring - Math.floor(ring), band = f < 0.72 ? smooth(0, 0.72, f) : 1 - smooth(0.72, 1, f);
      const fibre = noise(along / 9, across * 3.2, 71), pore = smooth(0.72, 0.95, noise(along / 7, across * 3.6, 81)) * (0.3 + 0.7 * (1 - band));
      tone[n] = band * 0.5 - 0.25 + (fibre - 0.5) * 0.26 - pore * 0.32 + (side >= 0 ? (hash(side, 5) - 0.5) * 0.16 : 0);
      let h = band * 0.05 + fibre * 0.05 - pore * 0.12;
      h += side < 0 ? smooth(0, 1, line) * 0.2 : smooth(0, 1.5, line) * 0.8 + smooth(0, 3, rim(x, y)) * 1.2 + 0.9;
      if (lattice && side < 0) { h = lathSoft[n] * 1.1; tone[n] = lath[n] > 0.5 ? (fibre - 0.5) * 0.3 : -0.5; }
      return h;
    });
    const [diffuse, gloss] = lighting(height, 0.8, 22);
    paint((x, y, n) => {
      const g = glow(x, y), [side, , , line] = place(x, y);
      let shade = -0.5 + 0.44 * g + tone[n] * 0.62 + 0.75 * (diffuse[n] - 0.72) - 0.5 * (1 - smooth(0, 1.1, line)), shine = gloss[n] * 0.2 * smooth(0.1, 1, g);
      if (side < 0) shade -= 0.42 * (1 - smooth(0, 7, line)) * (y < 103 || x < 103 ? 1 : 0.7);
      if (lattice && side < 0) {
        const calm = 0.42 + 0.58 * smooth(18, 66, Math.hypot(x - 103, y - 103));
        shade = lath[n] * (-0.42 + 0.4 * calm + tone[n] * 0.3 + 0.3 * (diffuse[n] - 0.7)) + (1 - lath[n]) * (-0.74 - 0.2 * below[n] * calm); shine *= lath[n] * calm;
      }
      return [shade, shine];
    });
    calm(); edge(0);
    out.lineWidth = 0.7; out.strokeStyle = rgb(GOLD, 0.55); out.strokeRect(D + 0.6, D + 0.6, S - 2 * D - 1.2, S - 2 * D - 1.2);
  }

  looks[look]();
  return out.canvas.toDataURL('image/webp', 0.92);
}

async function drawAll(looks, blues, scale = 4) {
  const libraries = process.env.E2E_BROWSER_LIBS;
  const jobs = looks.flatMap((look) => blues.map((blue) => ({ look, blue })));
  const done = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    if (jobs.length === 0) return;
    // A browser each, because the pages of one share a process
    const browser = await chromium.launch(libraries ? { env: { ...process.env, LD_LIBRARY_PATH: libraries } } : {});
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(String(error)));
    for (let job; (job = jobs.shift()); ) done.push({ ...job, url: await page.evaluate(`(${draw})(${JSON.stringify(job.look)}, ${JSON.stringify(job.blue)}, ${scale})`) });
    await browser.close();
  }));
  return done;
}

const [folder, looks, blues] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
for (const { look, blue, url } of await drawAll(looks ? looks.split(',') : LOOKS, blues ? blues.split(',') : BLUES))
  writeFileSync(join(folder, `${look}-${blue}.webp`), Buffer.from(url.split(',')[1], 'base64'));
