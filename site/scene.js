// The example screen: a window with a work tab and a videos tab, a clock and Mofle. The clock only
// moves on the work tab, and Mofle comes over when the videos are open, like in the app.

const GOAL = 25 * 60;
/** Where the pet stands when nothing happens and when it calls you, in % of the free width. */
const HOME = 88;
const CALLING = 34;

const scene = {
  tab: 'work',
  left: GOAL - 2,
  /** The videos count as work: "It's for the task". */
  allowed: false,
  /** Seconds left of the break. */
  rest: 0,
  /** What the bubble says, to say it again in another language. */
  said: null,
};
const stage = $('desktopStage');
const walker = $('desktopPet');
const actor = new Companion(petIn('desktopPetBtn'), MOFLE, 'work');
company.push(actor);

let sceneSeen = false;
let ticking;
let next; // The one thing that is about to happen: a walk that ends, a bubble that goes.
let withKeyboard = false;
/** Where the visitor left the pet, in % of the free width. */
let home = HOME;

document.addEventListener('keydown', () => { withKeyboard = true; }, true);
document.addEventListener('pointerdown', () => { withKeyboard = false; }, true);

const done = () => scene.left === 0;
const onTask = () => !done() && (scene.tab === 'work' || scene.allowed);
const later = (what, ms) => {
  clearTimeout(next);
  next = setTimeout(what, ms);
};

function drawScene() {
  const state = done() ? 'stateDone' : scene.rest ? 'stateBreak' : scene.tab === 'work' ? 'stateOn' : scene.allowed ? 'stateToo' : 'stateOff';
  $('simStatus').textContent = tr(state);
  $('simClock').dataset.state = state;
  $('simTimer').textContent = clockText(scene.rest || scene.left);
  $('simOf').textContent = tr('leftOf', { min: scene.rest ? 5 : GOAL / 60 });
  $('simMeter').style.setProperty('--done', 1 - scene.left / GOAL);
  // The report grows a word at a time. It was already begun, and a full page makes room for a new one.
  $('simWritten').style.setProperty('--words', done() ? 72 : (38 + GOAL - scene.left) % 73);
  $('simSkip').textContent = tr(done() ? 'again' : 'skip');
}

function tick() {
  if (scene.rest) {
    scene.rest = Math.max(0, scene.rest - 30);
    if (!scene.rest && scene.tab === 'videos') callBack('breakOver');
  } else if (onTask()) {
    scene.left -= 1;
    if (done()) celebrate();
  }
  drawScene();
  runClock();
}

/** One timer, and only when something counts down in front of somebody. */
function runClock() {
  clearTimeout(ticking);
  if (!sceneSeen || (!scene.rest && !onTask())) return;
  // Nobody wants to wait for a five-minute break here: it takes five seconds.
  ticking = setTimeout(tick, scene.rest ? 500 : 1000);
}

// ---------- What the pet does ----------

function say(text, { ask = false, stay = 2600 } = {}) {
  const hadFocus = $('petBubbleActions').contains(document.activeElement);
  scene.said = text;
  $('petBubbleText').textContent = text();
  $('petBubbleActions').hidden = !ask;
  $('petBubble').hidden = false;
  placeBubble();
  $('simAnnouncer').textContent = text();
  if (ask && withKeyboard) $('bubbleBackBtn').focus();
  else if (hadFocus) focusTab();
  if (!ask) later(hush, stay);
}

function hush() {
  if ($('petBubble').contains(document.activeElement)) focusTab();
  scene.said = null;
  $('petBubble').hidden = true;
}

const focusTab = () => stage.querySelector(`[data-open="${scene.tab}"]`).focus();

/** The bubble stays over the pet, but never leaves the screen of the example. */
function placeBubble() {
  const bubble = $('petBubble');
  if (bubble.hidden) return;
  bubble.style.setProperty('--shift', '0px');
  const room = stage.getBoundingClientRect();
  const box = bubble.getBoundingClientRect();
  const shift = Math.max(room.left + 8 - box.left, 0) + Math.min(room.right - 8 - box.right, 0);
  bubble.style.setProperty('--shift', `${Math.round(shift)}px`);
}

/** Runs to a spot and then does the next thing. */
function runTo(spot, arrive) {
  const from = parseFloat(walker.style.getPropertyValue('--x')) || 0;
  const moves = !calm.matches && Math.abs(spot - from) > 1;
  walker.style.setProperty('--x', spot);
  walker.classList.toggle('goes-left', spot < from);
  if (!moves) return arrive();
  walker.classList.add('runs');
  actor.keeps('run');
  later(() => {
    walker.classList.remove('runs', 'goes-left');
    arrive();
  }, 900);
}

function goHome() {
  runTo(home, () => {
    if (!done()) actor.rest('work');
  });
}

function callBack(moment) {
  hush();
  runTo(CALLING, () => {
    actor.keeps('tap');
    const values = () => ({ task: tr('task'), target: tr('videos'), leftMin: Math.ceil(scene.left / 60) });
    const which = lastSaid[moment] ?? -1;
    say(() => sameLine(moment, which, values()), { ask: true });
  });
}

/** The line after `which`, so that another language says the same one. */
function sameLine(moment, which, values) {
  lastSaid[moment] = which;
  return line(moment, values);
}

