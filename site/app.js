// pop_OUT Marketing Site — zero-dependency interactive companion, 5-language i18n,
// scroll reveals, button ripples, and live draggable corner pet.

const I18N = {
  en: {
    dir: 'ltr',
    navFeatures: 'Features',
    navPets: 'Pets',
    navDownload: 'Download',
    navHow: 'How it works',
    navFeedback: 'Feedback',
    heroBadge: 'v0.2 · OPEN SOURCE · 100% OFFLINE',
    heroTitleHtml: 'Pop out of <span class="hl">autopilot</span> with a <span class="hl">living</span> desktop pet',
    heroDesc: 'A tiny Rust-powered focus companion that lives on your desktop, pauses when you drift, and gently pulls you back to real work.',
    heroCtaDownload: 'Download Free',
    heroCtaTry: 'Test Distraction',
    statSizeLabel: 'Rust + Tauri 2',
    statCpuLabel: 'Idle CPU Hooks',
    statLocalLabel: 'Local & MIT',
    statZeroTrack: '0 tracking',
    demoFocus: 'Focus',
    demoYoutube: 'YouTube!',
    demoShield: 'Shield!',
    demoGoal: 'Goal!',
    scene_focus: 'Locked in! Focus timer rolling — click me to pat.',
    scene_youtube: 'Hey! YouTube? That was not on the plan. Back to work?',
    scene_shield: 'Shield active — tucked Discord away so you stay in flow!',
    scene_done: 'Goal reached! 25 min of pure, real focus. Nice job!',
    scene_pat: 'Purrr! Thanks for the pat — let’s keep building!',
    featuresTitle: 'Built to keep you in flow',
    feat1Title: 'Living Desktop Pet',
    feat1Desc: 'Drag your companion anywhere over your windows. Pat for hearts, right-click for quick controls, and get nudges only when you stray.',
    feat2Title: 'Zero-Polling Rust Core',
    feat2Desc: 'Native Win32 & Wayland hooks sleep at ~0% CPU until you switch apps or browser tabs. ~9 MB instead of 150+ MB Electron bloat.',
    feat3Title: 'Safe Focus Shield',
    feat3Desc: 'Minimize blocked apps instantly with zero admin rights — or block domains & IPs via Windows Firewall with automatic crash-safe restore.',
    feat4Title: 'Visual Presets & 70 Logos',
    feat4Desc: 'Icon-first profiles for Code, Work, Study, and Writing with 70 crisp bundled brand icons and live open-app picking.',
    feat5Title: 'Bring Your Own Pet',
    feat5Desc: 'Ships with Pip, Miso, and Ollie — plus an offline AI sprite-sheet prompt generator to import any 2D character you imagine.',
    feat6Title: '100% Local · 5 Languages',
    feat6Desc: 'No account, no cloud, no analytics, zero network calls. Full native support for English, 中文, Español, العربية (RTL) & Français.',
    petsTitle: 'Meet your focus crew',
    moodIdle: 'Idle',
    moodHappy: 'Happy',
    moodAlert: 'Alert',
    moodAnnoyed: 'Annoyed',
    moodCelebrate: 'Celebrate',
    styleAll: 'All (10)',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    petPipTag: 'COZY · SPROUT',
    petMisoTag: 'COZY · CAT',
    petOllieTag: 'COZY · OWL',
    petBobaTag: 'COZY · CAPYBARA',
    petKeroTag: 'COZY · LO-FI FROG',
    petBittyTag: 'PIXEL 16-BIT · SHIBA',
    petByteTag: 'PIXEL 16-BIT · ROBOT',
    petNoriTag: 'PIXEL 16-BIT · CAT',
    petKumaTag: 'STUDIO 2D · RED PANDA',
    petAxoTag: 'STUDIO 2D · AXOLOTL',
    petCustomTitle: 'Your Pet',
    petCustomTag: '4×5 PNG SPRITE',
    dlTitle: 'Download pop_OUT',
    dlSubtitle: 'Pick your platform — 100% free, open source, and ready in seconds.',
    dlWinCompat: 'Windows 10 / 11 (64-bit)',
    dlWinBtn: 'Download for Windows',
    dlWinMeta: 'v0.2 · NSIS Installer, MSI & Portable',
    dlInstallHead: 'Installation Instructions:',
    dlWinStep1: 'Open the latest green Windows Desktop Build artifact on GitHub.',
    dlWinStep2: 'Run the .exe installer (or portable binary) — zero setup required.',
    dlWinStep3: 'Drag your companion anywhere and pick your Focus Shield mode.',
    dlWinCheck1: 'Native Win32 hooks (~0% idle CPU)',
    dlWinCheck2: 'Draggable pet + Hosts & Firewall Shield',
    dlWinCheck3: '5 languages (EN, 中文, ES, AR RTL, FR)',
    dlLinCompat: 'Debian / Ubuntu · X11 & Wayland',
    dlLinBtn: 'Get Linux App',
    dlLinMeta: 'v0.1.2 · Tauri 2 + X11 & Sway',
    dlLinStep1: 'Clone the repo and cd into desktop/.',
    dlLinStep2: 'Run npm ci && npm run build to generate the .deb package.',
    dlLinStep3: 'Works natively with X11, Sway Wayland & D-Bus alerts.',
    dlLinCheck1: 'Event-driven X11 & wlr Wayland tracking',
    dlLinCheck2: 'Native D-Bus desktop notifications',
    dlLinCheck3: 'Minimal footprint (~2.6 MiB .deb)',
    dlExtHeading: 'Browser Extension',
    dlExtCompat: 'Chrome · Edge · Brave · Firefox',
    dlExtBtn: 'Get Extension',
    dlExtMeta: 'v0.1 · Chrome, Firefox 121+ & AMO',
    dlExtStep1: 'In extension/, run npm ci && npm run build.',
    dlExtStep2: 'Load dist/chrome in chrome://extensions (Developer mode).',
    dlExtStep3: 'Or load dist/firefox in about:debugging.',
    dlExtCheck1: 'Closed Shadow DOM + strict CSP canvas',
    dlExtCheck2: 'Pip, Miso & Ollie built right in',
    dlExtCheck3: 'Zero host data sent anywhere',
    extraTitle: 'Try the offline 3D demo or inspect every line of code',
    extraDesc: 'pop_OUT is 100% open source (MIT). Launch the interactive 3D browser preview right now or verify our zero-telemetry Rust & TypeScript codebase on GitHub.',
    extraDemoBtn: 'Launch 3D Demo',
    extraSourceBtn: 'View Source',
    howTitle: 'How pop_OUT works',
    howSub: 'Four simple steps — zero setup friction, zero background noise.',
    step1Title: 'Pick a visual profile',
    step1Desc: 'Choose Code, Work, Study, or Writing — or hit + to pick from 70 real brand icons and your open Windows apps.',
    step2Title: 'Only real focus counts',
    step2Desc: 'The horological timer advances only while you stay on allowed apps & tabs. Switch to a distraction and the clock freezes.',
    step3Title: 'Your pet snaps you back',
    step3Desc: 'Your floating pet pops out with a gentle nudge — or Focus Shield instantly tucks blocked apps & IPs out of the way.',
    step3Tip: 'Safe by design: Focus Shield never blocks Windows core apps, localhost, or your local router, and auto-restores on stop.',
    step4Title: '100% private on your PC',
    step4Desc: 'Sessions, 7-day insights, custom pets, and presets live in local storage. Zero accounts, zero servers, zero tracking.',
    step4Tip: 'Auditable open source: every Win32 hook and firewall rule is readable in our MIT GitHub repository.',
    sup1Title: 'Plain-Language Docs',
    sup1Desc: 'Read HOW_IT_WORKS.md to see exactly how our event-driven hooks and local brain work under the hood.',
    sup1Link: 'Read architecture',
    sup2Title: 'Custom Pet Format',
    sup2Desc: 'Turn any 2D character into a 4×5 sprite sheet with our built-in prompt template and drop it right into pop_OUT.',
    sup2Link: 'See pet spec',
    sup3Title: 'Zero Telemetry Promise',
    sup3Desc: 'No accounts, no cloud sync, no hidden requests. Verified by strict CSP and open GitHub Actions CI builds.',
    sup3Link: 'Inspect CI builds',
    fbTitle: 'Help shape pop_OUT',
    fbSub: 'Open source, built in the open — your ideas and custom pets are always welcome.',
    fb1Title: 'Request a Feature or Report a Bug',
    fb1Desc: 'Missing your favorite app icon, Wayland compositor, or language tweak? Open an issue on GitHub.',
    fb1Btn: 'Open Issue',
    fb2Title: 'Contribute Code or Art',
    fb2Desc: 'Fork the repo, add a new pet or platform improvement, and open a pull request — MIT licensed forever.',
    fb2Btn: 'View Pull Requests',
    fbNote: '100% free forever under the MIT License — no paywalls, no subscriptions, no data collection.',
    footerTagline: 'Pop out of autopilot — local-first desktop focus pet built in Rust.',
    footerColProduct: 'Product',
    footerColPlatforms: 'Platforms',
    footerColOpen: 'Open Source',
    cornerPat: 'Drag me anywhere on the page! ♥',
  },
  es: {
    dir: 'ltr',
    navFeatures: 'Funciones',
    navPets: 'Mascotas',
    navDownload: 'Descargar',
    navHow: 'Cómo funciona',
    navFeedback: 'Feedback',
    heroBadge: 'v0.2 · OPEN SOURCE · 100% OFFLINE',
    heroTitleHtml: 'Sal del <span class="hl">piloto automático</span> con una <span class="hl">mascota</span> de escritorio',
    heroDesc: 'Un compañero ligero hecho en Rust que vive en tu escritorio, pausa el reloj cuando te distraes y te devuelve al foco sin ruido.',
    heroCtaDownload: 'Descargar gratis',
    heroCtaTry: 'Probar distracción',
    statSizeLabel: 'Rust + Tauri 2',
    statCpuLabel: 'CPU en reposo',
    statLocalLabel: 'Local y MIT',
    statZeroTrack: '0 rastreo',
    demoFocus: 'Foco',
    demoYoutube: '¡YouTube!',
    demoShield: '¡Escudo!',
    demoGoal: '¡Meta!',
    scene_focus: '¡En foco! El reloj avanza — haz clic en mí para acariciarme.',
    scene_youtube: '¡Ey! ¿YouTube? Eso no estaba en el plan. ¿Volvemos?',
    scene_shield: 'Escudo activo: aparté Discord para que sigas en flujo.',
    scene_done: '¡Objetivo cumplido! 25 min de foco real. ¡Bien hecho!',
    scene_pat: '¡Gracias por las caricias! Sigamos construyendo.',
    featuresTitle: 'Diseñado para mantenerte en flujo',
    feat1Title: 'Mascota libre en escritorio',
    feat1Desc: 'Arrástrala donde quieras por encima de tus ventanas. Acaríciala para ver corazones y recibe avisos solo cuando te desvías.',
    feat2Title: 'Motor Rust sin polling',
    feat2Desc: 'Hooks nativos de Win32 y Wayland a ~0% CPU hasta que cambias de app o pestaña. ~9 MB en vez de 150+ MB de Electron.',
    feat3Title: 'Escudo de foco seguro',
    feat3Desc: 'Minimiza apps bloqueadas al instante sin administrador o bloquea dominios e IPs en el Firewall de Windows con autolimpieza.',
    feat4Title: 'Perfiles visuales y 70 logos',
    feat4Desc: 'Perfiles visuales para Código, Trabajo, Estudio y Escritura con 70 iconos reales offline y apps abiertas en vivo.',
    feat5Title: 'Trae tu propia mascota',
    feat5Desc: 'Incluye Pip, Miso y Ollie, además de un generador de prompts offline para importar cualquier personaje 2D.',
    feat6Title: '100% local · 5 idiomas',
    feat6Desc: 'Sin cuentas, sin nube, sin analíticas ni llamadas de red. Soporte nativo en EN, 中文, ES, العربية (RTL) y FR.',
    petsTitle: 'Conoce a tu equipo de foco',
    moodIdle: 'Reposo',
    moodHappy: 'Feliz',
    moodAlert: 'Alerta',
    moodAnnoyed: 'Serio',
    moodCelebrate: 'Celebrar',
    styleAll: 'Todas (10)',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    petPipTag: 'COZY · BROTE',
    petMisoTag: 'COZY · GATO',
    petOllieTag: 'COZY · BÚHO',
    petBobaTag: 'COZY · CAPIBARA',
    petKeroTag: 'COZY · RANA LO-FI',
    petBittyTag: 'PIXEL 16-BIT · SHIBA',
    petByteTag: 'PIXEL 16-BIT · ROBOT',
    petNoriTag: 'PIXEL 16-BIT · GATO',
    petKumaTag: 'STUDIO 2D · PANDA ROJO',
    petAxoTag: 'STUDIO 2D · AJOLOTE',
    petCustomTitle: 'Tu Mascota',
    petCustomTag: 'SPRITE PNG 4×5',
    dlTitle: 'Descarga pop_OUT',
    dlSubtitle: 'Elige tu plataforma: 100% gratis, código abierto y listo en segundos.',
    dlWinCompat: 'Windows 10 / 11 (64 bits)',
    dlWinBtn: 'Descargar para Windows',
    dlWinMeta: 'v0.2 · Instalador NSIS, MSI y Portátil',
    dlInstallHead: 'Instrucciones de instalación:',
    dlWinStep1: 'Abre el último build verde de Windows Desktop Build en GitHub.',
    dlWinStep2: 'Ejecuta el instalador .exe (o el portátil) sin configurar nada.',
    dlWinStep3: 'Arrastra tu mascota donde quieras y elige tu modo de Escudo.',
    dlWinCheck1: 'Hooks nativos Win32 (~0% CPU en reposo)',
    dlWinCheck2: 'Mascota arrastrable + Escudo Hosts y Firewall',
    dlWinCheck3: '5 idiomas (EN, 中文, ES, AR RTL, FR)',
    dlLinCompat: 'Debian / Ubuntu · X11 y Wayland',
    dlLinBtn: 'Ver app de Linux',
    dlLinMeta: 'v0.1.2 · Tauri 2 + X11 y Sway',
    dlLinStep1: 'Clona el repositorio y entra en desktop/.',
    dlLinStep2: 'Ejecuta npm ci && npm run build para generar el .deb.',
    dlLinStep3: 'Compatible con X11, Sway Wayland y notificaciones D-Bus.',
    dlLinCheck1: 'Detección por eventos en X11 y Wayland wlr',
    dlLinCheck2: 'Notificaciones nativas por D-Bus',
    dlLinCheck3: 'Peso mínimo (~2.6 MiB .deb)',
    dlExtHeading: 'Extensión de navegador',
    dlExtCompat: 'Chrome · Edge · Brave · Firefox',
    dlExtBtn: 'Ver extensión',
    dlExtMeta: 'v0.1 · Chrome, Firefox 121+ y AMO',
    dlExtStep1: 'En extension/, ejecuta npm ci && npm run build.',
    dlExtStep2: 'Carga dist/chrome en chrome://extensions (Modo desarrollador).',
    dlExtStep3: 'O carga dist/firefox en about:debugging.',
    dlExtCheck1: 'Shadow DOM cerrado + canvas anti-CSP',
    dlExtCheck2: 'Pip, Miso y Ollie integradas',
    dlExtCheck3: 'Cero datos enviados a terceros',
    extraTitle: 'Prueba la demo 3D offline o revisa cada línea de código',
    extraDesc: 'pop_OUT es 100% open source (MIT). Abre la demo 3D interactiva ahora mismo o audita todo el código Rust y TypeScript en GitHub.',
    extraDemoBtn: 'Abrir Demo 3D',
    extraSourceBtn: 'Ver código',
    howTitle: 'Cómo funciona pop_OUT',
    howSub: 'Cuatro pasos simples: cero fricción, cero ruido en segundo plano.',
    step1Title: 'Elige un perfil visual',
    step1Desc: 'Selecciona Código, Trabajo, Estudio o Escritura, o pulsa + para elegir entre 70 iconos reales y tus apps abiertas.',
    step2Title: 'Solo suma el foco real',
    step2Desc: 'El cronómetro solo avanza en apps y pestañas permitidas. Si te desvías a una distracción, el reloj se congela.',
    step3Title: 'Tu mascota te devuelve al foco',
    step3Desc: 'Tu compañero flotante aparece con un aviso suave, o el Escudo aparta las apps e IPs bloqueadas al instante.',
    step3Tip: 'Seguro por diseño: nunca bloquea Windows, localhost ni tu router, y restaura todo automáticamente al terminar.',
    step4Title: '100% privado en tu PC',
    step4Desc: 'Sesiones, resumen de 7 días, mascotas y perfiles viven solo en tu disco. Sin cuentas, sin servidores, sin rastreo.',
    step4Tip: 'Código abierto auditable: cada hook Win32 y regla del Firewall es pública en GitHub bajo licencia MIT.',
    sup1Title: 'Documentación clara',
    sup1Desc: 'Lee HOW_IT_WORKS.md para entender de forma sencilla cómo funcionan los hooks nativos y el motor local.',
    sup1Link: 'Leer arquitectura',
    sup2Title: 'Formato de mascotas',
    sup2Desc: 'Convierte cualquier personaje 2D en un sprite 4×5 con nuestra plantilla de prompt e impórtalo en pop_OUT.',
    sup2Link: 'Ver formato',
    sup3Title: 'Cero telemetría real',
    sup3Desc: 'Sin cuentas, sin nube ni peticiones ocultas. Verificado con CSP estricto y builds abiertos en GitHub Actions.',
    sup3Link: 'Ver builds CI',
    fbTitle: 'Ayuda a mejorar pop_OUT',
    fbSub: 'Código abierto construido en público: tus ideas y mascotas son siempre bienvenidas.',
    fb1Title: 'Pide una función o reporta un fallo',
    fb1Desc: '¿Falta el icono de tu app favorita o una mejora para tu sistema? Abre un issue en GitHub.',
    fb1Btn: 'Abrir Issue',
    fb2Title: 'Aporta código o arte',
    fb2Desc: 'Haz fork, añade una nueva mascota o mejora de plataforma y abre una PR. Licencia MIT para siempre.',
    fb2Btn: 'Ver Pull Requests',
    fbNote: '100% gratis para siempre bajo licencia MIT — sin pagos ocultos, sin suscripciones ni recogida de datos.',
    footerTagline: 'Sal del piloto automático: mascota de foco local construida en Rust.',
    footerColProduct: 'Producto',
    footerColPlatforms: 'Plataformas',
    footerColOpen: 'Código abierto',
    cornerPat: '¡Arrástrame por toda la web! ♥',
  },
  zh: {
    dir: 'ltr',
    navFeatures: '功能',
    navPets: '宠物',
    navDownload: '下载',
    navHow: '使用方式',
    navFeedback: '反馈',
    heroBadge: 'v0.2 · 开源免费 · 100% 离线',
    heroTitleHtml: '让桌面<span class="hl">活宠物</span>带你跳出<span class="hl">自动驾驶</span>',
    heroDesc: '基于 Rust 构建的 ~9 MB 离线专注伴侣：留在桌面陪伴你，分心时暂停计时并温柔拉回正轨。',
    heroCtaDownload: '免费下载',
    heroCtaTry: '测试分心提醒',
    statSizeLabel: 'Rust + Tauri 2',
    statCpuLabel: '静默 CPU 占用',
    statLocalLabel: '纯本地 · MIT',
    statZeroTrack: '零追踪',
    demoFocus: '专注',
    demoYoutube: 'YouTube!',
    demoShield: '护盾拦截!',
    demoGoal: '达成目标!',
    scene_focus: '专注中！计时器正在前进——点我摸摸头吧。',
    scene_youtube: '嘿！YouTube？这不在计划里哦，回到任务吧？',
    scene_shield: '专注护盾已生效：已暂时收起 Discord，助你保持心流！',
    scene_done: '目标达成！25 分钟真实深度专注，太棒了！',
    scene_pat: '谢谢摸摸头！继续一起加油吧！',
    featuresTitle: '专为深度心流而生',
    feat1Title: '桌面自由宠物',
    feat1Desc: '可自由拖到桌面任意位置，点击摸头冒爱心，右键快捷菜单，只在走神时探头提醒。',
    feat2Title: '零轮询 Rust 内核',
    feat2Desc: '原生 Win32 与 Wayland 事件钩子，待机 ~0% CPU。仅 ~9 MB，拒绝 150 MB Electron 臃肿。',
    feat3Title: '安全专注护盾',
    feat3Desc: '免管理员即可瞬间最小化分心应用，也支持通过 Windows 防火墙和 hosts 安全拦截域名与 IP。',
    feat4Title: '视觉方案与 70 官方图标',
    feat4Desc: '编程、工作、学习、写作四大图标方案，内置 70 个离线品牌 Logo 与实时运行应用选择。',
    feat5Title: '自定义你的专属宠物',
    feat5Desc: '内置 Pip、Miso、Ollie，并提供离线 AI 精灵图提示词模板，导入任何 2D 角色。',
    feat6Title: '100% 本地 · 五国语言',
    feat6Desc: '无需账号、无云端、无统计、零联网。完整支持中、英、西、阿 (RTL) 与法语。',
    petsTitle: '认识你的专注伙伴',
    moodIdle: '待机',
    moodHappy: '开心',
    moodAlert: '提醒',
    moodAnnoyed: '催促',
    moodCelebrate: '庆祝',
    styleAll: '全部 (10)',
    styleCozy: '萌趣矢量',
    stylePixel: '16-bit 像素',
    styleStudio: '绘本 2D',
    petPipTag: '萌趣 · 小芽',
    petMisoTag: '萌趣 · 小猫',
    petOllieTag: '萌趣 · 猫头鹰',
    petBobaTag: '萌趣 · 水豚',
    petKeroTag: '萌趣 · 音乐青蛙',
    petBittyTag: '16-bit · 柴犬',
    petByteTag: '16-bit · 复古机器人',
    petNoriTag: '16-bit · 黑猫',
    petKumaTag: '绘本 2D · 小熊猫',
    petAxoTag: '绘本 2D · 六角恐龙',
    petCustomTitle: '你的宠物',
    petCustomTag: '4×5 PNG 精灵图',
    dlTitle: '下载 pop_OUT',
    dlSubtitle: '选择你的平台——100% 免费、MIT 开源、几秒上手。',
    dlWinCompat: 'Windows 10 / 11 (64位)',
    dlWinBtn: '下载 Windows 版',
    dlWinMeta: 'v0.2 · NSIS 安装包 / MSI / 便携版',
    dlInstallHead: '安装说明：',
    dlWinStep1: '在 GitHub 打开最新的绿色 Windows Desktop Build 构建产物。',
    dlWinStep2: '运行 .exe 安装包或便携版，开箱即用。',
    dlWinStep3: '自由拖动桌面宠物并选择你的专注护盾级别。',
    dlWinCheck1: '原生 Win32 钩子（待机 ~0% CPU）',
    dlWinCheck2: '自由桌面宠物 + Hosts/防火墙护盾',
    dlWinCheck3: '完整支持 5 种主流语言',
    dlLinCompat: 'Debian / Ubuntu · X11 与 Wayland',
    dlLinBtn: '获取 Linux 版',
    dlLinMeta: 'v0.1.2 · Tauri 2 + X11 / Sway',
    dlLinStep1: '克隆仓库并进入 desktop/ 目录。',
    dlLinStep2: '运行 npm ci && npm run build 构建 .deb 安装包。',
    dlLinStep3: '原生支持 X11、Sway Wayland 与 D-Bus 桌面通知。',
    dlLinCheck1: '事件驱动 X11 与 wlr Wayland 检测',
    dlLinCheck2: '原生 D-Bus 桌面提醒',
    dlLinCheck3: '超轻量体积（~2.6 MiB .deb）',
    dlExtHeading: '浏览器扩展',
    dlExtCompat: 'Chrome · Edge · Brave · Firefox',
    dlExtBtn: '获取扩展',
    dlExtMeta: 'v0.1 · Chrome / Firefox 121+ / AMO',
    dlExtStep1: '在 extension/ 运行 npm ci && npm run build。',
    dlExtStep2: '在 chrome://extensions 开启开发者模式并加载 dist/chrome。',
    dlExtStep3: '或在 Firefox 的 about:debugging 加载 dist/firefox。',
    dlExtCheck1: '封闭 Shadow DOM + 严格 CSP 画布渲染',
    dlExtCheck2: '内置 Pip、Miso 和 Ollie',
    dlExtCheck3: '零外部网络请求',
    extraTitle: '立即体验离线 3D 演示或审查全部源码',
    extraDesc: 'pop_OUT 采用 MIT 协议完全开源。现在就可以打开离线 3D 交互演示，或在 GitHub 检查每一行 Rust 与 TypeScript 代码。',
    extraDemoBtn: '打开 3D 演示',
    extraSourceBtn: '查看源码',
    howTitle: 'pop_OUT 如何工作',
    howSub: '四步轻松开启专注——零配置负担，零后台打扰。',
    step1Title: '选择视觉方案',
    step1Desc: '挑选编程、工作、学习或写作，或点击 + 从 70 个真实品牌图标与已打开应用中一键添加。',
    step2Title: '只记录真实专注',
    step2Desc: '仅当你停留在允许的应用和标签页时计时器才前进；切到分心内容立即暂停。',
    step3Title: '宠物与护盾拉你回来',
    step3Desc: '分心时桌面宠物探头提醒，或由专注护盾瞬间收起被拦截的应用与 IP。',
    step3Tip: '安全设计：绝不拦截 Windows 核心进程、localhost 或路由器，结束或重启自动恢复。',
    step4Title: '100% 留在你的电脑里',
    step4Desc: '历史记录、7 天洞察、自定义宠物和方案全部本地存储，无账号、无云端。',
    step4Tip: '透明开源：所有 Win32 钩子与防火墙规则均可在 GitHub 公开审查。',
    sup1Title: '通俗架构文档',
    sup1Desc: '阅读 HOW_IT_WORKS.md 了解事件驱动钩子与本地陪伴引擎的实现原理。',
    sup1Link: '查看架构说明',
    sup2Title: '自定义宠物规范',
    sup2Desc: '使用内置提示词将任意 2D 角色生成 4×5 精灵图，直接导入 pop_OUT。',
    sup2Link: '查看精灵规范',
    sup3Title: '零遥测承诺',
    sup3Desc: '无账号、无追踪、无隐藏请求，全部构建由 GitHub Actions 公开验证。',
    sup3Link: '查看 CI 构建',
    fbTitle: '一起打磨 pop_OUT',
    fbSub: '开源共建——欢迎提出建议、反馈问题或贡献你的原创宠物。',
    fb1Title: '功能建议或问题反馈',
    fb1Desc: '缺少常用图标或遇到平台问题？欢迎直接在 GitHub 提交 Issue。',
    fb1Btn: '提交 Issue',
    fb2Title: '贡献代码或宠物美术',
    fb2Desc: 'Fork 仓库，添加新宠物或新功能并提交 PR——永久 MIT 开源。',
    fb2Btn: '查看 PR',
    fbNote: '基于 MIT 协议永久免费开源——无付费墙、无订阅、零数据收集。',
    footerTagline: '跳出自动驾驶——用 Rust 打造的纯本地桌面专注宠物。',
    footerColProduct: '产品',
    footerColPlatforms: '平台',
    footerColOpen: '开源',
    cornerPat: '把我拖到页面任意角落吧！♥',
  },
  ar: {
    dir: 'rtl',
    navFeatures: 'المميزات',
    navPets: 'المرافقون',
    navDownload: 'تنزيل',
    navHow: 'كيف يعمل',
    navFeedback: 'ملاحظات',
    heroBadge: 'v0.2 · مفتوح المصدر · 100% بدون إنترنت',
    heroTitleHtml: 'اخرج من <span class="hl">الطيار الآلي</span> مع <span class="hl">مرافق حي</span> على سطح مكتبك',
    heroDesc: 'مرافق تركيز خفيف مبني بـ Rust يعيش على سطح المكتب، يجمّد المؤقّت عند التشتت، ويعيدك بلطف إلى عملك الحقيقي.',
    heroCtaDownload: 'تنزيل مجاني',
    heroCtaTry: 'جرّب التشتيت',
    statSizeLabel: 'Rust + Tauri 2',
    statCpuLabel: 'معالج في الخمول',
    statLocalLabel: 'محلي · MIT',
    statZeroTrack: 'صفر تتبع',
    demoFocus: 'تركيز',
    demoYoutube: 'يوتيوب!',
    demoShield: 'الدرع!',
    demoGoal: 'الهدف!',
    scene_focus: 'في قمة التركيز! المؤقّت يعمل — انقر عليّ للمسح اللطيف.',
    scene_youtube: 'مهلاً! يوتيوب؟ هذا ليس ضمن الخطة. نعود للعمل؟',
    scene_shield: 'الدرع نشط — تم إبعاد Discord مؤقتاً لتبقى في تركيزك!',
    scene_done: 'تحقق الهدف! 25 دقيقة من التركيز الحقيقي. أحسنت!',
    scene_pat: 'شكراً على اللطف! لنواصل الإنجاز معاً!',
    featuresTitle: 'مصمم ليبقيك في حالة التركيز',
    feat1Title: 'مرافق حي على سطح المكتب',
    feat1Desc: 'اسحبه بحرية فوق النوافذ، داعبه للقلوب، واستخدم القائمة السريعة؛ يظهر فقط عندما تتشتت.',
    feat2Title: 'نواة Rust بدون استطلاع',
    feat2Desc: 'أحداث Win32 و Wayland أصلية باستهلاك ~0% معالج، وحجم ~9 MB فقط بدل 150 MB.',
    feat3Title: 'درع تركيز آمن',
    feat3Desc: 'يصغّر التطبيقات المحجوبة فوراً بدون صلاحيات مسؤول، أو يحجب النطاقات وعناوين IP عبر جدار حماية Windows مع استعادة تلقائية.',
    feat4Title: 'أوضاع بصرية و70 شعاراً',
    feat4Desc: 'أوضاع جاهزة للبرمجة والعمل والدراسة والكتابة مع 70 شعاراً حقيقياً مدمجاً بدون إنترنت.',
    feat5Title: 'أضف مرافقك الخاص',
    feat5Desc: 'يأتي مع Pip و Miso و Ollie بالإضافة إلى مولّد أوامر ذكاء اصطناعي لاستيراد أي شخصية 2D.',
    feat6Title: '100% محلي · 5 لغات',
    feat6Desc: 'بدون حسابات أو سحابة أو تحليلات. دعم كامل للعربية (RTL) والإنجليزية والإسبانية والصينية والفرنسية.',
    petsTitle: 'تعرّف على فريق التركيز',
    moodIdle: 'هادئ',
    moodHappy: 'سعيد',
    moodAlert: 'منتبه',
    moodAnnoyed: 'حازم',
    moodCelebrate: 'احتفال',
    styleAll: 'الكل (10)',
    styleCozy: 'لطيف',
    stylePixel: 'بكسل 16-bit',
    styleStudio: 'ستوديو 2D',
    petPipTag: 'لطيف · برعم',
    petMisoTag: 'لطيف · قط',
    petOllieTag: 'لطيف · بومة',
    petBobaTag: 'لطيف · كابيبارا',
    petKeroTag: 'لطيف · ضفدع',
    petBittyTag: 'بكسل · شيبا',
    petByteTag: 'بكسل · روبوت',
    petNoriTag: 'بكسل · قط أسود',
    petKumaTag: 'ستوديو 2D · باندا أحمر',
    petAxoTag: 'ستوديو 2D · أكسولوتل',
    petCustomTitle: 'مرافقك',
    petCustomTag: 'صورة PNG 4×5',
    dlTitle: 'نزّل pop_OUT',
    dlSubtitle: 'اختر منصتك — مجاني 100% ومفتوح المصدر وجاهز خلال ثوانٍ.',
    dlWinCompat: 'Windows 10 / 11 (64-bit)',
    dlWinBtn: 'تنزيل لنظام Windows',
    dlWinMeta: 'v0.2 · مثبّت NSIS و MSI ونسخة محمولة',
    dlInstallHead: 'خطوات التثبيت:',
    dlWinStep1: 'افتح أحدث بناء ناجح لـ Windows Desktop Build على GitHub.',
    dlWinStep2: 'شغّل المثبّت .exe أو النسخة المحمولة مباشرة دون إعداد معقّد.',
    dlWinStep3: 'اسحب المرافق إلى أي مكان واختر مستوى درع التركيز.',
    dlWinCheck1: 'أحداث Win32 أصلية (~0% معالج)',
    dlWinCheck2: 'مرافق قابل للسحب + درع Hosts وجدار الحماية',
    dlWinCheck3: '5 لغات عالمية مع دعم RTL كامل',
    dlLinCompat: 'Debian / Ubuntu · X11 و Wayland',
    dlLinBtn: 'الحصول على نسخة Linux',
    dlLinMeta: 'v0.1.2 · Tauri 2 + X11 و Sway',
    dlLinStep1: 'انسخ المستودع وانتقل إلى مجلد desktop/.',
    dlLinStep2: 'شغّل npm ci && npm run build لإنشاء حزمة .deb.',
    dlLinStep3: 'يعمل مباشرة على X11 و Sway Wayland مع إشعارات D-Bus.',
    dlLinCheck1: 'تتبع بالأحداث على X11 و Wayland wlr',
    dlLinCheck2: 'إشعارات سطح مكتب أصلية عبر D-Bus',
    dlLinCheck3: 'حجم فائق الخفة (~2.6 MiB)',
    dlExtHeading: 'إضافة المتصفح',
    dlExtCompat: 'Chrome · Edge · Brave · Firefox',
    dlExtBtn: 'الحصول على الإضافة',
    dlExtMeta: 'v0.1 · Chrome و Firefox 121+ و AMO',
    dlExtStep1: 'داخل extension/ شغّل npm ci && npm run build.',
    dlExtStep2: 'حمّل dist/chrome من chrome://extensions (وضع المطور).',
    dlExtStep3: 'أو حمّل dist/firefox في about:debugging.',
    dlExtCheck1: 'Shadow DOM مغلق + رسم canvas متوافق مع CSP',
    dlExtCheck2: 'يتضمن Pip و Miso و Ollie',
    dlExtCheck3: 'صفر بيانات مرسلة لأي خادم',
    extraTitle: 'جرّب العرض التفاعلي ثلاثي الأبعاد أو راجع الشيفرة المصدرية',
    extraDesc: 'مشروع pop_OUT مفتوح المصدر بالكامل برخصة MIT. افتح العرض المحلي ثلاثي الأبعاد الآن أو راجع شيفرة Rust و TypeScript على GitHub.',
    extraDemoBtn: 'تشغيل العرض 3D',
    extraSourceBtn: 'عرض المصدر',
    howTitle: 'كيف يعمل pop_OUT',
    howSub: 'أربع خطوات بسيطة — بدون تعقيد وبدون إزعاج في الخلفية.',
    step1Title: 'اختر وضعاً بصرياً',
    step1Desc: 'اختر البرمجة أو العمل أو الدراسة أو الكتابة، أو اضغط + للاختيار من بين 70 شعاراً حقيقياً وتطبيقاتك المفتوحة.',
    step2Title: 'التركيز الحقيقي فقط يُحتسب',
    step2Desc: 'يتقدم المؤقّت فقط عندما تبقى داخل التطبيقات والمواقع المسموحة، ويتجمّد فوراً عند التشتت.',
    step3Title: 'مرافقك يعيدك إلى المسار',
    step3Desc: 'يظهر المرافق بتنبيه لطيف أو يقوم درع التركيز بإبعاد التطبيقات وعناوين IP المحجوبة فوراً.',
    step3Tip: 'آمن بالتصميم: لا يحجب أبداً نواة Windows أو localhost أو شبكتك المحلية، ويستعيد كل شيء تلقائياً.',
    step4Title: 'خصوصية 100% على جهازك',
    step4Desc: 'الجلسات والإحصائيات والأوضاع والمرافقون محفوظون محلياً فقط. بدون حسابات أو تتبع.',
    step4Tip: 'مفتوح المصدر وقابل للتدقيق بالكامل على GitHub تحت رخصة MIT.',
    sup1Title: 'توثيق واضح ومبسّط',
    sup1Desc: 'اقرأ HOW_IT_WORKS.md لفهم كيفية عمل الأحداث الأصلية ومحرك التركيز المحلي.',
    sup1Link: 'قراءة البنية',
    sup2Title: 'تنسيق المرافقين المخصصين',
    sup2Desc: 'حوّل أي شخصية 2D إلى شبكة 4×5 باستخدام قالب الأوامر المدمج واستوردها فوراً.',
    sup2Link: 'عرض المواصفات',
    sup3Title: 'وعد صفر تتبع',
    sup3Desc: 'لا حسابات ولا سحابة ولا اتصالات مخفية؛ كل البناءات مفتوحة للتحقق في GitHub Actions.',
    sup3Link: 'فحص بناءات CI',
    fbTitle: 'ساهم في تطوير pop_OUT',
    fbSub: 'مفتوح المصدر ومبني بشفافية — نرحب دائماً بأفكارك ومرافقينك المخصصين.',
    fb1Title: 'اقترح ميزة أو أبلغ عن خطأ',
    fb1Desc: 'ينقصك شعار تطبيقك المفضل أو تحسين لمنصتك؟ افتح Issue على GitHub.',
    fb1Btn: 'فتح Issue',
    fb2Title: 'ساهم بالشيفرة أو الرسم',
    fb2Desc: 'انسخ المستودع وأضف مرافقاً جديداً أو تحسيناً وافتح Pull Request — رخصة MIT للأبد.',
    fb2Btn: 'عرض Pull Requests',
    fbNote: 'مجاني 100% للأبد تحت رخصة MIT — بدون اشتراكات وبدون جمع بيانات.',
    footerTagline: 'اخرج من الطيار الآلي — مرافق تركيز محلي مبني بـ Rust.',
    footerColProduct: 'المنتج',
    footerColPlatforms: 'المنصات',
    footerColOpen: 'مفتوح المصدر',
    cornerPat: 'اسحبني إلى أي مكان في الصفحة! ♥',
  },
  fr: {
    dir: 'ltr',
    navFeatures: 'Fonctions',
    navPets: 'Compagnons',
    navDownload: 'Télécharger',
    navHow: 'Fonctionnement',
    navFeedback: 'Retours',
    heroBadge: 'v0.2 · OPEN SOURCE · 100% HORS LIGNE',
    heroTitleHtml: 'Sors du <span class="hl">pilote auto</span> avec un <span class="hl">compagnon</span> de bureau',
    heroDesc: 'Un compagnon de focus ultra-léger en Rust qui vit sur ton bureau, met le chrono en pause si tu dérives et te ramène en douceur.',
    heroCtaDownload: 'Télécharger',
    heroCtaTry: 'Tester une distraction',
    statSizeLabel: 'Rust + Tauri 2',
    statCpuLabel: 'CPU au repos',
    statLocalLabel: 'Local & MIT',
    statZeroTrack: '0 suivi',
    demoFocus: 'Focus',
    demoYoutube: 'YouTube !',
    demoShield: 'Bouclier !',
    demoGoal: 'Objectif !',
    scene_focus: 'En plein focus ! Clique sur moi pour me caresser.',
    scene_youtube: 'Hé ! YouTube ? Ce n’était pas au programme. On y retourne ?',
    scene_shield: 'Bouclier actif : Discord a été écarté pour te garder en flow !',
    scene_done: 'Objectif atteint ! 25 min de vrai focus. Bravo !',
    scene_pat: 'Merci pour la caresse ! Continuons à avancer !',
    featuresTitle: 'Pensé pour te garder dans le flow',
    feat1Title: 'Compagnon de bureau vivant',
    feat1Desc: 'Déplace-le librement sur ton bureau, caresse-le pour des cœurs et reçois un rappel uniquement quand tu t’écartes.',
    feat2Title: 'Moteur Rust sans polling',
    feat2Desc: 'Hooks natifs Win32 et Wayland à ~0% CPU en veille. ~9 Mo au lieu de 150+ Mo d’Electron.',
    feat3Title: 'Bouclier Focus sûr',
    feat3Desc: 'Réduit instantanément les apps bloquées sans droits admin, ou bloque domaines et IP via le Pare-feu Windows avec nettoyage auto.',
    feat4Title: 'Profils visuels et 70 logos',
    feat4Desc: 'Profils visuels Code, Travail, Études et Écriture avec 70 vrais logos hors ligne et apps ouvertes en direct.',
    feat5Title: 'Importe ton propre compagnon',
    feat5Desc: 'Livré avec Pip, Miso et Ollie, plus un générateur de prompt hors ligne pour importer ton personnage 2D.',
    feat6Title: '100% local · 5 langues',
    feat6Desc: 'Sans compte, sans cloud, sans télémétrie. Support natif EN, 中文, ES, العربية (RTL) et FR.',
    petsTitle: 'Rencontre ton équipe focus',
    moodIdle: 'Repos',
    moodHappy: 'Content',
    moodAlert: 'Alerte',
    moodAnnoyed: 'Ferme',
    moodCelebrate: 'Fête',
    styleAll: 'Tous (10)',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    petPipTag: 'COZY · POUSSE',
    petMisoTag: 'COZY · CHAT',
    petOllieTag: 'COZY · HIBOU',
    petBobaTag: 'COZY · CAPYBARA',
    petKeroTag: 'COZY · GRENOUILLE',
    petBittyTag: 'PIXEL 16-BIT · SHIBA',
    petByteTag: 'PIXEL 16-BIT · ROBOT',
    petNoriTag: 'PIXEL 16-BIT · CHAT',
    petKumaTag: 'STUDIO 2D · PANDA ROUX',
    petAxoTag: 'STUDIO 2D · AXOLOTL',
    petCustomTitle: 'Ton Compagnon',
    petCustomTag: 'SPRITE PNG 4×5',
    dlTitle: 'Télécharger pop_OUT',
    dlSubtitle: 'Choisis ta plateforme — 100% gratuit, open source et prêt en quelques secondes.',
    dlWinCompat: 'Windows 10 / 11 (64 bits)',
    dlWinBtn: 'Télécharger pour Windows',
    dlWinMeta: 'v0.2 · Installeur NSIS, MSI et Portable',
    dlInstallHead: 'Instructions d’installation :',
    dlWinStep1: 'Ouvre le dernier build vert Windows Desktop Build sur GitHub.',
    dlWinStep2: 'Lance l’installeur .exe (ou la version portable) sans config.',
    dlWinStep3: 'Déplace ton compagnon où tu veux et choisis ton Bouclier.',
    dlWinCheck1: 'Hooks Win32 natifs (~0% CPU au repos)',
    dlWinCheck2: 'Compagnon déplaçable + Bouclier Hosts & Pare-feu',
    dlWinCheck3: '5 langues (EN, 中文, ES, AR RTL, FR)',
    dlLinCompat: 'Debian / Ubuntu · X11 & Wayland',
    dlLinBtn: 'Obtenir la version Linux',
    dlLinMeta: 'v0.1.2 · Tauri 2 + X11 & Sway',
    dlLinStep1: 'Clone le dépôt et ouvre desktop/.',
    dlLinStep2: 'Exécute npm ci && npm run build pour créer le paquet .deb.',
    dlLinStep3: 'Fonctionne en natif sur X11, Sway Wayland et D-Bus.',
    dlLinCheck1: 'Détection événementielle X11 et Wayland wlr',
    dlLinCheck2: 'Notifications natives D-Bus',
    dlLinCheck3: 'Empreinte minimale (~2,6 Mio .deb)',
    dlExtHeading: 'Extension navigateur',
    dlExtCompat: 'Chrome · Edge · Brave · Firefox',
    dlExtBtn: 'Obtenir l’extension',
    dlExtMeta: 'v0.1 · Chrome, Firefox 121+ & AMO',
    dlExtStep1: 'Dans extension/, lance npm ci && npm run build.',
    dlExtStep2: 'Charge dist/chrome dans chrome://extensions (Mode développeur).',
    dlExtStep3: 'Ou charge dist/firefox dans about:debugging.',
    dlExtCheck1: 'Shadow DOM fermé + canvas anti-CSP',
    dlExtCheck2: 'Pip, Miso et Ollie inclus',
    dlExtCheck3: 'Aucune donnée envoyée en ligne',
    extraTitle: 'Essaie la démo 3D hors ligne ou audite chaque ligne de code',
    extraDesc: 'pop_OUT est 100% open source (MIT). Lance la démo 3D interactive maintenant ou vérifie notre code Rust & TypeScript sur GitHub.',
    extraDemoBtn: 'Lancer la Démo 3D',
    extraSourceBtn: 'Voir le code',
    howTitle: 'Comment marche pop_OUT',
    howSub: 'Quatre étapes simples — zéro friction, zéro bruit de fond.',
    step1Title: 'Choisis un profil visuel',
    step1Desc: 'Code, Travail, Études ou Écriture — ou clique sur + pour choisir parmi 70 logos réels et tes apps ouvertes.',
    step2Title: 'Seul le vrai focus compte',
    step2Desc: 'Le chrono n’avance que sur tes apps et onglets autorisés. Si tu dérives, le compteur se fige.',
    step3Title: 'Ton compagnon te ramène',
    step3Desc: 'Ton compagnon t’alerte en douceur — ou le Bouclier met instantanément les distractions de côté.',
    step3Tip: 'Sûr par conception : ne bloque jamais Windows, localhost ni ton routeur, et restaure tout automatiquement.',
    step4Title: '100% privé sur ton PC',
    step4Desc: 'Sessions, stats sur 7 jours, compagnons et profils restent en local. Sans compte, sans serveur, sans suivi.',
    step4Tip: 'Open source auditable : chaque hook Win32 et règle pare-feu est lisible sur GitHub (MIT).',
    sup1Title: 'Documentation claire',
    sup1Desc: 'Lis HOW_IT_WORKS.md pour comprendre nos hooks natifs et le moteur local.',
    sup1Link: 'Lire l’architecture',
    sup2Title: 'Format de compagnon',
    sup2Desc: 'Transforme n’importe quel personnage 2D en sprite 4×5 grâce à notre modèle de prompt intégré.',
    sup2Link: 'Voir la spec',
    sup3Title: 'Promesse zéro télémétrie',
    sup3Desc: 'Sans compte, sans cloud ni requêtes cachées. Vérifié par CSP strict et builds GitHub Actions publics.',
    sup3Link: 'Voir les builds CI',
    fbTitle: 'Aide à façonner pop_OUT',
    fbSub: 'Open source et transparent — tes idées et compagnons sont toujours les bienvenus.',
    fb1Title: 'Suggérer une idée ou signaler un bug',
    fb1Desc: 'Il manque une icône ou une amélioration pour ta plateforme ? Ouvre une issue sur GitHub.',
    fb1Btn: 'Ouvrir une Issue',
    fb2Title: 'Contribuer du code ou de l’art',
    fb2Desc: 'Fork le dépôt, ajoute un compagnon ou une amélioration et ouvre une PR — licence MIT pour toujours.',
    fb2Btn: 'Voir les PR',
    fbNote: '100% gratuit à vie sous licence MIT — aucun abonnement, aucune collecte de données.',
    footerTagline: 'Sors du pilote automatique — compagnon focus local écrit en Rust.',
    footerColProduct: 'Produit',
    footerColPlatforms: 'Plateformes',
    footerColOpen: 'Open Source',
    cornerPat: 'Déplace-moi partout sur la page ! ♥',
  },
};

