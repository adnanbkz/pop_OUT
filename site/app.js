// The page itself: its language, its place, the first screen, the downloads and the pets that only
// keep you company. The working examples are in scene.js, day.js and shelf.js.

let currentLang = detectLang();
/** The pet that goes with the visitor through the page. Pip, until they pick another one. */
let myPet = MAIN_PET;

const $ = (id) => document.getElementById(id);
const tr = (key, values = {}) => fill(I18N[currentLang][key], values);

/** One of the things Pip says at a moment, never the same one twice in a row. */
const lastSaid = {};
function line(moment, values = {}) {
  const lines = FIRST_VOICE[currentLang][moment];
  lastSaid[moment] = ((lastSaid[moment] ?? -1) + 1) % lines.length;
  return fill(lines[lastSaid[moment]], values);
}

/** The other scripts add here what they have to write again in another language. */
const onLang = [];

function applyLanguage(lang) {
  currentLang = lang;
  showLang(lang);
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = tr(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', tr(el.dataset.i18nLabel));
  for (const el of document.querySelectorAll('[data-i18n-hint]')) el.placeholder = tr(el.dataset.i18nHint);
  for (const el of document.querySelectorAll('[data-turn]')) el.dir = document.documentElement.dir;
  for (const a of document.querySelectorAll('a[data-demo-link]')) a.href = `../demo/index.html?lang=${lang}`;
  // The policy is in English and Spanish.
  for (const a of document.querySelectorAll('a[data-privacy-link]')) a.href = lang === 'es' ? 'privacy.html#es' : 'privacy.html';
  document.title = tr('metaTitle');
  document.querySelector('meta[name="description"]').content = tr('metaDesc');
  markPlatform();
  for (const again of onLang) again();
}

// ---------- Places ----------

function goTo(place) {
  const root = document.documentElement;
  root.dataset.theme = place;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bar').trim();
  for (const radio of document.querySelectorAll('input[name="place"]')) radio.checked = radio.value === place;
}

// ---------- Downloads ----------

// Read from the browser, used to put the right download first, and never kept or sent.
function detectPlatform() {
  const ua = navigator.userAgent || '';
  const hint = (navigator.userAgentData?.platform || '').toLowerCase();
  if (hint === 'android' || /android/i.test(ua)) return 'android';
  // iPads say they are a Mac, but Macs have no touch screen.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (hint === 'windows' || (!hint && /windows/i.test(ua))) return 'windows';
  if (hint === 'macos' || (!hint && /macintosh|mac os x/i.test(ua))) return 'mac';
  if (hint === 'chrome os' || (!hint && /cros/i.test(ua))) return 'chromeos';
  if (hint === 'linux' || (!hint && /linux/i.test(ua))) return 'linux';
  return 'other';
}

// Windows and Linux have their app, and any other computer the browser extension. Macs too: a browser
// says "Intel" on all of them, so the page can't tell the ones that run the app, and a note says which.
// The phone apps aren't out, so phones get a note and a button to send the page to a computer.
function markPlatform(platform = detectPlatform()) {
  const phone = platform === 'android' || platform === 'ios';
  const pick = phone ? null : ['windows', 'linux'].includes(platform) ? platform : 'browser';
  for (const tile of document.querySelectorAll('[data-platform]')) {
    const mine = tile.dataset.platform === pick;
    tile.classList.toggle('recommended', mine);
    tile.querySelector('.btn')?.classList.toggle('main', mine);
    if (mine) $('platformHint').after(tile);
  }
  $('heroDownload').textContent = phone ? tr('navDownload') : pick === 'browser' ? tr('heroBrowser') : tr('heroDownload', { system: { windows: 'Windows', linux: 'Linux' }[pick] });
  const hint = phone ? 'hintMobile' : platform === 'mac' ? 'hintMac' : '';
  $('platformHint').hidden = !hint;
  $('platformHintText').textContent = hint && tr(hint);
  $('shareBtn').hidden = !(phone && typeof navigator.share === 'function');
}

// Opens the phone's own share menu. The page sends nothing.
function sharePage() {
  const url = document.querySelector('link[rel="canonical"]').href;
  navigator.share({ title: 'pop_OUT', text: tr('metaDesc'), url }).catch(() => {
    // Closing the menu is not an error.
  });
}

// ---------- The pets that keep you company ----------

const petIn = (id) => $(id).querySelector('.pet') ?? $(id);

const hero = new Companion(petIn('heroPet'));
$('heroPet').addEventListener('click', () => {
  hero.does('pat', 2);
  hearts($('heroPet'));
  $('heroSays').textContent = line('pat');
});
onLang.push(() => { $('heroSays').textContent = line('hello'); });

const guardian = new Companion($('privacyPet'), PETS.find((p) => p.id === 'guardo'));
const company = [hero, new Companion($('downloadPet'), MAIN_PET, 'point'), new Companion($('faqPet'), MAIN_PET, 'sit'), new Companion($('footPet'), MAIN_PET, 'wave')];

/** Every Pip of the page makes room for the pet the visitor picked. */
function takeAlong(pet) {
  myPet = pet;
  for (const companion of company) companion.become(pet);
}

// ---------- Start ----------

fitPixels();
initLangButtons(applyLanguage);
$('shareBtn').addEventListener('click', sharePage);
for (const radio of document.querySelectorAll('input[name="place"]')) radio.addEventListener('change', () => goTo(radio.value));
goTo(document.documentElement.dataset.theme);
// After the other scripts have added theirs to onLang.
document.addEventListener('DOMContentLoaded', () => applyLanguage(currentLang));
