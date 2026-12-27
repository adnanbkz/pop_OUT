// Made by site/tests/sync.mjs. Change the originals: pets/player.ts, desktop/src/shared/pixel.ts,
// pets/atlas/pets.json and pets/voices.

// Shows the pets of pets/atlas, for every app made with HTML.
//
// A pet is one picture: a grid of 48 px drawings with one row per clip ("eat", "sleep"...), and
// pets.json says how long each drawing stays. The player changes the drawing with one timer and
// only while something is moving: a pet that rests costs nothing. Candy is a photograph: her picture
// has bigger cells, is a WebP and is not pixel art (`photo`). The rest is the same for her.

/** The pets of pets.json, ready to play. `base` is the folder with the pictures. */
function petsFromBook(book, base) {
  return book.pets.map((p) => {
    const clips = { ...book.clips, ...p.clips };
    const rows = Math.max(...Object.values(clips).map((c) => c.row)) + 1;
    return {
      ...p,
      clips,
      builtin: true,
      sheet: { url: `${base}/${p.id}.${p.photo ? 'webp' : 'png'}`, columns: book.columns, rows, pixelated: !p.photo },
    };
  });
}

/** What an imported pet does when it has no drawings for a clip: it only knows five moods. */
const STAND_IN = {
  wave: 'happy',
  pat: 'happy',
  eat: 'happy',
  cheer: 'happy',
  curious: 'happy',
  stretch: 'happy',
  land: 'happy',
  bye: 'happy',
  tap: 'alert',
  point: 'alert',
  peek: 'alert',
  look: 'alert',
  walk: 'happy',
  run: 'happy',
  upset: 'annoyed',
  drag: 'alert',
  celebrate: 'celebrate',
};

function clipOf(pet, name) {
  const own = name === 'signature' ? pet.signature ?? 'celebrate' : name;
  return pet.clips[own] ?? pet.clips[STAND_IN[own] ?? 'idle'] ?? pet.clips.idle;
}

/** Where a drawing is inside the picture, in the words CSS uses. */
function framePosition(sheet, row, column) {
  const part = (i, of) => (of > 1 ? (i / (of - 1)) * 100 : 0);
  return `${part(column, sheet.columns)}% ${part(row, sheet.rows)}%`;
}

/** What a pet does now and then while it rests in a clip. Repeated ones are more likely. */
const HABITS = {
  idle: ['blink', 'blink', 'blink', 'look', 'look', 'curious', 'stretch', 'signature'],
  work: ['work', 'work', 'work', 'blink', 'look'],
  sit: ['sit', 'sit', 'look'],
};
/** How long it rests in between, in ms (from, to). */
const REST = { lively: [300, 2500], calm: [9000, 24000] };

/**
 * One pet on screen. `live` leaves it to itself; `play` makes it do something. Asking again for
 * what it is already doing changes nothing, so both can be called on every redraw. `hold(true)`
 * freezes it (window in the background, less motion).
 */
class PetPlayer {
  timer;
  pet = null;
  clip = '';
  column = 0;
  left = 0;
  still = false;
  life = null;
  held = false;
  el;
  rand;

  constructor(el, rand = Math.random) {
    this.el = el;
    this.rand = rand;
  }

  /** Is it on the page at all? A view that is not on screen keeps its pet, but not in the page. */
  get onPage() {
    return this.el.isConnected;
  }

  /** The clip on screen. */
  get playing() {
    return this.clip;
  }

  /** Rest in `base` and do something small now and then. */
  live(pet, base = 'idle', pace = 'lively') {
    if (this.isShowing(pet) && this.life?.base === base && this.life.pace === pace) return;
    this.life = { base, pace };
    this.start(pet, base, pace === 'calm' ? 1 : 2);
  }

  /** What it rests in from now on, without cutting off what it is doing (see `back`). */
  backTo(base) {
    if (this.life) this.life = { ...this.life, base };
  }

