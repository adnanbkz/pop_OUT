'use strict';

// The demo speaks the same 5 languages as the site. Arabic reads right to left.
const text = {
  en: {
    dir: 'ltr',
    title: 'pop_OUT · A little nudge back to focus',
    metaDesc: 'Try pop_OUT, the local, open-source focus timer with a pet, right in your browser.',
    skip: 'Skip to demo',
    nav: 'Main navigation',
    home: 'pop_OUT home',
    navDownload: 'Download',
    language: 'Language',
    demo: 'Demo',
    how: 'How it works',
    eyebrow: 'BROWSER EXTENSION FOR FOCUS',
    headline: 'Find your',
    headlineAccent: 'focus again.',
    intro: 'Tell pop_OUT what you’re working on. The timer moves while you’re on the right sites. If you drift, Pip helps you get back.',
    start: 'Start demo',
    reset: 'Reset demo',
    again: 'Start again',
    speed: 'Demo time ×60',
    milestone: '{percent}% done! {leftMin} min left.',
    privacy: 'Runs in your browser. No account.',
    simulation: 'Interactive demo',
    rotate: 'Rotate scene',
    scenarios: 'Change scenario',
    focusTime: 'Focus time',
    focus: 'On track',
    drift: 'Distracted',
    return: 'Back on track',
    initial: 'See what happens when you change sites during a session.',
    focusHint: 'You’re on a site in your preset. Focus time counts.',
    driftHint: 'The timer pauses. The demo skips the 30-second wait for a nudge.',
    returnHint: 'You’re back on a site in your preset. The timer picks up where it left off.',
    focusSpeech: 'You’ve got this!',
    driftSpeech: 'Back to your project?',
    returnSpeech: 'Welcome back!',
    projectHost: 'project.local',
    driftHost: 'videos.local',
    done: 'Goal reached',
    doneSpeech: 'You made it!',
    howIntro: 'You choose what to spend time on. pop_OUT helps you stay there.',
    step1: 'Choose your sites',
    detail1: 'Name a task and pick a preset of allowed sites, such as Study or Project.',
    step2: 'The clock pauses',
    detail2: 'When you visit a site outside your preset, the timer stops counting focus time.',
    step3: 'Pip brings you back',
    detail3: 'Stay there for 30 seconds and Pip appears with a nudge. You can adjust the wait.',
    sourceTitle: 'Pip lives in your browser.',
    sourceIntro: 'Open source, with settings stored on your device.',
    download: 'Download pop_OUT',
    footer: 'Open source · MIT license',
  },
  es: {
    dir: 'ltr',
    title: 'pop_OUT · Un pequeño empujón para volver al foco',
    metaDesc: 'Prueba pop_OUT, el temporizador de concentración local y de código abierto con una mascota, en tu navegador.',
    skip: 'Saltar a la demo',
    nav: 'Navegación principal',
    home: 'Inicio de pop_OUT',
    navDownload: 'Descargar',
    language: 'Idioma',
    demo: 'Demo',
    how: 'Cómo funciona',
    eyebrow: 'EXTENSIÓN DE CONCENTRACIÓN',
    headline: 'Vuelve a',
    headlineAccent: 'lo tuyo.',
    intro: 'Dile a pop_OUT qué vas a hacer. El reloj avanza mientras sigues en los sitios de tu tarea. Si te desvías, Pip te ayuda a volver.',
    start: 'Iniciar demo',
    reset: 'Reiniciar demo',
    again: 'Empezar de nuevo',
    speed: 'Tiempo de demo ×60',
    milestone: '¡{percent}% hecho! Quedan {leftMin} min.',
    privacy: 'Funciona en tu navegador. Sin cuenta.',
    simulation: 'Demo interactiva',
    rotate: 'Girar escena',
    scenarios: 'Cambiar situación',
    focusTime: 'Tiempo de enfoque',
    focus: 'En tarea',
    drift: 'Distracción',
    return: 'De vuelta',
    initial: 'Prueba qué pasa cuando cambias de sitio durante una sesión.',
    focusHint: 'Estás en un sitio de tu perfil. El tiempo de concentración cuenta.',
    driftHint: 'El reloj se pausa. La demo simula que ya han pasado los 30 segundos de espera.',
    returnHint: 'Vuelves a un sitio del perfil. El reloj sigue desde donde estaba.',
    focusSpeech: '¡A por ello!',
    driftSpeech: '¿Volvemos al proyecto?',
    returnSpeech: '¡Ya estás de vuelta!',
    projectHost: 'proyecto.local',
    driftHost: 'videos.local',
    done: 'Meta alcanzada',
    doneSpeech: '¡Lo lograste!',
    howIntro: 'Tú eliges a qué dedicarle tiempo. pop_OUT te ayuda a seguir ahí.',
    step1: 'Elige tus sitios',
    detail1: 'Escribe una tarea y elige un perfil de sitios permitidos, como Estudio o Proyecto.',
    step2: 'El reloj se detiene',
    detail2: 'Si cambias a un sitio fuera del perfil, tu tiempo de concentración deja de contar.',
    step3: 'Pip te ayuda a volver',
    detail3: 'Si te quedas allí más de 30 segundos, Pip aparece con un recordatorio. Puedes ajustar esa espera.',
    sourceTitle: 'Pip cabe en tu navegador.',
    sourceIntro: 'Código abierto y ajustes guardados en tu dispositivo.',
    download: 'Descargar pop_OUT',
    footer: 'Código abierto · Licencia MIT',
  },
  zh: {
    dir: 'ltr',
    title: 'pop_OUT · 轻轻一推，回到专注',
    metaDesc: '在浏览器里试试 pop_OUT：本地运行、开源、带宠物的专注计时器。',
    skip: '跳到演示',
    nav: '主导航',
    home: 'pop_OUT 首页',
    navDownload: '下载',
    language: '语言',
    demo: '演示',
    how: '工作原理',
    eyebrow: '专注浏览器扩展',
    headline: '找回',
    headlineAccent: '你的专注。',
    intro: '告诉 pop_OUT 你在做什么。只要你待在对的网站上，计时器就会走动。一走神，Pip 会帮你回来。',
    start: '开始演示',
    reset: '重置演示',
    again: '再来一次',
    speed: '演示时间 ×60',
    milestone: '已完成 {percent}%！还剩 {leftMin} 分钟。',
    privacy: '在你的浏览器中运行，无需账户。',
    simulation: '互动演示',
    rotate: '旋转场景',
    scenarios: '切换情景',
    focusTime: '专注时间',
    focus: '专注中',
    drift: '分心了',
    return: '回来了',
    initial: '看看在一次专注中切换网站会发生什么。',
    focusHint: '你在预设里的网站上，专注时间正在累计。',
    driftHint: '计时器暂停。演示跳过了提醒前的 30 秒等待。',
    returnHint: '你回到了预设里的网站，计时器从暂停处继续。',
    focusSpeech: '你可以的！',
    driftSpeech: '回到你的项目吧？',
    returnSpeech: '欢迎回来！',
    projectHost: 'project.local',
    driftHost: 'videos.local',
    done: '目标达成',
    doneSpeech: '你做到了！',
    howIntro: '你决定把时间花在哪里，pop_OUT 帮你留在那里。',
    step1: '选择你的网站',
    detail1: '写下任务，选一个允许网站的预设，比如“学习”或“项目”。',
    step2: '时钟暂停',
    detail2: '当你访问预设之外的网站时，计时器会停止累计专注时间。',
    step3: 'Pip 把你拉回来',
    detail3: '在那里停留 30 秒，Pip 就会出来提醒你。等待时间可以调整。',
    sourceTitle: 'Pip 就住在你的浏览器里。',
    sourceIntro: '开源，设置保存在你的设备上。',
    download: '下载 pop_OUT',
    footer: '开源 · MIT 许可证',
  },
  ar: {
    dir: 'rtl',
    title: 'pop_OUT · دفعة صغيرة للعودة إلى التركيز',
    metaDesc: 'جرّب pop_OUT، مؤقّت التركيز المحلي ومفتوح المصدر مع مرافق، في متصفحك مباشرة.',
    skip: 'انتقل إلى العرض',
    nav: 'التنقل الرئيسي',
    home: 'الصفحة الرئيسية لـ pop_OUT',
    navDownload: 'تنزيل',
    language: 'اللغة',
    demo: 'العرض',
    how: 'كيف يعمل',
    eyebrow: 'إضافة متصفح للتركيز',
    headline: 'استعد',
    headlineAccent: 'تركيزك.',
    intro: 'أخبر pop_OUT بما تعمل عليه. يتقدّم المؤقّت ما دمت على المواقع الصحيحة. وإن شردت، يساعدك Pip على العودة.',
    start: 'ابدأ العرض',
    reset: 'أعد العرض',
    again: 'ابدأ من جديد',
    speed: 'وقت العرض ×60',
    milestone: 'أنجزت {percent}%! المتبقي: {leftMin} د.',
    privacy: 'يعمل في متصفحك. بلا حساب.',
    simulation: 'عرض تفاعلي',
    rotate: 'تدوير المشهد',
    scenarios: 'تغيير الحالة',
    focusTime: 'وقت التركيز',
    focus: 'على المهمة',
    drift: 'مشتّت',
    return: 'عدت',
    initial: 'شاهد ما يحدث عندما تنتقل بين المواقع أثناء الجلسة.',
    focusHint: 'أنت على موقع من إعدادك المسبق. وقت التركيز يُحتسب.',
    driftHint: 'يتوقف المؤقّت. يتخطى العرض انتظار الـ30 ثانية قبل التنبيه.',
    returnHint: 'عدت إلى موقع من إعدادك المسبق. يستأنف المؤقّت من حيث توقف.',
    focusSpeech: 'أنت قادر على ذلك!',
    driftSpeech: 'نعود إلى مشروعك؟',
    returnSpeech: 'أهلاً بعودتك!',
    projectHost: 'project.local',
    driftHost: 'videos.local',
    done: 'تحقق الهدف',
    doneSpeech: 'لقد نجحت!',
    howIntro: 'أنت تختار فيمَ تقضي وقتك، وpop_OUT يساعدك على البقاء هناك.',
    step1: 'اختر مواقعك',
    detail1: 'سمِّ مهمة واختر إعداداً مسبقاً للمواقع المسموح بها، مثل الدراسة أو المشروع.',
    step2: 'تتوقف الساعة',
    detail2: 'عندما تزور موقعاً خارج إعدادك المسبق، يتوقف المؤقّت عن احتساب وقت التركيز.',
    step3: 'Pip يعيدك',
    detail3: 'ابقَ هناك 30 ثانية وسيظهر Pip بتنبيه. يمكنك ضبط مدة الانتظار.',
    sourceTitle: 'Pip يعيش في متصفحك.',
    sourceIntro: 'مفتوح المصدر، وإعداداتك محفوظة على جهازك.',
    download: 'نزّل pop_OUT',
    footer: 'مفتوح المصدر · رخصة MIT',
  },
  fr: {
    // French puts a space before : ; ! ? and %. It is a no-break one (\u00A0 before ':', a narrow
    // \u202F before the rest), so a line never starts with the punctuation on narrow screens.
    dir: 'ltr',
    title: 'pop_OUT · Un petit coup de pouce pour revenir au focus',
    metaDesc: 'Essaie pop_OUT, le minuteur de focus local et open source avec un compagnon, directement dans ton navigateur.',
    skip: 'Aller à la démo',
    nav: 'Navigation principale',
    home: 'Accueil pop_OUT',
    navDownload: 'Télécharger',
    language: 'Langue',
    demo: 'Démo',
    how: 'Fonctionnement',
    eyebrow: 'EXTENSION DE NAVIGATEUR POUR LE FOCUS',
    headline: 'Retrouve',
    headlineAccent: 'ton focus.',
    intro: 'Dis à pop_OUT sur quoi tu travailles. Le chrono avance tant que tu restes sur les bons sites. Si tu décroches, Pip t’aide à revenir.',
    start: 'Lancer la démo',
    reset: 'Recommencer',
    again: 'Rejouer',
    speed: 'Temps de démo ×60',
    milestone: '{percent}\u202F% fait\u202F! Plus que {leftMin} min.',
    privacy: 'Fonctionne dans ton navigateur. Sans compte.',
    simulation: 'Démo interactive',
    rotate: 'Tourner la scène',
    scenarios: 'Changer de situation',
    focusTime: 'Temps de focus',
    focus: 'Sur la tâche',
    drift: 'Distrait',
    return: 'De retour',
    initial: 'Vois ce qui se passe quand tu changes de site pendant une session.',
    focusHint: 'Tu es sur un site de ton profil. Le temps de focus compte.',
    driftHint: 'Le chrono se met en pause. La démo saute les 30 secondes d’attente avant le rappel.',
    returnHint: 'Tu es de retour sur un site de ton profil. Le chrono reprend là où il s’était arrêté.',
    focusSpeech: 'Tu gères\u202F!',
    driftSpeech: 'On retourne au projet\u202F?',
    returnSpeech: 'Te revoilà\u202F!',
    projectHost: 'projet.local',
    driftHost: 'videos.local',
    done: 'Objectif atteint',
    doneSpeech: 'Tu as réussi\u202F!',
    howIntro: 'Tu choisis à quoi consacrer ton temps. pop_OUT t’aide à t’y tenir.',
    step1: 'Choisis tes sites',
    detail1: 'Nomme une tâche et choisis un profil de sites autorisés, comme Études ou Projet.',
    step2: 'Le chrono s’arrête',
    detail2: 'Quand tu vas sur un site hors de ton profil, le chrono arrête de compter le temps de focus.',
    step3: 'Pip te ramène',
    detail3: 'Reste-y 30 secondes et Pip apparaît avec un rappel. Tu peux régler ce délai.',
    sourceTitle: 'Pip vit dans ton navigateur.',
    sourceIntro: 'Open source, avec des réglages stockés sur ton appareil.',
    download: 'Télécharger pop_OUT',
    footer: 'Open source · Licence MIT',
  },
};

