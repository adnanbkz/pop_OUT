// pop_OUT — Tactile Editorial Site + Live Playable Desktop Simulator
// Zero external dependencies, 100% offline, 5 languages (EN, ES, ZH, AR RTL, FR).

const I18N = {
  en: {
    dir: 'ltr',
    navPets: 'Pets',
    navDownload: 'Download',
    heroTitleHtml: 'A living focus pet.<br />Now on your <span class="marker">screen</span>',
    heroCtaDownload: 'Download Free',
    heroCtaOpen: '100% Offline',
    heroCtaGithub: 'View on GitHub',
    heroSub: 'Name your task and pick the apps and sites that count. The timer only runs there. Drift away and your pet pops out to bring you back.',
    simFocusing: 'Focus',
    simPaused: 'Paused',
    simDone: 'Done',
    shieldOff: 'Shield: Off',
    shieldOn: 'Shield: On',
    motivateOn: 'Quotes: On',
    motivateOff: 'Quotes: Off',
    tagAllowed: 'Focus',
    tagBlocked: 'Distraction',
    ytVideoTitle: '10 Hours of Cats Knocking Over Cups',
    dcMsg1: 'check this meme real quick 😂',
    dcMsg2: 'hopping on ranked in 5 min?',
    btnBack: 'Back to work',
    btnShield: 'Shield it',
    psstHint: '▸ Psst… click YouTube, toggle Shield, or drag the pet!',
    nudgeYoutube: 'Hey! YouTube? Back to work?',
    nudgeDiscord: 'Discord can wait — stay in flow!',
    nudgeShielded: 'Shielded! Distraction hidden.',
    nudgePat: 'Purrr! ♥',
    nudgeGoal: '25 min real focus! Nice!',
    motivate1: 'You’re in the zone ✨ Keep rolling!',
    motivate2: 'One small win at a time.',
    motivate3: 'Deep focus looks great on you.',
    motivate4: 'Stay steady — future you says thanks!',
    islandShielded: 'Shielded · Distraction hidden',
    islandGoal: '25:00 · Focus goal reached!',
    islandPaused: 'Timer paused · Distraction',
    petsTitle: '10 pets on Windows and in the browser. Pip everywhere.',
    styleAll: 'All',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    moodIdle: 'Idle',
    moodHappy: 'Happy',
    moodAlert: 'Alert',
    moodAnnoyed: 'Grumpy',
    moodCelebrate: 'Party',
    petPipTag: 'Sprout',
    petMisoTag: 'Cat',
    petOllieTag: 'Owl',
    petBobaTag: 'Capybara',
    petKeroTag: 'Frog',
    petBittyTag: '16-bit Shiba',
    petByteTag: '16-bit Robot',
    petNoriTag: '16-bit Cat',
    petKumaTag: 'Red Panda',
    petAxoTag: 'Axolotl',
    petCustomCta: 'Import any 4×5 PNG sprite',
    feat1: 'Floating<br />desktop pet',
    feat2: 'Instant<br />Focus Shield',
    feat3: 'Dynamic<br />Island iOS',
    feat4: 'Android<br />pet overlay',
    feat5: 'Focus presets<br />for apps &amp; sites',
    feat6: 'Custom<br />2D sprites',
    feat7: '100% offline<br />zero tracking',
    feat8Top: 'Light on battery',
    feat8Bot: 'no polling',
    dlTitle: 'Download pop_OUT',
    dlBadge: 'Free · Open Source · MIT',
    dlForYou: 'For your system',
    hintMac: 'On a Mac? Use the browser extension today.',
    hintMobile: 'Mobile apps are coming soon. Open this page on your computer.',
    dlShare: 'Share this page',
    dlBrowser: 'Browser',
    linkDemo: '3D Demo',
    linkDocs: 'How it works',
    linkSpec: 'Pet Spec',
    footerMeta: 'MIT · 100% Offline',
    dlSoon: 'Coming soon',
    linkPrivacy: 'Privacy',
    whereAll: 'Every platform',
    betaWord: 'beta',
    noteWindows: 'SmartScreen may warn: More info → Run anyway',
    noteLinux: 'Detects apps on X11 and Sway; manual timer on GNOME/KDE Wayland',
    noteBrowser: 'Chrome, Edge, Brave: Load unpacked. Firefox: temporary add-on for now',
    linkInstall: 'Install guide',
    dockUnread: '{n} unread',
    metaTitle: 'pop_OUT — A living focus pet, now on your screen',
    metaDesc: 'Name your task, pick the apps and sites that count, and your pet pops out when you drift. pop_OUT is free, open source and 100% offline. Public beta for Windows, Linux and Chrome/Firefox; Android and iOS coming soon.',
    labelNav: 'Primary navigation',
    labelLang: 'Language',
    labelWallpaper: 'Switch wallpaper',
    labelPet: 'Pat or drag the pet',
    labelDock: 'Desktop apps',
    labelGoal: 'Complete focus goal',
    labelStyle: 'Art style',
    labelMood: 'Mood',
    labelHighlights: 'Highlights',
    ytMeta: '4.8M views · Autoplay',
    linkIssues: 'Issues',
  },
  es: {
    dir: 'ltr',
    navPets: 'Mascotas',
    navDownload: 'Descargar',
    heroTitleHtml: 'Tu mascota de foco.<br />Viva en tu <span class="marker">pantalla</span>',
    heroCtaDownload: 'Descargar gratis',
    heroCtaOpen: '100% Offline',
    heroCtaGithub: 'Ver en GitHub',
    heroSub: 'Ponle nombre a tu tarea y elige las apps y webs que cuentan. El reloj solo avanza ahí. Si te desvías, tu mascota aparece para traerte de vuelta.',
    simFocusing: 'Foco',
    simPaused: 'En pausa',
    simDone: 'Hecho',
    shieldOff: 'Escudo: Off',
    shieldOn: 'Escudo: On',
    motivateOn: 'Frases: On',
    motivateOff: 'Frases: Off',
    tagAllowed: 'Foco',
    tagBlocked: 'Distracción',
    ytVideoTitle: '10 horas de gatos tirando tazas',
    dcMsg1: 'mira este meme rápido 😂',
    dcMsg2: '¿echamos una partida en 5 min?',
    btnBack: 'Volver al foco',
    btnShield: 'Activar escudo',
    psstHint: '▸ Psst… ¡haz clic en YouTube, activa el Escudo o arrastra la mascota!',
    nudgeYoutube: '¡Ey! ¿YouTube? ¿Volvemos?',
    nudgeDiscord: 'Discord puede esperar — ¡sigue en flujo!',
    nudgeShielded: '¡Bloqueado! De vuelta al foco.',
    nudgePat: '¡Gracias! ♥',
    nudgeGoal: '¡25 min de foco real!',
    motivate1: '¡Vas en racha ✨ sigue así!',
    motivate2: 'Un paso a la vez. Tú puedes.',
    motivate3: 'Qué buen ritmo de foco llevas.',
    motivate4: 'Cada minuto enfocado suma.',
    islandShielded: 'Escudo · Distracción apartada',
    islandGoal: '25:00 · ¡Meta cumplida!',
    islandPaused: 'Reloj en pausa · Distracción',
    petsTitle: '10 mascotas en Windows y en el navegador. Pip, en todas partes.',
    styleAll: 'Todas',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    moodIdle: 'Reposo',
    moodHappy: 'Feliz',
    moodAlert: 'Alerta',
    moodAnnoyed: 'Serio',
    moodCelebrate: 'Fiesta',
    petPipTag: 'Brote',
    petMisoTag: 'Gato',
    petOllieTag: 'Búho',
    petBobaTag: 'Capibara',
    petKeroTag: 'Rana',
    petBittyTag: 'Shiba 16-bit',
    petByteTag: 'Robot 16-bit',
    petNoriTag: 'Gato 16-bit',
    petKumaTag: 'Panda rojo',
    petAxoTag: 'Ajolote',
    petCustomCta: 'Importa cualquier sprite PNG 4×5',
    feat1: 'Mascota libre<br />en pantalla',
    feat2: 'Escudo de foco<br />al instante',
    feat3: 'Dynamic Island<br />en iOS',
    feat4: 'Overlay nativo<br />en Android',
    feat5: 'Perfiles de foco<br />para apps y webs',
    feat6: 'Sprites 2D<br />propios',
    feat7: '100% offline<br />cero rastreo',
    feat8Top: 'Ligera con la batería',
    feat8Bot: 'sin sondeo',
    dlTitle: 'Descarga pop_OUT',
    dlBadge: 'Gratis · Open Source · MIT',
    dlForYou: 'Para tu sistema',
    hintMac: '¿Usas Mac? Usa hoy la extensión del navegador.',
    hintMobile: 'Las apps móviles llegarán pronto. Abre esta página en tu ordenador.',
    dlShare: 'Compartir esta página',
    dlBrowser: 'Navegador',
    linkDemo: 'Demo 3D',
    linkDocs: 'Cómo funciona',
    linkSpec: 'Formato Pet',
    footerMeta: 'MIT · 100% Offline',
    dlSoon: 'Próximamente',
    linkPrivacy: 'Privacidad',
    whereAll: 'Todas las plataformas',
    betaWord: 'beta',
    noteWindows: 'SmartScreen puede avisar: Más información → Ejecutar de todas formas',
    noteLinux: 'Detecta apps en X11 y Sway; temporizador manual en GNOME/KDE Wayland',
    noteBrowser: 'Chrome, Edge, Brave: Cargar descomprimida. Firefox: complemento temporal por ahora',
    linkInstall: 'Guía de instalación',
    dockUnread: '{n} sin leer',
    metaTitle: 'pop_OUT — Tu mascota de foco, viva en tu pantalla',
    metaDesc: 'Ponle nombre a tu tarea, elige las apps y webs que cuentan y tu mascota aparece cuando te desvías. pop_OUT es gratis, de código abierto y 100% offline. Beta pública para Windows, Linux y Chrome/Firefox; Android e iOS, próximamente.',
    labelNav: 'Navegación principal',
    labelLang: 'Idioma',
    labelWallpaper: 'Cambiar fondo de pantalla',
    labelPet: 'Acaricia o arrastra la mascota',
    labelDock: 'Apps del escritorio',
    labelGoal: 'Completar la meta de foco',
    labelStyle: 'Estilo artístico',
    labelMood: 'Estado de ánimo',
    labelHighlights: 'Lo más destacado',
    ytMeta: '4,8 M de visualizaciones · Reproducción automática',
    linkIssues: 'Incidencias',
  },
  zh: {
    dir: 'ltr',
    navPets: '宠物',
    navDownload: '下载',
    heroTitleHtml: '活在屏幕上的<br /><span class="marker">专注宠物</span>',
    heroCtaDownload: '免费下载',
    heroCtaOpen: '100% 离线',
    heroCtaGithub: '在 GitHub 上查看',
    heroSub: '写下你的任务，选好算数的应用和网站。计时器只在那里走动。一走神，你的宠物就会跳出来把你拉回来。',
    simFocusing: '专注中',
    simPaused: '已暂停',
    simDone: '完成',
    shieldOff: '护盾: 关',
    shieldOn: '护盾: 开',
    motivateOn: '鼓励: 开',
    motivateOff: '鼓励: 关',
    tagAllowed: '专注',
    tagBlocked: '分心',
    ytVideoTitle: '10 小时猫咪推杯子合集',
    dcMsg1: '快来看这个梗图 😂',
    dcMsg2: '5 分钟后开黑吗？',
    btnBack: '回到专注',
    btnShield: '开启护盾',
    psstHint: '▸ 试试点一下 YouTube、切换护盾，或拖动桌面宠物！',
    nudgeYoutube: '嘿！看 YouTube？回正轨吧？',
    nudgeDiscord: 'Discord 等会再看，保持心流！',
    nudgeShielded: '已拦截！已回到专注窗口。',
    nudgePat: '谢谢摸头！♥',
    nudgeGoal: '25 分钟真实专注达成！',
    motivate1: '状态超棒 ✨ 继续保持！',
    motivate2: '一次专注做好一件事。',
    motivate3: '心流节奏稳稳的！',
    motivate4: '坚持下去，未来的你会感谢现在。',
    islandShielded: '专注护盾 · 已收起分心窗口',
    islandGoal: '25:00 · 专注目标达成！',
    islandPaused: '计时暂停 · 检测到分心',
    petsTitle: 'Windows 版和浏览器扩展有 10 只宠物，Pip 全平台都有。',
    styleAll: '全部',
    styleCozy: '萌趣',
    stylePixel: '16-bit 像素',
    styleStudio: '绘本 2D',
    moodIdle: '待机',
    moodHappy: '开心',
    moodAlert: '提醒',
    moodAnnoyed: '严肃',
    moodCelebrate: '庆祝',
    petPipTag: '小芽',
    petMisoTag: '小猫',
    petOllieTag: '猫头鹰',
    petBobaTag: '水豚',
    petKeroTag: '青蛙',
    petBittyTag: '16-bit 柴犬',
    petByteTag: '16-bit 机器人',
    petNoriTag: '16-bit 黑猫',
    petKumaTag: '小熊猫',
    petAxoTag: '六角恐龙',
    petCustomCta: '导入任意 4×5 PNG 精灵图',
    feat1: '自由拖动<br />桌面宠物',
    feat2: '瞬间拦截<br />专注护盾',
    feat3: 'iOS 灵动岛<br />实时活动',
    feat4: 'Android<br />悬浮宠物',
    feat5: '专注方案<br />应用与网站',
    feat6: '自定义<br />2D 角色',
    feat7: '100% 离线<br />零追踪',
    feat8Top: '省电轻量',
    feat8Bot: '零轮询',
    dlTitle: '下载 pop_OUT',
    dlBadge: '免费 · 开源 · MIT',
    dlForYou: '适合你的系统',
    hintMac: '在用 Mac？现在就用浏览器扩展吧。',
    hintMobile: '手机应用即将推出。请在电脑上打开此页面。',
    dlShare: '分享此页面',
    dlBrowser: '浏览器',
    linkDemo: '3D 演示',
    linkDocs: '工作原理',
    linkSpec: '精灵规范',
    footerMeta: 'MIT · 100% 离线',
    dlSoon: '即将推出',
    linkPrivacy: '隐私',
    whereAll: '全平台',
    betaWord: '测试版',
    noteWindows: 'SmartScreen 可能会提示：更多信息 → 仍要运行',
    noteLinux: '在 X11 和 Sway 上自动识别应用；GNOME/KDE Wayland 上需手动计时',
    noteBrowser: 'Chrome、Edge、Brave：加载已解压的扩展程序。Firefox：暂为临时附加组件',
    linkInstall: '安装指南',
    dockUnread: '{n} 条未读',
    metaTitle: 'pop_OUT — 活在屏幕上的专注宠物',
    metaDesc: '写下你的任务，选好算数的应用和网站，一走神，宠物就会跳出来。pop_OUT 免费、开源、100% 离线。Windows、Linux 和 Chrome/Firefox 公开测试版；Android 和 iOS 即将推出。',
    labelNav: '主导航',
    labelLang: '语言',
    labelWallpaper: '切换壁纸',
    labelPet: '摸摸或拖动宠物',
    labelDock: '桌面应用',
    labelGoal: '完成专注目标',
    labelStyle: '画风',
    labelMood: '心情',
    labelHighlights: '亮点',
    ytMeta: '480 万次观看 · 自动播放',
    linkIssues: '问题反馈',
  },
  ar: {
    dir: 'rtl',
    navPets: 'المرافقون',
    navDownload: 'تنزيل',
    heroTitleHtml: 'مرافق تركيز حيّ.<br />الآن على <span class="marker">شاشتك</span>',
    heroCtaDownload: 'تنزيل مجاني',
    heroCtaOpen: '100% أوفلاين',
    heroCtaGithub: 'عرض على GitHub',
    heroSub: 'سمِّ مهمتك واختر التطبيقات والمواقع التي تُحتسب. لا يتقدّم المؤقّت إلا عليها. وإن شردت، يظهر مرافقك ليعيدك إلى عملك.',
    simFocusing: 'تركيز',
    simPaused: 'متوقف',
    simDone: 'تم',
    shieldOff: 'الدرع: مغلق',
    shieldOn: 'الدرع: نشط',
    motivateOn: 'عبارات: نشط',
    motivateOff: 'عبارات: مغلق',
    tagAllowed: 'تركيز',
    tagBlocked: 'تشتيت',
    ytVideoTitle: '10 ساعات من القطط تُسقط الأكواب',
    dcMsg1: 'شاهد هذا الميم بسرعة 😂',
    dcMsg2: 'نلعب مباراة بعد 5 دقائق؟',
    btnBack: 'العودة للعمل',
    btnShield: 'تفعيل الدرع',
    psstHint: '▸ جرّب النقر على YouTube أو تشغيل الدرع أو سحب المرافق!',
    nudgeYoutube: 'مهلاً! يوتيوب؟ نعود للعمل؟',
    nudgeDiscord: 'Discord ينتظر — حافظ على تركيزك!',
    nudgeShielded: 'تم الحجب! عدت إلى مسارك.',
    nudgePat: 'شكراً! ♥',
    nudgeGoal: '25 دقيقة من التركيز الحقيقي!',
    motivate1: 'أنت في قمة تركيزك ✨ واصل!',
    motivate2: 'خطوة صغيرة في كل مرة.',
    motivate3: 'إيقاع رائع — استمر هكذا!',
    motivate4: 'كل دقيقة تركيز تصنع فرقاً.',
    islandShielded: 'الدرع نشط · تم إخفاء التشتيت',
    islandGoal: '25:00 · تحقق هدف التركيز!',
    islandPaused: 'المؤقّت متوقف · تشتيت',
    petsTitle: '10 مرافقين على Windows وفي المتصفح. وPip في كل مكان.',
    styleAll: 'الكل',
    styleCozy: 'لطيف',
    stylePixel: 'بكسل 16-bit',
    styleStudio: 'ستوديو 2D',
    moodIdle: 'هادئ',
    moodHappy: 'سعيد',
    moodAlert: 'منتبه',
    moodAnnoyed: 'حازم',
    moodCelebrate: 'احتفال',
    petPipTag: 'برعم',
    petMisoTag: 'قط',
    petOllieTag: 'بومة',
    petBobaTag: 'كابيبارا',
    petKeroTag: 'ضفدع',
    petBittyTag: 'شيبا 16-bit',
    petByteTag: 'روبوت 16-bit',
    petNoriTag: 'قط 16-bit',
    petKumaTag: 'باندا أحمر',
    petAxoTag: 'أكسولوتل',
    petCustomCta: 'استورد أي صورة PNG 4×5',
    feat1: 'مرافق عائم<br />على شاشتك',
    feat2: 'درع تركيز<br />فوري وآمن',
    feat3: 'الجزيرة التفاعلية<br />لـ iOS',
    feat4: 'مرافق عائم<br />لـ Android',
    feat5: 'أوضاع تركيز<br />للتطبيقات والمواقع',
    feat6: 'شخصيات 2D<br />مخصّصة',
    feat7: '100% أوفلاين<br />صفر تتبع',
    feat8Top: 'خفيف على البطارية',
    feat8Bot: 'بلا فحص متكرر',
    dlTitle: 'نزّل pop_OUT',
    dlBadge: 'مجاني · مفتوح المصدر · MIT',
    dlForYou: 'مناسب لنظامك',
    hintMac: 'تستخدم Mac؟ استخدم إضافة المتصفح اليوم.',
    hintMobile: 'تطبيقات الهاتف قادمة قريبًا. افتح هذه الصفحة على حاسوبك.',
    dlShare: 'شارك هذه الصفحة',
    dlBrowser: 'المتصفح',
    linkDemo: 'العرض 3D',
    linkDocs: 'كيف يعمل',
    linkSpec: 'تنسيق الصور',
    footerMeta: 'MIT · 100% أوفلاين',
    dlSoon: 'قريبًا',
    linkPrivacy: 'الخصوصية',
    whereAll: 'كل المنصات',
    betaWord: 'تجريبي',
    noteWindows: 'قد يحذّرك SmartScreen: مزيد من المعلومات ← التشغيل على أي حال',
    noteLinux: 'يكتشف التطبيقات على X11 وSway؛ المؤقّت يدوي على GNOME/KDE Wayland',
    noteBrowser: 'Chrome وEdge وBrave: تحميل الإضافة غير المضغوطة. Firefox: إضافة مؤقتة حالياً',
    linkInstall: 'دليل التثبيت',
    dockUnread: 'رسائل غير مقروءة: {n}',
    metaTitle: 'pop_OUT — مرافق تركيز حيّ على شاشتك',
    metaDesc: 'سمِّ مهمتك واختر التطبيقات والمواقع التي تُحتسب، وسيظهر مرافقك عندما تشرد. pop_OUT مجاني ومفتوح المصدر ويعمل أوفلاين 100%. نسخة تجريبية عامة لـ Windows وLinux وChrome/Firefox؛ وAndroid وiOS قريبًا.',
    labelNav: 'التنقل الرئيسي',
    labelLang: 'اللغة',
    labelWallpaper: 'تغيير الخلفية',
    labelPet: 'ربّت على المرافق أو اسحبه',
    labelDock: 'تطبيقات سطح المكتب',
    labelGoal: 'إكمال هدف التركيز',
    labelStyle: 'النمط الفني',
    labelMood: 'المزاج',
    labelHighlights: 'أبرز الميزات',
    ytMeta: '4.8 مليون مشاهدة · تشغيل تلقائي',
    linkIssues: 'الإبلاغ عن مشكلة',
  },
  fr: {
    // French puts a space before : ; ! ? and %. It is a no-break one (\u00A0 before ':', a narrow
    // \u202F before the rest), so a line never starts with the punctuation on narrow screens.
    dir: 'ltr',
    navPets: 'Compagnons',
    navDownload: 'Télécharger',
    heroTitleHtml: 'Un compagnon de focus.<br />Vivant sur ton <span class="marker">écran</span>',
    heroCtaDownload: 'Télécharger',
    heroCtaOpen: '100% Hors ligne',
    heroCtaGithub: 'Voir sur GitHub',
    heroSub: 'Nomme ta tâche et choisis les apps et sites qui comptent. Le chrono n’avance que là. Si tu décroches, ton compagnon surgit pour te ramener.',
    simFocusing: 'Focus',
    simPaused: 'En pause',
    simDone: 'Terminé',
    shieldOff: 'Bouclier: Off',
    shieldOn: 'Bouclier: On',
    motivateOn: 'Phrases: On',
    motivateOff: 'Phrases: Off',
    tagAllowed: 'Focus',
    tagBlocked: 'Distraction',
    ytVideoTitle: '10 heures de chats qui renversent des tasses',
    dcMsg1: 'regarde ce mème vite 😂',
    dcMsg2: 'on lance une game dans 5 min\u202F?',
    btnBack: 'Retour au focus',
    btnShield: 'Activer bouclier',
    psstHint: '▸ Psst… clique sur YouTube, active le Bouclier ou déplace le compagnon\u202F!',
    nudgeYoutube: 'Hé\u202F! YouTube\u202F? On y retourne\u202F?',
    nudgeDiscord: 'Discord peut attendre — reste dans le flow\u202F!',
    nudgeShielded: 'Bloqué\u202F! De retour au travail.',
    nudgePat: 'Ronron\u202F! ♥',
    nudgeGoal: '25 min de vrai focus\u202F! Bravo\u202F!',
    motivate1: 'Tu es dans ta zone ✨ Continue\u202F!',
    motivate2: 'Un petit pas à la fois.',
    motivate3: 'Super rythme — garde le cap\u202F!',
    motivate4: 'Chaque minute de focus compte.',
    islandShielded: 'Bouclier · Distraction écartée',
    islandGoal: '25:00 · Objectif atteint\u202F!',
    islandPaused: 'Chrono en pause · Distraction',
    petsTitle: '10 compagnons sur Windows et dans le navigateur. Pip partout.',
    styleAll: 'Tous',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    moodIdle: 'Repos',
    moodHappy: 'Content',
    moodAlert: 'Alerte',
    moodAnnoyed: 'Ferme',
    moodCelebrate: 'Fête',
    petPipTag: 'Pousse',
    petMisoTag: 'Chat',
    petOllieTag: 'Hibou',
    petBobaTag: 'Capybara',
    petKeroTag: 'Grenouille',
    petBittyTag: 'Shiba 16-bit',
    petByteTag: 'Robot 16-bit',
    petNoriTag: 'Chat 16-bit',
    petKumaTag: 'Panda roux',
    petAxoTag: 'Axolotl',
    petCustomCta: 'Importe n’importe quel sprite PNG 4×5',
    feat1: 'Compagnon libre<br />sur ton écran',
    feat2: 'Bouclier Focus<br />instantané',
    feat3: 'Dynamic Island<br />sur iOS',
    feat4: 'Overlay natif<br />sur Android',
    feat5: 'Profils de focus<br />apps et sites',
    feat6: 'Sprites 2D<br />personnalisés',
    feat7: '100% hors ligne<br />zéro suivi',
    feat8Top: 'Léger pour la batterie',
    feat8Bot: 'zéro polling',
    dlTitle: 'Télécharger pop_OUT',
    dlBadge: 'Gratuit · Open Source · MIT',
    dlForYou: 'Pour ton système',
    hintMac: 'Sur Mac\u202F? Utilise l’extension de navigateur dès aujourd’hui.',
    hintMobile: 'Les applis mobiles arrivent bientôt. Ouvre cette page sur ton ordinateur.',
    dlShare: 'Partager cette page',
    dlBrowser: 'Navigateur',
    linkDemo: 'Démo 3D',
    linkDocs: 'Fonctionnement',
    linkSpec: 'Format Pet',
    footerMeta: 'MIT · 100% Hors ligne',
    dlSoon: 'Bientôt',
    linkPrivacy: 'Confidentialité',
    whereAll: 'Toutes les plateformes',
    betaWord: 'bêta',
    noteWindows: 'SmartScreen peut avertir\u00A0: Informations complémentaires → Exécuter quand même',
    noteLinux: 'Détecte les apps sur X11 et Sway\u202F; minuteur manuel sur GNOME/KDE Wayland',
    noteBrowser: 'Chrome, Edge, Brave\u00A0: Charger l’extension non empaquetée. Firefox\u00A0: module temporaire pour l’instant',
    linkInstall: 'Guide d’installation',
    dockUnread: '{n} en attente',
    metaTitle: 'pop_OUT — Un compagnon de focus, vivant sur ton écran',
    metaDesc: 'Nomme ta tâche, choisis les apps et sites qui comptent, et ton compagnon surgit quand tu décroches. pop_OUT est gratuit, open source et 100% hors ligne. Bêta publique pour Windows, Linux et Chrome/Firefox\u202F; Android et iOS bientôt.',
    labelNav: 'Navigation principale',
    labelLang: 'Langue',
    labelWallpaper: 'Changer de fond d’écran',
    labelPet: 'Caresse ou déplace le compagnon',
    labelDock: 'Apps du bureau',
    labelGoal: 'Atteindre l’objectif de focus',
    labelStyle: 'Style graphique',
    labelMood: 'Humeur',
    labelHighlights: 'Points forts',
    ytMeta: '4,8 M de vues · Lecture auto',
    linkIssues: 'Signaler un bug',
  },
};

