// Toolbar popup: start a session, or see how the current one is going.
// The 1-second refresh only runs while the popup is open.
import { creditableMs } from '../shared/engine';
import { applyI18n, presetLabel, t, tf, type Key } from '../shared/i18n';
import { incognitoTipKey } from '../shared/incognito';
import { spriteKeyframes, spriteStyle } from '../shared/pets';
import { clock, statusReason } from '../shared/reason';
import { dayKey, duration, lastDays, type Totals } from '../shared/stats';
import { dropOldTotals, getPet, getSession, getSettings } from '../shared/storage';
import type { Command, Mood, Session, Settings, Status } from '../shared/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let settings: Settings;
let session: Session | null = null;
/** The tab the popup was opened on, to tell a local file from a new tab in the reason line. */
let tabUrl = '';
let totals: Totals = {};

function send(cmd: Command): Promise<unknown> {
  return chrome.runtime.sendMessage(cmd);
}

function moodFor(s: Session | null): Mood {
  if (!s) return 'idle';
  if (s.done) return 'celebrate';
  if (s.status === 'distracted') return 'annoyed';
  if (s.status === 'focus') return 'happy';
  return 'idle';
}

let lastMood: Mood | null = null;
async function drawPet(): Promise<void> {
  const mood = moodFor(session);
  if (mood === lastMood) return;
  lastMood = mood;
  const pet = await getPet(settings.petId);
  $('pet').setAttribute('style', spriteStyle(pet.manifest, pet.sheetUrl, mood, 56));
}

function render(): void {
  const lang = settings.lang;
  const setup = $('setup');
  const showSetup = !session;
  if (showSetup && setup.hidden) {
    setup.hidden = false;
    // The form is revealed by script, so the HTML autofocus never applied. Focus the task
    // field each time the form appears (on open, and after Stop) so you can type right away.
    $('task').focus();
  } else if (!showSetup) {
    setup.hidden = true;
  }
  // Reaching the goal hides the timer's buttons. If one had the keyboard, hand it to "New session"
  // instead of letting it fall back to the page, where a keyboard user would have to start over.
  const running = $('running');
  const timerHadFocus = !running.hidden && running.contains(document.activeElement);
  running.hidden = !session || session.done;
  $('done').hidden = !session?.done;
  if (timerHadFocus && session?.done) $('newBtn').focus();

  const status = $('status');
  const reason = $('reason');
  if (!session) {
    status.textContent = '';
    status.className = 'status';
    reason.hidden = true;
  } else {
    const st: Status = session.status;
    status.textContent = session.done ? t(lang, 'doneTitle') : t(lang, `status_${st}` as Key);
    status.className = `status ${session.done ? 'focus' : st}`;
    // Why it says "Waiting" or "Off track", so the status never looks stuck.
    const why = statusReason(session, settings, tabUrl, Date.now());
    reason.hidden = !why;
    if (reason.textContent !== why) reason.textContent = why;
  }
  void drawPet();
  drawWeek();
  if (!session) return;

  if (session.done) {
    $('doneTask').textContent = `${session.task} · ${tf(lang, 'durationMin', { min: session.goalMin })}`;
    $('sumFocused').textContent = duration(session.focusedMs, lang);
    $('sumNudges').textContent = String(session.totalNudges);
    $('sumComebacks').textContent = String(session.comebacks ?? 0);
    return;
  }

  // Live time = banked time + time since the last background update, counted the same
  // way the background will (so time the computer spent asleep never shows up here).
  const live = session.focusedMs + creditableMs(session, Date.now());
  const goal = session.goalMin * 60_000;
  const clamped = Math.min(live, goal);
  $('runTask').textContent = session.task;
  $('time').textContent = clock(clamped);
  $('left').textContent = tf(lang, 'timeLeft', { time: clock(goal - clamped) });
  const arc = $('arc') as unknown as SVGCircleElement;
  arc.style.strokeDashoffset = String(276.46 * (1 - clamped / goal));
  arc.style.stroke = session.status === 'focus' ? 'var(--ok)' : session.status === 'distracted' ? 'var(--bad)' : 'var(--muted)';
  $('pauseBtn').textContent = session.status === 'paused' ? t(lang, 'resume') : t(lang, 'pause');

  // Off track on a site the preset forgot: one click adds it, instead of a trip to Settings.
  const site = session.status === 'distracted' ? session.currentHost : '';
  const addSite = $('addSite');
  // Once the site is added the button hides itself: keep the keyboard on the next button.
  if (!site && !addSite.hidden && document.activeElement === addSite) $('pauseBtn').focus();
  addSite.hidden = !site;
  if (site) {
    const preset = settings.presets.find((p) => p.id === session?.presetId);
    addSite.textContent = preset
      ? tf(lang, 'addToPreset', { site, preset: presetLabel(preset, lang) })
      : tf(lang, 'allowSite', { site }); // the preset was deleted: allow it for this session
  }
}