// Same key as the site, so a language picked on one page is used on the other (this device only).
const LANG_KEY = 'popout.lang';

// First match wins: a ?lang= in the link, the visitor's earlier choice, the browser's languages, English.
function pickLocale() {
  const match = (tag) => (tag ? Object.keys(text).find((l) => String(tag).toLowerCase().startsWith(l)) : undefined);
  let fromLink = null;
  let saved = null;
  try {
    fromLink = new URLSearchParams(location.search).get('lang');
  } catch {
    // ignore
  }
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    // storage blocked: ignore
  }
  const browser = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
  for (const tag of [fromLink, saved, ...browser]) {
    const lang = match(tag);
    if (lang) return lang;
  }
  return 'en';
}

const frame = document.querySelector('.demo-frame');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const langButtons = [...document.querySelectorAll('.lang-btn')];
const sessionButton = document.getElementById('session-action');
const sessionLabel = sessionButton.lastElementChild;
const timer = document.getElementById('timer');
const timerSummary = document.getElementById('timer-summary');
const caption = document.getElementById('caption');
const simStatus = document.getElementById('sim-status');
const speech = document.getElementById('pet-speech');
const host = document.getElementById('host');
const pip = document.getElementById('pip');

const goalMs = 25 * 60_000;
// The demo runs 60 times faster than real time (labelled "Demo time ×60"), so the 25-minute goal
// takes 25 seconds and visitors see the same 25/50/75% milestones and goal as the extension.
const SPEED = 60;
// Real time between clock updates while it runs (15 demo seconds). Nothing ticks when it's stopped.
const TICK_MS = 250;
let locale = pickLocale();
let scenario = 'focus';
let running = false;
let storedMs = 0;
let activeSince = null;
let tick;
let completed = false;
let lastMilestone = 0; // 0..3, the last quarter of the goal celebrated, like the extension
let milestone = null; // { percent, leftMin } while a milestone message is showing
let milestoneTimer;
let stageOnScreen = true;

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
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  const displayed = minutes + ':' + seconds;
  timer.firstChild.nodeValue = displayed;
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
  if (running && !completed && scenario !== 'drift' && !document.hidden && stageOnScreen) {
    activeSince = performance.now();
  }
  updateTimer();
}

