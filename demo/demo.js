// The demo: a session that goes 60 times faster, to see what the pet does when you drift and when
// you come back. common.js has what it shares with the site: language, places and pets.

const $ = (id) => document.getElementById(id);
const frame = document.querySelector('.demo-frame');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const sessionButton = $('session-action');
const timer = $('timer');
const meter = $('meter');
const timerSummary = $('timer-summary');
const caption = $('caption');
const simStatus = $('sim-status');
const speech = $('pet-speech');
const host = $('host');
const pip = $('pip');
// The extension's first pet.
const pet = new Companion(pip, PETS.find((p) => p.id === 'pip'));

const goalMs = 25 * 60_000;
// The demo runs 60 times faster than real time (labelled "Demo time ×60"), so the 25-minute goal
// takes 25 seconds and visitors see the same 25/50/75% milestones and goal as the extension.
const SPEED = 60;
// Real time between clock updates while it runs (15 demo seconds). Nothing ticks when it's stopped.
const TICK_MS = 250;
let locale = detectLang();
let scenario = 'focus';
let running = false;
let storedMs = 0;
let activeSince = null;
let tick;
let completed = false;
let lastMilestone = 0; // 0..3, the last quarter of the goal celebrated, like the extension
let milestone = null; // { percent, leftMin } while a milestone message is showing
let milestoneTimer;
let stageSeen = false;

function elapsed() {
  const activeMs = activeSince === null ? 0 : (performance.now() - activeSince) * SPEED;
  return Math.min(goalMs, storedMs + activeMs);
}

function clearMilestone() {
  clearTimeout(milestoneTimer);
  milestone = null;
}

// Every 25% of the goal Pip cheers, as the extension does (shared/engine.ts). The extension's
// cheer stays 5 seconds; here it stays 3, since a quarter of the demo goal takes only about 6.
function checkMilestone(currentMs) {
  const reached = Math.floor((currentMs / goalMs) * 4);
  if (reached <= lastMilestone || reached > 3) return;
  lastMilestone = reached;
  milestone = { percent: reached * 25, leftMin: Math.ceil((goalMs - currentMs) / 60_000) };
  render();
  clearTimeout(milestoneTimer);
  milestoneTimer = setTimeout(() => {
    milestone = null;
    render();
  }, 3000);
}

function restart() {
  storedMs = 0;
  completed = false;
  lastMilestone = 0;
  clearMilestone();
}

function stopCounting() {
  storedMs = elapsed();
  activeSince = null;
  clearTimeout(tick);
}

function updateTimer() {
  const currentMs = elapsed();
  const totalSeconds = Math.floor(currentMs / 1000);
  const displayed = clockText(totalSeconds);
  timer.firstChild.nodeValue = displayed;
  meter.style.setProperty('--done', currentMs / goalMs);
  timerSummary.textContent = `${text[locale].focusTime} ${displayed} / 25:00`;

  if (currentMs === goalMs && !completed) {
    stopCounting();
    completed = true;
    clearMilestone();
    render();
  } else if (activeSince !== null) {
    checkMilestone(currentMs);
  }

  if (activeSince !== null) {
    tick = setTimeout(updateTimer, TICK_MS);
  }
}

// The clock only moves while a session runs on a site in the preset, the tab is visible and the
// scene is on screen; otherwise no timer is scheduled at all.
function syncTimer() {
  stopCounting();
  if (running && !completed && scenario !== 'drift' && stageSeen) {
    activeSince = performance.now();
  }
  updateTimer();
}

// What Pip does in each mood: calm (and working while the session runs), calling when you drift,
// happy when you're back or at a quarter of the goal, celebrating at the end.
function act(mood) {
  const doing = `${mood} ${running}`;
  if (pip.dataset.doing === doing) return;
  pip.dataset.doing = doing;
  pip.dataset.mood = mood;
  if (mood === 'idle') pet.rest(running ? 'work' : 'idle');
  else if (mood === 'celebrate') {
    pet.rest('idle');
    pet.does('celebrate', 2);
  } else pet.keeps(mood === 'alert' ? 'tap' : 'cheer');
}

function render() {
  const copy = text[locale];
  frame.dataset.scenario = scenario;
  sessionButton.textContent = completed ? copy.again : running ? copy.reset : copy.start;
  const captionKey = running ? scenario + 'Hint' : 'initial';
  const cheer = milestone && copy.milestone.replace('{percent}', milestone.percent).replace('{leftMin}', milestone.leftMin);
  // The caption is the page's live region, so milestones are read out too.
  const nextCaption = completed ? copy.done : cheer || copy[captionKey];
  if (caption.textContent !== nextCaption) caption.textContent = nextCaption;
  simStatus.textContent = completed ? copy.done : copy[scenario];
  speech.textContent = completed ? copy.doneSpeech : cheer || copy[scenario + 'Speech'];
  host.textContent = scenario === 'drift' ? copy.driftHost : copy.projectHost;
  for (const page of document.querySelectorAll('[data-site]')) page.hidden = (page.dataset.site === 'drift') !== (scenario === 'drift');
  act(completed ? 'celebrate' : cheer ? 'happy' : running ? { focus: 'idle', drift: 'alert', return: 'happy' }[scenario] : 'idle');
  for (const button of modeButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === scenario));
  }
}

sessionButton.addEventListener('click', () => {
  stopCounting();
  // Start, or reset; after the goal the same button starts a new round.
  running = completed ? true : !running;
  scenario = 'focus';
  restart();
  render();
  syncTimer();
  if (running && matchMedia('(max-width: 1023px)').matches) {
    frame.scrollIntoView({ block: 'nearest' });
  }
});

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    if (completed) restart();
    clearMilestone();
    running = true;
    scenario = button.dataset.mode;
    render();
    syncTimer();
  });
}

function applyLocale(lang) {
  locale = lang;
  const copy = text[locale];
  showLang(locale);
  document.title = copy.title;
  document.querySelector('meta[name="description"]').setAttribute('content', copy.metaDesc);
  for (const element of document.querySelectorAll('[data-copy]')) element.textContent = copy[element.dataset.copy];
  for (const element of document.querySelectorAll('[data-label]')) element.setAttribute('aria-label', copy[element.dataset.label]);
  // The scene keeps its left-to-right layout; its texts follow the language's direction.
  for (const element of document.querySelectorAll('[data-turn]')) element.dir = document.documentElement.dir;
  // Links back to the site carry the language, even where pages can't share storage (file://).
  for (const link of document.querySelectorAll('a[data-site-link]')) {
    const [path, hash] = link.getAttribute('href').split('#');
    link.setAttribute('href', `${path.split('?')[0]}?lang=${locale}${hash ? `#${hash}` : ''}`);
  }
  render();
  syncTimer();
}

$('move').addEventListener('click', () => {
  const { dataset } = document.documentElement;
  dataset.theme = PLACES[(PLACES.indexOf(dataset.theme) + 1) % PLACES.length];
});

fitPixels();
initLangButtons(applyLocale);
applyLocale(locale);
whileSeen($('stage'), (seen) => {
  stageSeen = seen;
  syncTimer();
});