function celebrate() {
  hush();
  runTo(home, () => {
    actor.base = 'sit';
    actor.does('celebrate', 2);
    const which = lastSaid.done ?? -1;
    say(() => sameLine('done', which, { task: tr('task'), goalMin: 25 }), { stay: 5000 });
  });
}

// ---------- What the visitor does ----------

function showTab(tab) {
  scene.tab = tab;
  $('simWindow').dataset.tab = tab;
  $('simWindow').classList.remove('leaves');
  for (const button of stage.querySelectorAll('[data-open]')) button.setAttribute('aria-pressed', String(button.dataset.open === tab));
  for (const page of stage.querySelectorAll('[data-page]')) page.hidden = page.dataset.page !== tab;
}

function openTab(tab) {
  if (done()) startAgain();
  if (tab === scene.tab) return;
  const wasAsking = !$('petBubble').hidden && !$('petBubbleActions').hidden;
  showTab(tab);
  if (tab === 'work') {
    scene.rest = 0;
    hush();
    goHome();
    if (wasAsking) actor.base = 'work';
  } else if (!scene.allowed) {
    if (stage.dataset.block === 'shield') putAway();
    else callBack('distracted');
  }
  drawScene();
  runClock();
}

/** "Put it away": the videos are out of the way before they start. */
function putAway() {
  $('simWindow').classList.add('leaves');
  later(() => {
    showTab('work');
    if (withKeyboard) focusTab();
    actor.does('point', 2);
    const which = lastSaid.blocked ?? -1;
    say(() => sameLine('blocked', which, { target: tr('videos'), task: tr('task') }), { stay: 3600 });
    drawScene();
    runClock();
  }, calm.matches ? 0 : 500);
}

function startAgain() {
  scene.left = GOAL;
  scene.rest = 0;
  scene.allowed = false;
  hush();
  showTab('work');
  actor.rest('work');
  drawScene();
  runClock();
}

for (const button of stage.querySelectorAll('[data-open]')) button.addEventListener('click', () => openTab(button.dataset.open));
$('bubbleBackBtn').addEventListener('click', () => {
  showTab('work');
  hush();
  goHome();
  drawScene();
  runClock();
});
$('bubbleBreakBtn').addEventListener('click', () => {
  scene.rest = 5 * 60;
  say(() => tr('sayBreak'));
  actor.rest('sit');
  drawScene();
  runClock();
});
$('bubbleWorkBtn').addEventListener('click', () => {
  scene.allowed = true;
  say(() => tr('sayCounts', { target: tr('videos') }));
  goHomeAfter(1800);
  drawScene();
  runClock();
});
/** Lets the visitor read the bubble before the pet leaves. */
function goHomeAfter(ms) {
  actor.keeps('cheer');
  later(() => {
    hush();
    goHome();
  }, ms);
}
$('simSkip').addEventListener('click', () => {
  if (done()) return startAgain();
  showTab('work');
  scene.rest = 0;
  scene.left = 0;
  celebrate();
  drawScene();
  runClock();
});
for (const radio of document.querySelectorAll('input[name="block"]')) {
  radio.addEventListener('change', () => { stage.dataset.block = radio.value; });
}

// ---------- Petting and dragging ----------

let drag = null;
$('desktopPetBtn').addEventListener('pointerdown', (e) => {
  if (e.button) return;
  drag = { id: e.pointerId, x: e.clientX, from: parseFloat(walker.style.getPropertyValue('--x')), moved: false };
});
$('desktopPetBtn').addEventListener('pointermove', (e) => {
  if (drag?.id !== e.pointerId) return;
  const dx = e.clientX - drag.x;
  if (!drag.moved && Math.abs(dx) < 6) return;
  if (!drag.moved) {
    drag.moved = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    walker.classList.add('held');
    actor.keeps('drag');
  }
  const free = stage.clientWidth - walker.offsetWidth;
  walker.style.setProperty('--x', Math.min(100, Math.max(0, drag.from + (dx / free) * 100)));
  placeBubble();
});
function drop() {
  if (drag?.moved) {
    walker.classList.remove('held');
    home = parseFloat(walker.style.getPropertyValue('--x'));
    if (scene.said && !$('petBubbleActions').hidden) actor.keeps('tap');
    else {
      actor.base = done() ? 'sit' : 'work';
      actor.does('land');
    }
    // The click that follows is the end of the drag, not a pat.
    setTimeout(() => { drag = null; });
  } else {
    drag = null;
  }
}
$('desktopPetBtn').addEventListener('pointerup', drop);
$('desktopPetBtn').addEventListener('pointercancel', drop);
$('desktopPetBtn').addEventListener('click', () => {
  if (drag?.moved) return;
  hearts($('desktopPetBtn'));
  // While it is asking something, it goes on asking.
  if (scene.said && !$('petBubbleActions').hidden) return;
  if (walker.classList.contains('runs')) return;
  actor.does('pat', 2);
  const which = lastSaid.pat ?? -1;
  say(() => sameLine('pat', which));
});

// ---------- Start ----------

walker.style.setProperty('--x', HOME);
whileSeen(stage, (seen) => {
  sceneSeen = seen;
  runClock();
});
window.addEventListener('resize', placeBubble);
onLang.push(() => {
  drawScene();
  if (!scene.said) return;
  $('petBubbleText').textContent = scene.said();
  placeBubble();
});
