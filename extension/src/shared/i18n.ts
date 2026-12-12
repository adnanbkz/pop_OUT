// UI text in the five languages the other pop_OUT apps speak: English, Simplified Chinese,
// Spanish, Arabic (right to left) and French. We use our own dictionary instead of
// chrome.i18n so the user can pick the language inside the app.
import type { Lang, Preset } from './types';

export interface LangInfo {
  code: Lang;
  /** The language's name in itself, so everyone can find their own in the list. */
  nativeName: string;
  rtl: boolean;
}

/** Same order and names as the Windows app and the website. */
export const LANGUAGES: readonly LangInfo[] = [
  { code: 'en', nativeName: 'English', rtl: false },
  { code: 'zh', nativeName: '简体中文', rtl: false },
  { code: 'es', nativeName: 'Español', rtl: false },
  { code: 'ar', nativeName: 'العربية', rtl: true },
  { code: 'fr', nativeName: 'Français', rtl: false },
];

export function isLang(value: unknown): value is Lang {
  return LANGUAGES.some((l) => l.code === value);
}

export function isRtl(lang: Lang): boolean {
  return LANGUAGES.some((l) => l.code === lang && l.rtl);
}

const en = {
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
  timeLeft: '{time} left',
  durationMin: '{min} min',
  durationHours: '{h} h {min} min',
  yourTask: 'your task',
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
  totalsHelp:
    'For the chart in the popup, pop_OUT keeps daily totals of the last 14 days: focus time, sessions, goals reached, nudges and comebacks. Never site names or tasks.',
  clearTotals: 'Delete daily totals',
  totalsCleared: 'Deleted',
  addToPreset: 'Add {site} to {preset}',
} as const;

export type Key = keyof typeof en;
export const KEYS = Object.keys(en) as Key[];

