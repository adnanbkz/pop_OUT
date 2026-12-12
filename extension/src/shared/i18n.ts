// UI text in English and Spanish. We use our own dictionary instead of
// chrome.i18n so the user can pick the language inside the app.
import type { Lang, Preset } from './types';

const en = {
  appName: 'pop_OUT',
  task: 'What are you going to do?',
  taskPlaceholder: 'e.g. Finish chapter 3',
  preset: 'Preset',
  goal: 'Focus goal (minutes)',
  start: 'Start focusing',
  stop: 'Stop',
  pause: 'Pause',
  resume: 'Resume',
  break5: '5 min break',
  settings: 'Settings',
  focused: 'focused',
  left: 'left',
  status_focus: 'On track',
  status_distracted: 'Off track',
  status_neutral: 'Waiting',
  status_idle: 'Away',
  status_paused: 'Paused',
  doneTitle: 'Goal reached!',
  newSession: 'New session',
  needPermission: 'pop_OUT needs permission to read which site you are on (it never leaves your browser).',
  language: 'Language',
  general: 'General',
  graceSeconds: 'Seconds on a distracting site before your pet pops out',
  idleMinutes: 'Minutes without activity before the timer pauses',
  presets: 'Presets',
  presetName: 'Name',
  presetEmoji: 'Icon (emoji)',
  presetSites: 'Allowed sites (one per line)',
  countOutside: 'Keep counting when the browser is in the background (you are in another app)',
  addPreset: 'Add preset',
  remove: 'Remove',
  saved: 'Saved',
  pets: 'Pets',
  use: 'Use',
  inUse: 'In use',
  importPet: 'Add your own pet',
  importHelp: 'Select the pet.json and the sprite image the AI made for you.',
  importBtn: 'Import',
  petJsonFile: 'pet.json (optional)',
  petSheetFile: 'Sprite image (PNG or WebP)',
  importOk: 'Pet added!',
  promptTitle: 'Generate a prompt for any image AI',
  promptHelp: 'Describe your character, then copy the prompt into ChatGPT, Gemini, Midjourney, Higgsfield… and import what it makes.',
  promptName: 'Pet name',
  promptDesc: 'Describe the character (look, colours, style)',
  promptDescPlaceholder: 'a small orange fox with big eyes, wearing a green scarf, flat 2D cartoon style',
  copyPrompt: 'Copy prompt',
  copied: 'Copied!',
  testPop: 'Test pop-up on the current tab',
  privacy: 'Everything is stored only in this browser. pop_OUT has no server and collects nothing.',
  ok: 'OK',
  backToWork: "I'm on it",
  noPresets: 'Add a preset in Settings to start.',
  startFailed: "Couldn't start. Pick a preset and try again.",
  needOnePreset: 'Keep at least one preset.',
  presetSitesHelp:
    'A site also covers its subdomains. You can add a path (docs.google.com/document), a port (localhost:3000) or a folder of local files (file:///Users/me/Notes).',
  brokenPatterns: "These won't match any site: {list}. Write one site per line, like example.com or localhost:3000.",
  incognitoChrome:
    "pop_OUT can't see incognito windows, so browsing there isn't checked. To include them: Extensions → pop_OUT → Details → Allow in Incognito.",
  incognitoFirefox:
    "pop_OUT can't see private windows, so browsing there isn't checked. To include them: Add-ons → pop_OUT → Run in Private Windows → Allow.",
  hideTip: 'Hide',
  preset_work: 'Work',
  preset_study: 'Study',
  preset_project: 'Project',
  presetFallback: 'My preset',
  pickSheet: 'Pick the sprite image.',
  badSheetSize: 'The image is {w}×{h}, but it should be a {wantW}×{wantH} grid ({cols} columns × {rows} rows).',
  badImage: "This image couldn't be opened. Use a PNG or WebP file.",
  badPetJson: "This pet.json can't be used: it is damaged or missing fields. Use the one the AI made from the prompt above.",
  storageFull: "There's no room left for another pet. Remove one you don't use and try again.",
  sheetTooBig: 'This picture has too much detail to store. Try one with a plain transparent background.',
  importFailed: "Couldn't add the pet.",
  shortcutsTitle: 'Keyboard shortcuts',
  shortcutOpen: 'Open pop_OUT',
  shortcutPause: 'Pause or resume the timer',
  shortcutPet: "Move to your pet's buttons when it pops out",
  shortcutNone: 'not set',
  shortcutEsc: "Esc closes your pet's bubble.",
  changeShortcuts: 'Change shortcuts',
  shortcutsFirefoxHint: 'To change them: Add-ons and themes → gear icon → Manage Extension Shortcuts.',
  allowSite: 'Allow {site} this session',
  takeMeBack: 'Take me back',
  whyOffSite: "{site} isn't in {preset}",
  whyOffPage: "This page isn't in {preset}",
  thisPreset: 'the preset',
  whyBrowserPage: 'New tab or browser page: the timer waits',
  whyLocalFile: 'Local file: it only counts if its folder is in the preset',
  whyIdle: 'No activity for {min} min',
  whyPaused: 'Paused until you resume',
  whyBreak: 'Break: {time} left',
  welcomeTitle: 'Welcome! Four steps to your first session',
  welcomePin: 'Pin pop_OUT to the toolbar: open the extensions menu (the puzzle-piece icon) and pin it.',
  welcomePresets: 'Check the presets below and add the sites you work on. Everything else counts as a distraction.',
  welcomeTest: 'Meet your pet with a test pop-up.',
  welcomeStart: 'Click the pop_OUT icon, write your task and press Start.',
  welcomeDone: 'Got it',
  petStyleLabel: 'Style',
  petStyleAll: 'All',
  petStyleCozy: 'Cozy',
  petStylePixel: 'Pixel 16-bit',
  petStyleStudio: 'Studio 2D',
  petStyleCustom: 'Yours',
  statFocused: 'Focused',
  statNudges: 'Nudges',
  statComebacks: 'Comebacks',
  weekTitle: 'Last 7 days: {time}',
  totalsHelp: 'For the chart in the popup, pop_OUT keeps daily totals for 14 days: focus time, sessions and nudges. Never site names.',
  clearTotals: 'Delete daily totals',
  totalsCleared: 'Deleted',
  addToPreset: 'Add {site} to {preset}',
} as const;