  play(pet, name, opts = {}) {
    if (!opts.back) {
      const again = this.isShowing(pet) && !this.life && this.clip === name && this.still === Boolean(opts.still);
      if (again && !opts.times) return;
      this.life = null;
    }
    const loops = clipOf(pet, name).loop && !opts.back;
    this.start(pet, name, opts.times ?? (loops ? Infinity : 1), opts.still);
  }

  hold(on) {
    if (on === this.held) return;
    this.held = on;
    if (this.pet) this.draw();
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pet = null;
    this.life = null;
    this.clip = '';
  }

  isShowing(pet) {
    return this.pet?.id === pet.id && this.pet.sheet.url === pet.sheet.url;
  }

  start(pet, name, times, still = false) {
    if (!this.isShowing(pet)) {
      const { sheet } = pet;
      this.el.style.backgroundImage = `url("${sheet.url}")`;
      this.el.style.backgroundSize = `${sheet.columns * 100}% ${sheet.rows * 100}%`;
      this.el.style.imageRendering = sheet.pixelated ? 'pixelated' : 'auto';
    }
    this.pet = pet;
    this.clip = name;
    this.left = times;
    this.still = still;
    this.column = still ? tellingFrame(name, clipOf(pet, name)) : 0;
    this.draw();
  }

  /** Shows the drawing of now and waits for the next one, if there is one. */
  draw() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.pet) return;
    const clip = clipOf(this.pet, this.clip);
    this.el.style.backgroundPosition = framePosition(this.pet.sheet, clip.row, this.column);
    if (this.held || this.still) return;
    if (this.left > 0) this.timer = setTimeout(() => this.next(clip), clip.ms[this.column]);
    else if (this.life) this.timer = setTimeout(() => this.habit(), this.pause());
  }

  next(clip) {
    if (this.column + 1 < clip.ms.length) {
      this.column++;
    } else {
      this.left--;
      if (this.left > 0) {
        this.column = 0;
      } else if (this.life) {
        // Back to the resting drawing until the next habit.
        this.clip = this.life.base;
        this.column = 0;
      }
    }
    this.draw();
  }

  habit() {
    if (!this.pet || !this.life) return;
    const { base } = this.life;
    const habits = HABITS[base] ?? [base];
    const name = habits[Math.min(habits.length - 1, Math.floor(this.rand() * habits.length))];
    this.start(this.pet, name, name === base ? 3 : 1);
  }

  pause() {
    const [from, to] = REST[this.life?.pace ?? 'lively'];
    return from + this.rand() * (to - from);
  }
}

/** The drawing that says what a clip is about when nothing may move. */
function tellingFrame(name, clip) {
  return name === 'idle' || name === 'sit' || name === 'sleep' ? 0 : Math.floor(clip.ms.length / 2);
}

// The whole look is made of squares ("pixels" of 2, 3 or 4 px). On a screen at 125% or 150% those
// would take 3.75 or 4.5 real pixels and come out uneven, so each size is rounded to whole ones.

/** Size in CSS px of a square of `n` px that takes a whole number of screen pixels. */
function wholePixels(n, ratio) {
  return Math.max(1, Math.round(n * ratio)) / ratio;
}

/** Gives the stylesheet its sizes, and again when the window moves to a screen with another scale. */
function fitPixels() {
  const ratio = window.devicePixelRatio || 1;
  const { style } = document.documentElement;
  for (const n of [1, 2, 3, 4]) style.setProperty(`--p${n}`, `${wholePixels(n, ratio)}px`);
  window.matchMedia(`(resolution: ${ratio}dppx)`).addEventListener('change', fitPixels, { once: true });
}