const zh: Record<Key, string> = {
  task: '现在准备专注做什么？',
  taskPlaceholder: '例如：复习第 3 章',
  preset: '方案',
  goal: '专注目标（分钟）',
  start: '开始专注',
  stop: '结束',
  pause: '暂停',
  resume: '继续',
  break5: '休息 5 分钟',
  settings: '设置',
  timeLeft: '剩余 {time}',
  durationMin: '{min} 分钟',
  durationHours: '{h} 小时 {min} 分钟',
  yourTask: '你的任务',
  status_focus: '专注中',
  status_distracted: '走神了',
  status_neutral: '等待中',
  status_idle: '已离开',
  status_paused: '已暂停',
  doneTitle: '目标达成！',
  newSession: '开启新专注',
  needPermission: 'pop_OUT 需要权限来读取你正在访问的网站（这些信息绝不会离开你的浏览器）。',
  language: '界面语言',
  general: '通用',
  graceSeconds: '在分心网站上停留多少秒后弹出伙伴',
  idleMinutes: '无操作多少分钟后暂停计时',
  presets: '专注方案',
  presetName: '名称',
  presetEmoji: '图标（emoji）',
  presetSites: '允许的网站（每行一个）',
  countOutside: '浏览器在后台时继续计时（你正在使用其他应用）',
  addPreset: '新建方案',
  remove: '删除',
  saved: '已保存',
  pets: '伙伴',
  use: '使用',
  inUse: '使用中',
  importPet: '添加你自己的伙伴',
  importHelp: '选择 AI 为你生成的 pet.json 和精灵图。',
  importBtn: '导入',
  petJsonFile: 'pet.json（可选）',
  petSheetFile: '精灵图（PNG 或 WebP）',
  importOk: '伙伴已添加！',
  promptTitle: '为任意图像 AI 生成提示词',
  promptHelp: '描述你的角色，把提示词复制到 ChatGPT、Gemini、Midjourney、Higgsfield 等图像 AI，然后导入它生成的图片。',
  promptName: '伙伴名称',
  promptDesc: '描述角色（外观、配色、风格）',
  promptDescPlaceholder: '一只大眼睛的小橘狐，围着绿色围巾，扁平 2D 卡通风格',
  copyPrompt: '复制提示词',
  copied: '已复制！',
  testPop: '在当前标签页测试弹出',
  privacy: '所有数据只保存在这个浏览器里。pop_OUT 没有服务器，不收集任何信息。',
  ok: '好的',
  backToWork: '马上回到正轨',
  noPresets: '先在设置里添加一个方案。',
  startFailed: '无法开始。请选择一个方案后重试。',
  needOnePreset: '请至少保留一个方案。',
  presetSitesHelp:
    '一个网站也包括它的子域名。你可以添加路径（docs.google.com/document）、端口（localhost:3000）或本地文件夹（file:///Users/me/Notes）。',
  brokenPatterns: '这些无法匹配任何网站：{list}。每行写一个网站，例如 example.com 或 localhost:3000。',
  incognitoChrome:
    'pop_OUT 看不到无痕窗口，所以那里的浏览不会被检查。如需包含：扩展程序 → pop_OUT → 详情 → 在无痕模式下启用。',
  incognitoFirefox:
    'pop_OUT 看不到隐私窗口，所以那里的浏览不会被检查。如需包含：附加组件 → pop_OUT → 在隐私窗口中运行 → 允许。',
  hideTip: '隐藏',
  preset_work: '工作',
  preset_study: '学习',
  preset_project: '项目',
  presetFallback: '我的方案',
  pickSheet: '请选择精灵图。',
  badSheetSize: '这张图片是 {w}×{h}，但应该是 {wantW}×{wantH} 的网格（{cols} 列 × {rows} 行）。',
  badImage: '无法打开这张图片。请使用 PNG 或 WebP 文件。',
  badPetJson: '这个 pet.json 无法使用：文件已损坏或缺少字段。请使用 AI 根据上面的提示词生成的那个。',
  storageFull: '没有空间再添加伙伴了。删除一个不用的伙伴后再试。',
  sheetTooBig: '这张图片细节太多，无法保存。试试纯透明背景的图片。',
  importFailed: '无法添加伙伴。',
  shortcutsTitle: '键盘快捷键',
  shortcutOpen: '打开 pop_OUT',
  shortcutPause: '暂停或继续计时',
  shortcutPet: '伙伴弹出时，跳到它的按钮',
  shortcutNone: '未设置',
  shortcutEsc: '按 Esc 关闭伙伴的对话气泡。',
  changeShortcuts: '更改快捷键',
  shortcutsFirefoxHint: '更改方法：扩展和主题 → 齿轮图标 → 管理扩展快捷键。',
  allowSite: '本次专注允许 {site}',
  takeMeBack: '带我回去',
  whyOffSite: '{site} 不在{preset}的允许列表中',
  whyOffPage: '此页面不在{preset}的允许列表中',
  thisPreset: '当前方案',
  whyBrowserPage: '新标签页或浏览器页面：计时器在等待',
  whyLocalFile: '本地文件：只有它的文件夹在方案里才会计时',
  whyIdle: '已 {min} 分钟没有操作',
  whyPaused: '已暂停，点“继续”后恢复',
  whyBreak: '休息中：还剩 {time}',
  welcomeTitle: '欢迎！四步开始你的第一次专注',
  welcomePin: '把 pop_OUT 固定到工具栏：打开扩展程序菜单（拼图图标），然后固定它。',
  welcomePresets: '检查下面的方案，添加你工作时用的网站。其他网站都算作分心。',
  welcomeTest: '用一次测试弹出认识你的伙伴。',
  welcomeStart: '点击 pop_OUT 图标，写下你的任务，然后点“开始专注”。',
  welcomeDone: '知道了',
  petStyleLabel: '风格',
  petStyleAll: '全部',
  petStyleCozy: '萌趣矢量',
  petStylePixel: '16-bit 像素',
  petStyleStudio: '绘本 2D',
  petStyleCustom: '自定义',
  statFocused: '专注时长',
  statNudges: '提醒次数',
  statComebacks: '回归次数',
  weekTitle: '近 7 天：{time}',
  totalsHelp: '为了弹窗里的图表，pop_OUT 会保存最近 14 天的每日总计：专注时长、专注次数、达成目标次数、提醒次数和回归次数。绝不保存网站名称或任务。',
  clearTotals: '删除每日总计',
  totalsCleared: '已删除',
  addToPreset: '把 {site} 加入{preset}',
};