let currentLang = detectLang();
let currentScene = 'focus';
let currentPet = 'pip';

function detectLang() {
  const nav = (navigator.language || 'en').toLowerCase();
  if (nav.startsWith('es')) return 'es';
  if (nav.startsWith('zh')) return 'zh';
  if (nav.startsWith('ar')) return 'ar';
  if (nav.startsWith('fr')) return 'fr';
  return 'en';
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
    if (key && dict[key]) el.textContent = dict[key];
  });

  const heroTitle = document.getElementById('heroTitle');
  if (heroTitle) heroTitle.innerHTML = dict.heroTitleHtml;

  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === currentLang);
  });

  setHeroScene(currentScene);
}

// ==================== HERO INTERACTIVE COMPANION ====================

const SCENE_MOODS = {
  focus: 'idle',
  youtube: 'alert',
  shield: 'annoyed',
  done: 'celebrate',
};

function setHeroScene(scene) {
  currentScene = SCENE_MOODS[scene] ? scene : 'focus';
  const sprite = document.getElementById('heroSprite');
  const text = document.getElementById('heroBubbleText');
  if (sprite) sprite.dataset.mood = SCENE_MOODS[currentScene];
  if (text) text.textContent = tr(`scene_${currentScene}`);

  document.querySelectorAll('[data-demo-scene]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.demoScene === currentScene);
  });
}

