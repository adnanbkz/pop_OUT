// What the site and the demo share: the language, the place, and pets that rest when nobody looks.
// Classic scripts on purpose: these pages also work opened from disk, where modules don't load.

const LANG_KEY = 'popout.lang';
const LANGS = ['en', 'es', 'zh', 'ar', 'fr'];
const PLACES = ['paper', 'obsidian', 'forest', 'sakura', 'butter', 'matcha'];
/** The folder of the pets' pictures, seen from this file: the site and the demo are at different depths. */
const ART = new URL('../pets/atlas', document.currentScript.src).href;

// ---------- Language ----------

// First match wins: a ?lang= in the link, then what the visitor picked here before, then the
// languages of their browser in order, then English.
function detectLang() {
  let saved = null;
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    // Storage is blocked (a private window, some browsers from disk): go on without it.
  }
  const fromLink = new URLSearchParams(location.search).get('lang');
  // Some browsers give an empty list; navigator.language still says something then.
  for (const tag of [fromLink, saved, ...(navigator.languages ?? []), navigator.language]) {
    // "es-MX" is Spanish, but "arn" (Mapudungun) isn't Arabic: compare the whole first part.
    const lang = String(tag ?? '').toLowerCase().split(/[-_]/)[0];
    if (LANGS.includes(lang)) return lang;
  }
  return 'en';
}

/** Keeps the choice for the next visit, and takes ?lang= out of the address so a reload obeys it too. */
function rememberLang(lang) {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Storage is blocked: the choice lasts until the page closes.
  }
  const url = new URL(location.href);
  if (!url.searchParams.has('lang')) return;
  url.searchParams.delete('lang');
  try {
    history.replaceState(null, '', url);
  } catch {
    // Some browsers refuse this from disk. Nothing depends on it.
  }
}

/** Marks the button of the language in use and calls `choose` when another one is pressed. */
function initLangButtons(choose) {
  for (const button of document.querySelectorAll('.lang-btn')) {
    button.addEventListener('click', () => {
      choose(button.dataset.lang);
      rememberLang(button.dataset.lang);
    });
  }
}

function showLang(lang) {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  for (const button of document.querySelectorAll('.lang-btn')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
}

/** "{min} left" with its values. */
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');

/** 65 → "01:05" */
const clockText = (seconds) => [seconds / 60, seconds % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');

// ---------- Working only while somebody looks ----------

/** Less motion, as asked in the system's settings. */
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Tells whether the element can be seen: it is on screen and the tab is in front. */
function whileSeen(el, change) {
  let near = false;
  let seen = false;
  const check = () => {
    const now = near && !document.hidden;
    if (now === seen) return;
    seen = now;
    change(seen);
  };
  new IntersectionObserver((entries) => {
    near = entries.at(-1).isIntersecting;
    check();
  }).observe(el);
  document.addEventListener('visibilitychange', check);
}

/** Calls `ready` once, a bit before the element comes on screen. */
function whenNear(el, ready) {
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    watcher.disconnect();
    ready();
  }, { rootMargin: '500px' });
  watcher.observe(el);
}

// ---------- Pets ----------

const PETS = petsFromBook(FIRST_BOOK, ART);
/** The pet of the page until the visitor picks another one. */
const MAIN_PET = PETS.find((p) => p.id === 'pip');

/** One pet of the page. It freezes off screen, and with less motion it only changes its pose. */
class Companion {
  constructor(el, pet = MAIN_PET, base = 'idle') {
    this.el = el;
    this.pet = pet;
    this.base = base;
    this.player = new PetPlayer(el);
    this.player.hold(true);
    whileSeen(el, (seen) => {
      this.player.hold(!seen);
      if (seen && !this.player.playing) this.rest();
    });
  }

  /** What it does when nothing happens. */
  rest(base = this.base) {
    this.base = base;
    clearTimeout(this.pose);
    if (calm.matches) this.player.play(this.pet, base, { still: true });
    else this.player.live(this.pet, base);
  }

  /** Does something once and goes back to its things. */
  does(clip, times = 1) {
    clearTimeout(this.pose);
    if (calm.matches) {
      this.player.play(this.pet, clip, { still: true });
      this.pose = setTimeout(() => this.rest(), 1500);
    } else {
      this.player.live(this.pet, this.base);
      this.player.play(this.pet, clip, { back: true, times });
    }
  }

  /** Goes on doing something until told otherwise. */
  keeps(clip) {
    clearTimeout(this.pose);
    this.player.play(this.pet, clip, { still: calm.matches });
  }

  become(pet) {
    this.pet = pet;
    if (this.player.playing) this.rest();
  }
}

/** Hearts over a pet that has been petted. */
function hearts(box) {
  if (calm.matches) return;
  box.querySelectorAll('.heart').forEach((heart) => heart.remove());
  for (const x of [22, 44, 66]) {
    const heart = document.createElement('i');
    heart.className = 'i big heart';
    heart.style.cssText = `--n: 24; left: ${x}%`;
    heart.addEventListener('animationend', () => heart.remove());
    box.append(heart);
  }
}
