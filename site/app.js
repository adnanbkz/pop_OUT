// pop_OUT Marketing Site — zero-dependency interactive companion, 5-language i18n,
// scroll reveals, button ripples, and live draggable corner pet.

const I18N = {
  en: {
    dir: 'ltr',
    navPets: 'Pets',
    navDownload: 'Download',
    heroBadge: 'OPEN SOURCE · 100% OFFLINE',
    heroTitleHtml: 'Pop out of <span class="hl">autopilot</span>',
    heroDesc: 'Your living focus pet on every screen.',
    heroCtaDownload: 'Download',
    heroCtaTry: 'Try distraction',
    statSizeLabel: 'Rust',
    statCpuLabel: 'Idle CPU',
    statLocalLabel: 'Offline',
    demoFocus: 'Focus',
    demoYoutube: 'YouTube!',
    demoShield: 'Shield!',
    demoGoal: 'Goal!',
    scene_focus: 'Locked in! Tap to pat.',
    scene_youtube: 'Hey! Back to work?',
    scene_shield: 'Shield on! Distraction hidden.',
    scene_done: '25m real focus! Nice!',
    scene_pat: 'Purrr! ♥',
    petsTitle: '10 Pets · 3 Styles',
    moodIdle: 'Idle',
    moodHappy: 'Happy',
    moodAlert: 'Alert',
    moodAnnoyed: 'Annoyed',
    moodCelebrate: 'Celebrate',
    styleAll: 'All (10)',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    petPipTag: 'SPROUT',
    petMisoTag: 'CAT',
    petOllieTag: 'OWL',
    petBobaTag: 'CAPYBARA',
    petKeroTag: 'FROG',
    petBittyTag: 'SHIBA',
    petByteTag: 'ROBOT',
    petNoriTag: 'BLACK CAT',
    petKumaTag: 'RED PANDA',
    petAxoTag: 'AXOLOTL',
    petCustomTitle: 'Your Pet',
    petCustomTag: '4×5 PNG',
    feat1Title: 'Floating Pet',
    feat2Title: '~0% CPU Rust',
    feat3Title: 'Focus Shield',
    feat4Title: '70 App Icons',
    feat5Title: 'Custom Sprites',
    feat6Title: '100% Offline',
    dlTitle: 'Download',
    dlExtHeading: 'Browser',
    dlGet: 'Get',
    linkDemo: '3D Demo',
    linkDocs: 'Docs',
    linkSpec: 'Pet Format',
    footerMeta: 'MIT · 100% Offline',
    cornerPat: 'Drag me! ♥',
  },
  es: {
    dir: 'ltr',
    navPets: 'Mascotas',
    navDownload: 'Descargar',
    heroBadge: 'OPEN SOURCE · 100% OFFLINE',
    heroTitleHtml: 'Sal del <span class="hl">piloto automático</span>',
    heroDesc: 'Tu mascota de foco en cada pantalla.',
    heroCtaDownload: 'Descargar',
    heroCtaTry: 'Probar aviso',
    statSizeLabel: 'Rust',
    statCpuLabel: 'CPU',
    statLocalLabel: 'Offline',
    demoFocus: 'Foco',
    demoYoutube: '¡YouTube!',
    demoShield: '¡Escudo!',
    demoGoal: '¡Meta!',
    scene_focus: '¡En foco! Tócame.',
    scene_youtube: '¡Ey! ¿Volvemos al foco?',
    scene_shield: '¡Escudo activo!',
    scene_done: '¡25 min de foco real!',
    scene_pat: '¡Gracias! ♥',
    petsTitle: '10 Mascotas · 3 Estilos',
    moodIdle: 'Reposo',
    moodHappy: 'Feliz',
    moodAlert: 'Alerta',
    moodAnnoyed: 'Serio',
    moodCelebrate: 'Celebrar',
    styleAll: 'Todas (10)',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    petPipTag: 'BROTE',
    petMisoTag: 'GATO',
    petOllieTag: 'BÚHO',
    petBobaTag: 'CAPIBARA',
    petKeroTag: 'RANA',
    petBittyTag: 'SHIBA',
    petByteTag: 'ROBOT',
    petNoriTag: 'GATO',
    petKumaTag: 'PANDA ROJO',
    petAxoTag: 'AJOLOTE',
    petCustomTitle: 'Tu Mascota',
    petCustomTag: 'PNG 4×5',
    feat1Title: 'Mascota libre',
    feat2Title: 'Rust ~0% CPU',
    feat3Title: 'Escudo de foco',
    feat4Title: '70 iconos reales',
    feat5Title: 'Sprites propios',
    feat6Title: '100% Offline',
    dlTitle: 'Descargar',
    dlExtHeading: 'Navegador',
    dlGet: 'Descargar',
    linkDemo: 'Demo 3D',
    linkDocs: 'Docs',
    linkSpec: 'Formato Pet',
    footerMeta: 'MIT · 100% Offline',
    cornerPat: '¡Arrástrame! ♥',
  },
  zh: {
    dir: 'ltr',
    navPets: '宠物',
    navDownload: '下载',
    heroBadge: '开源免费 · 100% 离线',
    heroTitleHtml: '跳出<span class="hl">自动驾驶</span>',
    heroDesc: '陪伴全平台的桌面与手机专注宠物。',
    heroCtaDownload: '免费下载',
    heroCtaTry: '测试提醒',
    statSizeLabel: 'Rust',
    statCpuLabel: '待机 CPU',
    statLocalLabel: '纯离线',
    demoFocus: '专注',
    demoYoutube: 'YouTube!',
    demoShield: '护盾!',
    demoGoal: '达成!',
    scene_focus: '专注中！点我摸摸头。',
    scene_youtube: '嘿！回到任务吧？',
    scene_shield: '护盾已开启！',
    scene_done: '25 分钟真实专注！',
    scene_pat: '谢谢摸头！♥',
    petsTitle: '10 只宠物 · 3 种画风',
    moodIdle: '待机',
    moodHappy: '开心',
    moodAlert: '提醒',
    moodAnnoyed: '催促',
    moodCelebrate: '庆祝',
    styleAll: '全部 (10)',
    styleCozy: '萌趣矢量',
    stylePixel: '16-bit 像素',
    styleStudio: '绘本 2D',
    petPipTag: '小芽',
    petMisoTag: '小猫',
    petOllieTag: '猫头鹰',
    petBobaTag: '水豚',
    petKeroTag: '青蛙',
    petBittyTag: '柴犬',
    petByteTag: '机器人',
    petNoriTag: '黑猫',
    petKumaTag: '小熊猫',
    petAxoTag: '六角恐龙',
    petCustomTitle: '你的宠物',
    petCustomTag: '4×5 PNG',
    feat1Title: '桌面宠物',
    feat2Title: '~0% CPU 内核',
    feat3Title: '专注护盾',
    feat4Title: '70 官方图标',
    feat5Title: '自定义精灵',
    feat6Title: '100% 离线',
    dlTitle: '下载 pop_OUT',
    dlExtHeading: '浏览器',
    dlGet: '获取',
    linkDemo: '3D 演示',
    linkDocs: '文档',
    linkSpec: '精灵规范',
    footerMeta: 'MIT · 100% 离线',
    cornerPat: '拖动我吧！♥',
  },
  ar: {
    dir: 'rtl',
    navPets: 'المرافقون',
    navDownload: 'تنزيل',
    heroBadge: 'مفتوح المصدر · 100% أوفلاين',
    heroTitleHtml: 'اخرج من <span class="hl">الطيار الآلي</span>',
    heroDesc: 'مرافق تركيز حيّ على كل شاشاتك.',
    heroCtaDownload: 'تنزيل',
    heroCtaTry: 'جرّب التنبيه',
    statSizeLabel: 'Rust',
    statCpuLabel: 'المعالج',
    statLocalLabel: 'أوفلاين',
    demoFocus: 'تركيز',
    demoYoutube: 'يوتيوب!',
    demoShield: 'الدرع!',
    demoGoal: 'الهدف!',
    scene_focus: 'في التركيز! انقر للمسح.',
    scene_youtube: 'مهلاً! نعود للعمل؟',
    scene_shield: 'الدرع نشط!',
    scene_done: '25 دقيقة تركيز حقيقي!',
    scene_pat: 'شكراً! ♥',
    petsTitle: '10 مرافقين · 3 أنماط',
    moodIdle: 'هادئ',
    moodHappy: 'سعيد',
    moodAlert: 'منتبه',
    moodAnnoyed: 'حازم',
    moodCelebrate: 'احتفال',
    styleAll: 'الكل (10)',
    styleCozy: 'لطيف',
    stylePixel: 'بكسل 16-bit',
    styleStudio: 'ستوديو 2D',
    petPipTag: 'برعم',
    petMisoTag: 'قط',
    petOllieTag: 'بومة',
    petBobaTag: 'كابيبارا',
    petKeroTag: 'ضفدع',
    petBittyTag: 'شيبا',
    petByteTag: 'روبوت',
    petNoriTag: 'قط أسود',
    petKumaTag: 'باندا أحمر',
    petAxoTag: 'أكسولوتل',
    petCustomTitle: 'مرافقك',
    petCustomTag: 'PNG 4×5',
    feat1Title: 'مرافق عائم',
    feat2Title: 'Rust ~0% معالج',
    feat3Title: 'درع التركيز',
    feat4Title: '70 شعاراً',
    feat5Title: 'شخصيتك الخاصة',
    feat6Title: '100% أوفلاين',
    dlTitle: 'نزّل pop_OUT',
    dlExtHeading: 'المتصفح',
    dlGet: 'تنزيل',
    linkDemo: 'العرض 3D',
    linkDocs: 'التوثيق',
    linkSpec: 'تنسيق الصور',
    footerMeta: 'MIT · 100% أوفلاين',
    cornerPat: 'اسحبني! ♥',
  },
  fr: {
    dir: 'ltr',
    navPets: 'Compagnons',
    navDownload: 'Télécharger',
    heroBadge: 'OPEN SOURCE · 100% HORS LIGNE',
    heroTitleHtml: 'Sors du <span class="hl">pilote auto</span>',
    heroDesc: 'Ton compagnon de focus sur chaque écran.',
    heroCtaDownload: 'Télécharger',
    heroCtaTry: 'Tester',
    statSizeLabel: 'Rust',
    statCpuLabel: 'CPU',
    statLocalLabel: 'Hors ligne',
    demoFocus: 'Focus',
    demoYoutube: 'YouTube !',
    demoShield: 'Bouclier !',
    demoGoal: 'Bravo !',
    scene_focus: 'En focus ! Clique-moi.',
    scene_youtube: 'Hé ! On retourne bosser ?',
    scene_shield: 'Bouclier actif !',
    scene_done: '25 min de vrai focus !',
    scene_pat: 'Ronron ! ♥',
    petsTitle: '10 Compagnons · 3 Styles',
    moodIdle: 'Repos',
    moodHappy: 'Content',
    moodAlert: 'Alerte',
    moodAnnoyed: 'Ferme',
    moodCelebrate: 'Fête',
    styleAll: 'Tous (10)',
    styleCozy: 'Cozy',
    stylePixel: 'Pixel 16-bit',
    styleStudio: 'Studio 2D',
    petPipTag: 'POUSSE',
    petMisoTag: 'CHAT',
    petOllieTag: 'HIBOU',
    petBobaTag: 'CAPYBARA',
    petKeroTag: 'GRENOUILLE',
    petBittyTag: 'SHIBA',
    petByteTag: 'ROBOT',
    petNoriTag: 'CHAT NOIR',
    petKumaTag: 'PANDA ROUX',
    petAxoTag: 'AXOLOTL',
    petCustomTitle: 'Ton Compagnon',
    petCustomTag: 'PNG 4×5',
    feat1Title: 'Compagnon libre',
    feat2Title: 'Rust ~0% CPU',
    feat3Title: 'Bouclier Focus',
    feat4Title: '70 vrais logos',
    feat5Title: 'Sprites perso',
    feat6Title: '100% Hors ligne',
    dlTitle: 'Télécharger',
    dlExtHeading: 'Navigateur',
    dlGet: 'Obtenir',
    linkDemo: 'Démo 3D',
    linkDocs: 'Docs',
    linkSpec: 'Format Pet',
    footerMeta: 'MIT · 100% Hors ligne',
    cornerPat: 'Déplace-moi ! ♥',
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

  document.querySelectorAll('[data-pick-pet]').forEach((card) => {
    card.classList.toggle('selected', card.dataset.pickPet === petId);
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
      }, 2400);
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
    { threshold: 0.01, rootMargin: '0px 0px 80px 0px' },
  );
  document.querySelectorAll('.reveal').forEach((el) => revealObs.observe(el));

  // Highlight active navbar link on scroll (clears when back in Hero)
  const heroSec = document.querySelector('.hero');
  const sections = [heroSec, document.getElementById('pets'), document.getElementById('download')].filter(Boolean);
  const navObs = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.id || '';
          document.querySelectorAll('.nav-link').forEach((a) => {
            a.classList.toggle('active', Boolean(id) && a.getAttribute('href') === `#${id}`);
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