/** The pets the page starts with, so that it doesn't wait for all 123 (pets.js). */
const FIRST_BOOK = {"format":2,"cell":48,"columns":10,"faces":12,"clips":{"blink":{"row":1,"ms":[60,60,60],"loop":false},"bye":{"row":20,"ms":[140,140,140,140,140,140,140,140],"loop":false},"celebrate":{"row":16,"ms":[110,110,110,110,110,110,110,110,110,400],"loop":false},"cheer":{"row":14,"ms":[120,120,120,120,120,120],"loop":true},"curious":{"row":21,"ms":[200,200,200,420,200,200],"loop":false},"drag":{"row":18,"ms":[140,140,140,140],"loop":true},"eat":{"row":7,"ms":[170,170,170,170,170,170,170,170],"loop":false},"idle":{"row":0,"ms":[170,170,170,170,170,170],"loop":true},"land":{"row":19,"ms":[90,90,260,90,90],"loop":false},"look":{"row":2,"ms":[260,260,260,260,260,260],"loop":false},"pat":{"row":17,"ms":[140,140,140,140,140,140],"loop":true},"peek":{"row":10,"ms":[150,150,300,300,150,500],"loop":false},"point":{"row":11,"ms":[220,220,220,220],"loop":true},"run":{"row":4,"ms":[65,65,65,65,65,65],"loop":true},"sit":{"row":5,"ms":[260,260,260,260],"loop":true},"sleep":{"row":6,"ms":[360,360,360,360,360,360],"loop":true},"stretch":{"row":8,"ms":[180,180,180,180,420,180],"loop":false},"tap":{"row":12,"ms":[120,120,120,120,120,420],"loop":true},"upset":{"row":13,"ms":[150,150,150,150,150,150],"loop":true},"walk":{"row":3,"ms":[110,110,110,110,110,110],"loop":true},"wave":{"row":15,"ms":[130,130,130,130,130,130],"loop":true},"work":{"row":9,"ms":[190,190,190,190,190,190],"loop":true}},"pets":[{"id":"pip","name":"Pip","kind":"plant","voice":"sunny","species":{"en":"Sprout","es":"Brote","fr":"Pousse","zh":"小芽","ar":"برعم"},"bio":{"en":"Grows a little every time you begin.","es":"Crece un poquito cada vez que empiezas.","fr":"Grandit un tout petit peu chaque fois que tu commences.","zh":"你每开始一次，它就长高一点点。","ar":"ينمو قليلًا كلما بدأت."},"signature":"wobble","color":"#62dcc6","clips":{"wobble":{"row":22,"ms":[90,90,90,90,90,90,90,90],"loop":true}}},{"id":"mofle","name":"Mofle","kind":"animal","voice":"sunny","species":{"en":"Peach hamster","es":"Hámster melocotón","fr":"Hamster pêche","zh":"桃子仓鼠","ar":"هامستر الخوخ"},"bio":{"en":"Keeps every minute you work in its cheeks.","es":"Guarda en los mofletes cada minuto que trabajas.","fr":"Garde dans ses joues chaque minute de ton travail.","zh":"把你专心的每一分钟都存进腮帮子里。","ar":"يخبّئ في خدّيه كل دقيقة تعملها."},"signature":"cheeks","color":"#ffa184","clips":{"cheeks":{"row":22,"ms":[140,140,140,140,140,240,140,140,140,500],"loop":false},"idle_full":{"row":24,"ms":[170,170,170,170,170,170],"loop":true},"idle_half":{"row":23,"ms":[170,170,170,170,170,170],"loop":true}}},{"id":"guardo","name":"Guardo","kind":"object","voice":"nerdy","species":{"en":"Floppy disk","es":"Disquete","fr":"Disquette","zh":"软盘","ar":"قرص مرن"},"bio":{"en":"Remembers where you were, in a whole 1.44 megabytes.","es":"Se acuerda de por dónde ibas, en sus 1,44 megas.","fr":"Retient où tu en étais, dans ses 1,44 Mo.","zh":"只有1.44兆，却记得你做到哪儿了。","ar":"يتذكر أين توقفت، بسعة 1.44 ميغابايت كاملة."},"signature":"shutterclick","color":"#5b8def","clips":{"shutterclick":{"row":22,"ms":[150,150,150,150,220,220,150,150,500],"loop":false}}}]};