export type Key = keyof typeof en;

const es: Record<Key, string> = {
  appName: 'pop_OUT',
  task: '¿Qué vas a hacer?',
  taskPlaceholder: 'p. ej. Terminar el tema 3',
  preset: 'Preset',
  goal: 'Objetivo de foco (minutos)',
  start: 'Empezar',
  stop: 'Parar',
  pause: 'Pausa',
  resume: 'Seguir',
  break5: 'Descanso 5 min',
  settings: 'Ajustes',
  focused: 'en foco',
  left: 'restantes',
  status_focus: 'En lo tuyo',
  status_distracted: 'Despistado',
  status_neutral: 'Esperando',
  status_idle: 'Ausente',
  status_paused: 'En pausa',
  doneTitle: '¡Objetivo cumplido!',
  newSession: 'Nueva sesión',
  needPermission: 'pop_OUT necesita permiso para saber en qué web estás (nunca sale de tu navegador).',
  language: 'Idioma',
  general: 'General',
  graceSeconds: 'Segundos en una web que distrae antes de que salga tu mascota',
  idleMinutes: 'Minutos sin actividad antes de pausar el temporizador',
  presets: 'Presets',
  presetName: 'Nombre',
  presetEmoji: 'Icono (emoji)',
  presetSites: 'Webs permitidas (una por línea)',
  countOutside: 'Seguir contando cuando el navegador está en segundo plano (estás en otra app)',
  addPreset: 'Añadir preset',
  remove: 'Quitar',
  saved: 'Guardado',
  pets: 'Mascotas',
  use: 'Usar',
  inUse: 'En uso',
  importPet: 'Añade tu propia mascota',
  importHelp: 'Selecciona el pet.json y la imagen de sprites que te hizo la IA.',
  importBtn: 'Importar',
  petJsonFile: 'pet.json (opcional)',
  petSheetFile: 'Imagen de sprites (PNG o WebP)',
  importOk: '¡Mascota añadida!',
  promptTitle: 'Genera un prompt para cualquier IA de imágenes',
  promptHelp: 'Describe tu personaje, copia el prompt en ChatGPT, Gemini, Midjourney, Higgsfield… e importa lo que te genere.',
  promptName: 'Nombre de la mascota',
  promptDesc: 'Describe al personaje (aspecto, colores, estilo)',
  promptDescPlaceholder: 'un zorro naranja pequeño con ojos grandes y bufanda verde, estilo cartoon 2D plano',
  copyPrompt: 'Copiar prompt',
  copied: '¡Copiado!',
  testPop: 'Probar el pop-up en la pestaña actual',
  privacy: 'Todo se guarda solo en este navegador. pop_OUT no tiene servidor y no recoge nada.',
  ok: 'OK',
  backToWork: 'Vuelvo a lo mío',
  noPresets: 'Añade un preset en Ajustes para empezar.',
  startFailed: 'No se pudo empezar. Elige un preset y vuelve a intentarlo.',
  needOnePreset: 'Deja al menos un preset.',
  presetSitesHelp:
    'Una web incluye también sus subdominios. Puedes añadir una ruta (docs.google.com/document), un puerto (localhost:3000) o una carpeta de archivos locales (file:///Users/yo/Apuntes).',
  brokenPatterns: 'Estas no coinciden con ninguna web: {list}. Escribe una web por línea, como ejemplo.com o localhost:3000.',
  incognitoChrome:
    'pop_OUT no ve las ventanas de incógnito, así que lo que hagas ahí no se comprueba. Para incluirlas: Extensiones → pop_OUT → Detalles → Permitir en modo incógnito.',
  incognitoFirefox:
    'pop_OUT no ve las ventanas privadas, así que lo que hagas ahí no se comprueba. Para incluirlas: Complementos → pop_OUT → Ejecutar en ventanas privadas → Permitir.',
  hideTip: 'Ocultar',
  preset_work: 'Trabajo',
  preset_study: 'Estudio',
  preset_project: 'Proyecto',
  presetFallback: 'Mi preset',
  pickSheet: 'Falta la imagen de sprites.',
  badSheetSize: 'La imagen mide {w}×{h}, pero debe ser una cuadrícula de {wantW}×{wantH} ({cols} columnas × {rows} filas).',
  badImage: 'No se pudo abrir la imagen. Usa un archivo PNG o WebP.',
  badPetJson: 'Este pet.json no sirve: está dañado o le faltan campos. Usa el que hizo la IA con el prompt de arriba.',
  storageFull: 'No queda espacio para otra mascota. Quita una que no uses y vuelve a intentarlo.',
  sheetTooBig: 'Esta imagen tiene demasiado detalle para guardarla. Prueba con una de fondo transparente liso.',
  importFailed: 'No se pudo añadir la mascota.',
  shortcutsTitle: 'Atajos de teclado',
  shortcutOpen: 'Abrir pop_OUT',
  shortcutPause: 'Pausar o seguir el temporizador',
  shortcutPet: 'Ir a los botones de tu mascota cuando aparece',
  shortcutNone: 'sin asignar',
  shortcutEsc: 'Esc cierra el bocadillo de tu mascota.',
  changeShortcuts: 'Cambiar atajos',
  shortcutsFirefoxHint: 'Para cambiarlos: Complementos y temas → icono del engranaje → Administrar atajos de extensiones.',
  allowSite: 'Permitir {site} en esta sesión',
  takeMeBack: 'Llévame de vuelta',
  whyOffSite: '{site} no está en {preset}',
  whyOffPage: 'Esta página no está en {preset}',
  thisPreset: 'el preset',
  whyBrowserPage: 'Pestaña nueva o página del navegador: el temporizador espera',
  whyLocalFile: 'Archivo local: solo cuenta si su carpeta está en el preset',
  whyIdle: 'Sin actividad desde hace {min} min',
  whyPaused: 'En pausa hasta que sigas',
  whyBreak: 'Descanso: quedan {time}',
  welcomeTitle: '¡Hola! Cuatro pasos para tu primera sesión',
  welcomePin: 'Fija pop_OUT en la barra: abre el menú de extensiones (el icono de la pieza de puzle) y fíjala.',
  welcomePresets: 'Revisa los presets de abajo y añade las webs en las que trabajas. Todo lo demás cuenta como distracción.',
  welcomeTest: 'Conoce a tu mascota con un pop-up de prueba.',
  welcomeStart: 'Pulsa el icono de pop_OUT, escribe tu tarea y dale a Empezar.',
  welcomeDone: 'Entendido',
  petStyleLabel: 'Estilo',
  petStyleAll: 'Todas',
  petStyleCozy: 'Cozy',
  petStylePixel: 'Pixel 16-bit',
  petStyleStudio: 'Studio 2D',
  petStyleCustom: 'Tuya',
  statFocused: 'En foco',
  statNudges: 'Avisos',
  statComebacks: 'Regresos',
  weekTitle: 'Últimos 7 días: {time}',
  totalsHelp: 'Para la gráfica del popup, pop_OUT guarda totales diarios durante 14 días: tiempo de foco, sesiones y avisos. Nunca nombres de webs.',
  clearTotals: 'Borrar totales diarios',
  totalsCleared: 'Borrado',
  addToPreset: 'Añadir {site} a {preset}',
};