function setHeroPet(petId) {
  currentPet = petId;
  const heroSprite = document.getElementById('heroSprite');
  const cornerSprite = document.getElementById('cornerSprite');
  if (heroSprite) heroSprite.dataset.pet = petId;
  if (cornerSprite) cornerSprite.dataset.pet = petId;

  document.querySelectorAll('[data-hero-pet]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.heroPet === petId);
  });
}

function spawnHearts(container) {
  if (!container) return;
  for (let i = 0; i < 4; i += 1) {
    const h = document.createElement('span');
    h.className = 'heart-pop';
    h.textContent = '♥';
    h.style.setProperty('--dx', `${(Math.random() - 0.5) * 90}px`);
    h.style.animationDelay = `${i * 70}ms`;
    container.appendChild(h);
    window.setTimeout(() => h.remove(), 1000);
  }
}

function patHeroPet() {
  const btn = document.getElementById('heroPetBtn');
  const sprite = document.getElementById('heroSprite');
  const text = document.getElementById('heroBubbleText');
  if (!btn || !sprite) return;
  btn.classList.remove('patting');
  void btn.offsetWidth;
  btn.classList.add('patting');
  sprite.dataset.mood = 'happy';
  if (text) text.textContent = tr('scene_pat');
  spawnHearts(document.getElementById('heroHearts'));
  window.setTimeout(() => {
    btn.classList.remove('patting');
    if (sprite.dataset.mood === 'happy') {
      sprite.dataset.mood = SCENE_MOODS[currentScene];
    }
  }, 1600);
}