const PET_NAMES = {
  pip: 'Pip',
  miso: 'Miso',
  ollie: 'Ollie',
  boba: 'Boba',
  kero: 'Kero',
  bitty: 'Bitty',
  byte: 'Byte',
  nori: 'Nori',
  kuma: 'Kuma',
  axo: 'Axo',
};

const APPS = {
  code: { title: 'focus_engine.rs — VS Code', distracted: false },
  figma: { title: 'Hero.fig — Figma', distracted: false },
  youtube: { title: 'YouTube — {browser}', distracted: true },
  discord: { title: '#general — Discord', distracted: true },
};

// The visitor's language choice, kept only in this browser (shared with the demo page).
const LANG_KEY = 'popout.lang';

const WALLPAPERS = ['twilight', 'sunset', 'forest'];

let currentLang = detectLang();
let currentPet = 'pip';
let currentApp = 'code';
let lastFocusApp = 'code';
let shieldEnabled = false;
let motivateEnabled = true;
let motivateIdx = 0;
let remainingSec = 24 * 60 + 58;
let wpIdx = 0;
let userDraggedPet = false;
let userPetSpot = null;
let goalDone = false;
let bubbleTimer;
let bubbleKey = '';
let islandTimer;
let islandKey = '';
let shieldTimer;
let walkTimer;
let dustInterval;
let motivateTimer;
let tickInterval;
let clockTimer;
let simTimersOn = false;
let simStartedOnce = false;
let usingKeyboard = false;
let announceTimer;
let pendingAnnouncement = '';

