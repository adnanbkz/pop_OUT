// Makes the parts of the site that are copies of something else in the repository:
//   site/assets/player.js   the code that moves the pets, without its types, and the first pets' data and lines
//   site/assets/pets.js     pets/atlas/pets.json as a script, because a page opened from disk can't read JSON
//   site/privacy.html       the text of docs/PRIVACY.md, between the "policy" marks
//   site/404.html           the app's icon (design/icon/64x64.png), written inside: that page can't ask for files
//   site/assets/icon.png    the same icon, for the browser's tab
//   site/styles.css         the small drawings of the buttons (pets/atlas/icons.png), written inside
// Pictures, colours and letters are not copied: the pages use pets/atlas and design/ where they are
// (build-pages.mjs puts them inside the published folder).
//
//   node site/tests/sync.mjs    after changing any of those. static.spec.mjs fails if one was forgotten.
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const read = (path) => readFileSync(join(REPO, path), 'utf8').replaceAll('\r\n', '\n');

// ---------- The player ----------

// Node swaps every type for spaces, so that lines and columns stay the same. Take out the spaces
// that stand for a type, and leave the ones somebody wrote.
export function withoutTypes(source) {
  const bare = stripTypeScriptTypes(source);
  const blank = (c) => c === ' ' || c === '\n';
  let out = '';
  for (let i = 0; i < bare.length; ) {
    if (!blank(bare[i])) {
      out += bare[i++];
      continue;
    }
    let end = i;
    while (end < bare.length && blank(bare[end])) end++;
    const gone = [];
    for (let at = i; at < end; at++) if (source[at] !== bare[at]) gone.push(at);
    if (!gone.length) {
      out += bare.slice(i, end);
    } else {
      const before = bare.slice(i, gone[0]);
      const after = bare.slice(gone.at(-1) + 1, end);
      if (before.includes('\n')) out += before + after.replace(/^ +/, '');
      else if (after || !/[),;]/.test(bare[end] ?? '')) out += after || before;
    }
    i = end;
  }
  return `${out.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

const LANGS = ['en', 'es', 'zh', 'ar', 'fr'];
/** The pets that are on the page before anybody asks for the other ones. */
const FIRST = ['mofle', 'guardo', 'pip'];
/** What Mofle says on the page, and which voice has it. */
const SAYS = { hello: 'sunny', start: 'sunny', distracted: 'sunny', done: 'sunny', pat: 'sunny', feed: 'sunny', blocked: 'all', breakOver: 'all' };

// A classic script, not a module: browsers refuse modules in a page opened from disk.
// The comment above each type that went away goes with it.
const asScript = (path) => withoutTypes(read(path)).replace(/^export /gm, '').replace(/^\/\*\*.*\*\/\n\n/gm, '');

function playerScript() {
  const book = JSON.parse(read('pets/atlas/pets.json'));
  const first = { ...book, pets: book.pets.filter((p) => FIRST.includes(p.id)) };
  const lines = {};
  for (const lang of LANGS) {
    const voices = JSON.parse(read(`pets/voices/${lang}.json`));
    lines[lang] = Object.fromEntries(Object.entries(SAYS).map(([moment, voice]) => [moment, voices[voice][moment]]));
  }
  return `// Made by site/tests/sync.mjs. Change the originals: pets/player.ts, desktop/src/shared/pixel.ts,
// pets/atlas/pets.json and pets/voices.

${asScript('pets/player.ts')}
${asScript('desktop/src/shared/pixel.ts')}
/** The pets the page starts with, so that it doesn't wait for all ${book.pets.length} (pets.js). */
const FIRST_BOOK = ${JSON.stringify(first)};

/** What Mofle says, by language and moment. */
const FIRST_VOICE = {
${LANGS.map((lang) => `${lang}: ${JSON.stringify(lines[lang])}`).join(',\n')}
};
`;
}

function petsScript() {
  const { pets, ...rest } = JSON.parse(read('pets/atlas/pets.json'));
  const head = JSON.stringify(rest).slice(0, -1);
  return `// Made by site/tests/sync.mjs from pets/atlas/pets.json: change that one.