// ==================== COMPANION SHOWCASE MOODS ====================

function setShowcaseMood(mood) {
  document.querySelectorAll('.showcase-sprite').forEach((el) => {
    el.dataset.mood = mood;
  });
  document.querySelectorAll('[data-showcase-mood]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.showcaseMood === mood);
  });
}

function setShowcaseStyle(style) {
  document.querySelectorAll('[data-showcase-style]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.showcaseStyle === style);
  });
  document.querySelectorAll('.pet-showcase-card').forEach((card) => {
    const cardStyle = card.dataset.style || 'all';
    const show = style === 'all' || cardStyle === 'all' || cardStyle === style;
    card.hidden = !show;
  });
}

// ==================== LIVE DRAGGABLE CORNER PET ====================

function initDraggableCornerPet() {
  const dock = document.getElementById('floatingPetDock');
  const btn = document.getElementById('floatingPetBtn');
  const sprite = document.getElementById('cornerSprite');
  const bubble = document.getElementById('floatingBubble');
  const closeBtn = document.getElementById('floatingCloseBtn');
  if (!dock || !btn || !sprite || !bubble || !closeBtn) return;

  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;
  let bubbleTimer;

  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    const rect = dock.getBoundingClientRect();
    origLeft = rect.left;
    origTop = rect.top;
    startX = e.clientX;
    startY = e.clientY;
    btn.setPointerCapture(e.pointerId);
  });

  btn.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 5) moved = true;
    if (!moved) return;

    const maxX = Math.max(8, window.innerWidth - dock.offsetWidth - 8);
    const maxY = Math.max(80, window.innerHeight - dock.offsetHeight - 8);
    const nextLeft = Math.max(8, Math.min(maxX, origLeft + dx));
    const nextTop = Math.max(80, Math.min(maxY, origTop + dy));
    dock.style.left = `${nextLeft}px`;
    dock.style.top = `${nextTop}px`;
    dock.style.right = 'auto';
    dock.style.bottom = 'auto';
  });

  btn.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    try {
      btn.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (!moved) {
      sprite.dataset.mood = 'happy';
      bubble.textContent = tr('cornerPat');
      bubble.hidden = false;
      clearTimeout(bubbleTimer);
      bubbleTimer = window.setTimeout(() => {
        bubble.hidden = true;
        sprite.dataset.mood = 'idle';
      }, 2600);
    }
  });

  closeBtn.addEventListener('click', () => {
    dock.hidden = true;
  });
}