// First match wins: a ?lang= in the link, then the language the visitor picked here before,
// then the browser's languages in order of preference, then English.
function detectLang() {
  const match = (tag) => (tag ? Object.keys(I18N).find((l) => String(tag).toLowerCase().startsWith(l)) : undefined);
  let fromLink = null;
  let saved = null;
  try {
    fromLink = new URLSearchParams(location.search).get('lang');
  } catch {
    // no query string support: ignore
  }
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    // storage blocked (private mode, file:// in some browsers): ignore
  }
  const browser = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
  for (const tag of [fromLink, saved, ...browser]) {
    const lang = match(tag);
    if (lang) return lang;
  }
  return 'en';
}

// A click on a language button: apply it, remember it, and drop any ?lang= from the address
// so a reload keeps what the visitor just chose.
function chooseLanguage(lang) {
  applyLanguage(lang);
  try {
    localStorage.setItem(LANG_KEY, currentLang);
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
    // some file:// setups refuse replaceState: harmless
  }
}

function appTitle(appId) {
  return APPS[appId].title.replace('{browser}', tr('dlBrowser'));
}

// Window titles are app names, read left to right, except YouTube's, which ends in the translated
// word "Browser". In Arabic that one reads right to left, so "YouTube" stays first for the reader.
// (Right to left for all of them would push the "#" of "#general" to the far end.)
function showWinTitle(appId) {
  const el = document.getElementById('simWinTitle');
  if (!el) return;
  el.textContent = appTitle(appId);
  el.dir = APPS[appId].title.includes('{browser}') ? I18N[currentLang].dir : 'ltr';
}