/** Seven small bars, today last. Only between sessions, and only once there is something to show. */
let drawnWeek = '';
function drawWeek(): void {
  const lang = settings.lang;
  const days = lastDays(totals, Date.now());
  const total = days.reduce((sum, d) => sum + d.focusedMs, 0);
  const week = $('week');
  week.hidden = (!!session && !session.done) || total === 0;
  if (week.hidden) return;
  // The popup redraws every second: rebuild the bars only when something in them changed.
  const key = `${lang}|${dayKey(Date.now())}|${days.map((d) => d.focusedMs).join()}`;
  if (key === drawnWeek) return;
  drawnWeek = key;
  const most = Math.max(...days.map((d) => d.focusedMs));
  const short = new Intl.DateTimeFormat(lang, { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(lang, { weekday: 'long' });
  $('weekTitle').textContent = tf(lang, 'weekTitle', { time: duration(total, lang) });
  const bars = days.map((d, i) => {
    const bar = document.createElement('div');
    bar.className = 'bar' + (i === days.length - 1 ? ' today' : '');
    const fill = document.createElement('i');
    fill.className = d.focusedMs > 0 ? 'some' : '';
    fill.style.height = `${Math.round((d.focusedMs / most) * 100)}%`;
    const holder = document.createElement('span');
    holder.append(fill);
    const label = document.createElement('small');
    label.textContent = short.format(d.time);
    bar.append(holder, label);
    return bar;
  });
  const chart = $('weekBars');
  chart.replaceChildren(...bars);
  // Screen readers get the whole week as one sentence instead of seven empty boxes.
  chart.setAttribute('aria-label', days.map((d) => `${long.format(d.time)}: ${duration(d.focusedMs, lang)}`).join(', '));
}

async function hasHostAccess(): Promise<boolean> {
  return chrome.permissions.contains({ origins: ['<all_urls>'] });
}

async function readTabUrl(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  tabUrl = tab?.url ?? '';
}

async function init(): Promise<void> {
  settings = await getSettings();
  session = await getSession();
  totals = await dropOldTotals(Date.now());
  await readTabUrl();
  applyI18n(document, settings.lang);

  const style = document.createElement('style');
  style.textContent = spriteKeyframes;
  document.head.append(style);

  const select = $<HTMLSelectElement>('preset');
  for (const p of settings.presets) select.add(new Option(`${p.emoji} ${presetLabel(p, settings.lang)}`, p.id));
  const { lastPreset, lastGoal, incognitoTipHidden } = await chrome.storage.local.get(['lastPreset', 'lastGoal', 'incognitoTipHidden']);
  // The last preset may have been deleted in Settings: pick the first one instead of an empty field.
  select.value = settings.presets.some((p) => p.id === lastPreset) ? lastPreset : (settings.presets[0]?.id ?? '');
  if (lastGoal) $<HTMLInputElement>('goal').value = String(lastGoal);
  const noPresets = settings.presets.length === 0;
  $('noPresets').hidden = !noPresets;
  $<HTMLButtonElement>('startBtn').disabled = noPresets;

  // Incognito windows are invisible to extensions unless the user allows them.
  const tipKey = incognitoTipHidden ? null : await incognitoTipKey();
  if (tipKey) {
    $('incognitoTip').hidden = false;
    $('incognitoText').textContent = t(settings.lang, tipKey);
    $('incognitoHide').onclick = async () => {
      $('incognitoTip').hidden = true;
      await chrome.storage.local.set({ incognitoTipHidden: true });
    };
  }

  // Firefox (and sometimes Safari) ask for site access separately.
  if (!(await hasHostAccess())) $('perm').hidden = false;

  $('setup').addEventListener('submit', async (e) => {
    e.preventDefault();
    // Must be the first call in the click handler (no await before it), or
    // Firefox won't show its prompt. If access is already granted it just returns true.
    const granted = await chrome.permissions.request({ origins: ['<all_urls>'] }).catch(() => false);
    if (granted) $('perm').hidden = true;
    const goalMin = Number($<HTMLInputElement>('goal').value) || 25;
    await chrome.storage.local.set({ lastPreset: select.value, lastGoal: goalMin });
    const res = (await send({ type: 'start', presetId: select.value, task: $<HTMLInputElement>('task').value, goalMin })) as
      | { ok?: boolean }
      | undefined;
    $('startError').hidden = !!res?.ok;
  });

  $('pauseBtn').onclick = () => send(session?.status === 'paused' ? { type: 'resume' } : { type: 'pause', minutes: null });
  $('stopBtn').onclick = () => send({ type: 'stop' });
  $('addSite').onclick = () => {
    if (session?.currentHost) void send({ type: 'allow-host', host: session.currentHost, toPreset: true });
  };
  $('newBtn').onclick = () => send({ type: 'stop' });
  $('settings').onclick = (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  };

  chrome.storage.onChanged.addListener(async (changes) => {
    if (changes.session) {
      session = changes.session.newValue ?? null;
      await readTabUrl(); // the status changed: the page may have too
    }
    if (changes.settings) {
      settings = await getSettings();
      lastMood = null;
    }
    if (changes.totals) totals = (changes.totals.newValue as Totals | undefined) ?? {};
    render();
  });

  render();
  setInterval(render, 1000);
}

void init();
