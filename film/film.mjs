import { width as W, height as H, reel } from './format.mjs';
import { loadImage, Path2D } from '@napi-rs/canvas';
import { type, shape, material, rand } from './type.mjs';

const { sin, cos, exp, min, max, PI, abs, floor } = Math;
const tau = 2 * PI,
  mint = '#5de7d3',
  gold = '#fbbf24',
  cream = '#f7f8f6',
  black = '#050506',
  peach = '#ff9e7d';
const pets = ['miso', 'ollie', 'kero', 'bitty', 'boba', 'pip', 'kuma', 'axo', 'nori', 'byte'];
const A = {};
const load = async (id, file = 'out/' + id + '.png') => {
  A[id] = await loadImage(file);
};
await load('pip3', '../demo/assets/pip.webp');
await load('icon', '../site/assets/icon.png');
for (const id of pets) await load(id, '../site/assets/pets/' + id + '/sprites.png');
for (const id of [
  'home',
  'pets',
  'settings',
  'running',
  'presets',
  'shield',
  'blocked',
  'driftControl',
  'focus0',
])
  await load(id);
for (const id of ['drift', 'return']) for (let i = 0; i < 46; i++) await load(id + i);
for (let i = 0; i <= 28; i++) await load('nudge' + i);
const X = W / 2,
  Y = H / 2;