function tr(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || '';
}

function applyLanguage(lang) {
  currentLang = I18N[lang] ? lang : 'en';
  const dict = I18N[currentLang];
  document.documentElement.lang = currentLang;
  document.documentElement.dir = dict.dir;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (!key || !dict[key]) return;
    if (dict[key].includes('<br')) {
      el.innerHTML = dict[key];
    } else {
      el.textContent = dict[key];
    }
  });

  const heroTitle = document.getElementById('heroTitle');
  if (heroTitle) heroTitle.innerHTML = dict.heroTitleHtml;

  // Tab title, description (read by link previews that run scripts) and the names screen readers hear.
  document.title = dict.metaTitle;
  document.querySelector('meta[name="description"]')?.setAttribute('content', dict.metaDesc);
  document.querySelectorAll('[data-i18n-label]').forEach((el) => {
    const label = dict[el.getAttribute('data-i18n-label')];
    if (!label) return;
    el.setAttribute('aria-label', label);
    if (el.hasAttribute('title')) el.title = label;
  });

  // The privacy page has English and Spanish sections; Spanish readers land on theirs.
  document.querySelectorAll('a[data-privacy-link]').forEach((a) => {
    a.setAttribute('href', currentLang === 'es' ? 'privacy.html#es' : 'privacy.html');
  });
  // The demo opens in the same language, even where pages can't share storage (file://).
  document.querySelectorAll('a[data-demo-link]').forEach((a) => {
    a.setAttribute('href', `${a.getAttribute('href').split('?')[0]}?lang=${currentLang}`);
  });

  // Texts the simulator is showing right now switch language too.
  showWinTitle(currentApp);
  const bubble = document.getElementById('petBubble');
  const bubbleText = document.getElementById('petBubbleText');
  if (bubble && bubbleText && !bubble.hidden && bubbleKey) bubbleText.textContent = tr(bubbleKey);
  const island = document.getElementById('dynamicIsland');
  const islandText = document.getElementById('islandText');
  if (island && islandText && island.classList.contains('expanded') && islandKey) islandText.textContent = tr(islandKey);

  // The simulated desktop keeps its left-to-right layout in every language (dir="ltr" on the stage),
  // but its texts follow the language, so an Arabic "25 ... !" keeps the number and "!" in place.
  document.querySelectorAll('#desktopStage [data-i18n], #petBubbleText, #islandText').forEach((el) => {
    el.dir = dict.dir;
  });

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === currentLang);
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === currentLang));
  });

  labelDock();
  syncSimulatorLabels();
}