const dict: Record<Lang, Record<Key, string>> = { en, es };

export function t(lang: Lang, key: Key): string {
  return dict[lang][key] ?? en[key];
}

/** t() with {placeholders} filled in, e.g. tf('en', 'brokenPatterns', { list: 'a, b' }). */
export function tf(lang: Lang, key: Key, vars: Record<string, string | number>): string {
  return t(lang, key).replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

/**
 * The name to show for a preset. The built-in ones are stored with their default name;
 * while it's unchanged (in any language) it's shown in the current language, so a
 * Spanish UI says "Trabajo" instead of "Work". A preset the user renamed keeps its name.
 */
export function presetLabel(p: Pick<Preset, 'id' | 'name'>, lang: Lang): string {
  const key = `preset_${p.id}`;
  if (!(key in en)) return p.name;
  const builtin = key as Key;
  return Object.values(dict).some((d) => d[builtin] === p.name) ? t(lang, builtin) : p.name;
}

export function detectLang(): Lang {
  return (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** Fill every [data-i18n] / [data-i18n-placeholder] / [data-i18n-label] (aria-label) element in a page. */
export function applyI18n(root: ParentNode, lang: Lang): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(lang, el.dataset.i18n as Key);
  });
  root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(lang, el.dataset.i18nPlaceholder as Key);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((el) => {
    el.setAttribute('aria-label', t(lang, el.dataset.i18nLabel as Key));
  });
  document.documentElement.lang = lang;
}
