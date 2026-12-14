import { createCanvas, Path2D } from '@napi-rs/canvas';
import opentype from 'opentype.js';

const fonts = ['inter-tight', 'ibm-plex-mono'].map((name, i) =>
  opentype.loadSync(
    'node_modules/@fontsource/' + name + '/files/' + name + '-latin-' + (i ? 600 : 800) + '-normal.woff',
  ),
);
const cache = new Map();
export function shape(word, mono = false) {
  const key = word + mono;
  if (!cache.has(key)) {
    const path = fonts[+mono].getPath(word, 0, 0, 300, { letterSpacing: mono ? 0.035 : -0.027 });
    const { x1, x2, y1, y2 } = path.getBoundingBox();
    cache.set(key, {
      path: new Path2D(path.toPathData(3)),
      x: (x1 + x2) / 2,
      y: (y1 + y2) / 2,
      w: x2 - x1,
      h: y2 - y1,
    });
  }
  return cache.get(key);
}
// All text is positioned using visible outlines, independent of OS font metrics.
export function type(c, word, x, y, width, fill, mono = false, stroke = 0) {
  const g = shape(word, mono),
    s = width / g.w;
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.translate(-g.x, -g.y);
  if (stroke) {
    c.lineWidth = stroke / s;
    c.strokeStyle = fill;
    c.stroke(g.path);
  } else {
    c.fillStyle = fill;
    c.fill(g.path);
  }
  c.restore();
}
export const rand = (n) => {
  const a = Math.sin(932.894 * n + 17) * 7844;
  return a - Math.floor(a);
};
const { sin, cos, min, max, abs, pow, floor, exp } = Math;
const clamp = (x) => min(1, max(0, x));
const palettes = [
  ['#131725', '#434859', '#fff', '#acbfce', '#181a25', '#fafaff', '#8090aa', '#fff'],
  ['#7b3200', '#ff8906', '#ffce46', '#fff1a7', '#fff'],
  ['#00302c', '#019781', '#56ebcf', '#b0ffef', '#fff'],
  ['#714600', '#f8af06', '#ffef66', '#fff'],
  ['#271652', '#7660dd', '#bfafff', '#fcddfc', '#fff'],
  ['#202632', '#8292b1', '#fff', '#c8d4e4', '#fff'],
  ['#821129', '#ec3c4e', '#ff9d8b', '#ffe6cf', '#fff'],
  ['#022a6b', '#0462ac', '#2acbfd', '#adeff8', '#fff'],
  ['#262321', '#4b4a46', '#bdbbb2', '#e1dcd5', '#fff'],
].map((p) =>
  p.map((hex) =>
    hex === '#fff' ? [255, 255, 255] : hex.match(/[a-f0-9]{2}/g).map((s) => parseInt(s, 16)),
  ),
);
function flower(c, x, y, r, n) {
  c.save();
  c.translate(x, y);
  c.rotate(n);
  const color = ['#fffdf3', '#ffbd09', '#ff8171', '#ffe9b5', '#fff', '#f9a2c6'][n % 6];
  for (let k = 0; k < 11; k++) {
    c.rotate((2 * Math.PI) / 11);
    const g = c.createLinearGradient(0, 0, 0, -r);
    g.addColorStop(0, '#812f07');
    g.addColorStop(0.55, color);
    g.addColorStop(1, '#fff6df');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(0, -r * 0.55, r * 0.168, r * 0.5, 0, 0, 7);
    c.fill();
  }
  const g = c.createRadialGradient(-r * 0.08, -r * 0.08, 0, 0, 0, r * 0.3);
  g.addColorStop(0, '#fff138');
  g.addColorStop(0.65, '#ef9700');
  g.addColorStop(1, '#803810');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r * 0.29, 0, 7);
  c.fill();
  c.restore();
}
// Chamfer distance inside a vector mask gives rounded edges and reflection normals.
export function material(word, width, id) {
  const g = shape(word),
    height = Math.ceil((width * g.h) / g.w);
  const w = width + 110,
    h = height + 110,
    canvas = createCanvas(w, h),
    c = canvas.getContext('2d');
  type(c, word, w / 2, h / 2, width, '#fff');
  const img = c.getImageData(0, 0, w, h),
    a = img.data;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) if (a[i * 4 + 3]) d[i] = 999;
  for (const step of [1, -1]) {
    for (let i = step === 1 ? w : w * (h - 1) - 1; i >= w && i < w * (h - 1); i += step) {
      if (d[i])
        d[i] = min(
          d[i],
          d[i - step] + 1,
          d[i - step * w] + 1,
          d[i - step * w - step] + 1.414,
          d[i - step * w + step] + 1.414,
        );
    }
  }
  const colors = palettes[id === 9 ? 2 : id];
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      const edge = Math.exp(-d[i] / (word.length > 1 ? 27 : 18));
      const dx = (d[i + 2] - d[i - 2]) * 0.25,
        dy = (d[i + w * 2] - d[i - w * 2]) * 0.25;
      const light = (dx * 0.38 + dy * 0.82) * edge;
      let v = 0.38 + 0.25 * cos(y * 0.014 + x * 0.006) + light * 0.44 + 0.28 * edge;
      const noise = rand(i);
      if (id === 0)
        v =
          0.52 +
          0.43 * sin((5 * y) / h - 2.8 + light * 6 + x * 0.005) +
          0.08 * cos((4 * x) / w + edge * 6);
      if (id === 1) v += 0.14 * sin(edge * 12 + y * 0.022);
      if (id === 2) v += 0.07 * cos(x * 0.68 + y * 0.34 + edge * 10);
      if (id === 4) v += 0.16 * sin(x * 0.047 + sin(y * 0.02) * 3 + edge * 6);
      if (id === 5 && (Math.floor(x / 24 + edge * 0.5) + Math.floor(y / 24 + edge * 0.5)) % 2) v *= 0.29;
      if (id === 6) v += 0.08 * sin(y * 0.74);
      if (id === 7) {
        const u = x * 0.025 + dx * edge * 3,
          z = y * 0.029 + dy * edge * 4;
        const caustic = sin(u + sin(z * 1.6) + sin(z * 0.42)) + cos(z + sin(u * 1.4) + cos(z * 2 + u));
        v =
          0.39 + 0.18 * caustic + 0.5 * pow(1 - abs(sin(caustic * 2.7)), 6) + light * 0.62 + edge * 0.17;
      }
      if (id === 8) {
        // Stone aggregate and a fine fractured vein running through the face.
        const grain = rand(floor(x / 3) + floor(y / 3) * 1300);
        const vein = abs(
          sin(0.016 * x + 0.012 * y + 0.25 * sin(0.054 * x + 0.17 * sin(y)) + 0.05 * sin(0.19 * y)),
        );
        v =
          0.415 +
          0.33 * (noise - 0.5) +
          0.18 * (grain - 0.5) +
          0.06 * sin(x * 0.073 + sin(0.064 * y) * 3) +
          0.08 * sin(0.019 * y + x * 0.03) +
          light * 0.65 +
          (noise > 0.89 ? -0.26 : 0) +
          0.33 * exp(-vein * 37);
      }
      const f = clamp(v) * (colors.length - 1.0001),
        k = Math.floor(f),
        p = f - k;
      for (let j = 0; j < 3; j++)
        a[4 * i + j] =
          colors[k][j] * (1 - p) +
          colors[k + 1][j] * p +
          135 * pow(max(0, light + 0.16), 6) +
          8 * (noise - 0.5);
    }
  c.putImageData(img, 0, 0);
  if (id === 9)
    for (let pass = 0; pass < 2; pass++)
      for (let y = 45; y < h - 40; y += pass ? 35 : 22)
        for (let x = 45; x < w - 40; x += pass ? 35 : 22) {
          const i = x + y * w;
          if (d[i] > 7)
            flower(c, x + 10 * rand(i), y + 9 * rand(i * 3), pass ? 20 + 13 * rand(i) : 20, i % 97);
        }
  return canvas;
}