// Dock buttons are named after their app. Their red badges are hidden from screen readers
// (a bare "1" or "3" would become the button's name), so the count goes into the name instead.
function labelDock() {
  document.querySelectorAll('[data-dock-app]').forEach((btn) => {
    const badge = btn.querySelector('.dock-badge');
    const name = btn.title;
    const unread = badge && !badge.hidden ? `, ${tr('dockUnread').replace('{n}', badge.textContent.trim())}` : '';
    btn.setAttribute('aria-label', name + unread);
  });
}

// One polite live region for the whole simulator. Messages that arrive together (island + bubble)
// are read as one sentence; clearing first makes a repeated message ("Purrr!") be read again.
function announce(text) {
  const live = document.getElementById('simAnnouncer');
  if (!live || !text) return;
  pendingAnnouncement = pendingAnnouncement ? `${pendingAnnouncement} ${text}` : text;
  live.textContent = '';
  clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => {
    live.textContent = pendingAnnouncement;
    pendingAnnouncement = '';
  }, 80);
}

// When a bubble button that has keyboard focus is about to disappear, move focus to the dock
// (the app we're going back to) instead of letting it drop to the top of the page.
function keepFocusOutOf(el) {
  if (!el || !el.contains(document.activeElement)) return;
  const target = APPS[currentApp].distracted ? lastFocusApp : currentApp;
  document.querySelector(`[data-dock-app="${target}"]`)?.focus();
}

// ==================== LIVE INTERACTIVE DESKTOP SIMULATOR ====================

