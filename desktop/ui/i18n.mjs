export const copy = {
  es: {
    heading: 'Tu sesión de enfoque', task: 'Tarea', minutes: 'Duración en minutos',
    placeholder: '¿En qué vas a trabajar?', start: 'Iniciar sesión', pause: 'Pausar',
    resume: 'Reanudar', reset: 'Nueva sesión', ready: 'Ponle nombre a tu próxima tarea.',
    running: 'Pip te acompaña mientras trabajas.', paused: 'Sesión en pausa.',
    done: '¡Tiempo cumplido! Buen trabajo.', privacy: 'Todo se queda en este equipo',
    apps: 'Aplicaciones de trabajo', picker: 'Elige tus aplicaciones de trabajo entre las abiertas, o abre una y vuelve aquí. Si dejas la lista vacía, el reloj es manual.',
    openApps: 'Abiertas ahora',
    add: 'Añadir', remove: 'Quitar', active: 'Aplicación activa',
    preset: 'Perfil', presetWork: 'Trabajo', presetStudy: 'Estudio', presetProject: 'Proyecto',
    presetNumbered: 'Perfil {number}', renamePreset: 'Renombrar', newPreset: 'Nuevo perfil',
    presetName: 'Nombre del perfil', savePreset: 'Guardar', deletePreset: 'Borrar perfil',
    waiting: 'Abre una aplicación de trabajo para que el reloj avance.',
    distracted: 'El reloj está en pausa mientras estás fuera de tus aplicaciones de trabajo.',
    nudged: 'Pip · ¿Volvemos a la tarea que elegiste?',
    idle: 'En pausa mientras no estás.',
    restored: 'pop_OUT se cerró y tu sesión quedó en pausa. Reanúdala cuando quieras.',
    unavailable: 'Detección no disponible. El reloj está en pausa.',
    manual: 'Temporizador manual · El escritorio no ofrece detección compatible',
    manualNoApps: 'Temporizador manual · Añade aplicaciones de trabajo para recibir avisos',
    automatic: 'Detección local en {backend} · Pip te avisa tras {seconds} s fuera de tus apps',
    grace: 'Avisar tras', seconds10: '10 segundos', seconds30: '30 segundos', seconds60: '60 segundos',
    moreSettings: 'Más ajustes', repeat: 'Volver a avisar', repeatOff: 'Nunca', repeat2: 'Cada 2 minutos', repeat5: 'Cada 5 minutos',
    away: 'Pausar si me ausento', away2: '2 minutos', away5: '5 minutos', away10: '10 minutos', away15: '15 minutos',
    taskRequired: 'Escribe en qué vas a trabajar.',
    minutesInvalid: 'Escribe un número entero de minutos, de 1 a 180.', minutesBlank: 'en blanco',
    notifyTitle: 'Pip · pop_OUT', nudgeBody: '¿Volvemos a «{task}»?',
    doneTitle: '¡Tiempo cumplido!', doneBody: '{task} · {minutes} min de enfoque',
    summary: 'Enfoque: {minutes} min · {drifts} · Racha más larga: {streak} min',
    driftsZero: 'sin distracciones', driftsOne: '1 distracción', driftsOther: '{count} distracciones',
    today: 'Hoy · {minutes} min de enfoque',
    minutesLeft: '{minutes} min', windowTitle: '{minutes} min · {task}',
    languageLabel: 'Idioma', systemLanguage: 'Idioma del sistema',
  },
  en: {
    heading: 'Your focus session', task: 'Task', minutes: 'Duration in minutes',
    placeholder: 'What are you working on?', start: 'Start session', pause: 'Pause',
    resume: 'Resume', reset: 'New session', ready: 'Name your next task.',
    running: 'Pip is here while you work.', paused: 'Session paused.',
    done: 'Time’s up! Nice work.', privacy: 'Everything stays on this device',
    apps: 'Work apps', picker: 'Pick your work apps from the open ones, or open one and come back here. Leave the list empty for a manual timer.',
    openApps: 'Open now',
    add: 'Add', remove: 'Remove', active: 'Active app',
    preset: 'Preset', presetWork: 'Work', presetStudy: 'Study', presetProject: 'Project',
    presetNumbered: 'Preset {number}', renamePreset: 'Rename', newPreset: 'New preset',
    presetName: 'Preset name', savePreset: 'Save', deletePreset: 'Delete preset',
    waiting: 'Open a work app to start counting.',
    distracted: 'The timer is paused while you’re outside your work apps.',
    nudged: 'Pip · Ready to get back to your task?',
    idle: 'Paused while you’re away.',
    restored: 'pop_OUT was closed, so your session is paused. Resume when you’re ready.',
    unavailable: 'App detection is unavailable. The timer is paused.',
    manual: 'Manual timer · App detection is unavailable on this desktop',
    manualNoApps: 'Manual timer · Add work apps to get nudges',
    automatic: 'Local detection on {backend} · Pip nudges after {seconds}s outside your work apps',
    grace: 'Remind me after', seconds10: '10 seconds', seconds30: '30 seconds', seconds60: '60 seconds',
    moreSettings: 'More settings', repeat: 'Remind again', repeatOff: 'Never', repeat2: 'Every 2 minutes', repeat5: 'Every 5 minutes',
    away: 'Pause when I’m away for', away2: '2 minutes', away5: '5 minutes', away10: '10 minutes', away15: '15 minutes',
    taskRequired: 'Write what you’ll work on.',
    minutesInvalid: 'Enter a whole number of minutes, from 1 to 180.', minutesBlank: 'blank',
    notifyTitle: 'Pip · pop_OUT', nudgeBody: 'Ready to get back to “{task}”?',
    doneTitle: 'Time’s up!', doneBody: '{task} · {minutes} min focused',
    summary: 'Focused {minutes} min · {drifts} · Longest streak {streak} min',
    driftsZero: 'no drifts', driftsOne: '1 drift', driftsOther: '{count} drifts',
    today: 'Today · {minutes} min focused',
    minutesLeft: '{minutes} min', windowTitle: '{minutes} min · {task}',
    languageLabel: 'Language', systemLanguage: 'System language',
  },
  zh: {
    heading: '你的专注时段', task: '任务', minutes: '时长（分钟）',
    placeholder: '准备专注做什么？', start: '开始专注', pause: '暂停',
    resume: '继续', reset: '开启新专注', ready: '给下一个任务起个名字。',
    running: 'Pip 在你工作时陪着你。', paused: '专注已暂停。',
    done: '时间到！干得漂亮。', privacy: '所有数据都只保存在这台设备上',
    apps: '工作应用', picker: '从已打开的应用中选择你的工作应用，或先打开一个再回到这里。列表留空则为手动计时。',
    openApps: '当前已打开',
    add: '添加', remove: '移除', active: '当前应用',
    preset: '专注方案', presetWork: '工作', presetStudy: '学习', presetProject: '项目',
    presetNumbered: '方案 {number}', renamePreset: '重命名', newPreset: '新建方案',
    presetName: '方案名称', savePreset: '保存', deletePreset: '删除方案',
    waiting: '打开一个工作应用即可开始计时。',
    distracted: '你离开工作应用期间，计时已暂停。',
    nudged: 'Pip · 准备回到你的任务了吗？',
    idle: '你离开期间已暂停。',
    restored: 'pop_OUT 已关闭，你的专注已暂停。准备好后点击继续。',
    unavailable: '应用检测不可用，计时已暂停。',
    manual: '手动计时 · 此桌面不支持应用检测',
    manualNoApps: '手动计时 · 添加工作应用即可收到提醒',
    automatic: '在 {backend} 上本地检测 · 离开工作应用 {seconds} 秒后 Pip 会提醒你',
    grace: '多久后提醒我', seconds10: '10 秒', seconds30: '30 秒', seconds60: '60 秒',
    moreSettings: '更多设置', repeat: '再次提醒', repeatOff: '不再提醒', repeat2: '每 2 分钟', repeat5: '每 5 分钟',
    away: '离开多久后暂停', away2: '2 分钟', away5: '5 分钟', away10: '10 分钟', away15: '15 分钟',
    taskRequired: '请写下你要做的事。',
    minutesInvalid: '请输入 1 到 180 之间的整数分钟数。', minutesBlank: '空',
    notifyTitle: 'Pip · pop_OUT', nudgeBody: '准备回到“{task}”了吗？',
    doneTitle: '时间到！', doneBody: '{task} · 专注 {minutes} 分钟',
    summary: '专注 {minutes} 分钟 · {drifts} · 最长连续专注 {streak} 分钟',
    driftsZero: '没有分心', driftsOne: '分心 1 次', driftsOther: '分心 {count} 次',
    today: '今日专注 · {minutes} 分钟',
    minutesLeft: '{minutes} 分钟', windowTitle: '{minutes} 分钟 · {task}',
    languageLabel: '界面语言', systemLanguage: '跟随系统',
  },
  // Arabic counts in more forms than one and many: driftsTwo is for 2, driftsFew for 3 to 10
  // and driftsMany for 11 to 99 (see summaryText). Minutes use the short "د", as on Windows.
  ar: {
    heading: 'جلسة التركيز', task: 'المهمة', minutes: 'المدة بالدقائق',
    placeholder: 'على ماذا ستعمل؟', start: 'ابدأ الجلسة', pause: 'إيقاف مؤقت',
    resume: 'متابعة', reset: 'جلسة جديدة', ready: 'سمِّ مهمتك التالية.',
    running: 'Pip يرافقك أثناء عملك.', paused: 'الجلسة متوقفة مؤقتاً.',
    done: 'انتهى الوقت! عمل رائع.', privacy: 'كل شيء يبقى على هذا الجهاز',
    apps: 'تطبيقات العمل', picker: 'اختر تطبيقات عملك من التطبيقات المفتوحة، أو افتح تطبيقاً ثم عُد إلى هنا. اترك القائمة فارغة لاستخدام مؤقّت يدوي.',
    openApps: 'مفتوحة الآن',
    add: 'إضافة', remove: 'إزالة', active: 'التطبيق النشط',
    preset: 'وضع التركيز', presetWork: 'عمل', presetStudy: 'دراسة', presetProject: 'مشروع',
    presetNumbered: 'وضع {number}', renamePreset: 'إعادة تسمية', newPreset: 'وضع جديد',
    presetName: 'اسم الوضع', savePreset: 'حفظ', deletePreset: 'حذف الوضع',
    waiting: 'افتح تطبيق عمل ليبدأ العدّ.',
    distracted: 'المؤقّت متوقف ما دمت خارج تطبيقات عملك.',
    nudged: 'Pip · هل نعود إلى مهمتك؟',
    idle: 'متوقف مؤقتاً أثناء غيابك.',
    restored: 'أُغلق pop_OUT، لذا أُوقفت جلستك مؤقتاً. تابِعها متى كنت جاهزاً.',
    unavailable: 'رصد التطبيقات غير متاح. المؤقّت متوقف.',
    manual: 'مؤقّت يدوي · رصد التطبيقات غير متاح على سطح المكتب هذا',
    manualNoApps: 'مؤقّت يدوي · أضف تطبيقات عمل لتصلك التنبيهات',
    automatic: 'رصد محلي على {backend} · ينبّهك Pip بعد {seconds} ث خارج تطبيقات عملك',
    grace: 'نبّهني بعد', seconds10: '10 ثوانٍ', seconds30: '30 ثانية', seconds60: '60 ثانية',
    moreSettings: 'إعدادات إضافية', repeat: 'إعادة التنبيه', repeatOff: 'أبداً', repeat2: 'كل دقيقتين', repeat5: 'كل 5 دقائق',
    away: 'إيقاف مؤقت عند غيابي لمدة', away2: 'دقيقتين', away5: '5 دقائق', away10: '10 دقائق', away15: '15 دقيقة',
    taskRequired: 'اكتب ما ستعمل عليه.',
    minutesInvalid: 'اكتب عددًا صحيحًا من الدقائق، من 1 إلى 180.', minutesBlank: 'فارغ',
    notifyTitle: 'Pip · pop_OUT', nudgeBody: 'هل نعود إلى «{task}»؟',
    doneTitle: 'انتهى الوقت!', doneBody: '{task} · {minutes} د من التركيز',
    summary: 'التركيز: {minutes} د · {drifts} · أطول تركيز متواصل: {streak} د',
    driftsZero: 'بلا تشتت', driftsOne: 'تشتت واحد', driftsTwo: 'تشتتان',
    driftsFew: '{count} تشتتات', driftsMany: '{count} تشتتاً', driftsOther: '{count} تشتت',
    today: 'اليوم · {minutes} د من التركيز',
    minutesLeft: '{minutes} د', windowTitle: '{minutes} د · {task}',
    languageLabel: 'اللغة', systemLanguage: 'لغة النظام',
  },
  // French puts a no-break space (\u00a0) before ? ! : and between a number and its unit,
  // so the sign never wraps onto a line of its own.
  fr: {
    heading: 'Ta session de focus', task: 'Tâche', minutes: 'Durée en minutes',
    placeholder: 'Sur quoi vas-tu travailler\u00a0?', start: 'Lancer la session', pause: 'Pause',
    resume: 'Reprendre', reset: 'Nouvelle session', ready: 'Donne un nom à ta prochaine tâche.',
    running: 'Pip t’accompagne pendant que tu travailles.', paused: 'Session en pause.',
    done: 'Temps écoulé\u00a0! Beau travail.', privacy: 'Tout reste sur cet appareil',
    apps: 'Apps de travail', picker: 'Choisis tes apps de travail parmi celles qui sont ouvertes, ou ouvres-en une et reviens ici. Laisse la liste vide pour un minuteur manuel.',
    openApps: 'Ouvertes actuellement',
    add: 'Ajouter', remove: 'Retirer', active: 'App active',
    preset: 'Profil', presetWork: 'Travail', presetStudy: 'Études', presetProject: 'Projet',
    presetNumbered: 'Profil {number}', renamePreset: 'Renommer', newPreset: 'Nouveau profil',
    presetName: 'Nom du profil', savePreset: 'Enregistrer', deletePreset: 'Supprimer le profil',
    waiting: 'Ouvre une app de travail pour lancer le chrono.',
    distracted: 'Le chrono est en pause tant que tu es hors de tes apps de travail.',
    nudged: 'Pip · On retourne à ta tâche\u00a0?',
    idle: 'En pause pendant ton absence.',
    restored: 'pop_OUT a été fermé, ta session est donc en pause. Reprends-la quand tu veux.',
    unavailable: 'Détection des apps indisponible. Le chrono est en pause.',
    manual: 'Minuteur manuel · Ce bureau ne permet pas de détecter les apps',
    manualNoApps: 'Minuteur manuel · Ajoute des apps de travail pour recevoir des rappels',
    automatic: 'Détection locale sous {backend} · Pip te relance après {seconds}\u00a0s hors de tes apps de travail',
    grace: 'Me rappeler après', seconds10: '10\u00a0secondes', seconds30: '30\u00a0secondes', seconds60: '60\u00a0secondes',
    moreSettings: 'Plus de réglages', repeat: 'Rappeler encore', repeatOff: 'Jamais', repeat2: 'Toutes les 2\u00a0minutes', repeat5: 'Toutes les 5\u00a0minutes',
    away: 'Mettre en pause après une absence de', away2: '2\u00a0minutes', away5: '5\u00a0minutes', away10: '10\u00a0minutes', away15: '15\u00a0minutes',
    taskRequired: 'Écris sur quoi tu vas travailler.',
    minutesInvalid: 'Écris un nombre entier de minutes, de 1 à 180.', minutesBlank: 'vide',
    notifyTitle: 'Pip · pop_OUT', nudgeBody: 'On retourne à «\u00a0{task}\u00a0»\u00a0?',
    doneTitle: 'Temps écoulé\u00a0!', doneBody: '{task} · {minutes}\u00a0min de focus',
    summary: 'Focus\u00a0: {minutes}\u00a0min · {drifts} · Plus longue série\u00a0: {streak}\u00a0min',
    driftsZero: 'aucune distraction', driftsOne: '1\u00a0distraction', driftsOther: '{count}\u00a0distractions',
    today: 'Aujourd’hui · {minutes}\u00a0min de focus',
    minutesLeft: '{minutes}\u00a0min', windowTitle: '{minutes}\u00a0min · {task}',
    languageLabel: 'Langue', systemLanguage: 'Langue du système',
  },
};