const es: Record<Key, string> = {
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
  timeLeft: '{time} restantes',
  durationMin: '{min} min',
  durationHours: '{h} h {min} min',
  yourTask: 'tu tarea',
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
  totalsHelp:
    'Para la gráfica del popup, pop_OUT guarda totales diarios de los últimos 14 días: tiempo de foco, sesiones, objetivos cumplidos, avisos y regresos. Nunca nombres de webs ni tareas.',
  clearTotals: 'Borrar totales diarios',
  totalsCleared: 'Borrado',
  addToPreset: 'Añadir {site} a {preset}',
};

// Arabic is written right to left. Arrows in the menu paths point left (←), the way the
// steps are read, because the browser never mirrors an arrow character by itself.
const ar: Record<Key, string> = {
  task: 'على ماذا ستركّز الآن؟',
  taskPlaceholder: 'مثال: إنهاء الفصل الثالث',
  preset: 'وضع التركيز',
  goal: 'هدف التركيز (بالدقائق)',
  start: 'ابدأ التركيز',
  stop: 'إنهاء',
  pause: 'إيقاف مؤقت',
  resume: 'متابعة',
  break5: 'استراحة 5 د',
  settings: 'الإعدادات',
  timeLeft: 'بقي {time}',
  durationMin: '{min} د',
  durationHours: '{h} س {min} د',
  yourTask: 'مهمتك',
  status_focus: 'على المسار',
  status_distracted: 'مشتّت',
  status_neutral: 'في الانتظار',
  status_idle: 'غير نشط',
  status_paused: 'متوقف مؤقتاً',
  doneTitle: 'تم تحقيق الهدف!',
  newSession: 'جلسة جديدة',
  needPermission: 'يحتاج pop_OUT إلى إذن لمعرفة الموقع الذي تتصفحه (لا تغادر هذه المعلومة متصفحك أبداً).',
  language: 'اللغة',
  general: 'عام',
  graceSeconds: 'ثوانٍ على موقع مُشتِّت قبل ظهور مرافقك',
  idleMinutes: 'دقائق بلا نشاط قبل الإيقاف المؤقت',
  presets: 'أوضاع التركيز',
  presetName: 'الاسم',
  presetEmoji: 'الأيقونة (إيموجي)',
  presetSites: 'المواقع المسموحة (موقع في كل سطر)',
  countOutside: 'متابعة العدّ عندما يكون المتصفح في الخلفية (أنت في تطبيق آخر)',
  addPreset: 'وضع جديد',
  remove: 'حذف',
  saved: 'تم الحفظ',
  pets: 'المرافقون',
  use: 'اختيار',
  inUse: 'مُفعّل',
  importPet: 'أضف مرافقك الخاص',
  importHelp: 'اختر ملف pet.json وصورة الرسوم التي أنشأها لك الذكاء الاصطناعي.',
  importBtn: 'استيراد',
  petJsonFile: 'ملف pet.json (اختياري)',
  petSheetFile: 'صورة الرسوم (PNG أو WebP)',
  importOk: 'تمت إضافة المرافق!',
  promptTitle: 'أنشئ وصفاً لأي ذكاء اصطناعي للصور',
  promptHelp: 'صِف شخصيتك، ثم انسخ الوصف إلى ChatGPT أو Gemini أو Midjourney أو Higgsfield… واستورد ما ينتجه.',
  promptName: 'اسم المرافق',
  promptDesc: 'صِف الشخصية (الشكل، الألوان، الأسلوب)',
  promptDescPlaceholder: 'ثعلب برتقالي صغير بعينين كبيرتين يرتدي وشاحاً أخضر، بأسلوب كرتوني ثنائي الأبعاد',
  copyPrompt: 'نسخ الوصف',
  copied: 'تم النسخ!',
  testPop: 'جرّب الظهور في علامة التبويب الحالية',
  privacy: 'كل شيء يُحفظ في هذا المتصفح فقط. لا يملك pop_OUT أي خادم ولا يجمع أي بيانات.',
  ok: 'حسناً',
  backToWork: 'عُدت إلى مهمتي',
  noPresets: 'أضف وضعاً في الإعدادات للبدء.',
  startFailed: 'تعذّر البدء. اختر وضعاً وحاول مجدداً.',
  needOnePreset: 'أبقِ وضعاً واحداً على الأقل.',
  presetSitesHelp:
    'يشمل الموقع نطاقاته الفرعية أيضاً. يمكنك إضافة مسار (docs.google.com/document) أو منفذ (localhost:3000) أو مجلد ملفات محلية (file:///Users/me/Notes).',
  brokenPatterns: 'هذه لن تطابق أي موقع: {list}. اكتب موقعاً واحداً في كل سطر، مثل example.com أو localhost:3000.',
  incognitoChrome:
    'لا يرى pop_OUT نوافذ التصفح المتخفي، لذلك لا يُفحص ما تتصفحه فيها. لتضمينها: الإضافات ← pop_OUT ← التفاصيل ← السماح في وضع التصفح المتخفي.',
  incognitoFirefox:
    'لا يرى pop_OUT النوافذ الخاصة، لذلك لا يُفحص ما تتصفحه فيها. لتضمينها: الإضافات ← pop_OUT ← التشغيل في النوافذ الخاصة ← السماح.',
  hideTip: 'إخفاء',
  preset_work: 'عمل',
  preset_study: 'دراسة',
  preset_project: 'مشروع',
  presetFallback: 'وضعي',
  pickSheet: 'اختر صورة الرسوم أولاً.',
  badSheetSize: 'أبعاد الصورة {w}×{h}، لكن يجب أن تكون شبكة بحجم {wantW}×{wantH} ({cols} أعمدة × {rows} صفوف).',
  badImage: 'تعذّر فتح هذه الصورة. استخدم ملف PNG أو WebP.',
  badPetJson: 'لا يمكن استخدام ملف pet.json هذا: إنه تالف أو تنقصه حقول. استخدم الملف الذي أنشأه الذكاء الاصطناعي من الوصف أعلاه.',
  storageFull: 'لم تعد هناك مساحة لمرافق آخر. احذف مرافقاً لا تستخدمه وحاول مجدداً.',
  sheetTooBig: 'في هذه الصورة تفاصيل كثيرة جداً لتخزينها. جرّب صورة بخلفية شفافة بسيطة.',
  importFailed: 'تعذّرت إضافة المرافق.',
  shortcutsTitle: 'اختصارات لوحة المفاتيح',
  shortcutOpen: 'فتح pop_OUT',
  shortcutPause: 'إيقاف المؤقّت مؤقتاً أو متابعته',
  shortcutPet: 'الانتقال إلى أزرار مرافقك عند ظهوره',
  shortcutNone: 'غير مُعيَّن',
  shortcutEsc: 'مفتاح Esc يغلق فقاعة مرافقك.',
  changeShortcuts: 'تغيير الاختصارات',
  shortcutsFirefoxHint: 'لتغييرها: الإضافات والسمات ← أيقونة الترس ← إدارة اختصارات الإضافات.',
  allowSite: 'السماح بـ {site} في هذه الجلسة',
  takeMeBack: 'أعدني إلى عملي',
  whyOffSite: '{site} ليس ضمن مواقع {preset}',
  whyOffPage: 'هذه الصفحة ليست ضمن مواقع {preset}',
  thisPreset: 'هذا الوضع',
  whyBrowserPage: 'علامة تبويب جديدة أو صفحة من المتصفح: المؤقّت ينتظر',
  whyLocalFile: 'ملف محلي: لا يُحتسب إلا إذا كان مجلده ضمن الوضع',
  whyIdle: 'لا نشاط منذ {min} د',
  whyPaused: 'متوقف مؤقتاً حتى تتابع',
  whyBreak: 'استراحة: بقي {time}',
  welcomeTitle: 'أهلاً بك! أربع خطوات لجلستك الأولى',
  welcomePin: 'ثبّت pop_OUT في شريط الأدوات: افتح قائمة الإضافات (أيقونة قطعة البازل) وثبّته.',
  welcomePresets: 'راجع الأوضاع أدناه وأضف المواقع التي تعمل عليها. كل ما عداها يُعدّ تشتيتاً.',
  welcomeTest: 'تعرّف على مرافقك بظهور تجريبي.',
  welcomeStart: 'انقر على أيقونة pop_OUT، واكتب مهمتك، ثم اضغط «ابدأ التركيز».',
  welcomeDone: 'حسناً',
  petStyleLabel: 'الأسلوب',
  petStyleAll: 'الكل',
  petStyleCozy: 'لطيف',
  petStylePixel: 'بكسل 16-bit',
  petStyleStudio: 'ستوديو 2D',
  petStyleCustom: 'مخصص',
  statFocused: 'وقت التركيز',
  statNudges: 'التنبيهات',
  statComebacks: 'مرات العودة',
  weekTitle: 'آخر 7 أيام: {time}',
  totalsHelp:
    'لعرض الرسم البياني في النافذة المنبثقة، يحتفظ pop_OUT بالمجاميع اليومية لآخر 14 يوماً: وقت التركيز والجلسات والأهداف المحققة والتنبيهات ومرات العودة. ولا يحتفظ أبداً بأسماء المواقع أو المهام.',
  clearTotals: 'حذف المجاميع اليومية',
  totalsCleared: 'تم الحذف',
  addToPreset: 'أضف {site} إلى {preset}',
};