/** What Mofle says, by language and moment. */
const FIRST_VOICE = {
en: {"hello":["Oh good, you’re here! What’s the one thing we do first?","Hi hi! Pick something small and we’ll start there.","I saved you a spot. Which task gets to sit in it?"],"start":["Yay, “{task}”! {minutes} min, you and me.","Off we go! {minutes} min of “{task}” sounds lovely.","One tiny step of “{task}” and we’re already moving."],"distracted":["Ooh, {target}! But “{task}” was first in line, remember?","Hey, you! “{task}” was going so well, shall we hop back?","{target} is fun, I know. Come back to “{task}” with me?","Look, we ended up in {target}. Shall we go back the way we came?"],"done":["We did it! {goalMin} whole min on “{task}”!","All {goalMin} min, start to end. That makes me so happy.","Ta-da! “{task}” got its {goalMin} min."],"pat":["Hee hee, that tickles!","Again, again! Right there.","This is the best bit of my day so far."],"feed":["Yum! Is it really all for me?","A snack! That’s so kind, thank you.","So good. I saved you a tiny bit."],"blocked":["{target} is on your block list, so I tucked it away for now.","{target} is out of the way, as your list says. Back to “{task}”.","I put {target} away, as you asked. You’re on “{task}”."],"breakOver":["Break’s over. “{task}” is where you left it, {leftMin} min to go.","That was the break. Shall we do the last {leftMin} min of “{task}”?","Rested? There are {leftMin} min left on “{task}”."]},
es: {"hello":["¡Anda, si estás aquí! ¿Con qué cosita empezamos?","¡Hola, hola! Elige algo pequeño y arrancamos.","Te he guardado un hueco. ¿Qué tarea ponemos dentro?"],"start":["¡Bien, «{task}»! {minutes} min, tú y yo.","¡Allá vamos! {minutes} min de «{task}», qué ganas.","Un pasito de «{task}» y ya estamos en marcha."],"distracted":["¡Uy, {target}! Pero «{task}» iba primero, ¿damos la vuelta?","¡Eh, tú! Con lo bien que iba «{task}»… ¿volvemos?","{target} tiene su gracia, ya lo sé. ¿Te vienes conmigo a «{task}»?","Mira, hemos acabado en {target}. ¿Deshacemos el camino?"],"done":["¡Lo hemos hecho! {goalMin} min enteritos de «{task}».","Los {goalMin} min, de principio a fin. Qué ilusión.","¡Tachán! «{task}» ya tiene sus {goalMin} min."],"pat":["¡Ji, ji, qué cosquillas!","¡Otra vez, otra vez! Justo ahí.","Esto es lo mejor de mi día, de momento."],"feed":["¡Ñam! ¿De verdad es todo para mí?","¡Un bocadito! Qué detalle, gracias.","Qué rico. Te he dejado un poquito."],"blocked":["He apartado {target}: está en tu lista de bloqueo.","Fuera {target}, como dice tu lista. Seguimos con «{task}».","Tu lista bloquea {target}, así que a un lado. Ahora toca «{task}»."],"breakOver":["Se acabó el descanso. ¿Vamos a por los {leftMin} min de «{task}»?","Fin de la pausa. {leftMin} min más de «{task}», cuando quieras.","¿Qué tal el descanso? Quedan {leftMin} min de «{task}»."]},
zh: {"hello":["哇，你来啦！先做哪一件小事？","嗨嗨！挑个小小的任务，我们就出发。","我给你留了个位置，放哪个任务好呢？"],"start":["好耶，“{task}”！{minutes} 分钟，你和我一起。","出发啦！“{task}”，{minutes} 分钟，真期待。","“{task}”迈出一小步，我们已经在动啦。"],"distracted":["哎呀，是 {target}！可是“{task}”先排的队，回去吗？","嘿！“{task}”刚才做得好好的，我们回去吧？","{target} 是挺好玩的。先陪我回到“{task}”，好不好？","你看，我们跑到 {target} 来啦。原路返回吧？"],"done":["做到啦！“{task}”整整 {goalMin} 分钟！","{goalMin} 分钟，从头到尾一分没少，好开心。","锵锵！“{task}”的 {goalMin} 分钟集齐啦。"],"pat":["嘻嘻，好痒！","再来再来！就是那里。","今天到现在，这是我最开心的时刻。"],"feed":["啊呜！真的都给我吗？","有点心吃！你真好。","好好吃，我给你留了一小口。"],"blocked":["{target} 在你的屏蔽名单里，我先收起来了。","按你的名单，{target} 已经收好了。继续“{task}”吧。","现在是“{task}”的时间，{target} 先放一边。"],"breakOver":["休息结束啦。“{task}”还剩 {leftMin} 分钟，继续吗？","歇好了吗？回到“{task}”，还有 {leftMin} 分钟。","“{task}”还在原处，剩 {leftMin} 分钟。歇完了，走吧。"]},
ar: {"hello":["أهلًا أهلًا! بأي شيء صغير نبدأ؟","يا سلام، التقينا! ما أول مهمة لنا؟","حجزت مكانًا لمهمة واحدة. أي مهمة نضع فيه؟"],"start":["رائع، «{task}»! {minutes} د، أنا وأنت.","هيا بنا! {minutes} د مع «{task}»، يا للمتعة.","خطوة صغيرة في «{task}» وها نحن نتحرك."],"distracted":["أوه، {target}! لكن دور «{task}» جاء أولًا، نرجع؟","كنا نمضي بشكل جميل مع «{task}». هل نعود؟","أعرف، {target} ممتع. ما رأيك أن نعود إلى «{task}»؟","ها نحن في {target}. لنرجع من الطريق نفسه."],"done":["فعلناها! {goalMin} د كاملة مع «{task}»!","من البداية إلى النهاية، {goalMin} د. يا فرحتي.","تادا! {goalMin} د كلها من نصيب «{task}»."],"pat":["هيهي، هذا يدغدغ!","مرة أخرى، مرة أخرى! هنا بالضبط.","هذه أحلى لحظة في يومي حتى الآن."],"feed":["يم يم! هل هذا كله لي؟","وجبة خفيفة! يا لهذا اللطف، شكرًا.","ما ألذّها. تركت لك لقمة صغيرة."],"blocked":["أبعدت نافذة {target} لأنها في قائمة الحظر لديك.","نافذة {target} بعيدة الآن حسب قائمتك. نكمل «{task}».","وضعت {target} جانبًا كما طلبت في قائمتك. نكمل «{task}»."],"breakOver":["انتهت الاستراحة. الباقي {leftMin} د من «{task}»، نكمل؟","كانت استراحة لطيفة. أمامنا {leftMin} د مع «{task}».","هل كانت الراحة كافية؟ نعود إلى «{task}»، والباقي {leftMin} د."]},
fr: {"hello":["Oh, te voilà ! On commence par quelle petite chose ?","Coucou, coucou ! Choisis un truc tout simple et on y va.","Je t’ai gardé une place. On y met quelle tâche ?"],"start":["Chouette, « {task} » ! {minutes} min, toi et moi.","C’est parti ! {minutes} min sur « {task} », trop bien.","Un petit pas sur « {task} » et on avance déjà."],"distracted":["Tiens, {target} ! Mais « {task} » passait d’abord, on y retourne ?","Hé, toi ! Ça roulait bien sur « {task} », on y revient ?","Je sais, {target}, c’est sympa. Tu viens avec moi sur « {task} » ?","Regarde, on a atterri sur {target}. On repart dans l’autre sens ?"],"done":["On l’a fait ! {goalMin} min entières sur « {task} » !","Les {goalMin} min, du début à la fin. Quelle joie.","Tadam ! « {task} » a eu ses {goalMin} min."],"pat":["Hi hi, ça chatouille !","Encore, encore ! Juste là.","C’est le meilleur moment de ma journée, pour l’instant."],"feed":["Miam ! C’est vraiment tout pour moi ?","Oh, un goûter ! Comme c’est gentil.","Que c’est bon. Je t’en ai laissé un petit bout."],"blocked":["J’ai écarté {target} : c’est sur ta liste de blocage.","Je range {target}, comme le veut ta liste. Place à « {task} ».","Ta liste bloque {target}, alors hop, de côté. On continue « {task} »."],"breakOver":["Fin de la pause. On reprend « {task} », encore {leftMin} min ?","La pause est terminée. Encore {leftMin} min sur « {task} ».","Alors, cette pause ? « {task} » est toujours là, encore {leftMin} min."]}
};
