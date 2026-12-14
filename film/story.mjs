// The lost skill. A 30-second walkthrough of the browser extension.
import { loadImage, Path2D } from '@napi-rs/canvas';
import { readFileSync } from 'node:fs';
import { motion, wide } from './format.mjs';
import { CATALOG } from '../windows/src/shared/catalog.ts';
import { shape, type, rand } from './type.mjs';

const read = (name) => JSON.parse(readFileSync('out/session/' + name + '.json'));
const fields = read('fields'),
  button = read('button');
const art = {};
for (const name of ['study', 'nudge', 'welcome', ...Array.from({ length: 16 }, (_, i) => 'task' + i)])
  art[name] = await loadImage('out/session/' + name + '.png');
for (const id of ['pip', 'miso']) art[id] = await loadImage('../extension/pets/' + id + '/sprites.webp');
const names = ['YouTube', 'Discord', 'Gmail', 'Instagram', 'Google Docs'];
for (const name of names) {
  const { svg, viewBox } = CATALOG.find((app) => app.label === name);
  art[name] = await loadImage(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="${viewBox}">${svg}</svg>`,
    ),
  );
}
const choreography = motion ? await import('./motion.mjs') : null;
if (motion) await choreography.prepare(art);
let fx;
const { sin, cos, PI, max, min, exp, floor, abs } = Math;
const black = '#060609',
  white = '#faf9f6',
  mint = '#5de7d3',
  coral = '#ff8d78',
  muted = '#a5adb9',
  X = 540;
let c, t;
const clip = (n) => min(1, max(0, n));
const rise = (at, d = 0.36) => 1 - (1 - clip((t - at) / d)) ** 4;
function ease(at, d = 0.3) {
  const p = clip((t - at) / d);
  return p * p * (3 - 2 * p);
}
function spring(at, d = 0.55) {
  const p = max(0, t - at) / d;
  return 1 - cos(9 * p) * exp(-6 * p);
}
function group(x, y, s, r, draw, opacity = 1) {
  if (opacity <= 0 || s <= 0.0001) return;
  c.save();
  c.translate(x, y);
  c.rotate(r);
  c.scale(s, s);
  c.globalAlpha *= clip(opacity);
  draw();
  c.restore();
}
// Position each shot element independently around its own pivot in the wide cut.
function place(pivotY, x, y, scale, draw) {
  if (!wide) return draw();
  group(x - X * scale, y - pivotY * scale, scale, 0, draw);
}
const form = (draw) => place(1070, 1412, 540, 0.935, draw);
const demo = (draw) => place(882, 1323, 540, 1.04, draw);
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
function glow(x, y, r, color, strength = 0.19) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color + '00');
  c.save();
  c.globalAlpha *= strength;
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
  c.restore();
}
function picture(name, x, y, w) {
  const a = art[name],
    h = (w * a.height) / a.width;
  c.drawImage(a, x - w / 2, y - h / 2, w, h);
}
function pet(x, y, w, mood = 0, name = 'pip') {
  c.drawImage(art[name], (floor(6 * t) % 4) * 256, mood * 256, 256, 256, x - w / 2, y - w / 2, w, w);
}
function text(str, x, y, w, color = white, mono = false) {
  type(c, str, x, y, w, color, mono);
}
function heading(str, y, w, color, at) {
  if (motion) return fx.headline(str, y, w, color, at);
  const k = rise(at, 0.35);
  group(X, y + 99 * (1 - k), 0.92 + 0.08 * k, 0, () => text(str, 0, 0, w, color), k);
}
function mark(y, w) {
  const g = shape('pop_OUT');
  group(X, y, w / g.w, 0, () => {
    text('pop_OUT', 0, 0, g.w);
    const x = (shape('pop').w - shape('OUT').w) / 2;
    box(x, 95, 156, 64, 0, black);
    box(x, 95, 146, 34, 3, mint);
  });
}
const arrow = new Path2D('M0 0 L6 92 L29 69 L46 109 L65 101 L47 62 L81 61 Z');
function click(x, y, at, moveX, moveY, track = false) {
  const k = track ? 0 : 1 - rise(at - 0.65, 0.62),
    age = t - at;
  if (age >= 0 && age < 0.5)
    group(
      x,
      y,
      1,
      0,
      () => {
        const r = 33 + 138 * rise(at, 0.5);
        box(0, 0, r, r, r / 2, null, mint, 6);
      },
      1 - ease(at, 0.43),
    );
  group(
    x + k * moveX,
    y + k * moveY + 90 * sin(PI * k),
    0.92 - 0.24 * exp(-abs(age) * 18),
    -0.16,
    () => {
      c.lineWidth = 7;
      c.lineJoin = 'round';
      c.strokeStyle = black;
      c.stroke(arrow);
      c.fillStyle = white;
      c.fill(arrow);
    },
    track
      ? rise(9.8, 0.14) * (1 - ease(11.54, 0.18))
      : rise(at - 0.66, 0.18) * (1 - ease(at + 0.04, 0.25)),
  );
}
function sparks(at) {
  const p = rise(at, 0.92);
  for (let i = 0; i < 62; i++) {
    const a = i * 2.39,
      r = 194 + (300 + rand(i) * 798) * p;
    group(X + r * cos(a), 930 + r * sin(a), 1 - ease(at, 0.91), a + p * 3, () =>
      box(0, 0, 13 + 25 * rand(i), 13, 4, [mint, white, coral, '#fbbf24'][i % 4]),
    );
  }
}
function opening() {
  place(862, 960, 540, 1.14, openingArt);
}
function openingArt() {
  // App icons crowd the margins, then collapse into the word "concentrate".
  const pull = ease(1.46, 0.54);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2 + t * 0.38;
    const x = cos(a) * ((wide ? 737 : 561) + 36 * sin(t * 4 + i)),
      y = sin(a) * (wide ? 418 : 633);
    group(
      X + x * (1 - pull),
      891 + y * (1 - pull) + pull * 131,
      (0.68 + 0.54 * rand(i)) * (1 - pull) * (wide ? 0.84 : 1),
      0.5 * sin(a * 3) + pull * 3,
      () => {
        box(0, 6, 171, 171, 46, '#14141a');
        box(0, 0, 171, 171, 46, '#22232b', '#474851', 3);
        picture(names[i % 4], 0, 0, 108);
        box(71, -64, 51, 51, 26, '#ff424e');
        text(String(i + 1), 71, -64, i >= 9 ? 28 : 15);
      },
      1 - ease(1.48, 0.29),
    );
  }
  const lock = rise(2, 0.52);
  group(X, 882, 1 + 0.07 * (1 - lock) + 0.028 * sin(PI * t), 0, () => {
    if (motion) fx.firstLine();
    else text('The lost skill', 0, -186, 662);
    group(0, -29 + 52 * (1 - rise(0.54)), 1, 0, () => text('is being able', 0, 0, 649), rise(0.54));
    group(
      0,
      134,
      1,
      0,
      () => {
        const word = 'to concentrate.';

        text(word, 0, 0, 810, mint);
        const f = 1 - lock;
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            const x = i * (436 + f * 165),
              y = j * (100 + 210 * f);
            box(x - i * 24, y, 51, 6, 3, mint);
            box(x, y - j * 20, 6, 44, 3, mint);
          }
      },
      rise(1.26, 0.45),
    );
  });
  if (t >= 2) sparks(2);
}
function brand() {
  const tail = t >= 27,
    enter = tail ? 27 : motion ? 3.44 : 3.5;
  const k = rise(enter, 0.43);
  if (wide) {
    glow(465, 514, 692, mint, 0.16);
    if (tail) place(930, 960, 540, 1, () => sparks(27));
    group(459, 525 + 21 * sin(4 * t), spring(enter, 0.56), -0.06 + 0.068 * sin(5 * t), () =>
      picture('hero', 0, 0, 680),
    );
    place(966, 1295, tail ? 329 : 313, 1.14, () => fx.lockup(966, 805, enter));
  } else {
    glow(X, 658, 620, mint, 0.12);
    if (tail) sparks(27);
    if (motion) {
      group(X, 596 + 19 * sin(4 * t), spring(enter, 0.56), -0.06 + 0.068 * sin(5 * t), () =>
        picture('hero', 0, 0, 512),
      );
      fx.lockup(966, 805, enter);
    } else {
      group(X, 629 + 27 * sin(4 * t), spring(enter, 0.62), -0.06 + 0.055 * sin(4 * t), () =>
        pet(0, 0, 534, tail ? 4 : 1),
      );
      group(0, 108 * (1 - k), 1, 0, () => mark(979, 789), k);
    }
  }
  place(1218, 1295, tail ? 581 : 552, 1, () => {
    if (tail) {
      heading('Pop out before', 1218, 692, white, 27.32);
      heading('it’s too late.', 1332, 592, white, 27.51);
      group(
        X,
        wide ? 1492 : 1500,
        1,
        0,
        () => text('github.com/adnanbkz/pop_OUT', 0, 0, wide ? 737 : 739, mint, true),
        rise(27.84),
      );
    } else {
      heading('A focus timer for', 1218, 699, white, 3.63);
      heading('your browser.', 1332, 591, mint, 3.76);
    }
  });
}
function setup() {
  const taskEnd = motion ? 9.8 : 7;
  const presetEnd = motion ? 10.49 : 8.63;
  const stage = t < taskEnd ? 'task' : t < presetEnd ? 'preset' : 'startBtn';
  place(400, 495, 540, 1.12, () => {
    if (motion) {
      if (t < 10) {
        heading('Name your', 321, 663, white, 8.94);
        heading('task.', 481, 388, mint, 9.01);
      } else {
        group(X, 313, 1 + 0.21 * (1 - rise(10, 0.25)), 0, () => text('Study.', 0, 0, 534, white));
        group(X, 486, spring(10.47, 0.45), 0, () => text('25 min.', 0, 0, 513, mint));
      }
    } else if (stage === 'task') {
      heading('Name your', 321, 663, white, 4.97);
      heading('task.', 481, 388, mint, 5.08);
    } else if (stage === 'preset') {
      heading('Choose the', 317, 729, white, 6.98);
      heading('Study preset.', 476, 796, mint, 7.11);
    } else {
      heading('25 minutes.', 306, 710, white, 8.6);
      heading('Start the timer.', 454, 753, mint, 8.71);
    }
  });
  form(() => setupFields(stage, presetEnd));
}
function setupFields(stage, presetEnd) {
  const w = 754,
    scale = w / 300,
    h = art.study.height / 3;
  const k = motion ? rise(9, 0.23) : rise(5, 0.45);
  const y = 1086 + 650 * (1 - k) - 37 * ease(presetEnd);
  const tilt = motion ? sin(PI * ease(9.84, 0.28)) - 0.75 * sin(PI * ease(10.36, 0.28)) : 0;
  glow(X, y, 705, mint, 0.16);
  group(
    X,
    y,
    scale * (0.89 + 0.11 * k) * (1 - 0.078 * abs(tilt)),
    -0.06 * (1 - k) + 0.065 * tilt,
    () => {
      const focused = fields[stage];
      const count = min(15, max(0, floor(motion ? (t - 9.18) / 0.04 : (t - 5.65) / 0.078) + 1));
      c.save();
      box(0, 0, 300, h, 18);
      c.clip();
      picture(t < (motion ? 10 : 7.5) ? 'task' + count : 'study', 0, 0, 300);
      c.restore();
      box(0, 0, 300, h, 18, null, '#ffffff3b', 1.2);
      if (stage === 'task') {
        const zoom = motion
          ? ease(9.05, 0.14) * (1 - ease(9.68, 0.12))
          : ease(5.43, 0.26) * (1 - ease(6.78, 0.22));
        const f = fields.task;
        if (zoom)
          group(0, f.y + f.height / 2 - h / 2, 1 + 0.21 * zoom, 0, () => {
            box(0, 0, 275, 37, 8, '#111827', mint, 1.3);
            c.save();
            box(0, 0, 272, 35, 8);
            c.clip();
            c.drawImage(
              art['task' + count],
              f.x * 3,
              f.y * 3,
              f.width * 3,
              f.height * 3,
              -f.width / 2,
              -f.height / 2,
              f.width,
              f.height,
            );
            c.restore();
          });
      } else {
        const cy = (f) => f.y + f.height / 2 - h / 2;
        const ring = (f) =>
          box(0, cy(f), f.width + 5, f.height + 5, f === fields.startBtn ? 27 : 10, null, mint, 2);
        if (motion) {
          const field = t < 10.49 ? fields.preset : t < 11 ? fields.goal : fields.startBtn;
          const start = field === fields.preset ? 10 : field === fields.goal ? 10.5 : 11.5;
          const dy = cy(field);
          const bump = sin(PI * ease(start - 0.03, 0.36));
          const zoom = 1 + (field === fields.startBtn ? 0.045 : 0.17) * bump;
          group(0, dy, zoom, 0, () => {
            box(0, 0, field.width + 4, field.height + 4, field === fields.startBtn ? 27 : 9, '#111827');
            c.save();
            box(0, 0, field.width, field.height, field === fields.startBtn ? 27 : 7);
            c.clip();
            const sheet = t < 10 ? art.task15 : art.study;
            c.drawImage(
              sheet,
              field.x * 3,
              field.y * 3,
              field.width * 3,
              field.height * 3,
              -field.width / 2,
              -field.height / 2,
              field.width,
              field.height,
            );
            c.restore();
            box(
              0,
              0,
              field.width + 4,
              field.height + 4,
              field === fields.startBtn ? 27 : 9,
              null,
              mint,
              2,
            );
          });
          // One continuous pointer follows the fields on successive beats.
          const mx = 105 - 207 * ease(10.19, 0.25) + 149 * ease(10.7, 0.45);
          const my =
            cy(fields.preset) +
            (cy(fields.goal) - cy(fields.preset)) * ease(10.19, 0.25) +
            (cy(fields.startBtn) - cy(fields.goal)) * ease(10.7, 0.45);
          group(mx, my, 0.4, 0, () => click(0, 0, start, 0, 0, true));
          return;
        }
        ring(t < 9.08 && stage === 'startBtn' ? fields.goal : focused);
        group(0, cy(focused), 0.4, 0, () =>
          click(stage === 'preset' ? 263 : 100, 0, stage === 'preset' ? 7.5 : 9.5, 267, 300),
        );
      }
    },
    k,
  );
}
function essay() {
  box(0, 0, 878, 548, 0, '#f8f6f0');
  const ink = '#192233';
  picture('Google Docs', -356, -201, 51);
  text('My essay', -191, -201, 198, ink);
  box(0, -153, 754, 2, 1, '#d7d9de');
  if (motion) return fx.fastEssay(ink);
  text('The Lost Skill', -135, -57, 462, ink);
  // The insertion point holds its place while the video tab is active.
  const a = 'I sat down to write.',
    b = 'And I kept going.';
  const lines = [
    a.slice(0, max(0, 1 + floor((t - 10.37) / 0.145))),
    b.slice(0, max(0, 1 + floor((t - 22.54) / 0.12))),
  ];
  for (const [i, str] of lines.entries()) {
    const line = i ? b : a;
    const width = line.length * 28;
    const w = str.length * 28;
    if (w) {
      c.save();
      box(-365 + w / 2, 64 + 83 * i, w + 8, 78, 0);
      c.clip();
      text(line, -364 + width / 2, 64 + 83 * i, width, ink, true);
      c.restore();
    }
    if (i === Number(t >= 21) && t % 1 < 0.68) box(-361 + w, 64 + 83 * i, 4, 50, 1, '#3176ef');
  }
}
function cats() {
  // Miso and the cup animate the site's "10 Hours of Cats Knocking Over Cups" joke.
  const loop = (t - 14) % 1.65;
  const grad = c.createLinearGradient(0, -244, 0, 153);
  grad.addColorStop(0, '#2c1646');
  grad.addColorStop(0.64, '#b44b6d');
  grad.addColorStop(1, '#f39c6b');
  box(0, -51, 880, 424, 0, grad);
  glow(-194, -10, 280, '#ffd699', 0.57);
  box(-194, -58, 172, 172, 86, '#ffd79f');
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.moveTo(-450, 192);
    for (let x = -450; x <= 460; x += 12)
      c.lineTo(x, 24 + i * 45 + 41 * sin(0.007 * x + 2 * i + t * 0.2));
    c.lineTo(460, 192);
    c.closePath();
    c.fillStyle = ['#802a56', '#4a1844', '#260e30'][i];
    c.fill();
  }
  box(0, 118, 886, 74, 0, '#17101c');
  const p = clip((loop - 0.52) / 0.67);
  group(133 + 27 * sin(loop * 5), -79 - 18 * sin(loop * 5), 1, 0.13 * sin(loop * 5), () =>
    pet(0, 0, 375, p > 0.5 ? 2 : 1, 'miso'),
  );
  group(-54 - 264 * p, 29 - 150 * p + 396 * p * p, 1, -p * 4, () => {
    box(49, 0, 54, 55, 18, null, white, 13);
    box(0, 0, 99, 111, 19, white);
    box(0, -43, 81, 12, 6, '#5d3527');
  });
  box(0, 212, 897, 134, 0, '#16161a');
  box(0, 149, 873, 8, 2, '#625453');
  const w = 273 + 39 * (t - 14);
  box(-438 + w / 2, 149, w, 8, 2, '#f3314d');
  box(-438 + w, 149, 23, 23, 12, '#ff314c');
  text('10 Hours of Cats Knocking Over Cups', 0, 209, 743);
}
// Walkthrough cues use the original 10-second start as their local clock.
const pipAt = motion ? 15 : 17.5;
const returnAt = motion ? 17.5 : 21;
function browser() {
  const off = t >= 14 && t < returnAt;

  const active = off ? 1 : 0;
  const dim =
    t >= pipAt && t < returnAt ? ease(pipAt, 0.3) : t >= returnAt ? 1 - ease(returnAt, 0.36) : 0;
  const y = 882;
  const push = motion
    ? 0.034 * sin(PI * ease(10, 4)) +
      0.036 * sin(PI * ease(14, 3.5)) +
      0.03 * sin(PI * ease(returnAt, 3.5))
    : 0;
  const dolly = motion
    ? 0.078 * (ease(11, 0.31) - ease(12.17, 0.32) + ease(18.42, 0.38) - ease(20.18, 0.32))
    : 0;
  group(X, y + 355 * dolly, 1 - 0.045 * dim + push + dolly, -0.63 * push, () => {
    box(0, 0, 886, 655, 49, '#16171c', '#494b53', 3);
    c.clip();
    for (const i of [0, 1]) {
      if (motion && i === 1 && t > 12.58 && t < 13.97) continue;
      const x = -219 + i * 438;
      const name = i ? 'YouTube' : 'Google Docs';
      if (i === active) box(x, -257, 415, 95, 24, '#333640');
      picture(name, x - 136, -257, 53);
      text(name, x + 38, -257, i ? 176 : 232, i === active ? white : muted);
      if (i === active) box(x, -202, 391, 6, 3, i ? coral : mint);
    }
    c.save();
    box(0, 60, 875, 522, 36);
    c.clip();
    group(0, 60, 1, 0, () => {
      if (off) cats();
      else essay();
    });
    if (dim > 0) group(0, 0, 1, 0, () => box(0, 0, 886, 678, 0, '#070711'), 0.69 * dim);
    c.restore();
  });
  if (motion && t < 14) fx.lure();
  if (t < 14.4) click(854, y - 253, 14, 301, 426);
}
function timer() {
  const off = t >= 14 && t < returnAt;
  const count = floor(min(4, t - 10) + max(0, t - returnAt));
  const col = off ? coral : mint;
  const impact = exp(-6 * abs(t - (t < (motion ? 16 : 18) ? 14 : returnAt)));
  group(X, 1404, 1 + 0.065 * impact + (motion ? 0 : 0.095 * sin(PI * ease(15.85, 1.52))), 0, () => {
    glow(0, 0, 412, col, 0.09);
    box(0, 0, 789, 202, 101, '#11161b', col, 3);
    pet(-291, 0, 143, off ? 3 : 1);
    text('Focus time', -92, -26, 192, white);
    text(off ? 'PAUSED' : 'RUNNING', -112, 33, off ? 141 : 167, col, true);
    text('00:0' + count, 201, 0, 280, col, true);
  });
}
function walkthrough() {
  const off = t >= 14 && t < returnAt;
  const nudge = t >= pipAt && t < returnAt;
  const back = t >= returnAt;
  const k = rise(10, 0.32);
  demo(() => glow(540, 867, 720, off ? coral : mint, 0.1));
  place(t < 12.5 ? 376 : 337, 407, 421, t < 12.5 ? 0.815 : 1.04, () => {
    if (motion && t >= 12.5) {
      if (back) fx.punch('Back in', 'Docs.', returnAt, 518, 512, white);
      else if (nudge) fx.punch('Pip pops', 'out.', pipAt, 660, 360, mint);
      else fx.punch('You', 'drift.', 12.5, 340, 505, white);
    } else if (!off && !back) {
      heading('Google Docs is', 300, 803, white, 10);
      heading('on your Study list.', 445, 823, mint, 10.11);
    } else if (off && !nudge) {
      if (t < 15.9) {
        heading('YouTube isn’t', 312, 764, white, 14);
        heading('on the list.', 451, 628, coral, 14.12);
      } else {
        heading('The timer', 308, 617, white, 15.88);
        heading('pauses.', 452, 538, coral, 15.99);
      }
    } else if (nudge) {
      heading('30 seconds later,', 313, 834, white, 17.5);
      heading('Pip steps in.', 455, 686, mint, 17.62);
    } else {
      heading('Back in Docs.', 311, 753, white, 21);
      heading('Time resumes.', 448, 786, mint, 21.15);
    }
  });
  demo(() => panel(k, back, nudge));
  if (motion) place(1404, 407, 756, 0.79, timer);
}
function panel(k, back, nudge) {
  group(X, 882, 1 + 0.38 * (1 - k), 0, () => group(-X, -882, 1, 0, browser), k);
  if (!motion) timer();
  if (nudge || back) {
    const start = back ? returnAt + 0.18 : pipAt;
    const enter = motion ? spring(start, 0.61) : rise(start, 0.36),
      hide = back ? ease(motion ? 18.31 : 22.31, 0.27) : 0;
    const width = 1005;
    group(
      X,
      880 + (back ? 47 : 0) + 360 * hide,
      enter * (1 - 0.18 * hide),
      0,
      () => {
        picture(back ? 'welcome' : 'nudge', 0, 0, width);
        if (nudge) {
          const x = ((button.x - 220) * width) / 440,
            y = ((button.y - 117) * width) / 440;
          group(
            x,
            y,
            1,
            0,
            () => box(0, 0, 263, 85, 50, null, mint, 6),
            rise(motion ? 15.84 : 19, 0.35),
          );
          if (motion) {
            const zoom = ease(16.08, 0.33) * (1 - ease(returnAt - 0.29, 0.29));
            group(
              x + 67 * zoom,
              y + 5 * zoom,
              1 + 0.63 * zoom,
              0,
              () => {
                glow(0, 0, 191, mint, 0.32);
                box(0, 0, 260, 83, 42, white, mint, 4);
                text('Take me back', 0, 0, 200, black);
              },
              min(1, zoom * 6),
            );
          }
          click(x + 54, y + 9, returnAt, 418, 415);
        }
      },
      1 - hide,
    );
  }
}
function takeaway() {
  const k = rise(25, 0.44);
  place(700, 470, 540, 1.13, () => {
    glow(X, wide ? 700 : 913, 675, mint, 0.12);
    group(X, 700, 1.8 - 0.8 * k, 0, () => {
      for (let i = 0; i < 60; i++) {
        const a = (PI * i) / 30;
        group(0, 0, 1, a, () =>
          box(0, -298, 6, i % 5 ? 18 : 37, 3, i < 60 * rise(25, 1.65) ? mint : '#464853'),
        );
      }
      if (motion) group(0, 0, 1, 0.12 * sin(t * 6), () => picture('hero', 0, 0, 446));
      else pet(0, 0, 477, 4);
    });
  });
  place(1250, 1317, 515, 1.055, () => {
    heading('Only focused', 1168, 793, white, 25.03);
    if (motion) fx.payoff();
    else heading('time counts.', 1335, 837, mint, 25.19);
  });
}
function motionFrame() {
  const filmTime = t;
  // Move the entire browser demo two seconds later without retiming its actions.
  if (filmTime >= 12 && filmTime < 23) t = filmTime - 2;
  fx = choreography.choreography({
    c,
    t,
    group,
    pet,
    picture,
    box,
    glow,
    rise,
    ease,
    spring,
    text,
    art,
  });
  if (t < 2.84) opening();
  else if (t < 3.7) fx.wall(opening, brand);
  else if (t < 5) brand();
  else if (filmTime < 9) fx.choosePet(click);
  else if (filmTime < 12) {
    form(fx.cardStack);
    setup();
  } else if (filmTime < 23) {
    walkthrough();
    for (const beat of [14, returnAt]) {
      if (t < beat || t > beat + 0.85) continue;
      const back = beat === returnAt;
      const ox = back ? X + ((button.x - 220) * 1005) / 440 + 54 : 854;
      const oy = back ? 880 + ((button.y - 117) * 1005) / 440 + 9 : 629;
      demo(() =>
        fx.wave(ox, oy, beat, back ? mint : coral, () => {
          // Sample the previous tab for the part of the frame outside the click wave.
          const now = t;
          t = beat - 0.001;
          panel(1, false, back);
          t = now;
        }),
      );
    }
  } else if (t < 25) {
    const sweep = ease(24.53, 0.48);
    place(975, 960, 540, 1.02, () =>
      group(X, 960, 1 - sweep, sweep * 1.82, () => group(-X, -960, 1, 0, fx.goal)),
    );
  } else if (t < 27) {
    const exit = ease(26.8, 0.2);
    const x = wide ? 470 : X,
      y = wide ? 540 : 700;
    group(x, y, 1 + exit * 3.4, exit * 0.28, () => group(-x, -y, 1, 0, takeaway), 1 - exit);
  } else brand();
  t = filmTime;
  if (t > 4.04 && t < 5.24) fx.clockDive();
  if (t > 11.56 && t < 12) fx.startPortal();
  for (const cut of [9, 23])
    if (abs(t - cut) < 0.16) {
      const d = t - cut;
      group((wide ? 960 : X) - d * 11300, wide ? 540 : 960, 1, -0.28, () =>
        box(0, 0, (wide ? 2510 : 1870) * exp(-abs(d) * 17), 2400, 0, mint),
      );
    }
  if (t > 24.49 && t < 25.5) fx.vortex();
}
export function frame(ctx, time) {
  c = ctx;
  t = max(0, time);
  c.fillStyle = black;
  c.fillRect(0, 0, wide ? 1920 : 1080, wide ? 1080 : 1920);
  if (motion) return motionFrame();
  if (t < 3.5) opening();
  else if (t < 5 || t >= 27) brand();
  else if (t < 10) setup();
  else if (t < 25) walkthrough();
  else takeaway();
  for (const cut of [3.5, 5, 10, 25, 27]) {
    const f = (t - cut) / 0.18;
    if (abs(f) < 1)
      group(X + f * 1650, 960, 1, -0.28, () => box(0, 0, 1800 * (1 - abs(f)) ** 3, 2500, 0, mint));
  }
}