let c, t;
const clamp = (x) => min(1, max(0, x));
const out = (x) => 1 - (1 - clamp(x)) ** 4;
const ease = (x) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
const rise = (at, d = 0.35) => out((t - at) / d);
const ramp = (at, d = 0.35) => ease((t - at) / d);
const spring = (at, d = 0.55) => {
  const u = max(0, (t - at) / d);
  return 1 - cos(u * 9) * exp(-6 * u);
};
function at(x, y, s, r, fn, sy = s) {
  if (abs(s) < 0.0001 || abs(sy) < 0.0001) return;
  c.save();
  c.translate(x, y);
  c.rotate(r);
  c.scale(s, sy);
  fn();
  c.restore();
}
function alpha(a, fn) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= clamp(a);
  fn();
  c.restore();
}
const label = (...args) => type(c, ...args);
function box(x, y, w, h, r, fill, line, lw = 2) {
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, r);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.lineWidth = lw;
    c.strokeStyle = line;
    c.stroke();
  }
}
function orb(x, y, r, fill, line, lw = 2) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.lineWidth = lw;
    c.strokeStyle = line;
    c.stroke();
  }
}
function grad(x, y, u, v, ...colors) {
  const g = c.createLinearGradient(x, y, u, v);
  colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s));
  return g;
}
function glow(x, y, r, color, a = 0.24) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color + '00');
  alpha(a, () => orb(x, y, r, g));
}
function img(id, x, y, w, r = 0, h) {
  const a = typeof id === 'string' ? A[id] : id;
  h ??= (w * a.height) / a.width;
  c.save();
  if (r) {
    box(x, y, w, h, r);
    c.clip();
  }
  c.drawImage(a, x - w / 2, y - h / 2, w, h);
  c.restore();
}
function sprite(i, x, y, s, mood = 1) {
  const name = pets[(i + 100) % 10],
    j = floor(t * 6) % 4;
  c.save();
  c.imageSmoothingEnabled = !['bitty', 'byte', 'nori'].includes(name);
  c.drawImage(A[name], 256 * j, 256 * mood, 256, 256, x - s / 2, y - s / 2, s, s);
  c.restore();
}
function cursor(x, y, s = 1) {
  at(x, y, s, -0.18, () => {
    const arrow = new Path2D('M0 0 L6 92 L29 69 L46 109 L65 101 L47 62 L81 61 Z');
    c.lineJoin = 'round';
    c.lineWidth = 7;
    c.strokeStyle = black;
    c.stroke(arrow);
    c.fillStyle = 'white';
    c.fill(arrow);
  });
}
function burst(x, y, f, n = 72) {
  for (let i = 0; i < n; i++) {
    const a = rand(i) * tau,
      r = (120 + rand(i + 99) * 1020) * out(f),
      size = rand(i * 123) * 20 + 4;
    at(x + r * cos(a), y + r * sin(a), 1 - clamp(f), a + f * 6, () =>
      box(0, 0, size * 2, size, 4, [gold, mint, cream, peach][i % 4]),
    );
  }
}
function mark(x, y, w) {
  const word = 'pop_OUT',
    g = shape(word);
  at(x, y, w / g.w, 0, () => {
    label(word, 0, 0, g.w, cream);
    // Tint the brand underscore separately.
    const u = shape('pop'),
      end = shape('OUT');
    box((u.w - end.w) / 2, 95, 156, 64, 0, black);
    box((u.w - end.w) / 2, 95, 146, 34, 3, mint);
  });
}
const chars = [...'pop_OUT'];
const letters = chars.map((letter, i) => material(letter, Math.round(shape(letter).w * 2), i));
const flow = [9, 7, 8].map((i) => material('FLOW', 1350, i));
const wall = [
  'home',
  'miso',
  'drift',
  'running',
  'ollie',
  'kero',
  'shield',
  'pip3',
  'presets',
  'byte',
  'return',
  'pets',
  'axo',
  'settings',
  'boba',
];
function opening() {
  if (t > 1.75) {
    const u = t - 1.75,
      d = out(u / 0.67),
      rush = ramp(2.78, 0.26);
    at(X, Y, (0.07 + 0.93 * d + 0.14 * u) * (1 + 3 * rush), -0.135 + 0.15 * u, () => {
      for (let j = reel ? -2 : 0; j < (reel ? 5 : 3); j++)
        for (let i = -1; i <= 5; i++) {
          const ix = ((j + 3) % 3) * 5 + ((i + (reel && (j < 0 || j > 2) ? 6 : 5)) % 5),
            id = wall[ix];
          const xx = (i - 2) * 505 + (j === 1 ? -1 : 1) * (u - 0.55) * 215,
            yy = (j - 1) * 349;
          at(xx, yy, spring(1.75 + 0.13 * rand(ix), 0.68), (0.5 - rand(ix)) * 1.6 * (1 - d), () => {
            const color = [mint, peach, gold, '#a69bfc', cream][ix % 5];
            box(0, 0, 484, 328, 32, pets.includes(id) || id === 'pip3' ? color : '#11141a');
            c.clip();
            if (pets.includes(id))
              sprite(
                ix === 1 ? 0 : pets.indexOf(id),
                0,
                10 + sin(7 * u + ix) * 13,
                330,
                1 + (floor(u * 2) % 3),
              );
            else if (id === 'pip3') img(id, 0, 26 + sin(7 * u) * 14, 345);
            else if (id === 'shield') img(id, 0, 0, 720 + 90 * u);
            else if (['return', 'drift'].includes(id)) img(id + floor(u * 20), 0, 0, 530);
            else img(id, (-70 + u * 100) * (ix % 2 ? 1 : -1), 30, 690 + u * 75);
          });
        }
    });
    burst(X, Y, u / 0.67, 115);
  }
  if (t < 2.1) {
    const f = ramp(1.7, 0.37);
    at(X, Y, 1.05 - 0.15 * ease(t / 1.6) + 0.08 * ramp(1.5, 0.18), 0, () => {
      let left = -(chars.reduce((sum, k) => sum + shape(k).w, 0) + 60) / 2;
      letters.forEach((a, i) => {
        const g = shape(chars[i]),
          p = rise(i * 0.11 - 0.065, 0.57),
          q = 1 - p;
        const center = left + g.w / 2;
        left += g.w + 10;
        const angle = i * 2.39 + 0.5;
        // The two rows of textured type snap together into one lockup.
        const stack = reel ? 1 - ramp(1.13, 0.38) : 0;
        const row = i < 4 ? -1 : 1;
        const scale = reel ? 0.7 + 0.55 * stack : 1;
        const x = scale * (center - row * 318 * stack) + q * 540 * cos(angle) + f * 1900 * cos(angle);
        const y =
          scale * (g.y + 80) +
          row * 195 * (reel ? 1 - ramp(1.31, 0.2) : 0) +
          q * (reel ? 900 : 590) * sin(angle) +
          f * 1700 * sin(angle);
        const s = scale * (1 + 1.5 * q) * (1 + f * 2);
        at(
          x,
          y,
          s * (0.35 + 0.65 * p),
          (q * 2 + f * 4) * sin(i * 4 + 1),
          () => {
            img(a, 0, 0, a.width / 2);
            alpha(ramp(1.18, 0.34) * (1 - f), () => label(chars[i], 0, 0, g.w, i === 3 ? mint : cream));
          },
          s,
        );
      });
    });
  }
}
const paths = [
  'M0 -63 L52 -42 V-4 Q52 38 0 64 Q-52 38 -52 -4 V-42 Z M-21 -2 L-5 15 L26 -17',
  'M0 -55 A55 55 0 1 1 -0.01 -55 M0 -32 V0 L24 14',
  'M-44 24 C-58 6 -23 -25 0 -25 C23 -25 58 6 44 24 L44 43 H-44 Z M-19 59 H19',
].map((s) => new Path2D(s));
function tile(i, x, y, s, r) {
  at(x, y, s, r, () => {
    const col = [gold, mint, peach][i];
    box(0, 9, 214, 214, 57, '#26262a');
    box(
      0,
      0,
      214,
      214,
      57,
      grad(-74, -105, 80, 120, '#49494e', '#1c1c1e', '#101012'),
      grad(-60, -90, 20, 110, '#aaa', '#444', '#272729'),
      3,
    );
    c.strokeStyle = col;
    c.lineWidth = 12;
    c.lineJoin = c.lineCap = 'round';
    c.stroke(paths[i]);
  });
}
function reelHook() {
  if (t < 4.5) {
    const p = rise(3.49, 0.4);
    at(X, 1040, 1 + 0.6 * (1 - rise(3, 0.34)) + 1.5 * ramp(4.29, 0.21), -0.05 * (1 - p), () => {
      for (let i = 9; i >= 0; i--) {
        const q = rise(3 + i * 0.06, 0.34);
        at((1 - q) * 1200, -52 * i * q + 58 * p, 1 - 0.045 * i, 0.024 * i * q, () => {
          box(0, 0, 855, 570, 75, i ? '#151519' : cream, i ? '#545458' : null, 3);
          if (!i) {
            label('One more', 0, -119 * p, 700, black);
            at(0, 95, spring(3.47, 0.45), 0, () => label('tab?', 0, 0, 512, '#099882'));
          }
        });
      }
    });
    return;
  }
  const enter = rise(4.5, 0.39),
    dive = clamp((t - 6.46) / 0.54) ** 3;
  at(X, 1415 - 455 * ease(dive * 2.7), 1 + 23 * dive, 0, () => {
    at(0, -970, 1 + 1.4 * (1 - enter), 0, () => {
      label('Meet your', 0, -94, 762, cream);
      at(0, 95, spring(4.91, 0.54), 0, () => label('focus pet.', 0, 0, 783, mint));
    });
    const py = -455 - 18 * sin(t * 5);
    glow(0, py, 570, mint, 0.17);
    at(0, py, enter, -0.08 + 0.07 * sin(5 * t), () => img('pip3', 0, 0, 630));
    for (let i = 0; i < 3; i++)
      tile(i, (i - 1) * 265, 0, spring([5.03, 5.51, 5.26][i], 0.69), 0.15 * (i - 1) * cos(t * 3));
  });
}
function hook() {
  if (reel) return reelHook();
  if (t < 4.5) {
    const f = rise(3, 0.34),
      p = rise(3.49, 0.4);
    at(
      X,
      Y,
      (1 + 0.9 * (1 - f)) * (1 + 0.05 * (t - 3) + ramp(4.29, 0.21) * 1.5),
      -0.09 * (1 - f),
      () => {
        for (let i = 9; i >= 0; i--) {
          const q = rise(3 + i * 0.06, 0.34);
          at((1 - q) * 1450, -49 * i * q + 106 * p, 1 - 0.036 * i, 0.026 * i * q, () => {
            box(0, 0, 1230, 355, 72, i === 0 ? cream : '#151519', i === 0 ? null : '#545458', 3);
            if (i === 0) {
              label('One more', -184 + 184 * (1 - p), 0, 708, black);
              at(370, 0, spring(3.47, 0.45), 0, () => label('tab?', 0, 0, 334, '#099882'));
            }
          });
        }
      },
    );
  } else {
    const enter = rise(4.5, 0.39),
      dive = clamp((t - 6.46) / 0.54) ** 3;
    at(X, 811 - 271 * ease(dive * 2.7), 1 + 23 * dive, 0, () => {
      at(-370, -420, 1 + 1.4 * (1 - enter), 0, () => {
        label('Meet your', 0, -93, 803, cream);
        at(0, 110, spring(4.91, 0.54), 0, () => label('focus pet.', 0, 0, 809, mint));
      });
      const py = -456 - 18 * sin(t * 5);
      glow(390, py, 590, mint, 0.17);
      at(390, py, enter, -0.08 + 0.07 * sin(5 * t), () => img('pip3', 0, 0, 645));
      for (let i = 0; i < 3; i++) {
        const start = [5.03, 5.51, 5.26][i];
        tile(i, (i - 1) * 280, 0, spring(start, 0.69), 0.15 * (i - 1) * cos(t * 3));
      }
    });
  }
}
function session() {
  // Split through the centre of the type to reveal the native preview.
  const split = ramp(7.43, 0.57),
    run = t >= 8.5;
  const zoom = ramp(8.09, 0.4),
    drive = rise(8.5, 0.51);
  const x = X - (run ? -35 : 200) * zoom;
  const y = Y - (run ? -44 : 300) * zoom;
  const w = 1270 + zoom * 410 + drive * 245;
  glow(X, Y, 920, mint, 0.14);
  if (reel) {
    // Isolate the task pane and chronometer from the captured desktop.
    const z = run ? drive : zoom;
    const w = 884 + 30 * z;
    const [sx, sy, sw, sh] = run ? [478, 278, 1454, 683] : [478, 120, 1454, 1201];
    const h = (w * sh) / sw,
      cy = run ? 940 : 988;
    label(run ? 'On track.' : 'Start focus.', X, run ? 478 : 417, run ? 635 : 728, run ? mint : cream);
    at(X, cy, 1, 0.032 * (1 - split), () => {
      box(0, 0, w, h, 34, null, '#ffffff44', 3);
      c.save();
      c.clip();
      c.drawImage(run ? A.running : A.home, sx, sy, sw, sh, -w / 2, -h / 2, w, h);
      c.restore();
      if (run) {
        at(0, 455, spring(8.5, 0.59), 0, () => sprite(5, 0, 0, 360, 1));
      } else {
        const travel = 1 - rise(7.85, 0.57);
        cursor(
          26 + 385 * travel,
          ((1240 - sy - sh / 2) * w) / sw + 310 * travel,
          1.1 - 0.28 * ramp(8.4, 0.1),
        );
      }
    });
  } else
    at(x, y, w / 2000, 0.032 * (1 - split), () => {
      img(run ? 'running' : 'home', 0, 0, 2000, 44);
      box(0, 0, 2000, 1540, 44, null, '#ffffff44', 3);
      if (!run)
        cursor(
          240 + 430 * (1 - rise(7.85, 0.57)),
          456 + 490 * (1 - rise(7.85, 0.57)),
          1.28 - 0.28 * ramp(8.4, 0.1),
        );
    });
  if (t < 8.05)
    for (const dir of [-1, 1]) {
      at(X, Y + dir * split * (Y + 70), 1, 0, () => {
        box(0, (dir * H) / 3, 2400, (H * 2) / 3 + 2, 0, black);
        c.clip();
        label('FOCUS', dir * split * 290, 0, (reel ? 860 : 1400) + 500 * (1 - rise(7, 0.38)), cream);
      });
    }
}
function clip(mode, n, x, y, w, controls = false) {
  const key = mode + min(45, max(0, floor(n)));
  const h = (w * A[key].height) / A[key].width;
  const extra = controls ? (w * A.driftControl.height) / A.driftControl.width : 0;
  box(x, y, w, h + extra, 34, null, '#ffffff35', 3);
  c.save();
  c.clip();
  img(key, x, y - extra / 2, w);
  if (controls) img('driftControl', x, y + h / 2, w);
  c.restore();
}
function demo() {
  const side = ramp(11.98, 0.61),
    u = t - 9.5;
  const up = rise(9.5, 0.48),
    press = rise(11.97, 0.2);
  const x = reel ? X : X - 462 * side,
    w = reel
      ? 895 - 130 * (1 - up) + 25 * ramp(10.5, 1.35)
      : 1000 - 180 * (1 - up) + 81 * ramp(10.5, 1.35) - 295 * side;
  const y = reel ? 1085 : 610 + 26 * side;
  glow(x, y, 805, gold, 0.12);
  if (t < 12.6) {
    alpha(1 - side, () => {
      if (reel) {
        const drift = t < 10.5,
          k = rise(drift ? 9.5 : 10.5, 0.42);
        at(X, 505, 1 + 0.2 * (1 - k), 0, () => {
          label(drift ? 'You' : 'Pip pops', 0, -153, drift ? 362 : 715, cream);
          label(drift ? 'drift.' : 'up.', 0, 84, drift ? 606 : 348, drift ? cream : mint);
        });
      } else if (t < 10.5) label('You drift.', X, 143, 608 + 190 * (1 - up), cream);
      else label('Pip pops up.', X, 143, 815 + 225 * (1 - rise(10.5, 0.42)), mint);
    });
  }
  if (t < 12.66) clip(u * 18 < 29 ? 'nudge' : 'drift', u * 18, x, y, w, true);
  const clickX = X + (reel ? 284 : 353),
    clickY = reel ? 1375 : 948;
  if (t >= 10.94)
    alpha(1 - press, () => {
      const k = 1 - rise(11.04, 0.89);
      cursor(clickX + 454 * k, clickY - 460 * k + 100 * sin(k * PI), 1.02 - 0.25 * ramp(11.9, 0.1));
    });
  if (t >= 12) {
    const a = rise(12, 0.99),
      r = a * 1790;
    c.save();
    orb(clickX, clickY, r);
    c.clip();
    c.fillStyle = black;
    c.fillRect(0, 0, W, H);
    if (reel) {
      // Stack the states so both clocks remain legible on a phone.
      for (const i of [0, 1]) {
        const cy = 569 + 701 * i;
        glow(X, cy, 620, i ? mint : gold, 0.13);
        label(i ? 'After' : 'Before', i ? 215 : 249, cy - 322, i ? 198 : 261, cream);
        label(
          i ? 'Timer running' : 'Timer paused',
          730,
          cy - 317,
          i ? 345 : 306,
          i ? mint : peach,
          true,
        );
        clip(i ? 'return' : 'drift', i ? (t - 12.15) * 20 : 45, X, cy, 845);
      }
    } else {
      glow(498, 600, 712, gold, 0.1);
      glow(1430, 600, 712, mint, 0.18);
      label('Before', 498, 225, 475, cream);
      label('After', 1422, 225, 344, mint);
      clip('drift', 45, 498, 600, 880);
      clip('return', (t - 12.15) * 20, 1422, 600, 880);
      label('Timer paused', 498, 966, 301, peach, true);
      label('Timer running', 1422, 966, 332, mint, true);
    }
    c.restore();
    for (let i = 0; i < 3; i++) {
      const radius = rise(12 + i * 0.07, 0.95) * 1820;
      if (radius > 1) {
        c.save();
        c.shadowColor = mint;
        c.shadowBlur = 65;
        orb(clickX, clickY, radius, null, i ? mint : cream, i ? 4 : 15);
        c.restore();
      }
    }
  }
}
function vortex() {
  const u = (t - 14.5) / 1.5;
  if (u < 0.5) at(X, Y, 1 - ease(u * 2), u * u * 10, () => at(-X, -Y, 1, 0, demo));
  for (let i = 0; i < 44; i++) {
    const p = clamp(u * 1.82 - rand(i) * 0.37),
      a = i * 2.39 + 7 * p;
    const r = (1100 + 620 * rand(i + 8)) * (1 - p) ** 2;
    const s = 1.6 * (1 - p);
    at(X + cos(a) * r, Y + sin(a) * r, s, a + PI / 2, () => {
      if (i % 3 === 0) img(['home', 'drift23', 'running', 'pets'][i % 4], 0, 0, 272, 18);
      else if (i % 3 === 1) sprite(i, 0, 0, 226, 4);
      else box(0, 0, 120, 21, 10, [mint, gold, cream, peach][i % 4]);
    });
  }
  at(X, Y, spring(15.15, 0.62) + ramp(15.85, 0.15) * 2, 0, () => {
    if (reel) {
      img('icon', 0, -170, 368);
      mark(0, 182, 814);
      return;
    }
    img('icon', -442, 0, 250);
    mark(131, 0, 801);
  });
}
function elements() {
  const u = t - 16,
    k = min(2, floor(u * 3));
  const local = u * 3 - k;
  if (reel) {
    for (const dir of [-1, 1]) {
      const phase = dir * (local - 0.5);
      label(
        'FLOW',
        X + phase * 225,
        Y + dir * (379 + local * 31),
        864,
        ['#ffc570', '#74cfff', '#c8c8c8'][k],
        false,
        4,
      );
    }
  }
  at(X, Y, (reel ? 0.6 : 1) * (1 + 0.075 * local), -0.04 + 0.04 * k, () => {
    label('FLOW', 0, 0, 1350, cream);
    const swipe = out(local * 1.5) * 2200;
    c.save();
    box(-1040 + swipe / 2, 0, swipe, 950, 0);
    c.clip();
    img(flow[k], 0, 0, 1460);
    c.restore();
    for (let i = 0; i < 54; i++) {
      const px = rand(i) * 1700 - 850,
        py = (rand(i + 6) > 0.5 ? 1 : -1) * (250 + 180 * rand(i * 4) * local);
      if (px > swipe - 1040) continue;
      at(px, py, rand(i + 2) * 0.75 + 0.15, local * 3 + i, () => {
        if (k === 0) {
          for (let j = 0; j < 8; j++) {
            c.rotate(PI / 4);
            box(0, 16, 13, 28, 6, i % 2 ? cream : peach);
          }
          orb(0, 0, 8, gold);
        } else if (k === 1) orb(0, 0, 16, grad(0, -16, 0, 16, '#cdfbff', '#0268bf', '#70e7fe'));
        else box(0, 0, 26, 17, 5, grad(0, -9, 0, 9, '#b3aca3', '#4f4940'));
      });
    }
  });
}
function finger(x, y, angle, p) {
  // Stylized ceramic fingertips with a nail bed, articulated joint and contact squash.
  at(
    x,
    y,
    1 + 0.052 * p,
    angle,
    () => {
      c.shadowColor = '#0009';
      c.shadowBlur = 36;
      c.shadowOffsetY = 20;
      box(
        0,
        358,
        163,
        716,
        81,
        grad(-82, 0, 82, 0, '#677679', '#bac6c7', '#fcfcf6', '#eeeee5', '#9caaa8'),
      );
      c.shadowBlur = 0;
      c.shadowOffsetY = 0;
      c.shadowColor = 'transparent';
      const g = c.createRadialGradient(12, 75, 0, 4, 91, 93);
      g.addColorStop(0, '#fff');
      g.addColorStop(1, '#ffffff00');
      orb(0, 92, 91, g);
      box(0, 106, 108, 136, 51, grad(-54, 24, 55, 180, '#c7c9c8', '#fdfdf5', '#d0d6d3'), '#ffffff99', 3);
      box(-18, 77, 32, 12, 6, '#ffffffcc');
      box(0, 263, 149, 10, 5, '#70797b');
      box(0, 273, 143, 4, 2, '#fff8');
    },
    1 - 0.07 * p,
  );
}
function taps() {
  const u = t - 17;
  const xs = reel ? [320, 740, 320, 740] : [345, 755, 1165, 1575];
  for (let i = 0; i < 4; i++) {
    const dt = u - i * 0.5,
      push = dt < 0 ? 0 : exp(-dt * 12);
    const col = [mint, cream, peach, gold][i];
    const y = (reel ? 644 + 431 * floor(i / 2) : 476) + 25 * push;
    if (dt >= 0) glow(xs[i], y, 345, col, 0.24);
    at(xs[i], y, 1 - 0.08 * push, 0, () => {
      box(0, 21, 381, 374, 64, dt >= 0 ? '#394544' : '#161619');
      box(0, 0, 381, 374, 64, dt >= 0 ? col : grad(0, -185, 0, 185, '#27272a', '#131315'), '#ffffff38');
      if (dt >= 0)
        label(
          ['Get', 'your', 'time', 'back.'][i],
          0,
          -27,
          [193, 243, 235, 287][i] * (1 - push * 0.26),
          black,
        );
      else orb(0, -8, 17, null, '#99999a', 5);
    });
  }
  const travel = ramp(17.62, 0.31),
    start = 345 + 820 * travel;
  for (let i = 0; i < 2; i++) {
    const force = Math.exp(-((sin((u - 0.5 * i) * PI) * 3.95) ** 2));
    if (reel) {
      // Enter from the sides so one row never covers the next word.
      const dir = i ? 1 : -1;
      const x = xs[i] + dir * (294 - 182 * force + 435 * ramp(18.61, 0.3));
      finger(x, 701 + 431 * travel + 60 * (1 - force), -dir * 1.04, force);
    } else finger(start + 410 * i, 785 - 212 * force + 580 * ramp(18.64, 0.32), i ? -0.16 : 0.16, force);
  }
}
function choose() {
  const offset = [0.43, 0.93, 1.43].reduce((a, s) => a + ramp(s + 19, 0.31), 0);
  const center = 5 + offset;
  if (reel) {
    at(X, 440, 1 + 0.32 * (1 - rise(19, 0.35)), 0, () => {
      label('Pick your', 0, -110, 722, cream);
      label('pet.', 0, 111, 439, mint);
    });
  } else label('Pick your pet.', X, 200, 1120 + 420 * (1 - rise(19, 0.35)), cream);
  for (let i = 2; i <= 11; i++) {
    const dx = i - center,
      p = max(0, 1 - abs(dx));
    const x = X + (reel ? 603 : 465) * dx;
    if (x < -400 || x > W + 380) continue;
    at(
      x,
      (reel ? 1190 : 667) - 26 * p,
      (reel ? 1.27 : 1) * (0.76 + 0.41 * p) * spring(18.92, 0.56),
      dx * 0.11,
      () => {
        const col = [peach, '#b99eff', mint, gold, cream][i % 5];
        box(0, 0, 440, 463, 84, p > 0.5 ? col : '#151518', '#ffffff20');
        sprite(i, 0, -12, 423, 1);
        if (p > 0.42)
          alpha((p - 0.42) * 2, () =>
            label(pets[i % 10].toUpperCase(), 0, 178, pets[i % 10].length * 20, black, true),
          );
      },
    );
  }
}
function shield() {
  const f = rise(21, 0.5),
    hit = ramp(21.83, 0.17);
  at(X, Y, 1, 0, () => {
    if (reel) {
      alpha(1 - ramp(22.3, 0.2), () =>
        at(0, -510, 1 + 0.24 * (1 - f), 0, () => {
          label('Block', 0, -105, 574, cream);
          label('distractions.', 0, 91, 844, mint);
        }),
      );
    } else label('Block distractions.', 0, -296, 1395 + 280 * (1 - f), cream);
    glow(0, 150, 700, mint, 0.14);
    at(0, (reel ? -99 : 70) + 65 * hit, (reel ? 0.72 : 1) * spring(21, 0.59), 0, () =>
      img('shield', 0, 0, 1240),
    );
    for (let i = 0; i < 3; i++) {
      const u = rise(21.24 + i * 0.1, 0.38),
        v = ramp(21.96 + i * 0.024, 0.42);
      at(
        reel ? (i - 1) * 1100 * v : (i - 1) * (453 + 980 * v),
        (reel ? 170 + 149 * i : 390) + (1 - u) * 500 + v * (reel ? 1000 : 420) - 128 * sin(v * PI),
        (reel ? 1.4 : 1) * (1 - v * 0.65),
        (i - 1) * v,
        () => {
          const a = A.blocked;
          c.drawImage(
            a,
            a.width * [0, 0.337, 0.674][i],
            0,
            a.width * 0.326,
            a.height * 0.314,
            -201,
            -46,
            402,
            92,
          );
        },
      );
    }
    if (t > 21.96) burst(0, 305, (t - 21.96) * 1.8, 46);
    if (t > 22.35) {
      const k = ramp(22.35, 0.65);
      at(0, reel ? -34 + 72 * k : 125 - 84 * k, (reel ? 0.72 : 1) + 2.6 * k, 0, () =>
        img('shield', 0, 0, 1240),
      );
    }
  });
}
function clock() {
  const u = t - 23,
    v = rise(23, 0.57);
  const a = PI * 1.5 + tau * (0.64 + 0.11 * u);
  at(reel ? X : 1370 - 410 * (1 - v), reel ? 1120 : 540, 1.62 - 0.62 * v, -0.24 * (1 - v), () => {
    glow(0, 0, 575, mint, 0.19);
    for (let i = 0; i < 60; i++) {
      at(0, 0, 1, (i * tau) / 60, () =>
        box(0, -372, 5, i % 5 === 0 ? 37 : 16, 2, i / 60 < 0.64 + 0.11 * u ? mint : '#5a5a61'),
      );
    }
    c.beginPath();
    c.arc(0, 0, 320, -PI / 2, a);
    c.lineCap = 'round';
    c.lineWidth = 17;
    c.strokeStyle = grad(-310, -310, 310, 310, mint, '#42b5ff');
    c.stroke();
    glow(320 * cos(a), 320 * sin(a), 76, mint, 0.8);
    orb(320 * cos(a), 320 * sin(a), 14, cream);
    sprite(5, 0, -133, 190, 1);
    label(u < 1 ? '18:42' : '18:43', 0, 32, 454, cream);
    label('ON TRACK', 0, 165, 208, mint, true);
  });
  at((reel ? X : 501) - (1 - v) * 850, reel ? 445 : 540, 1, 0, () => {
    label('Count only', 0, -93, 757, cream);
    at(0, 95, rise(23.42, 0.34), 0, () => label('focus time.', 0, 0, 789, mint));
  });
}
function local() {
  const enter = rise(25, 0.46);
  at(X, Y, 1 + 1.6 * (1 - enter), 0, () => {
    glow(0, -110, 620, mint, 0.13);
    at(0, reel ? -269 : -200, (reel ? 1.35 : 1) + 0.06 * sin(t * 8), 0, () => {
      c.lineCap = 'round';
      c.lineWidth = 49;
      c.strokeStyle = grad(-133, 0, 140, 0, '#378776', '#abfff4', mint);
      c.beginPath();
      c.arc(0, -58 - 75 * (1 - rise(25.28, 0.22)), 114, PI, tau);
      c.lineTo(114, 27);
      c.stroke();
      box(0, 75, 385, 289, 67, grad(-130, -76, 114, 234, '#dafff4', mint, '#22b1a3'));
      orb(0, 53, 43, black);
      box(0, 98, 37, 96, 18, black);
    });
    label('100% local.', 0, 225, reel ? 830 : 1095, cream);
    at(0, 409, rise(25.79, 0.32), 0, () => label('No account. No tracking.', 0, 0, 665, mint, true));
  });
}
function end() {
  const f = reel ? ramp(27.74, 0.34) : ramp(27.84, 0.49);
  if (reel) {
    at(X, 891 + 282 * f, (1 - 0.24 * f) * rise(26.97, 0.31), 0, () => {
      label('Pop out before', 0, -86, 854, cream);
      label('it’s too late.', 0, 83, 739, cream);
    });
    if (t > 27.76) {
      at(X, 584, spring(27.96, 0.68), 0, () => {
        at(0, -71, 1, -0.11 + 0.09 * sin(t * 6), () => img('icon', 0, -14 * sin(t * 7), 346));
        mark(0, 259, 807);
      });
      alpha(rise(28.21, 0.38), () =>
        label('github.com/adnanbkz/pop_OUT', X, 1452 + 65 * (1 - rise(28.2, 0.36)), 730, mint, true),
      );
    }
    return;
  }
  const w = 1480 - 455 * f;
  at(X, 519 + 177 * f, rise(26.97, 0.31), 0, () => {
    label('Pop out before it’s too late.', 0, 0, w, cream);
  });
  if (t > 27.76) {
    at(X, 395, spring(27.81, 0.68), 0, () => {
      at(-519, -9, 1, -0.11 + 0.09 * sin(t * 6), () => img('icon', 0, -14 * sin(t * 7), 274));
      mark(165, 0, 1000);
    });
    alpha(rise(28.21, 0.38), () =>
      label('github.com/adnanbkz/pop_OUT', X, 862 + 65 * (1 - rise(28.2, 0.36)), 741, mint, true),
    );
  }
}
export function frame(ctx, time) {
  c = ctx;
  t = max(0, time);
  c.fillStyle = black;
  c.fillRect(0, 0, W, H);
  if (t < 3) opening();
  else if (t < 7) hook();
  else if (t < 9.5) session();
  else if (t < 14.5) demo();
  else if (t < 16) vortex();
  else if (t < 17) elements();
  else if (t < 19) taps();
  else if (t < 21) choose();
  else if (t < 23) shield();
  else if (t < 25) clock();
  else if (t < 27) local();
  else end();
  // Pass the accent across cuts as a fast diagonal shutter.
  for (const [cut, color] of [
    [4.5, mint],
    [9.5, gold],
    [21, mint],
    [27, mint],
  ]) {
    const dist = t - cut;
    if (abs(dist) < 0.16) {
      const direction = cut === 21 ? -1 : 1;
      const edge = direction * dist * 12000;
      at(X + edge, Y, 1, -0.28, () => {
        box(0, 0, 1850 * exp(-abs(dist) * 19), 2200, 0, color);
      });
    }
  }
}
