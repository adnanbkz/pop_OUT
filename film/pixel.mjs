// The same timeline is composed twice, in logical half-HD units.
import { loadImage, GlobalFonts } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { reel } from './format.mjs';
import { STEPS } from '../pets/growth.ts';
const { round: R, floor: F, sin, cos, abs, min, max, PI, sqrt } = Math;
const art = {},
  dest = 'out/retro/',
  W = reel ? 540 : 960,
  H = reel ? 960 : 540,
  X = W / 2,
  Y = H / 2;
const read = (path) => JSON.parse(readFileSync(path));
const fields = read(dest + 'fields.json'),
  back = read(dest + 'return.json');
const book = read('../pets/atlas/pets.json');
const pets = ['nori', 'byte', 'axo', 'mofle', 'miso', 'pip', 'ollie', 'kuma', 'bitty', 'boba'];
for (const name of [...pets, 'place-paper', 'place-obsidian', 'place-sakura', 'faces'])
  art[name] = await loadImage('../pets/atlas/' + name + '.png');
for (const i of [2, 3]) art['pip' + i] = await loadImage('../pets/evolved/pip-' + i + '.png');
for (const name of [
  'room',
  'home',
  'pets',
  'running',
  'study',
  'goal',
  'bubble',
  ...Array.from({ length: 16 }, (_, i) => 'task' + i),
])
  art[name] = await loadImage(dest + name + '.png');
for (const n of [10, 15, 20])
  if (!GlobalFonts.registerFromPath('../design/fonts/Jersey' + n + '.woff2', 'jersey' + n))
    throw Error('Missing Jersey ' + n);
const ink = '#150d26',
  bg = '#211833',
  card = '#38284b',
  edge = '#765783',
  cream = '#fff6e3',
  gold = '#ffd566',
  red = '#ff9474',
  leaf = '#86c971',
  mint = '#62dcc6',
  lav = '#b19bcf',
  plum = '#4a2a3f';
let c, t;
const clamp = (x) => max(0, min(1, x)),
  rand = (n) => {
    const x = sin(n * 78.233 + 4.12) * 43758.54;
    return x - F(x);
  };