// ==================== BUTTON RIPPLE, NAV & SCROLL REVEAL ====================

function initInteractions() {
  // Language switcher
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyLanguage(btn.dataset.lang));
  });

  // Hero interactive controls
  document.getElementById('heroPetBtn')?.addEventListener('click', patHeroPet);
  document.getElementById('heroTryBtn')?.addEventListener('click', () => {
    setHeroScene(currentScene === 'youtube' ? 'shield' : 'youtube');
  });

  document.querySelectorAll('[data-hero-pet]').forEach((btn) => {
    btn.addEventListener('click', () => setHeroPet(btn.dataset.heroPet));
  });

  document.querySelectorAll('[data-demo-scene]').forEach((btn) => {
    btn.addEventListener('click', () => setHeroScene(btn.dataset.demoScene));
  });

  document.querySelectorAll('[data-showcase-mood]').forEach((btn) => {
    btn.addEventListener('click', () => setShowcaseMood(btn.dataset.showcaseMood));
  });

  document.querySelectorAll('[data-showcase-style]').forEach((btn) => {
    btn.addEventListener('click', () => setShowcaseStyle(btn.dataset.showcaseStyle));
  });

  document.querySelectorAll('[data-pick-pet]').forEach((card) => {
    card.addEventListener('click', () => {
      setHeroPet(card.dataset.pickPet);
      patHeroPet();
    });
  });

  // Mobile hamburger
  const burger = document.getElementById('navHamburger');
  const navLinks = document.getElementById('navLinks');
  burger?.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    burger.setAttribute('aria-expanded', String(open));
  });
  navLinks?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      navLinks.classList.remove('open');
      burger?.setAttribute('aria-expanded', 'false');
    });
  });

  // Retro ripple effect on brutalist CTA buttons
  document.querySelectorAll('.ripple-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const rect = btn.getBoundingClientRect();
      const dot = document.createElement('span');
      dot.className = 'ripple-dot';
      const size = Math.max(rect.width, rect.height) * 0.5;
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.left = `${e.clientX - rect.left - size / 2}px`;
      dot.style.top = `${e.clientY - rect.top - size / 2}px`;
      btn.appendChild(dot);
      window.setTimeout(() => dot.remove(), 600);
    });
  });

  // Scroll-triggered reveal animations
  const revealObs = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObs.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12 },
  );
  document.querySelectorAll('.reveal').forEach((el) => revealObs.observe(el));

  // Highlight active navbar link on scroll
  const sections = ['features', 'pets', 'download', 'instructions', 'feedback']
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  const navObs = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          document.querySelectorAll('.nav-link').forEach((a) => {
            a.classList.toggle('active', a.getAttribute('href') === `#${id}`);
          });
        }
      }
    },
    { rootMargin: '-35% 0px -55% 0px' },
  );
  sections.forEach((sec) => navObs.observe(sec));
}

applyLanguage(currentLang);
initInteractions();
initDraggableCornerPet();