/**
 * French puts a space before ? ! : ; % and inside « ». It must be a no-break space, or the
 * "?" can wrap onto a line of its own in the pet's narrow bubble. The texts below are typed
 * with plain spaces so they stay readable; this swaps them.
 */
export function frenchSpaces(text: string): string {
  return text.replace(/ ([?!:;%»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
}

function frenchDict(texts: Record<Key, string>): Record<Key, string> {
  return Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, frenchSpaces(v)])) as Record<Key, string>;
}

// @__PURE__ lets the bundler leave the texts out of scripts that never show them (the overlay).
const fr: Record<Key, string> = /* @__PURE__ */ frenchDict({
  task: 'Sur quoi te concentres-tu ?',
  taskPlaceholder: 'ex. Finir le chapitre 3',
  preset: 'Profil',
  goal: 'Objectif de focus (minutes)',
  start: 'Lancer le focus',
  stop: 'Arrêter',
  pause: 'Pause',
  resume: 'Reprendre',
  break5: 'Pause 5 min',
  settings: 'Réglages',
  timeLeft: 'reste {time}',
  durationMin: '{min} min',
  durationHours: '{h} h {min} min',
  yourTask: 'ta tâche',
  status_focus: 'Dans le rythme',
  status_distracted: 'Distrait',
  status_neutral: 'En attente',
  status_idle: 'Absent',
  status_paused: 'En pause',
  doneTitle: 'Objectif atteint !',
  newSession: 'Nouvelle session',
  needPermission: 'pop_OUT a besoin de l’autorisation de lire le site sur lequel tu es (l’info ne quitte jamais ton navigateur).',
  language: 'Langue',
  general: 'Général',
  graceSeconds: 'Secondes sur un site distrayant avant que ton compagnon apparaisse',
  idleMinutes: 'Minutes sans activité avant la pause du chrono',
  presets: 'Profils',
  presetName: 'Nom',
  presetEmoji: 'Icône (emoji)',
  presetSites: 'Sites autorisés (un par ligne)',
  countOutside: 'Continuer à compter quand le navigateur est en arrière-plan (tu es dans une autre app)',
  addPreset: 'Nouveau profil',
  remove: 'Supprimer',
  saved: 'Enregistré',
  pets: 'Compagnons',
  use: 'Choisir',
  inUse: 'Actif',
  importPet: 'Ajoute ton propre compagnon',
  importHelp: 'Sélectionne le pet.json et l’image de sprites que l’IA a créés pour toi.',
  importBtn: 'Importer',
  petJsonFile: 'pet.json (facultatif)',
  petSheetFile: 'Image de sprites (PNG ou WebP)',
  importOk: 'Compagnon ajouté !',
  promptTitle: 'Générer un prompt pour une IA d’images',
  promptHelp: 'Décris ton personnage, copie le prompt dans ChatGPT, Gemini, Midjourney, Higgsfield… puis importe ce qu’il crée.',
  promptName: 'Nom du compagnon',
  promptDesc: 'Décris le personnage (allure, couleurs, style)',
  promptDescPlaceholder: 'un petit renard orange aux grands yeux, avec une écharpe verte, style dessin animé 2D plat',
  copyPrompt: 'Copier le prompt',
  copied: 'Copié !',
  testPop: 'Tester le pop-up sur l’onglet actuel',
  privacy: 'Tout est stocké uniquement dans ce navigateur. pop_OUT n’a pas de serveur et ne collecte rien.',
  ok: 'OK',
  backToWork: 'J’y retourne',
  noPresets: 'Ajoute un profil dans les Réglages pour commencer.',
  startFailed: 'Impossible de démarrer. Choisis un profil et réessaie.',
  needOnePreset: 'Garde au moins un profil.',
  presetSitesHelp:
    'Un site inclut aussi ses sous-domaines. Tu peux ajouter un chemin (docs.google.com/document), un port (localhost:3000) ou un dossier de fichiers locaux (file:///Users/moi/Notes).',
  brokenPatterns: 'Ces lignes ne correspondent à aucun site : {list}. Écris un site par ligne, comme exemple.com ou localhost:3000.',
  incognitoChrome:
    'pop_OUT ne voit pas les fenêtres de navigation privée, donc ce que tu y fais n’est pas vérifié. Pour les inclure : Extensions → pop_OUT → Détails → Autoriser en mode navigation privée.',
  incognitoFirefox:
    'pop_OUT ne voit pas les fenêtres privées, donc ce que tu y fais n’est pas vérifié. Pour les inclure : Modules complémentaires → pop_OUT → Exécution dans des fenêtres privées → Autoriser.',
  hideTip: 'Masquer',
  preset_work: 'Travail',
  preset_study: 'Études',
  preset_project: 'Projet',
  presetFallback: 'Mon profil',
  pickSheet: 'Sélectionne l’image de sprites.',
  badSheetSize: 'L’image fait {w}×{h}, mais elle doit être une grille de {wantW}×{wantH} ({cols} colonnes × {rows} lignes).',
  badImage: 'Impossible d’ouvrir cette image. Utilise un fichier PNG ou WebP.',
  badPetJson: 'Ce pet.json est inutilisable : il est abîmé ou il lui manque des champs. Utilise celui que l’IA a créé avec le prompt ci-dessus.',
  storageFull: 'Il n’y a plus de place pour un autre compagnon. Supprimes-en un que tu n’utilises pas et réessaie.',
  sheetTooBig: 'Cette image a trop de détails pour être stockée. Essaie avec un fond transparent uni.',
  importFailed: 'Impossible d’ajouter le compagnon.',
  shortcutsTitle: 'Raccourcis clavier',
  shortcutOpen: 'Ouvrir pop_OUT',
  shortcutPause: 'Mettre en pause ou reprendre le chrono',
  shortcutPet: 'Aller aux boutons de ton compagnon quand il apparaît',
  shortcutNone: 'non défini',
  shortcutEsc: 'Échap ferme la bulle de ton compagnon.',
  changeShortcuts: 'Modifier les raccourcis',
  shortcutsFirefoxHint: 'Pour les modifier : Modules complémentaires et thèmes → icône d’engrenage → Gérer les raccourcis d’extensions.',
  allowSite: 'Autoriser {site} pour cette session',
  takeMeBack: 'Ramène-moi',
  whyOffSite: '{site} n’est pas dans {preset}',
  whyOffPage: 'Cette page n’est pas dans {preset}',
  thisPreset: 'le profil',
  whyBrowserPage: 'Nouvel onglet ou page du navigateur : le chrono attend',
  whyLocalFile: 'Fichier local : il ne compte que si son dossier est dans le profil',
  whyIdle: 'Aucune activité depuis {min} min',
  whyPaused: 'En pause jusqu’à ce que tu reprennes',
  whyBreak: 'Pause : encore {time}',
  welcomeTitle: 'Bienvenue ! Quatre étapes pour ta première session',
  welcomePin: 'Épingle pop_OUT à la barre d’outils : ouvre le menu des extensions (l’icône en forme de pièce de puzzle) et épingle-le.',
  welcomePresets: 'Vérifie les profils ci-dessous et ajoute les sites sur lesquels tu travailles. Tout le reste compte comme une distraction.',
  welcomeTest: 'Fais connaissance avec ton compagnon grâce à un pop-up de test.',
  welcomeStart: 'Clique sur l’icône pop_OUT, écris ta tâche et appuie sur « Lancer le focus ».',
  welcomeDone: 'Compris',
  petStyleLabel: 'Style',
  petStyleAll: 'Tous',
  petStyleCozy: 'Cozy',
  petStylePixel: 'Pixel 16-bit',
  petStyleStudio: 'Studio 2D',
  petStyleCustom: 'Perso',
  statFocused: 'Concentré',
  statNudges: 'Rappels',
  statComebacks: 'Retours',
  weekTitle: '7 derniers jours : {time}',
  totalsHelp:
    'Pour le graphique du pop-up, pop_OUT garde les totaux quotidiens des 14 derniers jours : temps de focus, sessions, objectifs atteints, rappels et retours. Jamais le nom des sites ni les tâches.',
  clearTotals: 'Supprimer les totaux quotidiens',
  totalsCleared: 'Supprimé',
  addToPreset: 'Ajouter {site} à {preset}',
});