function render() {
  const copy = text[locale];
  frame.dataset.scenario = scenario;
  sessionButton.dataset.running = String(running);
  sessionLabel.textContent = completed ? copy.again : running ? copy.reset : copy.start;
  const captionKey = running ? scenario + 'Hint' : 'initial';
  const cheer = milestone && copy.milestone.replace('{percent}', milestone.percent).replace('{leftMin}', milestone.leftMin);
  // The caption is the page's live region, so milestones are read out too.
  const nextCaption = completed ? copy.done : cheer || copy[captionKey];
  if (caption.textContent !== nextCaption) caption.textContent = nextCaption;
  simStatus.textContent = completed ? copy.done : copy[scenario];
  speech.textContent = completed ? copy.doneSpeech : cheer || copy[scenario + 'Speech'];
  host.textContent = scenario === 'drift' ? copy.driftHost : copy.projectHost;
  // Pip's mood row on the site's sprite sheet: calm, alert when you drift, happy when you're back
  // or cheering a milestone, celebrating at the goal.
  pip.dataset.mood = completed ? 'celebrate' : cheer ? 'happy' : running ? { focus: 'idle', drift: 'alert', return: 'happy' }[scenario] : 'idle';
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
  if (running && matchMedia('(max-width: 820px)').matches) {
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
  locale = text[lang] ? lang : 'en';
  const copy = text[locale];
  document.documentElement.lang = locale;
  document.documentElement.dir = copy.dir;
  document.title = copy.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', copy.metaDesc);

  for (const element of document.querySelectorAll('[data-copy]')) {
    element.textContent = copy[element.dataset.copy];
  }
  for (const element of document.querySelectorAll('[data-label]')) {
    const label = copy[element.dataset.label];
    element.setAttribute('aria-label', label);
    if (element.hasAttribute('title')) element.title = label;
  }
  // The 3D scene keeps its left-to-right layout; its texts follow the language's direction.
  for (const element of document.querySelectorAll('.scene [data-copy], #pet-speech, #sim-status')) {
    element.dir = copy.dir;
  }
  for (const button of langButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === locale));
  }
  // Links back to the site carry the language, even where pages can't share storage (file://).
  for (const link of document.querySelectorAll('a[data-site-link]')) {
    const [path, hash] = link.getAttribute('href').split('#');
    link.setAttribute('href', `${path.split('?')[0]}?lang=${locale}${hash ? `#${hash}` : ''}`);
  }
  render();
  syncTimer();
}