const step = (start, len) => clamp((t - start) / len);
const ease = (start, len) => {
  const u = step(start, len);
  return u * u * (3 - 2 * u);
};
const pop = (start, len) => {
  const u = step(start, len) - 1;
  return 1 + 2.35 * u * u * u + 1.35 * u * u;
};
const out = (start, len) => 1 - (1 - step(start, len)) ** 3;
function at(x, y, s, fn, a = 1) {
  if (a <= 0 || s <= 0.001) return;
  c.save();
  c.translate(R(x), R(y));
  c.scale(s, s);
  c.globalAlpha *= clamp(a);
  fn();
  c.restore();
}
function rect(x, y, w, h, col) {
  if (w <= 0 || h <= 0) return;
  c.fillStyle = col;
  c.fillRect(R(x), R(y), R(w), R(h));
}
function box(x, y, w, h, col) {
  rect(x - w / 2, y - h / 2, w, h, col);
}
function image(a, x, y, w, h = (w * a.height) / a.width) {
  c.drawImage(a, R(x - w / 2), R(y - h / 2), R(w), R(h));
}
function clipBox(x, y, w, h, fn) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  fn();
  c.restore();
}
function frameBox(x, y, w, h, fill, border = cream, b = 3, d = 6) {
  if (d) box(x + d, y + d, w + 4, h + 4, ink);
  box(x, y, w + 4, h + 4, ink);
  box(x, y, w, h, border);
  box(x, y, w - 2 * b, h - 2 * b, fill);
}
function pet(name, x, y, w, clip = 'idle', phase = 0) {
  const { ms, row } = book.clips[clip],
    cell = book.cell;
  let time = (1000 * t + phase * 117) % ms.reduce((a, b) => a + b),
    i = 0;
  while (i < ms.length - 1 && time >= ms[i]) time -= ms[i++];
  c.drawImage(art[name], i * cell, row * cell, cell, cell, R(x - w / 2), R(y - w / 2), R(w), R(w));
}
function type(str, x, y, size, color = cream, font = 15, align = 'center', limit = W) {
  c.fillStyle = color;
  c.font = R(size) + 'px jersey' + font;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillText(str, R(x), R(y + size * 0.26), limit);
}
function title(str, x, y, size, col = cream, shadow = 4, limit = W) {
  type(str, x + shadow, y + shadow, size, ink, 15, 'center', limit);
  type(str, x, y, size, col, 15, 'center', limit);
}
function line(str, x, y, size, color, start, limit = W) {
  const p = out(start, 0.24);
  at(x, y + 30 * (1 - p), 0.87 + p * 0.13, () => title(str, 0, 0, size, color, 4, limit), p);
}
// A stepped frame like the app's buttons.
function pill(x, y, w, h, fill, border = plum) {
  for (const [d, clr] of [
    [0, border],
    [3, fill],
  ]) {
    const a = w - 2 * d,
      b = h - 2 * d;
    box(x, y, a - 22, b, clr);
    box(x, y, a - 12, b - 6, clr);
    box(x, y, a - 6, b - 12, clr);
    box(x, y, a, b - 22, clr);
  }
}
function sparkle(x, y, w, color) {
  box(x, y, w * 2 + 2, 2, color);
  box(x, y, 2, w * 2 + 2, color);
  if (w > 4) box(x, y, 5, 5, color);
}
function pointer(x, y, beat) {
  const hit = 1 - 0.23 * (1 - clamp(abs(t - beat) * 9));
  const z = out(beat, 0.37);
  if (z > 0 && z < 1)
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4;
      box(x + cos(a) * (8 + 34 * z), y + sin(a) * (8 + 34 * z), 7 - 6 * z, 7 - 6 * z, gold);
    }
  at(x, y, hit, () => {
    const rows = [
      '#',
      '#x#',
      '#xx#',
      '#xxx#',
      '#xxxx#',
      '#xxxxx#',
      '#xxxxxx#',
      '#xxxxxxx#',
      '#xxxx####',
      '#xx#xx#',
      '#x##xx#',
      '##  #xx#',
      '    #xx#',
      '     ##',
    ];
    rows.forEach((s, j) =>
      [...s].forEach((ch, i) => {
        if (ch !== ' ') rect(i * 3, j * 3, 3, 3, ch === '#' ? ink : cream);
      }),
    );
  });
}
function blast(x, y, start, n = 56) {
  for (let i = 0; i < n; i++) {
    const p = step(start + rand(i) * 0.07, 0.38 + rand(i + 9) * 0.39);
    if (!p || p === 1) continue;
    const a = i * 2.4,
      r = (1 - (1 - p) ** 3) * (90 + rand(i + 6) * 540);
    const x1 = x + cos(a) * r,
      y1 = y + sin(a) * r + 116 * p * p;
    const col = [cream, gold, red, mint, leaf][i % 5];
    if (i % 4 === 0) sparkle(x1, y1, 8 * (1 - p), col);
    else box(x1, y1, 8 * (1 - p) + 1, 13 * (1 - p) + 1, col);
  }
}
// A stepped sunset with parallax ridges, reflections and silhouetted firs.
function landscape() {
  const tick = F(t * 15);
  const colors = [
    '#1b1925',
    '#242034',
    '#302741',
    '#42304e',
    '#603952',
    '#914757',
    '#c85e51',
    '#e47a50',
    '#f1ad5f',
  ];
  const stops = [0, 66, 128, 183, 230, 270, 309, 344, 374, 540];
  for (let i = 0; i < colors.length; i++) {
    rect(0, stops[i], 960, stops[i + 1] - stops[i], colors[i]);
    if (i)
      for (let x = 0; x < 960; x += 4)
        for (let j = 1; j <= 4; j++)
          if (rand(i * 81 + x * 4 + j) > 0.5 + j * 0.1) rect(x, stops[i] - j * 3, 4, 3, colors[i]);
  }
  for (let i = 0; i < 96; i++) {
    const x = F(rand(i) * 480) * 2,
      y = F(rand(500 + i) * 119) * 2;
    const b = sin(t * 3 + i * 8);
    if (i % 8 === 0 && b > 0.3) sparkle(x, y, 5 * b, cream);
    else box(x, y, 2, 2, b > 0.4 ? '#d2ad98' : '#78617b');
  }
  const sunX = (t < 3.43 ? 77 : 186) + R(8 * sin(t * 0.4));
  for (let d = -73; d <= 73; d += 3) {
    const half = R(sqrt(73 * 73 - d * d) / 3) * 3;
    if (d > 20 && d % 9 === 1) continue;
    rect(sunX - half, 315 + d, half * 2, 3, d < 0 ? '#ffe9a1' : d < 29 ? '#ffcd70' : '#f7a453');
  }
  for (let i = 0; i < 12; i++) {
    const x = ((i * 357 + tick * 0.52) % 1230) - 130,
      y = 200 + R(rand(i + 49) * 138);
    const clr = y > 275 ? '#ea8562' : '#764458';
    for (let j = 0; j < 7; j++)
      rect(x + R(rand(i + j) * 99), y - 4 * j, 28 + R(rand(i * 50 + j) * 88), 4, clr);
  }
  for (let j = 0; j < 3; j++) {
    const dark = ['#804453', '#50334b', '#2d263e'][j];
    for (let x = 0; x < 960; x += 3) {
      const q = x + R(tick * (j + 1) * 0.52);
      const v = abs(sin(q * 0.008 + j * 2.8)) * 63 + abs(sin(q * 0.031)) * 11 + rand(q + j) * 7;
      const h = 3 * R((311 + 38 * j + v) / 3);
      rect(x, h, 3, 445 - h, dark);
      if (j === 2 && x % 12 === 0) tree(x, h, 9 + rand(x) * 19, dark);
    }
  }
  rect(0, 427, 960, 113, '#392c47');
  for (let i = 0; i < 248; i++) {
    const y = 427 + F(rand(620 + i) * 34) * 3;
    const x = R(rand(i + 238) * 960 + sin(t * 3 + i) * 8);
    rect(
      x,
      y,
      6 + R(rand(i + 78) * 39),
      3,
      abs(x - sunX) < rand(i) * 115
        ? ['#cb755e', '#875465', '#e5a060'][i % 3]
        : ['#493552', '#684158', '#292337'][i % 3],
    );
  }
  for (let i = 0; i < 72; i++) {
    const x = ((i * 43 + tick * 2) % 1090) - 65;
    const y = 457 + R(56 * sin(x * 0.006));
    if (y < 467) tree(x, y, 20 + F(rand(i) * 64), bg);
    rect(x, y, 47, 150, bg);
  }
  for (const x of [6, 51, 886, 945]) tree(x, 540, 141 + rand(x) * 108, ink);
}
function tree(x, y, h, col) {
  const n = R(h / 4);
  rect(x - 2, y - h, 5, h, col);
  for (let i = 0; i < n; i++) {
    const w = R(i * 0.19 * (0.6 + (i % max(2, F(n / 4))) / max(2, F(n / 4)))) * 3;
    rect(x - w, y - h + i * 4, w * 2 + 3, 4, col);
  }
}
function stage() {
  rect(0, 0, W, H, bg);
  for (let x = 8; x < W; x += 16) for (let y = 8; y < H; y += 16) rect(x, y, 2, 2, '#38294a');
  for (let i = 0; i < 38; i++) {
    const x = ((rand(i) * (W + 60) - F(t * 11) * 2 + W + 60) % (W + 60)) - 30;
    const y = rand(134 + i) * H;
    const size = 2 + 2 * sin(4 * t + i);
    if (size > 1) sparkle(x, y, size, '#745785');
  }
}
function scenic() {
  if (reel) at(-573, 0, 1.78, landscape);
  else landscape();
}
function icon(name, x, y, s) {
  at(x, y, s / 32, () => {
    if (name === 'YouTube') {
      box(0, 0, 32, 18, '#ff4245');
      box(0, 0, 28, 22, '#ff4245');
      for (let i = -5; i <= 5; i++) rect(-4, i, 10 - abs(i) * 1.8, 1, 'white');
    } else if (name === 'Docs') {
      box(0, 0, 23, 30, '#4289f5');
      rect(3, -15, 9, 8, '#a5caff');
      for (let j = 0; j < 3; j++) rect(-7, -3 + 5 * j, j === 2 ? 9 : 14, 2, 'white');
    } else if (name === 'mail') {
      box(0, 0, 32, 22, cream);
      for (let i = -15; i <= 15; i++) box(i, 3 - abs(i) * 0.78, 2, 5, '#fa6768');
    } else {
      box(0, 0, 29, 21, '#978cff');
      rect(-10, 6, 6, 9, '#978cff');
      for (const j of [-7, 0, 7]) box(j, 0, 4, 4, cream);
    }
  });
}
function opening() {
  scenic();
  rect(0, 0, W, H, '#1513264f');
  const p = ease(1.43, 0.57);
  for (let i = 0; i < 12; i++) {
    const a = (i * PI) / 6 + t * 0.36;
    const x = X + (1 - p) * cos(a) * (X - 8),
      y = Y + (1 - p) * sin(a) * (Y - 39);
    at(
      x,
      y,
      (1 - p) * (0.78 + 0.13 * sin(t * 4 + i)) * clamp((abs(y - Y) - 102) / 87 + abs(x - X) / (X * 1.6)),
      () => {
        pill(0, 0, 63, 61, card, edge);
        icon(['mail', 'YouTube', 'chat'][i % 3], 0, 0, 37);
        box(25, -26, 24, 22, '#df514e');
        type(String((i % 9) + 1), 25, -26, 23);
      },
    );
  }
  for (const [i, s] of ['The lost skill', 'is being able', 'to concentrate.'].entries()) {
    const start = [-0.09, 0.5, 1.17][i],
      size = (reel ? 78 : 106) + (i === 2 ? 6 : 0);
    c.font = size + 'px jersey15';
    const measure = (str) => c.measureText(str).width;
    const width = measure(s),
      z = min(1, (W - (reel ? 80 : 202)) / width);
    at(X, Y + (i - 1) * (reel ? 89 : 92) - 18, z, () => {
      for (let j = 0; j < s.length; j++) {
        const k = out(start + j * 0.018, 0.22),
          x = measure(s.slice(0, j)) + measure(s[j]) / 2 - width / 2;
        at(x, 38 * (1 - k), k, () => title(s[j], 0, 0, size, i === 2 ? gold : cream, 5));
      }
    });
    if (i === 2 && t >= 2) {
      const y = Y + (reel ? 89 : 92) - 18;
      blast(X, y, 2);
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const x = X + a * ((width * z) / 2 + 18 + 92 * (1 - out(2, 0.34))),
            v = y + b * (reel ? 36 : 50);
          box(x - a * 8, v, 21, 5, gold);
          box(x, v - b * 8, 5, 21, gold);
        }
    }
  }
}
function wall() {
  const p = out(2.83, 0.38),
    q = ease(3.24, 0.32);
  at(
    X,
    Y,
    p * (1 + q * 2.4),
    () => {
      for (let j = -4; j <= 4; j++)
        for (let i = -4; i <= 4; i++) {
          const id = (j + 4) * 9 + i + 4;
          at(i * 158 + (j % 2 ? 1 : -1) * R((t - 3.18) * 240), j * 130, 1, () => {
            const scene = ['home', 'pets', 'running'][id % 3];
            frameBox(0, 0, 149, 121, id % 2 ? [gold, lav, '#d28b78', leaf][id % 4] : card, ink, 2, 0);
            if (id % 2 === 0) clipBox(-72, -58, 144, 116, () => image(art[scene], 0, 0, 165));
            else {
              const n = (id * 7) % book.pets.length;
              c.drawImage(art.faces, (n % 12) * 48, F(n / 12) * 48, 48, 48, -55, -56, 110, 110);
            }
          });
        }
    },
    1 - ease(3.32, 0.22),
  );
}
function wordmark(x, y, size, start) {
  const word = 'pop_OUT';
  c.font = size + 'px jersey15';
  const m = (s) => c.measureText(s).width;
  for (let i = 0; i < word.length; i++) {
    const p = out(start + i * 0.038, 0.32);
    at(
      x + (m(word.slice(0, i)) + m(word.slice(0, i + 1)) - m(word)) / 2,
      y + (1 - p) * (i % 2 ? 161 : -178),
      p,
      () => {
        type(word[i], 6, 10, size, ink);
        type(word[i], 3, 6, size, '#95485a');
        type(word[i], 0, 0, size, i === 3 ? red : cream);
      },
    );
  }
}
function brand() {
  const end = t >= 27,
    start = end ? 27 : 3.43;
  scenic();
  const x = reel ? X : 641,
    y = reel ? 218 : 151;
  const px = reel ? X : 197,
    py = reel ? 454 : 241;
  at(px, py + 5 * sin(5 * t), pop(start, 0.47), () => {
    box(0, 127, 231, 15, ink);
    box(0, 119, 255, 12, gold);
    box(0, 111, 225, 5, '#fff2ab');
    pet(end ? 'pip3' : 'mofle', 0, -15, 285, end ? 'cheer' : 'wave');
  });
  wordmark(x, y, reel ? 132 : 166, start);
  const y2 = reel ? 645 : 285;
  if (end) {
    line('Pop out before', x, y2 - 28, 62, cream, 27.34);
    line("it's too late.", x, y2 + 29, 62, gold, 27.48);
    at(x, y2 + 119, pop(27.79, 0.32), () => {
      pill(0, 0, 393, 57, plum, red);
      type('popout-red.vercel.app', 0, -2, 42, cream, 10);
    });
  } else {
    line('A focus timer', x, y2 - 12, 68, cream, 3.61);
    line('with a pet.', x, y2 + 56, 73, mint, 3.76);
  }
  blast(px, py, start + 0.17, 33);
}
function choose() {
  stage();
  const center = [5.32, 5.78].reduce((n, a) => n + ease(a, 0.26), 3);
  const y = reel ? 441 : 278;
  const rooms = ['paper', 'obsidian', 'sakura'];
  line('Choose your pet.', X, reel ? 194 : 65, reel ? 65 : 86, cream, 4.96);
  for (let i = -2; i < 8; i++) {
    const delta = i - center;
    if (abs(delta) > 2.7) continue;
    const n = (10 + i) % 10,
      focus = clamp(1 - abs(delta)),
      active = focus > 0.5,
      selected = t >= 6.5 && i === 5;
    const k =
      pop(4.97, 0.36) *
      (0.73 + 0.27 * focus) *
      (1 - 0.05 * (1 - clamp(abs(t - 6.5) * 9))) *
      (reel ? 1.13 : 1);
    at(X + (reel ? 259 : 236) * delta, y - 7 * focus, k, () => {
      pill(4, 7, 246, 265, ink, ink);
      pill(0, 0, 246, 265, active ? cream : card, selected ? mint : active ? gold : edge);
      clipBox(-115, -118, 230, 190, () => image(art['place-' + rooms[n % 3]], 0, -23, 570));
      pet(pets[n], 0, -32 + R(3 * sin(8 * t + i)), 161, selected ? 'celebrate' : active ? 'wave' : 'idle', n);
      type(book.pets.find((p) => p.id === pets[n]).name, 0, 99, 47, active ? plum : cream);
      if (selected)
        at(96, -108, pop(6.5, 0.32), () => {
          pill(0, 0, 49, 49, ink, mint);
          for (let j = 0; j < 11; j++) box(-14 + j * 3, 6 - abs(j - 4) * 3, 5, 5, mint);
        });
    });
  }
  const by = reel ? 656 : 464;
  at(X, by, pop(5.1, 0.38), () => {
    pill(0, 5, 245, 54, t >= 6.5 ? leaf : '#d9604a');
    pill(0, 0, 245, 54, t >= 6.5 ? mint : red);
    type(t >= 6.5 ? 'With you' : 'Come with me', 0, -2, 40, plum);
  });
  if (t >= 6.5) blast(X, y, 6.5, 35);
  const mouse = 1 - out(6.03, 0.5);
  if (t >= 6.03 && t < 6.74) pointer(X + 77 + 462 * mouse, by + 5 + 90 * mouse, 6.5);
}
// Assemble the captured app with its pet running on the original sprite clock.
function focus() {
  stage();
  const sheet =
    t < 10 ? art['task' + min(15, max(0, 1 + F((t - 9.18) / 0.04)))] : t < 10.5 ? art.study : art.goal;
  const intro = 1 - out(9, 0.3),
    p = ease(9.06, 0.27),
    q = ease(10.72, 0.45);
  const scale = (reel ? 0.49 : 0.68) + (reel ? 0.024 : 0.036) * (p - q);
  const x = (reel ? X : 597) - scale * 470 + intro * 500;
  const y = (reel ? 466 : 270) - scale * 340;
  const [ax, ay, aw, ah] = fields.panel;
  const spot = (id, f = 0.65) => {
    const [x, y, w, h] = fields[id];
    return [x + w * f, y + h * 0.54];
  };
  const [a, b] = spot('study'),
    [g, h] = spot('goal'),
    [u, v] = spot('start');
  at(x, y, scale, () => {
    rect(9, 11, 940, 680, ink);
    image(art.room, 470, 340, 940);
    const [px, py, pw] = fields.pet;
    pet('pip', px + pw / 2, py + pw / 2, pw, t < 10.52 ? 'idle' : 'wave');
    image(sheet, ax + aw / 2, ay + ah / 2, aw, ah);
    const beat = t < 10.28 ? 10 : t < 10.84 ? 10.5 : 11.5;
    const target = beat === 10 ? 'study' : beat === 10.5 ? 'goal' : 'start';
    const [lx, ly, lw, lh] = fields[target];
    const amp = sin(step(beat - 0.12, 0.36) * PI);
    if (amp > 0.01)
      at(lx + lw / 2, ly + lh / 2, 1 + 0.45 * amp, () => {
        pill(0, 0, lw + 10, lh + 10, cream, gold);
        c.drawImage(sheet, (lx - ax) * 3, (ly - ay) * 3, lw * 3, lh * 3, -lw / 2, -lh / 2, lw, lh);
      });
    const pointerTo = (a, b, d) => a + (b - a) * ease(10.08, 0.32) + (d - b) * ease(10.71, 0.66);
    if (t > 9.68)
      at(
        pointerTo(a, g, u) + 353 * (1 - out(9.68, 0.3)),
        pointerTo(b, h, v) + 138 * (1 - out(9.68, 0.3)),
        1 / scale,
        () => pointer(0, 0, beat),
      );
  });
  // Magnify the live field on phones. On wide screens lift it from the form.
  const crop =
    t < 9.96
      ? [19, 13, 306, 73]
      : t < 10.36
        ? [420, 98, 86, 56]
        : t < 10.98
          ? [22, 94, 245, 65]
          : [738, 87, 192, 78];
  const [cx, cy, cw, ch] = crop;
  if (reel || t < 9.97) {
    const k = reel ? pop(9.08, 0.29) : ease(9.11, 0.22) * (1 - ease(9.79, 0.18));
    const size = reel ? min(1.7, 413 / cw) : 1.44;
    const offX = x + scale * (cx + cw / 2),
      offY = y + scale * (ay + cy + ch / 2);
    at(
      reel ? X : offX + (495 - offX) * k,
      reel ? 731 : offY - 21 * k,
      reel ? size * k : scale + (size - scale) * k,
      () => {
        pill(0, 0, cw + 18, ch + 15, cream, red);
        c.drawImage(sheet, 3 * cx, 3 * cy, cw * 3, ch * 3, -cw / 2, -ch / 2, cw, ch);
        // Preserve the right edge of the long text box in the close-up.
        if (cw === 306) c.drawImage(sheet, 817 * 3, 3 * cy, 31 * 3, ch * 3, cw / 2 - 31, -ch / 2, 31, ch);
      },
      clamp(k * 5),
    );
  }
  const tx = reel ? X : 131,
    ty = reel ? 175 : 228;
  const text = t < 10 ? 'Name your' : t < 11 ? 'Study.' : 'Press';
  const detail = t < 10 ? 'task.' : t < 11 ? '25 min.' : 'Start.';

  line(text, tx, ty, reel ? 68 : 47, cream, F(t) - 0.11, reel ? 465 : 220);
  line(
    detail,
    tx,
    ty + (reel ? 64 : 62),
    reel ? 80 : 63,
    gold,
    t < 10 ? 9.03 : t < 11 ? 10.4 : 11.03,
    reel ? 465 : 215,
  );
  if (t > 11.5) {
    const k = ease(11.5, 0.42);
    for (let i = 0; i < 3; i++) {
      const j = clamp(k * 1.72 - i * 0.32);
      if (j > 0)
        box(
          X + (x + scale * u - X) * (1 - j),
          Y + (y + scale * v - Y) * (1 - j),
          120 + (W + 40) * j,
          39 + (H + 30) * j,
          [red, cream, bg][i],
        );
    }
  }
}
function documentScene() {
  rect(0, 0, 515, 313, '#fff9ec');
  icon('Docs', 32, 27, 29);
  type('My essay', 60, 28, 30, plum, 10, 'left');
  rect(20, 51, 475, 2, '#d7cdb5');
  clipBox(15, 54, 484, 252, () => {
    const move = 74 * ease(20.3, 0.24) + 22 * ease(21.18, 0.21);
    type('The Lost Skill', 33, 99 - move, 49, plum, 15, 'left');
    const lines = [
      [12.37, 'I sat down to write.'],
      [13.24, 'The room was quiet.'],
      [14.11, 'I could hear the rain.'],
      [20.54, 'It never stopped.'],
      [21.38, 'And I kept going.'],
    ];
    for (const [i, [start, str]] of lines.entries()) {
      if (t < start) break;
      const n = min(str.length, 1 + F((str.length - 1) * step(start, i < 3 ? 0.78 : 0.72))),
        y = 155 + 48 * i - move;
      const typed = str.slice(0, n);
      type(typed, 32, y, 38, card, 10, 'left');
      if ((!lines[i + 1] || t < lines[i + 1][0]) && (n < str.length || t % 1 < 0.6))
        box(36 + c.measureText(typed).width, y, 3, 28, '#3873bd');
    }
  });
}
function distraction() {
  clipBox(0, 0, 515, 313, () => {
    at(0, -29, 0.54, landscape);
    rect(0, 206, 515, 28, '#583544');
    rect(0, 207, 515, 4, '#b77356');
    pet('miso', 308, 113, 220, 'tap');
    const u = step(16.32, 0.56);
    at(175 - u * 173, 183 - 64 * u + 161 * u * u, 1, () => {
      box(20, 0, 20, 27, cream);
      box(20, 0, 9, 16, card);
      box(0, 0, 35, 41, cream);
      box(0, -16, 28, 5, '#82492b');
    });
    rect(0, 227, 515, 86, bg);
    rect(0, 227, 515, 5, edge);
    const progress = 133 + 34 * (t - 16);
    rect(0, 227, progress, 5, red);
    box(progress, 229, 11, 11, red);
    type('10 Hours of Cats Knocking Over Cups', 257, 270, 30, cream, 10);
  });
}
function browser() {
  const away = t >= 16 && t < 19.5;
  const slide = 1 - out(12, 0.32),
    pulse = sin(PI * step(15.91, 0.37)) + sin(PI * step(19.42, 0.4));
  at(
    (reel ? X : 651) + slide * 439,
    reel ? 484 : 264,
    (reel ? 0.9 : 1.04) * (1 - 0.16 * slide + 0.053 * pulse),
    () => {
      pill(4, 8, 538, 401, ink, ink);
      pill(0, 0, 538, 401, card, edge);
      for (const [i, name] of ['Google Docs', 'YouTube'].entries()) {
        const x = -130 + i * 260,
          active = i === +away;
        const k = i === 1 ? ease(14.55, 0.29) * (1 - ease(15.71, 0.29)) : 0;
        at(x - 28 * k, -158 + 7 * k, 1 + 0.21 * k, () => {
          pill(0, 0, 244, 51, active ? '#51405f' : card, k > 0.3 ? red : active ? (away ? red : gold) : card);
          icon(i ? 'YouTube' : 'Docs', -95, 0, 27);
          type(name, 12, 0, 33, active ? cream : '#d1bed6', 10);
          if (k > 0.1)
            at(103, -19, pop(14.8, 0.22) * k, () => {
              box(0, 0, 26, 26, red);
              type('1', 0, 0, 26, ink);
            });
        });
      }
      at(-257, -119, 1, () => {
        if (away) distraction();
        else documentScene();
      });
      if (t >= 15.33 && t < 16.22) {
        const k = 1 - out(15.33, 0.63);
        pointer(164 + 134 * k, -153 + 309 * k, 16);
      }
    },
  );
}
function timeBadge() {
  const away = t >= 16 && t < 19.5,
    col = away ? red : mint;
  const left = 1500 - F(min(4, t - 12) + max(0, t - 19.5));
  at(reel ? X : 174, reel ? 746 : 385, 1 + 0.08 * sin(PI * step(away ? 16 : 19.5, 0.3)), () => {
    pill(0, 0, 273, 69, card, col);
    if (!away) pet('pip', -85, -6, 72, 'work');
    else {
      box(-90, 0, 8, 28, red);
      box(-77, 0, 8, 28, red);
    }
    type(F(left / 60) + ':' + String(left % 60).padStart(2, '0'), 35, -2, 59, cream, 20);
  });
}
function nudge() {
  if (t < 16.78 || t > 19.83) return;
  const drop = pop(16.78, 0.41),
    leave = ease(19.5, 0.29);
  const fade = ease(16.78, 0.44) * (1 - leave);
  const x = reel ? X : 656,
    y = reel ? 451 : 257;
  at(0, 0, 1, () => rect(0, 0, W, H, ink), fade);
  const w = reel ? 474 : 485,
    h = (w * art.bubble.height) / art.bubble.width;
  const px = reel ? X : 213,
    py = reel ? 730 : 350;
  at(px, py + 185 * (1 - drop) + 160 * leave, 1 - leave, () => pet('pip', 0, 0, reel ? 222 : 252, 'wave'));
  const scale = pop(17.02, 0.35) * (1 - ease(19.5, 0.17));
  at(x, y, scale, () => {
    image(art.bubble, 0, 0, w);
    if (t >= 18.62) {
      const p = 1 - out(18.62, 0.76);
      pointer(w * (back[0] - 0.5) + 124 * p, h * (back[1] - 0.5) + 335 * p, 19.5);
    }
  });
}
function work() {
  stage();
  browser();
  timeBadge();
  nudge();
  const x = reel ? X : 174,
    y = reel ? 185 : 203;
  if (t < 14.5) {
    line('Google Docs', x, y - (reel ? 37 : 33), reel ? 68 : 61, cream, 12);
    line('is on your', x, y + (reel ? 14 : 21), reel ? 48 : 53, cream, 12.08);
    line('Study list.', x, y + (reel ? 59 : 76), reel ? 56 : 64, gold, 12.16);
  } else if (t < 17) {
    if (reel) line('You drift.', x, 201, 97, gold, 14.5);
    else {
      line('You', x, 170, 105, cream, 14.5);
      line('drift.', x, 258, 107, gold, 14.56);
    }
  } else if (t < 19.5) {
    if (reel) line('Pip pops out.', X, 174, 76, mint, 17);
    else {
      line('Pip pops', 218, 110, 87, cream, 17);
      line('out.', 218, 188, 100, mint, 17.04);
    }
  } else {
    if (reel) line('Back in Docs.', X, 196, 76, mint, 19.5);
    else {
      line('Back in', x, 168, 85, cream, 19.5);
      line('Docs.', x, 250, 101, mint, 19.56);
    }
  }
  if (t > 19.5 && t < 20.35) blast(X, Y, 19.5, 27);
}
function goal() {
  stage();
  const u = ease(23, 1),
    seconds = R(1493 * (1 - u)),
    d = (n) => ('0' + n).slice(-2);
  const done = t >= 24;
  at(X, Y, pop(22.9, 0.36), () => {
    for (let i = 0; i < 60; i++) {
      const a = (PI * i) / 30,
        lit = i < u * 60;
      box(215 * sin(a), -215 * cos(a), i % 5 ? 7 : 13, i % 5 ? 7 : 13, lit ? gold : edge);
    }
    pet('pip', 0, -110, 148, done ? 'cheer' : 'work');
    title(d(F(seconds / 60)) + ':' + d(seconds % 60), 0, 17, 124, cream);
    if (done) at(0, 111, pop(24, 0.23), () => title('Goal reached!', 0, 0, 45, gold, 3));
    else type('Only focused time counts.', 0, 110, 33, mint, 10);
  });
  if (done) blast(X, Y, 24);
}
// The first form stays in view as Pip earns a star and then a crown.
function evolve() {
  const scale = reel ? 4.65 : 3.9;
  const floor = reel ? 564 : 414;
  const artY = floor - 61 * scale;
  rect(0, 0, W, H, '#3d2f66');
  image(art['place-obsidian'], X, artY, scale * 480);
  if (reel) rect(0, floor + 18 * scale, W, H - floor, '#564272');
  const arrivals = [23, 24, 25.25];
  const names = ['pip', 'pip2', 'pip3'];
  const captions = ['Day 1', ...STEPS.map((s) => s.days + '-day streak')];
  const active = t < arrivals[1] ? 0 : t < arrivals[2] ? 1 : 2;
  const y = reel ? 161 : 55;
  // Shade the hanging lights behind the headline, fading in pixel steps.
  for (let j = 0; j < 20; j++) {
    const stripe = reel ? 15 : 10;
    at(0, 0, 1, () => rect(0, j * stripe, W, stripe, ink), 0.49 * (1 - (j / 20) ** 4));
  }
  line('The more you study,', X, y, reel ? 62 : 80, cream, 23, W - 50);
  line('the more it grows.', X, y + (reel ? 60 : 72), reel ? 65 : 84, gold, 23.48, W - 50);

  // The Reel uses a full-size animated pet above a strip of its previous forms.
  if (reel) {
    const size = [230, 278, 326][active];
    const pulse = sin(PI * step(arrivals[active], 0.36));
    at(X, floor, 1 + 0.095 * pulse, () =>
      pet(names[active], 0, -size * 0.42, size, active === 2 ? 'cheer' : 'wave'),
    );
    if (active) blast(X, floor - 146, arrivals[active], 24);
  }
  const gap = reel ? 164 : 288;
  const base = reel ? 708 : floor;
  const spread = ease(23.72, 0.38) + ease(24.97, 0.38);
  for (let i = 0; i < 3; i++) {
    const start = arrivals[i];
    const x = X + (i - spread / 2) * gap;
    const size = reel ? [97, 112, 130][i] : [187, 233, 282][i];
    if (i > 0) {
      // Draw a moving chevron from the former stage to the next.
      at(x - gap / 2 - (reel ? 4 : 12), base - (reel ? 43 : 94), pop(start - 0.15, 0.32), () => {
        for (let j = -3; j <= 3; j++)
          box(-abs(j) * (reel ? 3 : 5), j * (reel ? 3 : 5), reel ? 6 : 9, reel ? 6 : 9, gold);
      });
    }
    at(x, base, pop(start, 0.36), () => {
      box(0, 1, size * 0.59, reel ? 5 : 9, '#26183f');
      pet(names[i], 0, -size * 0.42, size, i === active ? (i === 2 ? 'cheer' : 'wave') : 'idle', i);
      const h = reel ? 46 : 57;
      pill(0, h, reel ? 149 : 218, reel ? 64 : 78, bg, i === active ? gold : lav);
      type(captions[i], 0, h - (i ? (reel ? 13 : 17) : 1), reel ? 26 : 35, i === active ? gold : cream, 10);
      if (i) type(STEPS[i - 1].hours + ' h of focus', 0, h + (reel ? 12 : 15), reel ? 24 : 29, mint, 10);
    });
    if (!reel && i > 0) blast(x, base - 104, start, 22);
  }
}
function transition(cut) {
  const d = t - cut;
  if (abs(d) > 0.24) return;
  for (let j = 0; j < 16; j++) {
    const v = 1 - abs(d) * 4.3;
    const width = max(0, Math.ceil((v * (W + 210) - 180 * rand(j)) / 24) * 24);
    rect(
      d < 0 ? 0 : W - width,
      (j * H) / 16,
      width,
      Math.ceil(H / 16) + 1,
      [red, '#ffc0a4', red, cream][j % 4],
    );
  }
}
function vortex() {
  const u = step(22.5, 0.77);
  for (let i = 0; i < 48; i++) {
    const p = clamp(u * 1.39 - 0.37 * rand(i));
    const a = i * 2.39 + 6.6 * p,
      r = (620 + rand(i + 8) * 334) * (1 - p) ** 1.67;
    at(X + r * cos(a), Y + r * sin(a) + p * 89, 1 - p, () => {
      if (i % 3) pet(pets[i % 10], 0, 0, 113, 'cheer', i);
      else box(0, 0, 27, 27, i % 2 ? gold : red);
    });
  }
}
export function frame(ctx, time) {
  c = ctx;
  t = time;
  c.save();
  c.scale(2, 2);
  c.imageSmoothingEnabled = false;
  if (t < 3.43) opening();
  else if (t < 5) brand();
  else if (t < 7) choose();
  else if (t < 23) {
    // Move the entire demo one bar earlier without speeding it up.
    t = time + 2;
    if (t < 12) focus();
    else if (t < 23) work();
    else goal();
    t = time;
  } else if (t < 27) evolve();
  else brand();
  if (t >= 2.83 && t < 3.55) wall();
  for (const cut of [5, 7, 21, 27]) transition(cut);
  if (t >= 22.5 && t < 23.27) vortex();
  c.restore();
}