const PET_BOOK = ${head},"pets":[
${pets.map((p) => JSON.stringify(p)).join(',\n')}
]};
`;
}

// ---------- The policy ----------

const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function inline(text) {
  // Code and links are put aside while the rest is read, so that a "*" inside them stays a "*".
  const kept = [];
  const keep = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  // A link can have code inside, and then what was put aside has something else put aside in it.
  const back = (html) => html.replace(/\u0000(\d+)\u0000/g, (_, n) => back(kept[n]));
  const marked = escape(text)
    .replace(/`([^`]+)`/g, (_, code) => keep(`<code>${code}</code>`))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => keep(`<a href="${href}">${label}</a>`))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return back(marked);
}

// The bit of Markdown the policy uses: headings, paragraphs, links and lists inside lists.
export function policyHtml(markdown) {
  const seen = new Map();
  // The same ids GitHub gives, so the links inside the document work in both places.
  const idOf = (title) => {
    const slug = title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    return n ? `${slug}-${n}` : slug;
  };
  const out = [];
  const open = []; // How far in each open list is.
  const closeTo = (depth) => {
    while (open.length > depth) {
      open.pop();
      out.push('</li></ul>');
    }
  };
  const articles = markdown.split(/^---$/m);
  const langs = ['en', 'es'];
  if (articles.length !== langs.length) throw new Error('docs/PRIVACY.md must have the English text, a --- line and the Spanish text');
  articles.forEach((article, which) => {
    out.push(`<article id="${langs[which]}" lang="${langs[which]}" dir="ltr">`);
    for (const line of article.split('\n')) {
      if (!line.trim()) continue;
      const [, indent, dash, text] = line.match(/^( *)(- )?(.*)$/);
      const depth = indent.length / 2;
      const heading = text.match(/^(#+) (.*)$/);
      if (heading) {
        closeTo(0);
        const title = heading[2].replace(/[*`]/g, '');
        // One level down: the page has a title of its own.
        const level = heading[1].length + 1;
        out.push(`<h${level} id="${idOf(title)}">${inline(heading[2])}</h${level}>`);
      } else if (dash) {
        if (depth < open.length) {
          closeTo(depth + 1);
          out.push('</li>');
        } else {
          open.push(depth);
          out.push('<ul>');
        }
        out.push(`<li>${inline(text)}`);
      } else {
        // A paragraph that goes on inside a list item, or one of its own.
        closeTo(depth);
        out.push(`<p>${inline(text)}</p>`);
      }
    }
    closeTo(0);
    out.push('</article>');
  });
  return out.join('\n');
}

// A file with a picture written inside, as text.
function withPicture(path, place, picture) {
  const text = read(path);
  if (!place.test(text)) throw new Error(`${path} has no place for ${picture}`);
  return text.replace(place, (_, start) => start + readFileSync(join(REPO, picture)).toString('base64'));
}

const MARKS = /(<!-- policy: from docs\/PRIVACY\.md, by site\/tests\/sync\.mjs -->\n)[\s\S]*?(<!-- end of policy -->)/;

function privacyPage() {
  const page = read('site/privacy.html');
  if (!MARKS.test(page)) throw new Error('site/privacy.html has lost its policy marks');
  return page.replace(MARKS, (_, from, to) => `${from}${policyHtml(read('docs/PRIVACY.md'))}\n${to}`);
}

/** Every copy as it should be: [path, text]. */
export function copies() {
  return [
    ['site/assets/player.js', playerScript()],
    ['site/assets/pets.js', petsScript()],
    ['site/privacy.html', privacyPage()],
    ['site/404.html', withPicture('site/404.html', /(src="data:image\/png;base64,)[^"]*/, 'design/icon/64x64.png')],
    ['site/styles.css', withPicture('site/styles.css', /(--icons: url\("data:image\/png;base64,)[^"]*/, 'pets/atlas/icons.png')],
    ['site/assets/icon.png', readFileSync(join(REPO, 'design/icon/64x64.png'))],
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [path, text] of copies()) {
    writeFileSync(join(REPO, path), text);
    console.log(`${path}: ${(text.length / 1024).toFixed(0)} KB`);
  }
}