const dict: Record<Lang, Record<Key, string>> = { en, zh, es, ar, fr };

export function t(lang: Lang, key: Key): string {
  // A language this version doesn't know (settings from a newer version) falls back to English.
  return dict[lang]?.[key] ?? en[key];
}

/**
 * A value put into right-to-left text (a site name, a task, a number) is wrapped in
 * Unicode "isolate" marks. Without them the browser can pull the punctuation around it to the
 * wrong side, e.g. the "؟" after "youtube.com". They are invisible.
 */
export function isolate(lang: Lang, value: string | number): string {
  return isRtl(lang) ? `\u2068${value}\u2069` : String(value);
}

/** t() with {placeholders} filled in, e.g. tf('en', 'brokenPatterns', { list: 'a, b' }). */
export function tf(lang: Lang, key: Key, vars: Record<string, string | number>): string {
  return t(lang, key).replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? isolate(lang, vars[name]) : all));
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

function browserLocales(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  return navigator.languages?.length ? navigator.languages : [navigator.language ?? ''];
}

/**
 * The first of the browser's preferred languages that pop_OUT speaks ("fr-CA" → French,
 * any Chinese → Simplified Chinese), else English.
 */
export function detectLang(locales: readonly string[] = browserLocales()): Lang {
  for (const locale of locales) {
    const code = locale.toLowerCase().split(/[-_]/)[0];
    if (isLang(code)) return code;
  }
  return 'en';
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
  // The language for screen readers and fonts, the direction for the whole layout (Arabic is RTL).
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtl(lang) ? 'rtl' : 'ltr';
}