for (const button of langButtons) {
  button.addEventListener('click', () => {
    applyLocale(button.dataset.lang);
    try {
      localStorage.setItem(LANG_KEY, locale);
    } catch {
      // storage blocked: the choice lasts until the page closes
    }
    try {
      const url = new URL(location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.delete('lang');
        history.replaceState(null, '', url);
      }
    } catch {
      // harmless
    }
  });
}
document.addEventListener('visibilitychange', syncTimer);

const stage = document.getElementById('stage');
const scene = document.getElementById('scene');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let angle = 0;
const viewpoints = [[0, 0], [8, -15], [-7, 15]];

function orient(pitch, yaw) {
  scene.style.setProperty('--pitch', pitch + 'deg');
  scene.style.setProperty('--yaw', yaw + 'deg');
}

document.getElementById('rotate').addEventListener('click', () => {
  angle = (angle + 1) % viewpoints.length;
  orient(...viewpoints[angle]);
});

stage.addEventListener('pointermove', (event) => {
  if (reducedMotion.matches || event.pointerType !== 'mouse') return;
  const box = stage.getBoundingClientRect();
  const [pitch, yaw] = viewpoints[angle];
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  orient(pitch - y * 8, yaw + x * 12);
});
stage.addEventListener('pointerleave', () => orient(...viewpoints[angle]));

// Pip's frames are a background-position animation, which costs work every frame; it pauses while
// the scene is off screen (CSS: .is-offscreen). A page nobody is looking at should do nothing.
if ('IntersectionObserver' in window) {
  new IntersectionObserver((entries) => {
    stageOnScreen = entries[entries.length - 1].isIntersecting;
    frame.classList.toggle('is-offscreen', !stageOnScreen);
    syncTimer();
  }).observe(stage);
}

applyLocale(locale);