// A still cover with the title and companions inside a square profile crop.
export function cover(ctx) {
  c = ctx;
  t = 4.52;
  c.save();
  c.scale(2, 2);
  c.imageSmoothingEnabled = false;
  const scale = reel ? 5.7 : 3.85;
  const roomY = reel ? 402 : 237;
  rect(0, 0, W, H, '#3d2f66');
  image(art['place-obsidian'], X, roomY, scale * 480);
  if (reel) rect(0, roomY + scale * 80 - 1, W, 210, '#564272');
  const top = reel ? 317 : 104,
    floor = roomY + 61 * scale;
  for (let i = 0; i < 36; i++) {
    const x = rand(32 + i) * W,
      y = rand(98 + i) * (floor - 160);
    if (abs(x - X) > (reel ? 185 : 297) || y < top - 104)
      sparkle(x, y, 3 + rand(i) * 5, i % 2 ? gold : cream);
  }
  wordmark(X, top, reel ? 141 : 178, 3.7);
  title('A focus timer with a pet.', X, top + (reel ? 99 : 116), reel ? 44 : 54, gold, 3);
  const gap = reel ? 161 : 200;
  pet('mofle', X - gap, floor - 84, 204, 'wave');
  pet('miso', X + gap, floor - 84, 204, 'cheer');
  pet('pip', X, floor - 104, 267, 'wave');
  c.restore();
}