/** The languages pop_OUT speaks, each named in itself, in the same order as the Windows app. */
export const languages = [
  { code: 'en', name: 'English', tag: 'en' },
  // "zh-CN" asks the system for Simplified Chinese fonts rather than Japanese or Traditional ones.
  { code: 'zh', name: '简体中文', tag: 'zh-CN' },
  { code: 'es', name: 'Español', tag: 'es' },
  { code: 'ar', name: 'العربية', tag: 'ar', rtl: true },
  { code: 'fr', name: 'Français', tag: 'fr' },
];

const byCode = new Map(languages.map((language) => [language.code, language]));

export function isLanguage(code) {
  return byCode.has(code);
}

/**
 * The first of the system's preferred languages that pop_OUT speaks, or English.
 * Accepts browser tags ("zh-TW") and Linux locales ("fr_CA.UTF-8").
 */
export function systemLanguage(preferred) {
  for (const tag of preferred ?? []) {
    const code = String(tag).toLowerCase().split(/[-_.@]/)[0];
    if (byCode.has(code)) return code;
  }
  return 'en';
}

/** The lang tag and text direction for the page. */
export function pageLanguage(code) {
  const language = byCode.get(code) ?? byCode.get('en');
  return { lang: language.tag, dir: language.rtl ? 'rtl' : 'ltr' };
}

/**
 * Keeps text typed by the user, such as a task name, in its own direction run. Without it an
 * English task inside Arabic text (or an Arabic one inside English) drags the numbers and
 * punctuation next to it to the wrong side.
 */
export function isolate(text) {
  return '\u2068' + text + '\u2069';
}

/** Fills {name} placeholders. Unknown names stay visible so a missing value is easy to spot. */
export function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match));
}