function formatTimer(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function updateClock() {
  const clock = document.getElementById('simClock');
  if (!clock) return;
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  clock.textContent = `${h}:${m}`;
}

// Wakes once when the minute changes, instead of checking every 30 s.
function scheduleClock() {
  clearTimeout(clockTimer);
  updateClock();
  clockTimer = window.setTimeout(scheduleClock, 60000 - (Date.now() % 60000) + 50);
}

function renderTimer() {
  const timerEl = document.getElementById('simTimer');
  if (timerEl) timerEl.textContent = formatTimer(remainingSec);
}

// The menu-bar countdown only moves while a focus app is open, like the real timer.
// At zero it celebrates and stays at 00:00 until the next app switch starts a new session.
function tickFocusTimer() {
  if (goalDone || APPS[currentApp].distracted) return;
  remainingSec = Math.max(0, remainingSec - 1);
  renderTimer();
  if (remainingSec === 0) triggerCelebrate();
}

// The simulator's repeating timers (countdown, clock, quotes) run only while it is on screen and
// the tab is visible. They start the first time the visitor scrolls to it or touches it.
function startSimTimers() {
  if (simTimersOn || document.hidden) return;
  simTimersOn = true;
  scheduleClock();
  tickInterval = window.setInterval(tickFocusTimer, 1000);
  if (!APPS[currentApp].distracted) scheduleNextMotivation(simStartedOnce ? 9000 : 2400);
  simStartedOnce = true;
}

function stopSimTimers() {
  if (!simTimersOn) return;
  simTimersOn = false;
  clearInterval(tickInterval);
  clearTimeout(clockTimer);
  clearTimeout(motivateTimer);
}

function initSimTimers() {
  const stage = document.getElementById('desktopStage');
  let onScreen = false;
  const sync = () => (onScreen && !document.hidden ? startSimTimers() : stopSimTimers());
  watchOnScreen(stage, (visible) => {
    onScreen = visible;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  // Touching or tabbing into the simulator wakes it even before the observer reports.
  const wake = () => {
    onScreen = true;
    sync();
  };
  stage?.addEventListener('pointerdown', wake);
  stage?.addEventListener('focusin', wake);
}

function pulseIsland(key, tone = 'focus', ms = 2600) {
  const island = document.getElementById('dynamicIsland');
  const label = document.getElementById('islandText');
  if (!island || !label) return;
  clearTimeout(islandTimer);
  const text = tr(key);
  islandKey = key;
  island.dataset.tone = tone;
  label.textContent = text;
  island.classList.add('expanded');
  announce(text);
  islandTimer = window.setTimeout(() => {
    island.classList.remove('expanded');
    island.dataset.tone = 'focus';
    islandKey = '';
    label.textContent = 'pop_OUT';
  }, ms);
}

function showPetBubble(key, { actions = false, duration = 2600, kind = 'nudge' } = {}) {
  const bubble = document.getElementById('petBubble');
  const p = document.getElementById('petBubbleText');
  const acts = document.getElementById('petBubbleActions');
  if (!bubble || !p || !acts) return;
  clearTimeout(bubbleTimer);
  const text = tr(key);
  bubbleKey = key;
  bubble.dataset.kind = kind;
  p.textContent = text;
  if (!actions) keepFocusOutOf(acts);
  acts.hidden = !actions;
  bubble.hidden = false;
  // The periodic quotes stay silent for screen readers; everything the visitor caused is read out.
  if (kind !== 'motivate') announce(text);
  // A keyboard user who opened a distraction gets focus on "Back to work", so the nudge's
  // buttons are one key away (they come before the dock in the page, out of Tab's reach).
  const stage = document.getElementById('desktopStage');
  if (actions && usingKeyboard && stage && stage.contains(document.activeElement)) {
    document.getElementById('bubbleBackBtn')?.focus();
  }
  if (duration > 0) {
    bubbleTimer = window.setTimeout(() => {
      keepFocusOutOf(bubble);
      bubble.hidden = true;
    }, duration);
  }
}

function hidePetBubble() {
  clearTimeout(bubbleTimer);
  const bubble = document.getElementById('petBubble');
  if (!bubble) return;
  keepFocusOutOf(bubble);
  bubble.hidden = true;
}

function spawnDust(facingLeft) {
  const trail = document.getElementById('petDustTrail');
  if (!trail) return;
  const puff = document.createElement('span');
  puff.className = 'dust-puff';
  puff.style.setProperty('--dx', facingLeft ? '20px' : '-20px');
  trail.appendChild(puff);
  window.setTimeout(() => puff.remove(), 580);
}

function walkPetTo(mode, onArrive) {
  clearTimeout(walkTimer);
  clearInterval(dustInterval);
  const pet = document.getElementById('desktopPet');
  const stage = document.getElementById('desktopStage');
  if (!pet || !stage) {
    if (onArrive) onArrive();
    return;
  }
  const w = stage.clientWidth;
  if (w <= 720) {
    pet.style.left = '';
    pet.style.top = '';
    pet.dataset.state = mode === 'spotlight' ? 'spotlight' : 'rest';
    pet.dataset.edge = 'center';
    if (onArrive) onArrive();
    return;
  }

  // At rest the pet goes home: the corner, or the spot the visitor dragged it to.
  const home = userDraggedPet && userPetSpot ? userPetSpot : { left: Math.max(12, w - 134), top: 292 };
  const targetX = mode === 'spotlight' ? Math.min(w - 220, 520) : home.left;
  const targetY = mode === 'spotlight' ? 174 : home.top;
  const curX = parseFloat(pet.style.left) || Math.max(12, w - 134);
  const edge = mode === 'spotlight' || targetX <= w - 210 ? 'center' : 'right';

  const distance = Math.abs(targetX - curX);
  if (distance < 18) {
    pet.dataset.state = mode === 'spotlight' ? 'spotlight' : 'rest';
    pet.dataset.edge = edge;
    pet.style.left = `${targetX}px`;
    pet.style.top = `${targetY}px`;
    if (onArrive) onArrive();
    return;
  }

  const facingLeft = targetX < curX;
  pet.dataset.facing = facingLeft ? 'left' : 'right';
  pet.dataset.state = mode === 'spotlight' ? 'spotlight' : 'rest';
  pet.dataset.edge = edge;
  pet.classList.add('walking');
  hidePetBubble();

  // Trigger CSS walk transition smoothly across the screen
  pet.style.left = `${targetX}px`;
  pet.style.top = `${targetY}px`;

  spawnDust(facingLeft);
  dustInterval = window.setInterval(() => spawnDust(facingLeft), 160);

  walkTimer = window.setTimeout(() => {
    clearInterval(dustInterval);
    pet.classList.remove('walking');
    delete pet.dataset.facing;
    if (onArrive) onArrive();
  }, 840);
}

function positionPet(mode) {
  if (userDraggedPet) return;
  const pet = document.getElementById('desktopPet');
  const stage = document.getElementById('desktopStage');
  if (!pet || !stage) return;
  const w = stage.clientWidth;
  if (w <= 720) {
    pet.style.left = '';
    pet.style.top = '';
    pet.dataset.edge = 'center';
    return;
  }
  if (mode === 'nudge' || mode === 'spotlight') {
    pet.dataset.state = 'spotlight';
    pet.dataset.edge = 'center';
    pet.style.left = `${Math.min(w - 220, 520)}px`;
    pet.style.top = '174px';
  } else {
    pet.dataset.state = 'rest';
    pet.dataset.edge = 'right';
    pet.style.left = `${Math.max(12, w - 134)}px`;
    pet.style.top = '292px';
  }
}

function clampPetOnResize() {
  const pet = document.getElementById('desktopPet');
  const stage = document.getElementById('desktopStage');
  if (!pet || !stage) return;
  const w = stage.clientWidth;
  if (w <= 720) {
    userDraggedPet = false;
    userPetSpot = null;
    pet.style.left = '';
    pet.style.top = '';
    pet.dataset.edge = 'center';
    return;
  }
  if (!userDraggedPet) {
    positionPet(APPS[currentApp].distracted ? 'spotlight' : 'rest');
    return;
  }
  const curLeft = parseFloat(pet.style.left) || Math.max(12, w - 134);
  const curTop = parseFloat(pet.style.top) || 292;
  const maxX = Math.max(12, w - pet.offsetWidth - 12);
  const maxY = Math.max(54, stage.clientHeight - pet.offsetHeight - 86);
  pet.style.left = `${Math.max(12, Math.min(maxX, curLeft))}px`;
  pet.style.top = `${Math.max(54, Math.min(maxY, curTop))}px`;
  // Keep the pet's home spot inside the smaller stage too.
  if (userPetSpot) userPetSpot = { left: Math.min(userPetSpot.left, maxX), top: Math.min(userPetSpot.top, maxY) };
  pet.dataset.edge = curLeft > w - 210 ? 'right' : 'center';
}

function sayMotivationalQuote() {
  // Quietly wait at "Done": the goal message stays, and quotes come back with the next session.
  if (!motivateEnabled || goalDone || APPS[currentApp].distracted) return;
  const sprite = document.getElementById('desktopPetSprite');
  const key = `motivate${(motivateIdx % 4) + 1}`;
  motivateIdx += 1;
  if (sprite) sprite.dataset.mood = 'happy';
  showPetBubble(key, { actions: false, duration: 4200, kind: 'motivate' });
  window.setTimeout(() => {
    if (sprite && sprite.dataset.mood === 'happy' && !APPS[currentApp].distracted) {
      sprite.dataset.mood = 'idle';
    }
  }, 4200);
}

function scheduleNextMotivation(delayMs = 11000) {
  clearTimeout(motivateTimer);
  // No quotes while the simulator is off screen or the tab is hidden (see startSimTimers), or once
  // the goal is reached (openSimApp starts them again with the next session).
  if (!motivateEnabled || goalDone || !simTimersOn) return;
  motivateTimer = window.setTimeout(() => {
    sayMotivationalQuote();
    scheduleNextMotivation(12000);
  }, delayMs);
}

function syncSimulatorLabels() {
  const distracted = APPS[currentApp].distracted;
  const statusPill = document.getElementById('focusStatusPill');
  const statusLabel = document.getElementById('simStatusLabel');
  const winTag = document.getElementById('simWinTag');
  const shieldBtn = document.getElementById('shieldToggleBtn');
  const shieldLabel = document.getElementById('shieldToggleLabel');
  const motBtn = document.getElementById('motivateToggleBtn');
  const motLabel = document.getElementById('motivateToggleLabel');

  if (statusPill) statusPill.dataset.state = distracted ? 'paused' : 'focus';
  if (statusLabel) statusLabel.textContent = tr(distracted ? 'simPaused' : goalDone ? 'simDone' : 'simFocusing');
  if (winTag) winTag.textContent = tr(distracted ? 'tagBlocked' : 'tagAllowed');
  if (shieldBtn) shieldBtn.setAttribute('aria-pressed', String(shieldEnabled));
  if (shieldLabel) shieldLabel.textContent = tr(shieldEnabled ? 'shieldOn' : 'shieldOff');
  if (motBtn) motBtn.setAttribute('aria-pressed', String(motivateEnabled));
  if (motLabel) motLabel.textContent = tr(motivateEnabled ? 'motivateOn' : 'motivateOff');
}

function openSimApp(appId) {
  if (!APPS[appId]) return;
  clearTimeout(shieldTimer);
  if (goalDone) {
    goalDone = false;
    remainingSec = 25 * 60;
    renderTimer();
  }
  currentApp = appId;
  const info = APPS[appId];
  if (!info.distracted) lastFocusApp = appId;

  const win = document.getElementById('simWindow');
  const sprite = document.getElementById('desktopPetSprite');

  if (win) {
    win.classList.remove('minimizing', 'pop-in');
    void win.offsetWidth;
    win.dataset.app = appId;
    win.classList.add('pop-in');
  }
  showWinTitle(appId);

  document.querySelectorAll('[data-app-view]').forEach((v) => {
    v.classList.toggle('active', v.dataset.appView === appId);
  });
  document.querySelectorAll('[data-dock-app]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.dockApp === appId);
    btn.setAttribute('aria-pressed', String(btn.dataset.dockApp === appId));
  });

  if (appId === 'youtube') {
    const b = document.getElementById('ytBadge');
    if (b) b.hidden = true;
  }
  if (appId === 'discord') {
    const b = document.getElementById('dcBadge');
    if (b) b.hidden = true;
  }
  labelDock();

  syncSimulatorLabels();

  if (info.distracted) {
    clearTimeout(motivateTimer);
    if (sprite) sprite.dataset.mood = appId === 'youtube' ? 'alert' : 'annoyed';
    pulseIsland(shieldEnabled ? 'islandShielded' : 'islandPaused', shieldEnabled ? 'shield' : 'alert', 2800);

    // Walk across the screen from the corner into the center spotlight, THEN speak!
    walkPetTo('spotlight', () => {
      if (!APPS[currentApp].distracted) return;
      if (shieldEnabled) {
        if (sprite) sprite.dataset.mood = 'annoyed';
        showPetBubble('nudgeShielded', { actions: false, duration: 2200, kind: 'nudge' });
        shieldTimer = window.setTimeout(() => {
          if (win) win.classList.add('minimizing');
          // Kept in shieldTimer too, so any app switch (or reaching the goal) while the window
          // shrinks cancels the Shield's own switch instead of starting a new session after it.
          shieldTimer = window.setTimeout(() => {
            openSimApp(lastFocusApp);
            if (sprite) sprite.dataset.mood = 'happy';
            spawnHearts();
            window.setTimeout(() => {
              // Only end the happy hop: a goal reached meanwhile keeps its party mood.
              if (sprite && sprite.dataset.mood === 'happy' && !APPS[currentApp].distracted) sprite.dataset.mood = 'idle';
            }, 1400);
          }, 360);
        }, 520);
      } else {
        showPetBubble(appId === 'youtube' ? 'nudgeYoutube' : 'nudgeDiscord', {
          actions: true,
          duration: 0,
          kind: 'nudge',
        });
      }
    });
  } else {
    hidePetBubble();
    walkPetTo('rest', () => {
      // Reaching the goal also sends the pet home; its party mood outlasts the walk.
      if (sprite && !APPS[currentApp].distracted && !goalDone) sprite.dataset.mood = 'idle';
      scheduleNextMotivation(9000);
    });
  }
}

function toggleShield(forceValue) {
  shieldEnabled = typeof forceValue === 'boolean' ? forceValue : !shieldEnabled;
  syncSimulatorLabels();
  if (shieldEnabled && APPS[currentApp].distracted) {
    openSimApp(currentApp); // immediately enforce shield!
  }
}

function spawnHearts() {
  const container = document.getElementById('petHearts');
  if (!container) return;
  for (let i = 0; i < 4; i += 1) {
    const h = document.createElement('span');
    h.className = 'heart-pop';
    h.textContent = '♥';
    h.style.setProperty('--dx', `${(Math.random() - 0.5) * 80}px`);
    h.style.animationDelay = `${i * 75}ms`;
    container.appendChild(h);
    window.setTimeout(() => h.remove(), 1000);
  }
}

function spawnConfetti() {
  const layer = document.getElementById('confettiLayer');
  if (!layer) return;
  const colors = ['#ffa7b9', '#fbbf24', '#34d399', '#a78bfa', '#60a5fa', '#ffffff'];
  for (let i = 0; i < 28; i += 1) {
    const bit = document.createElement('span');
    bit.className = 'confetti-bit';
    bit.style.left = `${30 + Math.random() * 45}%`;
    bit.style.top = `${14 + Math.random() * 14}%`;
    bit.style.background = colors[i % colors.length];
    bit.style.setProperty('--tx', `${(Math.random() - 0.5) * 320}px`);
    bit.style.setProperty('--ty', `${160 + Math.random() * 200}px`);
    bit.style.setProperty('--rot', `${(Math.random() - 0.5) * 720}deg`);
    bit.style.animationDelay = `${Math.random() * 180}ms`;
    layer.appendChild(bit);
    window.setTimeout(() => bit.remove(), 1500);
  }
}

function patDesktopPet() {
  const btn = document.getElementById('desktopPetBtn');
  const sprite = document.getElementById('desktopPetSprite');
  if (!btn || !sprite) return;
  btn.classList.remove('patting');
  void btn.offsetWidth;
  btn.classList.add('patting');
  sprite.dataset.mood = 'happy';
  spawnHearts();
  showPetBubble('nudgePat', { actions: false, duration: 1500 });
  window.setTimeout(() => {
    btn.classList.remove('patting');
    if (sprite.dataset.mood === 'happy') {
      sprite.dataset.mood = APPS[currentApp].distracted ? 'alert' : 'idle';
    }
  }, 1500);
}

function triggerCelebrate() {
  if (APPS[currentApp].distracted) openSimApp(lastFocusApp);
  goalDone = true;
  // A quote already on its way would replace the goal message and its party mood.
  clearTimeout(motivateTimer);
  remainingSec = 0;
  renderTimer();
  syncSimulatorLabels();
  const sprite = document.getElementById('desktopPetSprite');
  if (sprite) sprite.dataset.mood = 'celebrate';
  spawnConfetti();
  pulseIsland('islandGoal', 'focus', 3000);
  showPetBubble('nudgeGoal', { actions: false, duration: 2800 });
  window.setTimeout(() => {
    if (sprite && sprite.dataset.mood === 'celebrate') sprite.dataset.mood = 'idle';
  }, 2800);
}

function selectPet(petId) {
  if (!PET_NAMES[petId]) return;
  currentPet = petId;
  const sprite = document.getElementById('desktopPetSprite');
  const pill = document.getElementById('petMiniPill');
  if (sprite) sprite.dataset.pet = petId;
  if (pill) pill.textContent = PET_NAMES[petId];

  document.querySelectorAll('[data-pick-pet]').forEach((card) => {
    card.classList.toggle('selected', card.dataset.pickPet === petId);
    card.setAttribute('aria-pressed', String(card.dataset.pickPet === petId));
  });
}

// Picking a pet on the shelf plays its five moods right there, one after another, then settles back
// on the mood chosen above the shelf. (The hero pet it used to pat is usually scrolled out of view.)
const MOOD_TOUR = ['idle', 'happy', 'alert', 'annoyed', 'celebrate'];
const MOOD_TOUR_MS = 700;
let showcaseMood = 'idle';
let moodTour = null;

function playMoodTour(card) {
  stopMoodTour();
  const sprite = card.querySelector('.shelf-sprite');
  if (!sprite || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Start with a mood that differs from the current one, so the click shows something at once;
  // the current mood comes back at the end.
  const steps = MOOD_TOUR.filter((mood) => mood !== showcaseMood);
  moodTour = { sprite, timer: 0 };
  const next = () => {
    if (!steps.length) {
      stopMoodTour();
      return;
    }
    sprite.dataset.mood = steps.shift();
    moodTour.timer = window.setTimeout(next, MOOD_TOUR_MS);
  };
  next();
}

function stopMoodTour() {
  if (!moodTour) return;
  clearTimeout(moodTour.timer);
  moodTour.sprite.dataset.mood = showcaseMood;
  moodTour = null;
}

function initDesktopPetDrag() {
  const stage = document.getElementById('desktopStage');
  const pet = document.getElementById('desktopPet');
  const btn = document.getElementById('desktopPetBtn');
  if (!stage || !pet || !btn) return;

  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;

  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    const stageRect = stage.getBoundingClientRect();
    const petRect = pet.getBoundingClientRect();
    origLeft = petRect.left - stageRect.left;
    origTop = petRect.top - stageRect.top;
    startX = e.clientX;
    startY = e.clientY;
    pet.classList.add('dragging');
    btn.setPointerCapture(e.pointerId);
  });

  btn.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 5) moved = true;
    if (!moved) return;

    userDraggedPet = true;
    const maxX = Math.max(12, stage.clientWidth - pet.offsetWidth - 12);
    const maxY = Math.max(54, stage.clientHeight - pet.offsetHeight - 86);
    const nextLeft = Math.max(12, Math.min(maxX, origLeft + dx));
    const nextTop = Math.max(54, Math.min(maxY, origTop + dy));
    pet.style.left = `${nextLeft}px`;
    pet.style.top = `${nextTop}px`;
    pet.dataset.edge = nextLeft > stage.clientWidth - 210 ? 'right' : 'center';
  });

  btn.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    pet.classList.remove('dragging');
    try {
      btn.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (moved) userPetSpot = { left: parseFloat(pet.style.left), top: parseFloat(pet.style.top) };
    else patDesktopPet();
  });

  // Enter and Space fire a click with detail 0 and no pointer events, so the keyboard can pat too.
  // Mouse and touch clicks (detail >= 1) were already handled by pointerup above.
  btn.addEventListener('click', (e) => {
    if (e.detail === 0) patDesktopPet();
  });
}

