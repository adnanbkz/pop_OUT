// Alternate choreography for the same walkthrough. All timing is in seconds.
import { wide } from './format.mjs';
import { loadImage, Path2D } from '@napi-rs/canvas';
import { material, shape, rand } from './type.mjs';

const { PI, sin, cos, abs, min, max, floor, exp } = Math;
const X = 540,
  Y = 960,
  mint = '#5de7d3',
  white = '#faf9f6',
  black = '#060609',
  gold = '#fbbf24',
  coral = '#ff8d78';
const colors = [mint, coral, gold, '#ad9dff', white];
const tiles = [
  'byte',
  'study',
  'miso',
  'running',
  'axo',
  'Google Docs',
  'nori',
  'stopped',
  'pip',
  'kuma',
  'study',
  'back',
  'ollie',
  'YouTube',
  'miso',
  'running',
  'kero',
  'byte',
  'study',
  'pip',
  'miso',
];
const pets = ['miso', 'pip', 'kero', 'axo', 'byte', 'nori', 'kuma', 'ollie'];
const glyphs = [...'pop_OUT'].map((letter, i) => {
  const g = shape(letter);
  return { letter, ...g, face: material(letter, Math.round(2 * g.w), i) };
});
const span = glyphs.reduce((sum, g) => sum + g.w, 60);
const chrome = material('The lost skill', 1050, 0);
const surfaces = [9, 7, 8].map((i) => material('time counts.', 1350, i));
const clockFace = new Path2D('M0 -55 A55 55 0 1 1 -0.01 -55 M0 -32 V0 L24 14');
const check = new Path2D('M-42 -2 L-12 30 L45 -33');
const page = new Path2D('M-34 -47 H34 V47 H-34 Z M-12 -17 H13 M-12 5 H13 M-12 26 H4');
const keys = ['running', 'stopped', 'back'];
export async function prepare(art) {
  art.hero = await loadImage('pip.webp');
  for (const name of pets)
    if (!art[name]) art[name] = await loadImage('../extension/pets/' + name + '/sprites.webp');
  for (const name of keys) art[name] = await loadImage('out/session/' + name + '.png');
}
export function choreography({ c, t, group, pet, picture, box, glow, rise, ease, spring, text, art }) {
  function surface(face, x, y, w) {
    const scale = w / (face.width - 110);
    c.drawImage(
      face,
      x - (face.width * scale) / 2,
      y - (face.height * scale) / 2,
      face.width * scale,
      face.height * scale,
    );
  }
  function headline(word, y, w, color, at) {
    // Wipe on in staggered vertical bands, with short, springy arrivals.
    const h = (shape(word).h * w) / shape(word).w;
    const sign = color === white ? -1 : 1;
    if (t >= at + 0.48) {
      text(word, X, y, w, color);
      return;
    }
    if (t < at) return;
    for (let i = 0; i < 6; i++) {
      const index = sign < 0 ? i : 5 - i;
      const start = at + 0.016 * index;
      const p = rise(start, 0.34);
      const bump = sin(p * PI) * 0.035;
      if (p === 0) continue;
      c.save();
      box(X + ((i - 2.5) * w) / 6, y, w / 6 + 1, h + 20, 0);
      c.clip();
      group(X, y + sign * (1 - p) * (h + 28), 1 + bump, 0, () => text(word, 0, 0, w, color));
      c.restore();
    }
  }
  function firstLine() {
    const k = rise(-0.08, 0.58),
      finish = ease(0.52, 0.36);
    group(0, -186, 1 + 0.32 * (1 - k), -0.1 * (1 - k), () => {
      text('The lost skill', 0, 0, 662);
      if (finish < 1) group(0, 0, 1, 0, () => surface(chrome, 0, 0, 662), 1 - finish);
    });
  }
  function lockup(y, width, enter) {
    const end = t >= 27;
    const settle = ease(enter + (end ? 1.09 : 0.72), 0.31);
    group(X, y, width / span, 0, () => {
      let left = -span / 2;
      glyphs.forEach((g, i) => {
        const start = enter + i * (end ? 0.05 : 0.024);
        const p = rise(start, end ? 0.42 : 0.335),
          q = 1 - p;
        const x = left + g.w / 2;
        left += g.w + 10;
        const a = i * 2.39 + 0.38;
        group(
          x + q * 702 * cos(a),
          g.y + 80 + q * 1120 * sin(a),
          1 + 0.8 * q,
          2.7 * q * sin(i * 3 + 0.4),
          () => {
            c.scale(0.34 + 0.66 * p, 1);
            if (settle < 1) surface(g.face, 0, 0, g.w);
            group(0, 0, 1, 0, () => text(g.letter, 0, 0, g.w, i === 3 ? mint : white), settle);
          },
          min(1, p * 2),
        );
      });
    });
  }
  function wallTile(i) {
    const name = tiles[i % tiles.length],
      mascot = pets.includes(name),
      app = name === 'Google Docs' || name === 'YouTube';
    box(0, 0, 365, 293, 33, mascot ? colors[i % 5] : app ? '#22252d' : '#111827', '#ffffff35');
    c.clip();
    if (mascot) {
      if (name === 'pip') picture('hero', 0, 20 + 10 * cos(t * 9), 288);
      else pet(0, 6 + 12 * sin(t * 9 + i), 277, 1 + (floor(t * 2 + i) % 2), name);
    } else if (app) picture(name, 0, 0, 197);
    else picture(name, 0, 34 + 63 * sin(4 * t + i), 384);
  }
  function wall(opening, brand) {
    const cx = wide ? 960 : X,
      cy = wide ? 540 : Y;
    const appear = ease(2.84, 0.39),
      zoom = ease(3.38, 0.33);
    if (appear < 1) {
      for (const side of [-1, 1]) {
        group(cx, cy + side * appear * 1050, 1 + 0.1 * appear, side * appear * 0.08, () => {
          box(0, side * 610, wide ? 2400 : 1500, 1221, 0);
          c.clip();
          group(-cx, -cy, 1, 0, opening);
        });
      }
    }
    group(
      cx,
      cy,
      (0.035 + 0.965 * appear) * (1 + zoom * 1.8),
      -0.2 + 0.22 * appear + 0.11 * zoom,
      () => {
        for (let j = 0; j < 7; j++)
          for (let i = wide ? -2 : -1; i <= (wide ? 4 : 3); i++) {
            const id = wide ? (j * 7 + i + 2) % tiles.length : j * 3 + ((i + 3) % 3);
            const drift = (t - 3.39) * (j % 2 ? -1 : 1) * 394;
            group((i - 1) * 385 + drift, (j - 3) * 313, 1, 0.39 * (1 - appear) * sin(id * 14), () =>
              wallTile(id),
            );
          }
      },
      1 - ease(3.39, 0.31),
    );
    if (t >= 3.44) group(0, 0, 1, 0, brand, rise(3.44, 0.22));
  }
  function orb(x, y, r, col, w) {
    c.beginPath();
    c.arc(x, y, r, 0, PI * 2);
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  }
  function clockDive() {
    const zoom = ease(4.67, 0.445);
    const alpha = 1 - ease(4.98, 0.24);
    group(
      wide ? 1295 - 335 * zoom : X,
      wide ? 878 - 338 * zoom : 1543 - 583 * zoom,
      1 + 19 * zoom ** 3,
      0,
      () => {
        for (let i = 0; i < 3; i++) {
          group(
            (i - 1) * 201,
            0,
            0.72 * spring(4.04 + [0, 0.14, 0.07][i], 0.59),
            0.13 * (i - 1) * cos(t * 6),
            () => {
              const g = c.createLinearGradient(-57, -95, 54, 112);
              g.addColorStop(0, '#44444b');
              g.addColorStop(0.55, '#1c1c22');
              g.addColorStop(1, '#0e0e11');
              box(0, 8, 212, 212, 57, '#25272c');
              box(0, 0, 212, 212, 57, g, '#70717a', 3);
              c.lineWidth = 12;
              c.lineJoin = c.lineCap = 'round';
              c.strokeStyle = [gold, mint, coral][i];
              c.stroke([page, clockFace, check][i]);
            },
          );
        }
      },
      alpha,
    );
  }
  function vortex() {
    const u = (t - 24.49) / 1.01;
    for (let i = 0; i < 48; i++) {
      const p = min(1, max(0, 1.39 * u - 0.37 * rand(i)));
      const a = i * 2.39 + p * 6.4,
        r = (1200 + rand(i + 8) * 630) * (1 - p) ** 1.72;
      group(
        (wide ? 960 - 490 * p : X) + r * cos(a),
        (wide ? 540 : 960 - 265 * p) + r * sin(a),
        0.96 * (1 - p),
        a + PI / 2,
        () => {
          if (i % 3 === 0) wallTile(i);
          else if (i % 3 === 1) pet(0, 0, 302, 4, pets[i % pets.length]);
          else box(0, 0, 119, 25, 11, colors[i % 5]);
        },
      );
    }
  }
  // Concentric rings trace the click. The previous panel is clipped away inside them.
  function wave(x, y, at, color, oldPanel) {
    const p = rise(at, 0.68);
    if (p < 1) {
      c.save();
      c.beginPath();
      c.rect(-500, -600, 2300, 3300);
      c.moveTo(x + 1600 * p, y);
      c.arc(x, y, 1600 * p, 0, PI * 2);
      c.clip('evenodd');
      oldPanel();
      c.restore();
    }
    for (let i = 0; i < 3; i++) {
      const r = rise(at + i * 0.055, 0.73) * 1670;
      if (r <= 0 || r >= 1650) continue;
      group(
        x,
        y,
        1,
        0,
        () => {
          for (const [w, opacity] of [
            [85, 0.035],
            [44, 0.08],
            [20, 0.17],
            [i === 0 ? 10 : 4, 1],
          ]) {
            group(0, 0, 1, 0, () => orb(0, 0, r, w === 10 ? white : color, w), opacity);
          }
        },
        1 - ease(at + 0.31, 0.46),
      );
    }
  }
  function startPortal() {
    const k = ease(11.56, 0.43);
    group(
      wide ? 1412 - 452 * k : X,
      wide ? 806 - 266 * k : 1355 - k * 395,
      1,
      0,
      () => {
        for (let j = 0; j < 3; j++) {
          const s = max(0, min(1, k * 1.6 - 0.29 * j));
          if (s > 0)
            box(
              0,
              0,
              738 + ((wide ? 2700 : 1800) - 738) * s,
              109 + (wide ? 1650 : 2240) * s,
              54 + (wide ? 540 : 810) * s,
              [mint, white, black][j],
            );
        }
      },
      1 - ease(11.98, 0.19),
    );
  }
  // Reprise the original portrait titles on the approach to each click.
  function punch(first, second, at, w1, w2, color) {
    const k = rise(at, 0.35);
    group(X, 337, 0.92 + 0.21 * (1 - k), 0, () => {
      text(first, 0, -94, w1, white);
      const pop = spring(at + 0.065, 0.56);
      group(0, 96 + 48 * (1 - pop), pop, 0, () => text(second, 0, 0, w2, color));
    });
  }
  function lure() {
    // Lift the actual destination tab into the incoming pointer's path.
    const k = ease(12.55, 0.44) * (1 - ease(13.71, 0.29));
    if (!k) return;
    group(
      759 - 100 * k,
      625 + 21 * k,
      1 + 0.48 * k,
      -0.078 * k,
      () => {
        glow(0, 0, 240, coral, 0.25);
        box(0, 0, 414, 98, 25, '#23232a', coral, 3);
        picture('YouTube', -136, 0, 58);
        text('YouTube', 38, 0, 185, white);
        const b = spring(12.95, 0.49);
        group(185, -38, b, 0, () => {
          box(0, 0, 54, 54, 27, '#f53142');
          text('1', 0, 0, 14, white);
        });
      },
      min(1, k * 9),
    );
  }
  function fastEssay(ink) {
    // Letters arrive in short runs over the existing keyboard transients.
    const lines = [
      [10.37, 'I sat down to write.'],
      [11.24, 'The room was quiet.'],
      [12.11, 'I could hear the rain.'],
      [18.54, 'It never stopped.'],
      [19.38, 'And I kept going.'],
    ];
    const scroll = 116 * ease(18.32, 0.22) + 32 * ease(19.17, 0.21);
    c.save();
    box(0, 49, 840, 392, 0);
    c.clip();
    text('The Lost Skill', -135, -78 - scroll, 462, ink);
    for (const [i, [start, line]] of lines.entries()) {
      if (t < start) break;
      const duration = i < 3 ? 0.78 : 0.72;
      const n = min(line.length, 1 + floor(((t - start) * (line.length - 1)) / duration));
      const y = 20 + 75 * i - scroll;
      const str = line.slice(0, n);
      const glyph = shape(str, true);
      // Align every prefix at the same baseline, even before a descender appears.
      const scale = 27 / 190.5;
      text(str, -364 + glyph.x * scale, y + 15 + glyph.y * scale, glyph.w * scale, ink, true);
      if ((!lines[i + 1] || t < lines[i + 1][0]) && (n < line.length || t % 1 < 0.66))
        box(-362 + n * 27, y, 4, 50, 1, '#3176ef');
    }
    c.restore();
  }
  // The launch carousel advances one card per beat, then lands on Pip.
  function choosePet(click) {
    if (wide) {
      group(960, 158, 1 + 0.21 * (1 - rise(5, 0.33)), 0, () => {
        text('Choose your', -150, 0, 842, white);
        group(447, 0, spring(5.04, 0.55), 0, () => text('pet.', 0, 0, 267, mint));
      });
      group(960, 554, 0.78, 0, () => group(-X, -1050, 1, 0, () => petCards(click)));
    } else petCards(click);
  }
  function petCards(click) {
    const deck = ['kuma', 'miso', 'byte', 'axo', 'nori', 'kero', 'pip', 'ollie'];
    const swatches = [mint, gold, '#a9a2ff', '#ffad9d', '#74d9ff', '#fed77b', '#a89aff', white];
    const center = 1 + [5.39, 5.89, 6.39, 6.89, 7.39].reduce((n, at) => n + ease(at, 0.285), 0);
    const selected = t >= 8;
    const hit = exp(-9 * abs(t - 8));
    const enter = rise(5, 0.33);
    if (!wide)
      group(X, 402, 1 + 0.32 * (1 - enter), 0, () => {
        text('Choose your', 0, -110, 832, white);
        group(0, 106, spring(5.04, 0.55), 0, () => text('pet.', 0, 0, 396, mint));
      });
    glow(X, 1090, 680, swatches[Math.round(center)], 0.14);
    for (let i = wide ? -1 : 0; i < deck.length + (wide ? 1 : 0); i++) {
      const idx = (i + deck.length) % deck.length,
        name = deck[idx];
      const dx = i - center;
      if (abs(dx) > (wide ? 2.75 : 1.65)) continue;
      const p = max(0, 1 - abs(dx));
      const chosen = name === 'pip' && selected;
      const size = (0.94 + 0.49 * p) * spring(4.96, 0.68) * (1 - 0.065 * hit * p);
      group(X + 597 * dx, 1082 - 32 * p, size, dx * 0.115, () => {
        const focus = easeValue(p);
        box(0, 0, 440, 478, 76, '#16161a', '#ffffff22', 2);
        group(0, 0, 1, 0, () => box(0, 0, 440, 478, 76, swatches[idx]), focus);
        if (chosen) box(0, 0, 455, 493, 83, null, mint, 6);
        pet(0, -32 + 6 * sin(8 * t + i), 356, chosen ? 4 : p > 0.42 ? 1 : 0, name);
        group(0, 166, 1, 0, () => text(name.toUpperCase(), 0, 0, 25 * name.length, black, true), focus);
        if (chosen) {
          group(163, -181, spring(8, 0.5) * 0.8, 0, () => {
            box(0, 0, 117, 117, 59, black);
            c.lineWidth = 13;
            c.lineCap = 'round';
            c.lineJoin = 'round';
            c.strokeStyle = mint;
            c.stroke(check);
          });
        }
      });
    }
    const useY = wide ? 1537 : 1500;
    group(
      X,
      useY,
      1 - 0.09 * hit,
      0,
      () => {
        box(0, 0, 322, 102, 51, selected ? mint : white);
        text(selected ? 'In use' : 'Use', 0, 0, selected ? 147 : 93, black);
      },
      rise(5.1, 0.36),
    );
    click(X + 68, useY + 8, 8, 500, 164);
  }
  function easeValue(p) {
    return p * p * (3 - 2 * p);
  }
  function cardStack() {
    const fade = rise(9, 0.17) * (1 - ease(9.34, 0.46));
    if (fade <= 0) return;
    for (let i = 4; i > 0; i--) {
      const p = rise(9 + 0.018 * i, 0.26);
      group(
        X + sin(i * 4.3) * i * 23 * fade,
        1090 + 690 * (1 - p) + i * 24,
        p * 0.97,
        i * 0.055 * (i % 2 ? -1 : 1) * fade,
        () => {
          box(0, 0, 760, 886, 48, '#111722', '#5f6372', 3);
          c.clip();
          picture(i % 2 ? 'running' : 'study', 0, 0, 755);
        },
        fade,
      );
    }
  }
  // Compress the rest of the 25-minute session into one revolution.
  function goal() {
    const elapsed = ease(23, 1);
    // Hold each reading for all shutter samples, while the ring moves continuously.
    const frame = Math.min(30, Math.max(0, Math.round((t - 23) * 30)));
    const total = 7 + Math.round(1493 * easeValue(frame / 30));
    const digits = (n) => String(n).padStart(2, '0');
    const done = t >= 24;
    const pop = spring(24, 0.5);
    const grow = rise(22.94, 0.39);
    glow(X, 947, 775, mint, 0.14);
    group(X, 975 + (1 - grow) * 350, 0.65 + 0.35 * grow + 0.04 * sin(pop * PI), 0, () => {
      for (let i = 0; i < 60; i++) {
        group(0, 0, 1, (i * PI) / 30, () =>
          box(0, -409, 6, i % 5 ? 21 : 44, 3, i < elapsed * 60 ? mint : '#3e4b54'),
        );
      }
      orb(0, 0, 358, '#20343a', 4);
      c.beginPath();
      c.arc(0, 0, 358, -PI / 2, -PI / 2 + elapsed * 2 * PI);
      c.strokeStyle = mint;
      c.lineWidth = 9;
      c.stroke();
      pet(0, -132, 248, done ? 4 : 1);
      text(digits(floor(total / 60)) + ':' + digits(total % 60), 0, 73, 535, white, true);
      if (!done) text('FOCUS TIME', 0, 207, 265, mint, true);
      else group(0, 207, pop, 0, () => text('Goal reached!', 0, 0, 379, mint));
    });
    if (done)
      for (let i = 0; i < 38; i++) {
        const a = i * 2.39,
          r = 444 + rise(24, 0.77) * (220 + rand(i) * 516);
        group(X + cos(a) * r, 975 + sin(a) * r, 1 - ease(24.22, 0.61), a + 5 * t, () =>
          box(0, 0, 11, 38, 5, colors[i % 5]),
        );
      }
  }
  function payoff() {
    const local = (t - 25.18) / 0.46;
    const index = min(2, max(0, floor(local)));
    const u = local - index;
    headline('time counts.', 1335, 837, mint, 25.19);
    if (local < 0.22 || t > 26.88) return;
    const swipe = index ? rise(25.18 + 0.46 * index, 0.23) : rise(25.3, 0.28);
    group(
      X,
      1335,
      1,
      0,
      () => {
        if (index && swipe < 1) {
          c.save();
          box(490 * swipe, 0, 980 * (1 - swipe), 370, 0);
          c.clip();
          surface(surfaces[index - 1], 0, 0, 837);
          c.restore();
        }
        c.save();
        box(-490 + 490 * swipe, 0, 980 * swipe, 370, 0);
        c.clip();
        surface(surfaces[index], 0, 0, 837);
        c.restore();
        for (let i = 0; i < 27; i++) {
          const x = rand(i) * 910 - 455;
          const y = 134 + rand(i + 3) * 177 * u + 42 * rand(i + 4);
          group(
            x,
            y,
            rand(i + 1) * 0.52 + 0.22,
            i + u * 2,
            () => {
              if (!index) {
                for (let j = 0; j < 8; j++) {
                  c.rotate(PI / 4);
                  box(0, 16, 14, 24, 7, i % 2 ? white : coral);
                }
                box(0, 0, 16, 16, 8, gold);
              } else if (index === 1) box(0, 0, 24, 24, 12, '#72d6fc');
              else box(0, 0, 27, 16, 3, '#ccc8ba');
            },
            sin(u * PI),
          );
        }
      },
      1 - ease(26.56, 0.29),
    );
  }
  return {
    punch,
    lure,
    fastEssay,
    choosePet,
    cardStack,
    firstLine,
    headline,
    lockup,
    wall,
    clockDive,
    vortex,
    wave,
    startPortal,
    goal,
    payoff,
  };
}
