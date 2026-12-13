// Draws the two non-character default pets, "Miso" (a cat) and "Ollie" (an owl),
// as SVG and renders each to the standard sprite sheet (4 frames x 5 moods, 256 px cells).
// Run: npm run pets   (redraws Pip too; uses Playwright's Chromium only as an SVG -> PNG renderer,
// and cwebp to store each sheet as a lossless WebP; see to-webp.mjs)
// The other seven pets (Boba … Axo) aren't drawn here: their sheets are copies of site/assets/pets,
// stored the same way (see to-webp.mjs).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { writeLosslessWebp } from './to-webp.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const S = 256;
const FRAMES = 4;
const MOODS = ['idle', 'happy', 'alert', 'annoyed', 'celebrate'];
const INK = '#1e1b2e';

// ---------- shared face parts and effects (same "language" as Pip) ----------

function eyes(kind, f, L, R, Y, cover) {
  switch (kind) {
    case 'blink':
      return `<path d="M${L - 9} ${Y} h18 M${R - 9} ${Y} h18" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`;
    case 'happy':
      return `<path d="M${L - 10} ${Y + 4} q10 -14 20 0 M${R - 10} ${Y + 4} q10 -14 20 0" stroke="${INK}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
    case 'wide':
      return `<circle cx="${L}" cy="${Y}" r="15" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="${R}" cy="${Y}" r="15" fill="#fff" stroke="${INK}" stroke-width="4"/>
        <circle cx="${L}" cy="${Y}" r="6" fill="${INK}"/><circle cx="${R}" cy="${Y}" r="6" fill="${INK}"/>`;
    case 'annoyed': {
      const look = f % 2 ? 3 : -3;
      return `<circle cx="${L + look}" cy="${Y + 3}" r="8" fill="${INK}"/><circle cx="${R + look}" cy="${Y + 3}" r="8" fill="${INK}"/>
        <path d="M${L - 14} ${Y - 6} h28 M${R - 14} ${Y - 6} h28" stroke="${cover}" stroke-width="10"/>
        <path d="M${L - 14} ${Y - 16} l26 6 M${R + 14} ${Y - 16} l-26 6" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>`;
    }
    default:
      return `<circle cx="${L}" cy="${Y}" r="9" fill="${INK}"/><circle cx="${R}" cy="${Y}" r="9" fill="${INK}"/>
        <circle cx="${L + 3}" cy="${Y - 3}" r="3" fill="#fff"/><circle cx="${R + 3}" cy="${Y - 3}" r="3" fill="#fff"/>`;
  }
}

const bang = (f) =>
  `<text x="214" y="${70 + (f % 2) * -6}" font-family="Arial Black, Arial, sans-serif" font-size="64" font-weight="900" fill="#f59e0b" stroke="${INK}" stroke-width="4" text-anchor="middle">!</text>`;
const puff = (f) =>
  `<g transform="translate(212 64) scale(${0.6 + (f % 2) * 0.25})" fill="#cbd5e1" stroke="${INK}" stroke-width="4"><circle r="14"/><circle cx="16" cy="-10" r="11"/><circle cx="20" cy="10" r="9"/></g>`;
const sparkles = (f) => {
  const sp = (x, y, r) =>
    `<path transform="translate(${x} ${y}) rotate(${f * 22}) scale(${r})" d="M0 -12 L3 -3 L12 0 L3 3 L0 12 L-3 3 L-12 0 L-3 -3 Z" fill="#facc15" stroke="${INK}" stroke-width="2"/>`;
  return sp(36, 60 + f * 4, 1.2) + sp(218, 50 + ((f + 2) % 4) * 4, 1) + sp(228, 150, 0.8) + sp(28, 160, 0.7);
};

/** How the whole body moves for each mood and frame. Each pet draws its own body on top of this. */
function pose(mood, f) {
  const p = { dy: 0, sx: 1, sy: 1, rot: 0, eye: 'open', mouth: 'soft', limbs: 'down', extra: '' };
  if (mood === 'idle') {
    p.sy = [1, 0.98, 0.96, 0.98][f]; p.sx = 2 - p.sy;
    p.eye = f === 2 ? 'blink' : 'open';
  }
  if (mood === 'happy') { p.dy = [0, -10, -16, -10][f]; p.eye = 'happy'; p.mouth = 'smile'; p.limbs = 'out'; }
  if (mood === 'alert') { p.eye = 'wide'; p.mouth = 'o'; p.rot = [-2, 2, -2, 2][f]; p.limbs = 'point'; p.extra = bang(f); }
  if (mood === 'annoyed') { p.eye = 'annoyed'; p.mouth = 'frown'; p.rot = [-3, 0, 3, 0][f]; p.limbs = 'crossed'; p.extra = puff(f); }
  if (mood === 'celebrate') { p.dy = [0, -22, -32, -16][f]; p.eye = 'happy'; p.mouth = 'big'; p.limbs = 'up'; p.extra = sparkles(f); }
  return p;
}

function wrap(p, body) {
  const shadow = 1 - Math.abs(p.dy) / 80;
  return `<g>
    <ellipse cx="128" cy="236" rx="${62 * shadow}" ry="${9 * shadow}" fill="${INK}" opacity="0.18"/>
    <g transform="translate(0 ${p.dy}) rotate(${p.rot} 128 220)">
      <g transform="translate(128 226) scale(${p.sx} ${p.sy}) translate(-128 -226)">${body}</g>
    </g>
    ${p.extra}
  </g>`;
}

// ---------- Miso: a round orange cat ----------

const CAT = { fur: '#fdba74', dark: '#f97316', belly: '#fff7ed' };

function catMouth(kind) {
  const nose = `<path d="M122 150 h12 l-6 7 z" fill="#fb7185" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`;
  switch (kind) {
    case 'smile': return nose + `<path d="M128 157 q-8 10 -16 2 M128 157 q8 10 16 2" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    case 'big': return nose + `<path d="M110 160 q18 28 36 0 z" fill="${INK}"/><path d="M119 170 q9 7 18 0" fill="#fb7185"/>`;
    case 'o': return nose + `<ellipse cx="128" cy="170" rx="8" ry="10" fill="${INK}"/>`;
    case 'frown': return nose + `<path d="M114 172 q14 -12 28 0" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    default: return nose + `<path d="M128 157 q-6 7 -12 2 M128 157 q6 7 12 2" stroke="${INK}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  }
}

function catPaw(x, y, angle) {
  return `<g transform="translate(${x} ${y}) rotate(${angle})"><rect x="-11" y="-38" width="22" height="42" rx="11" fill="${CAT.fur}" stroke="${INK}" stroke-width="4"/></g>`;
}

function catFrame(mood, f) {
  const p = pose(mood, f);
  const tailSwing = { idle: [0, 6, 10, 6], happy: [10, 20, 10, 0], alert: [-20, -20, -20, -20], annoyed: [-30, 10, -30, 10], celebrate: [20, 30, 20, 10] }[mood][f];
  const tail = `<g transform="rotate(${tailSwing} 196 206)"><path d="M196 206 C 236 200 240 150 222 128" stroke="${INK}" stroke-width="22" fill="none" stroke-linecap="round"/><path d="M196 206 C 236 200 240 150 222 128" stroke="${CAT.fur}" stroke-width="14" fill="none" stroke-linecap="round"/></g>`;
  let paws = [catPaw(70, 196, -160), catPaw(186, 196, 160)];
  if (p.limbs === 'out') paws = [catPaw(62, 178, -130 + f * 4), catPaw(194, 178, 130 - f * 4)];
  if (p.limbs === 'point') paws = [catPaw(70, 196, -160), catPaw(200, 158, 30 + [0, 12, 0, 12][f])];
  if (p.limbs === 'up') paws = [catPaw(58, 136, -40 - f * 6), catPaw(198, 136, 40 + f * 6)];
  const front = p.limbs === 'crossed' ? `<rect x="86" y="186" width="84" height="20" rx="10" fill="${CAT.fur}" stroke="${INK}" stroke-width="4"/>` : '';
  if (p.limbs === 'crossed') paws = [];
  const ear = (x, flip) => `<path d="M${x} 92 L${x + flip * 10} 40 L${x + flip * 52} 74 Z" fill="${CAT.fur}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><path d="M${x + flip * 8} 84 L${x + flip * 14} 56 L${x + flip * 38} 74 Z" fill="#fda4af"/>`;
  const earDown = p.eye === 'annoyed' ? 8 : 0;
  const body = `${tail}${paws.join('')}
    <g transform="translate(0 ${earDown})">${ear(62, 1)}${ear(194, -1)}</g>
    <path d="M128 64 C 200 64 216 124 214 170 C 212 216 178 230 128 230 C 78 230 44 216 42 170 C 40 124 56 64 128 64 Z" fill="${CAT.fur}" stroke="${INK}" stroke-width="6"/>
    <path d="M110 70 q6 14 0 24 M128 66 v26 M146 70 q-6 14 0 24" stroke="${CAT.dark}" stroke-width="6" fill="none" stroke-linecap="round"/>
    <ellipse cx="128" cy="200" rx="46" ry="26" fill="${CAT.belly}"/>
    <path d="M58 150 h-26 M60 160 l-24 8 M198 150 h26 M196 160 l24 8" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="80" cy="150" rx="11" ry="7" fill="#fb7185" opacity="0.55"/><ellipse cx="176" cy="150" rx="11" ry="7" fill="#fb7185" opacity="0.55"/>
    ${eyes(p.eye, f, 100, 156, 128, CAT.fur)}${catMouth(p.mouth)}${front}`;
  return wrap(p, body);
}

// ---------- Ollie: a small purple owl ----------

const OWL = { feather: '#a78bfa', dark: '#7c3aed', face: '#ede9fe', beak: '#fbbf24' };

function owlBeak(kind) {
  switch (kind) {
    case 'smile': return `<path d="M118 150 L138 150 L128 166 Z" fill="${OWL.beak}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M110 172 q18 10 36 0" stroke="${INK}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    case 'big': return `<path d="M116 148 L140 148 L128 160 Z" fill="${OWL.beak}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M118 164 L138 164 L128 180 Z" fill="${OWL.beak}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
    case 'o': return `<path d="M118 148 L138 148 L128 160 Z" fill="${OWL.beak}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><ellipse cx="128" cy="168" rx="6" ry="7" fill="${INK}"/>`;
    case 'frown': return `<path d="M118 152 L138 152 L128 168 Z" fill="${OWL.beak}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
    default: return `<path d="M118 150 L138 150 L128 166 Z" fill="${OWL.beak}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
  }
}

function wing(side, angle) {
  // side = -1 left, 1 right. Pivot at the shoulder.
  const x = 128 + side * 74;
  return `<g transform="translate(${x} 126) rotate(${angle})"><path d="M0 0 C ${side * 26} 20 ${side * 24} 70 ${side * 4} 88 C ${side * -10} 60 ${side * -10} 24 0 0 Z" fill="${OWL.dark}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/></g>`;
}

function owlFrame(mood, f) {
  const p = pose(mood, f);
  let wings = [wing(-1, 0), wing(1, 0)];
  if (p.limbs === 'out') wings = [wing(-1, 20 + f * 4), wing(1, -20 - f * 4)];
  if (p.limbs === 'point') wings = [wing(-1, 0), wing(1, -150 - [0, 10, 0, 10][f])];
  if (p.limbs === 'up') wings = [wing(-1, 150 + [0, 8, 16, 8][f]), wing(1, -150 - [0, 8, 16, 8][f])];
  const front = p.limbs === 'crossed' ? `<path d="M66 176 C 96 186 118 196 136 214 C 110 214 84 204 66 176 Z M190 176 C 160 186 138 196 120 214 C 146 214 172 204 190 176 Z" fill="${OWL.dark}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>` : '';
  if (p.limbs === 'crossed') wings = [];
  const tuft = p.eye === 'wide' ? -8 : p.eye === 'annoyed' ? 6 : 0;
  const body = `${wings.join('')}
    <path d="M70 ${76 + tuft} L60 ${36 + tuft} L102 62 Z M186 ${76 + tuft} L196 ${36 + tuft} L154 62 Z" fill="${OWL.feather}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
    <path d="M128 54 C 200 54 216 120 214 170 C 212 216 178 230 128 230 C 78 230 44 216 42 170 C 40 120 56 54 128 54 Z" fill="${OWL.feather}" stroke="${INK}" stroke-width="6"/>
    <path d="M100 196 q8 8 16 0 M120 206 q8 8 16 0 M140 196 q8 8 16 0" stroke="${OWL.dark}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <circle cx="98" cy="126" r="30" fill="${OWL.face}" stroke="${INK}" stroke-width="4"/><circle cx="158" cy="126" r="30" fill="${OWL.face}" stroke="${INK}" stroke-width="4"/>
    <path d="M108 228 v8 M118 228 v8 M138 228 v8 M148 228 v8" stroke="${OWL.beak}" stroke-width="6" stroke-linecap="round"/>
    ${eyes(p.eye, f, 98, 158, 126, OWL.face)}${owlBeak(p.mouth)}${front}`;
  return wrap(p, body);
}

// ---------- render ----------

function sheetSvg(frame) {
  const cells = [];
  MOODS.forEach((m, r) => {
    for (let f = 0; f < FRAMES; f++) cells.push(`<g transform="translate(${f * S} ${r * S})" clip-path="url(#cell)">${frame(m, f)}</g>`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S * FRAMES}" height="${S * MOODS.length}" viewBox="0 0 ${S * FRAMES} ${S * MOODS.length}"><defs><clipPath id="cell"><rect width="${S}" height="${S}"/></clipPath></defs>${cells.join('')}</svg>`;
}

// id: the selection id saved in settings. Built-in ids contain "_", which slug() never produces,
// so an imported "miso.png" (id "miso") can never collide with the built-in Miso. dir: folder in pets/.
const PETS = [
  { id: 'pop_miso', dir: 'miso', name: 'Miso', frame: catFrame },
  { id: 'pop_ollie', dir: 'ollie', name: 'Ollie', frame: owlFrame },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const pet of PETS) {
  const w = S * FRAMES, h = S * MOODS.length;
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<html><body style="margin:0;background:transparent">${sheetSvg(pet.frame)}</body></html>`);
  mkdirSync(`pets/${pet.dir}`, { recursive: true });
  writeLosslessWebp(await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } }), `pets/${pet.dir}/sprites.webp`);
  const manifest = {
    format: 1, id: pet.id, name: pet.name, author: 'pop_OUT', sheet: 'sprites.webp',
    frameWidth: S, frameHeight: S, frames: FRAMES, fps: 6,
    rows: { idle: 0, happy: 1, alert: 2, annoyed: 3, celebrate: 4 },
  };
  writeFileSync(`pets/${pet.dir}/pet.json`, JSON.stringify(manifest, null, 2) + '\n');
}
await browser.close();
console.log('Miso and Ollie written.');