// ==================== PET SHELF FILTERS ====================

function setShowcaseMood(mood) {
  showcaseMood = mood;
  stopMoodTour();
  document.querySelectorAll('.shelf-sprite').forEach((el) => {
    el.dataset.mood = mood;
  });
  document.querySelectorAll('[data-showcase-mood]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.showcaseMood === mood);
    btn.setAttribute('aria-pressed', String(btn.dataset.showcaseMood === mood));
  });
}

function setShowcaseStyle(style) {
  document.querySelectorAll('[data-showcase-style]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.showcaseStyle === style);
    btn.setAttribute('aria-pressed', String(btn.dataset.showcaseStyle === style));
  });
  document.querySelectorAll('.pet-pedestal').forEach((card) => {
    const cardStyle = card.dataset.style || 'all';
    card.hidden = style !== 'all' && cardStyle !== style;
  });
}

// Loads the shelf's 10 sprite sheets only when the shelf comes near the screen (CSS waits for
// .shelf-ready). It starts watching after the page's own load, so the hero pet always comes first.
function lazyLoadShelf() {
  const shelf = document.querySelector('.pets-shelf');
  if (!shelf) return;
  const ready = () => shelf.classList.add('shelf-ready');
  if (!('IntersectionObserver' in window)) {
    ready();
    return;
  }
  const watch = () => {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      ready();
      io.disconnect();
    }, { rootMargin: '300px 0px' });
    io.observe(shelf);
  };
  if (document.readyState === 'complete') watch();
  else window.addEventListener('load', watch, { once: true });
}

// Calls onChange(true/false) when the element enters or leaves the screen. Without
// IntersectionObserver (very old browsers) it just reports "visible" once.
function watchOnScreen(el, onChange) {
  if (!el) return;
  if (!('IntersectionObserver' in window)) {
    onChange(true);
    return;
  }
  new IntersectionObserver((entries) => onChange(entries[entries.length - 1].isIntersecting)).observe(el);
}

// Sprite animations repaint every frame, so they pause while their section is off screen
// (CSS: .is-offscreen). A page nobody is looking at should do no work.
function pauseSpritesOffscreen() {
  for (const el of [document.getElementById('desktopStage'), document.querySelector('.pets-shelf')]) {
    watchOnScreen(el, (visible) => el.classList.toggle('is-offscreen', !visible));
  }
}

// ==================== DOWNLOADS FOR THIS COMPUTER ====================

// Which system the visitor is on, read from the browser itself. It is only used to highlight a
// tile on this page: nothing is stored or sent anywhere.
function detectPlatform() {
  const ua = navigator.userAgent || '';
  const hint = (navigator.userAgentData?.platform || '').toLowerCase();
  if (hint === 'android' || /android/i.test(ua)) return 'android';
  // iPads ask for the desktop site and say "Macintosh", but they have a touch screen.
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (hint === 'windows' || (!hint && /windows/i.test(ua))) return 'windows';
  if (hint === 'macos' || (!hint && /macintosh|mac os x/i.test(ua))) return 'mac';
  if (hint === 'chrome os' || (!hint && /cros/i.test(ua))) return 'chromeos';
  if (hint === 'linux' || (!hint && /linux/i.test(ua))) return 'linux';
  return 'other';
}

// Highlights the build for this computer: Windows and Linux get their app; everything else with a
// desktop browser (Mac, ChromeOS) gets the extension. Phones get no tile, just a note, since the
// mobile apps aren't out yet, and a button to send the page to their computer.
function markPlatform(platform = detectPlatform()) {
  const mobile = platform === 'android' || platform === 'ios';
  const tile = mobile ? null : platform === 'windows' || platform === 'linux' ? platform : 'browser';
  document.querySelectorAll('[data-platform]').forEach((el) => {
    el.classList.toggle('recommended', el.dataset.platform === tile);
  });
  const hint = document.getElementById('platformHint');
  const hintText = document.getElementById('platformHintText');
  if (!hint || !hintText) return;
  const key = mobile ? 'hintMobile' : platform === 'mac' ? 'hintMac' : '';
  hint.hidden = !key;
  if (key) {
    hintText.setAttribute('data-i18n', key);
    hintText.textContent = tr(key);
  }
  // The system share sheet (Messages, AirDrop, mail to yourself…); the page itself sends nothing.
  const share = document.getElementById('shareBtn');
  if (share) share.hidden = !(mobile && typeof navigator.share === 'function');
}

function sharePage() {
  const url = document.querySelector('link[rel="canonical"]')?.href || location.href.split(/[?#]/)[0];
  navigator.share({ title: 'pop_OUT', text: tr('metaDesc'), url }).catch(() => {
    // Closing the share sheet is not an error.
  });
}

// ==================== INIT ====================

function init() {
  markPlatform();
  applyLanguage(currentLang);
  updateClock();

  // Remember how the visitor is moving around, so only keyboard users get focus moved for them.
  document.addEventListener('keydown', () => { usingKeyboard = true; }, true);
  document.addEventListener('pointerdown', () => { usingKeyboard = false; }, true);

  // Language switcher
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => chooseLanguage(btn.dataset.lang));
  });

  // Dock apps
  document.querySelectorAll('[data-dock-app]').forEach((btn) => {
    btn.addEventListener('click', () => openSimApp(btn.dataset.dockApp));
  });

  document.getElementById('shieldToggleBtn')?.addEventListener('click', () => toggleShield());
  document.getElementById('motivateToggleBtn')?.addEventListener('click', () => {
    motivateEnabled = !motivateEnabled;
    syncSimulatorLabels();
    if (motivateEnabled) {
      sayMotivationalQuote();
      scheduleNextMotivation(12000);
    } else {
      clearTimeout(motivateTimer);
      if (!APPS[currentApp].distracted) hidePetBubble();
    }
  });
  document.getElementById('dockCelebrateBtn')?.addEventListener('click', triggerCelebrate);
  document.getElementById('shareBtn')?.addEventListener('click', sharePage);

  document.getElementById('wallpaperBtn')?.addEventListener('click', () => {
    wpIdx = (wpIdx + 1) % WALLPAPERS.length;
    const stage = document.getElementById('desktopStage');
    if (stage) stage.dataset.wallpaper = WALLPAPERS[wpIdx];
  });

  document.getElementById('bubbleBackBtn')?.addEventListener('click', () => openSimApp(lastFocusApp));
  document.getElementById('bubbleShieldBtn')?.addEventListener('click', () => toggleShield(true));

  // Pet shelf
  document.querySelectorAll('[data-showcase-style]').forEach((btn) => {
    btn.addEventListener('click', () => setShowcaseStyle(btn.dataset.showcaseStyle));
  });
  document.querySelectorAll('[data-showcase-mood]').forEach((btn) => {
    btn.addEventListener('click', () => setShowcaseMood(btn.dataset.showcaseMood));
  });
  document.querySelectorAll('[data-pick-pet]').forEach((card) => {
    card.addEventListener('click', () => {
      selectPet(card.dataset.pickPet);
      playMoodTour(card);
    });
  });

  initDesktopPetDrag();
  lazyLoadShelf();
  pauseSpritesOffscreen();
  positionPet('rest');
  initSimTimers();
  window.addEventListener('resize', clampPetOnResize);
}

init();
