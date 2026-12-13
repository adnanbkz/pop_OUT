// Local, zero-AI emotional companion rules in all 5 major world languages (excluding Hindi):
// English (en), Simplified Chinese (zh), Spanish (es), Arabic (ar), French (fr).
// Instant, offline, 0 KB network traffic.
import { t } from './i18n.ts';
import type { Lang, Mood } from './types';

export type BrainEvent =
  | { kind: 'distracted'; target: string; task: string; streakNudges: number; visits: number; focusedMin: number }
  | { kind: 'blocked'; target: string; task: string }
  | { kind: 'back'; task: string; leftMin: number }
  | { kind: 'breakOver'; task: string; leftMin: number }
  | { kind: 'milestone'; percent: number; leftMin: number; task: string }
  | { kind: 'done'; task: string; goalMin: number }
  | { kind: 'motivate'; customPhrases?: string[] }
  | { kind: 'test'; target: string; task: string }
  /** Started with Windows, window hidden: where pop_OUT is (said once). */
  | { kind: 'trayHello' };

export interface Reaction {
  text: string;
  mood: Mood;
  offerBreak: boolean;
  allowTarget: string | null;
  autoHide: number;
}

type Pools = Record<
  'gentle' | 'firm' | 'repeat' | 'tired' | 'blocked' | 'back' | 'breakOver' | 'milestone' | 'done' | 'motivate' | 'test' | 'trayHello',
  string[]
>;

const phrases: Record<Lang, Pools> = {
  en: {
    gentle: [
      'Hey! Weren\'t you working on "{task}"?',
      '{target}? That\'s not on the plan. Back to "{task}"?',
      'Psst… autopilot detected. "{task}" is waiting for you.',
      'Quick check: is {target} helping with "{task}"?',
    ],
    firm: [
      'Still in {target}. Your timer stays frozen until you come back.',
      'Come on, "{task}" won\'t finish itself. Ready to leave {target}?',
      'This is the moment to pop out of autopilot. Back to "{task}".',
    ],
    repeat: [
      'That\'s {visits} times in {target} this session. Notice the pattern?',
      '{target} again ({visits}×). Your hand opened it on autopilot.',
    ],
    tired: [
      'You\'ve focused for {focusedMin} min straight. Need a real break? Take 5, then return.',
    ],
    blocked: [
      'Shield active — tucked {target} away so you stay on "{task}".',
      'Blocked {target} while focusing on "{task}". Back in the zone!',
    ],
    back: [
      'Welcome back! Focus timer rolling again.',
      'There you are. {leftMin} min left on "{task}".',
      'Nice catch — back in the zone on "{task}".',
    ],
    breakOver: [
      'Break\'s over! Ready for "{task}"? {leftMin} min to go.',
      'Recharged? Let\'s get back to "{task}".',
    ],
    trayHello: [
      'I started with Windows and I\'m waiting in the tray, next to the clock. Click me when you\'re ready to focus.',
    ],
    milestone: [
      '{percent}% done! Only {leftMin} min left.',
      'Look at that momentum: {percent}% of "{task}" complete.',
    ],
    done: [
      'You did it! {goalMin} min of real focus on "{task}".',
      'Goal reached! "{task}" — {goalMin} focused minutes.',
    ],
    motivate: [
      'You’re in the zone ✨ Keep rolling!',
      'One focused block at a time — you’ve got this.',
      'Quiet consistency beats frantic multitasking.',
      'Deep work looks great on you. Keep going!',
      'Small steps right now become big wins later.',
      'Stay steady — future you is already grateful ♥',
    ],
    test: [
      'Hi! When you drift to {target}, I\'ll pop out here to pull you back to "{task}".',
    ],
  },
  zh: {
    gentle: [
      '嘿！你刚才不是在做“{task}”吗？',
      '{target}？这不在计划里哦。回到“{task}”吧？',
      '嘘……检测到自动驾驶模式。“{task}”正在等你。',
      '灵魂一问：{target} 能帮你推进“{task}”吗？',
    ],
    firm: [
      '还在 {target} 呢。在你回去之前，计时器会一直暂停。',
      '加油，“{task}”不会自己完成。把 {target} 放一放吧？',
      '就是现在，跳出自动驾驶！回到“{task}”。',
    ],
    repeat: [
      '这次专注你已经点开 {target} {visits} 次了。发现规律了吗？',
      '又是 {target}（第 {visits} 次）。手又不自觉点开了对吧。',
    ],
    tired: [
      '你已经连续专注 {focusedMin} 分钟啦。要不要正经休息 5 分钟再继续？',
    ],
    blocked: [
      '专注护盾已拦截 {target}，助你留在“{task}”。',
      '已收起 {target}，继续推进“{task}”吧！',
    ],
    back: [
      '欢迎回来！专注计时继续前进。',
      '太棒了！“{task}”只剩 {leftMin} 分钟。',
      '稳住了，重新回到“{task}”的节奏！',
    ],
    breakOver: [
      '休息结束！准备好继续“{task}”了吗？还剩 {leftMin} 分钟。',
      '充好电了吗？回到“{task}”吧。',
    ],
    trayHello: [
      '我已随 Windows 启动，正在时钟旁的托盘里待命。准备专注时点我就好。',
    ],
    milestone: [
      '已完成 {percent}%！只剩 {leftMin} 分钟。',
      '势头超棒：“{task}”已经完成 {percent}%！',
    ],
    done: [
      '太厉害了！你在“{task}”上真正专注了 {goalMin} 分钟。',
      '目标达成！“{task}”已完成 {goalMin} 分钟深度专注。',
    ],
    motivate: [
      '状态超棒 ✨ 继续保持这份心流！',
      '一次专注做好一件事，你已经很厉害了。',
      '稳稳推进，每一分钟都在积累成果。',
      '安静专注的节奏最有效率，加油！',
      '现在的每一小步，都是未来的大突破 ♥',
    ],
    test: [
      '嗨！如果你切到 {target} 走神了，我会从这里探头提醒你回到“{task}”。',
    ],
  },
  es: {
    gentle: [
      '¡Ey! ¿No estabas con "{task}"?',
      '¿{target}? Eso no estaba en el plan. ¿Volvemos a "{task}"?',
      'Psst… piloto automático detectado. "{task}" te espera.',
      'Pregunta rápida: ¿{target} te ayuda con "{task}"?',
    ],
    firm: [
      'Sigues en {target}. El temporizador está congelado hasta que vuelvas.',
      'Venga, "{task}" no se hace sola. ¿Dejamos {target}?',
      'Este es el momento de salir del piloto automático. A "{task}".',
    ],
    repeat: [
      'Llevas {visits} veces en {target} en esta sesión. ¿Ves el patrón?',
      '{target} otra vez ({visits}×). Tu mano lo abrió en automático.',
    ],
    tired: [
      'Llevas {focusedMin} min de foco seguido. ¿Necesitas un descanso real? Tómate 5 min y vuelves.',
    ],
    blocked: [
      'Escudo activo: aparté {target} para que sigas con "{task}".',
      '{target} bloqueado mientras trabajas en "{task}". ¡De vuelta al foco!',
    ],
    back: [
      '¡Bienvenido de vuelta! El reloj sigue sumando.',
      'Ahí estás. Quedan {leftMin} min de "{task}".',
      'Bien jugado, de vuelta a "{task}".',
    ],
    breakOver: [
      '¡Se acabó el descanso! ¿Seguimos con "{task}"? Quedan {leftMin} min.',
      '¿Con energía de nuevo? Volvamos a "{task}".',
    ],
    trayHello: [
      'Me inicié con Windows y te espero en la bandeja, junto al reloj. Haz clic en mí cuando quieras concentrarte.',
    ],
    milestone: [
      '¡{percent}% hecho! Solo quedan {leftMin} min.',
      'Qué ritmo: {percent}% de "{task}" completado.',
    ],
    done: [
      '¡Lo lograste! {goalMin} min de foco real en "{task}".',
      '¡Objetivo cumplido! "{task}": {goalMin} minutos en foco.',
    ],
    motivate: [
      '¡Vas en racha ✨ sigue así!',
      'Un paso a la vez — lo estás haciendo genial.',
      'Qué buen ritmo de foco llevas ahora mismo.',
      'Cada minuto enfocado suma más de lo que parece.',
      'Respira hondo y sigue construyendo ♥',
      'Constancia tranquila > prisa sin rumbo.',
    ],
    test: [
      '¡Hola! Si te desvías a {target}, saldré aquí para traerte de vuelta a "{task}".',
    ],
  },
  ar: {
    gentle: [
      'مهلاً! ألم تكن تعمل على "{task}"؟',
      '{target}؟ هذا ليس ضمن الخطة. نعود إلى "{task}"؟',
      'تنبيه لطيف… تم رصد الطيار الآلي. "{task}" بانتظارك.',
      'سؤال سريع: هل يساعدك {target} في إنجاز "{task}"؟',
    ],
    firm: [
      'ما زلت في {target}. المؤقّت متجمّد حتى تعود إلى مهمتك.',
      'هيا، "{task}" لن تُنجَز وحدها. هل نغلق {target}؟',
      'هذه هي اللحظة للخروج من الطيار الآلي. لنعد إلى "{task}".',
    ],
    repeat: [
      'هذه المرة رقم {visits} في {target} خلال هذه الجلسة. هل تلاحظ النمط؟',
      '{target} مجدداً ({visits}×). فتحته تلقائياً دون انتباه.',
    ],
    tired: [
      'ركّزت {focusedMin} دقيقة متواصلة. هل تحتاج استراحة حقيقية؟ خذ 5 دقائق ثم عُد.',
    ],
    blocked: [
      'الدرع نشط: تم إبعاد {target} مؤقتاً لتواصل التركيز على "{task}".',
      'تم حجب {target} أثناء تركيزك على "{task}". عد إلى مهمتك!',
    ],
    back: [
      'أهلاً بعودتك! المؤقّت يعمل من جديد.',
      'ممتاز! بقي {leftMin} دقيقة على "{task}".',
      'عودة رائعة إلى "{task}".',
    ],
    breakOver: [
      'انتهت الاستراحة! هل نكمل "{task}"؟ بقي {leftMin} دقيقة.',
      'استعدت نشاطك؟ لنعد إلى "{task}".',
    ],
    trayHello: [
      'بدأتُ مع Windows وأنتظرك في علبة النظام بجانب الساعة. انقر عليّ عندما تريد التركيز.',
    ],
    milestone: [
      'أنجزت {percent}%! بقي {leftMin} دقيقة فقط.',
      'تقدّم رائع: {percent}% من "{task}" اكتمل.',
    ],
    done: [
      'أحسنت! {goalMin} دقيقة من التركيز الحقيقي على "{task}".',
      'تحقق الهدف! "{task}": {goalMin} دقيقة من التركيز.',
    ],
    motivate: [
      'أنت في قمة تركيزك ✨ واصل!',
      'خطوة مركّزة واحدة في كل مرة — أنت قادر عليها.',
      'إيقاع رائع! استمر في هذا التقدم الهادئ.',
      'كل دقيقة تركيز حقيقي تصنع فرقاً كبيراً.',
      'عمل ممتاز — مستقبلك يشكرك الآن ♥',
    ],
    test: [
      'مرحباً! عندما تنجرف نحو {target}، سأظهر هنا لأعيدك إلى "{task}".',
    ],
  },
  fr: {
    gentle: [
      'Hé ! Tu n’étais pas sur « {task} » ?',
      '{target} ? Ce n’était pas au programme. On retourne sur « {task} » ?',
      'Psst… pilote automatique détecté. « {task} » t’attend.',
      'Petite question : {target} t’aide vraiment pour « {task} » ?',
    ],
    firm: [
      'Toujours sur {target}. Le chrono reste gelé tant que tu ne reviens pas.',
      'Allez, « {task} » ne va pas se faire tout seul. On quitte {target} ?',
      'C’est le moment de sortir du pilote automatique. Cap sur « {task} ».',
    ],
    repeat: [
      'C’est déjà la {visits}e fois sur {target} cette session. Tu vois le réflexe ?',
      'Encore {target} ({visits}×). Ta main l’a ouvert en automatique.',
    ],
    tired: [
      'Tu es concentré depuis {focusedMin} min. Besoin d’une vraie pause ? Prends 5 min puis repars.',
    ],
    blocked: [
      'Bouclier actif : {target} a été écarté pour te garder sur « {task} ».',
      '{target} bloqué pendant « {task} ». De retour dans ta zone !',
    ],
    back: [
      'Bon retour ! Le chrono repart.',
      'Te voilà ! Plus que {leftMin} min sur « {task} ».',
      'Bien rattrapé, de retour sur « {task} ».',
    ],
    breakOver: [
      'Fin de la pause ! On reprend « {task} » ? Encore {leftMin} min.',
      'Batteries rechargées ? On repart sur « {task} ».',
    ],
    trayHello: [
      'J’ai démarré avec Windows et je t’attends dans la zone de notification, près de l’horloge. Clique sur moi quand tu veux te concentrer.',
    ],
    milestone: [
      '{percent}% accompli ! Plus que {leftMin} min.',
      'Super rythme : {percent}% de « {task} » terminé.',
    ],
    done: [
      'Bravo ! {goalMin} min de vraie concentration sur « {task} ».',
      'Objectif atteint ! « {task} » : {goalMin} minutes en focus.',
    ],
    motivate: [
      'Tu es dans ta zone ✨ Continue comme ça !',
      'Un pas à la fois — tu gères super bien.',
      'Super rythme de focus, garde le cap !',
      'Chaque minute concentrée compte vraiment.',
      'La constance tranquille gagne toujours ♥',
    ],
    test: [
      'Coucou ! Si tu dérives vers {target}, j’apparais ici pour te ramener sur « {task} ».',
    ],
  },
};

let lastPicked = '';

function pick(pool: string[], rand: () => number): string {
  if (pool.length === 1) return pool[0];
  let choice = pool[Math.floor(rand() * pool.length)];
  if (choice === lastPicked) {
    choice = pool[(pool.indexOf(choice) + 1) % pool.length];
  }
  lastPicked = choice;
  return choice;
}

function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

/**
 * Nudges normally close when the user returns to work (the app sees the switch). This long
 * auto-hide is only a last resort, so a missed event can't leave the pet in the middle of the
 * screen forever.
 */
export const NUDGE_AUTO_HIDE_SEC = 90;

export function react(rawEvent: BrainEvent, lang: Lang, rand: () => number = Math.random): Reaction {
  const p = phrases[lang] ?? phrases.en;
  // A nudge with no readable name still needs one in the user's language, and nothing to allow.
  const unnamed = 'target' in rawEvent && !rawEvent.target.trim();
  const event: BrainEvent = unnamed ? { ...rawEvent, target: t(lang, 'thisAppFallback') } : rawEvent;
  const allowable = 'target' in rawEvent && !unnamed ? rawEvent.target : null;
  switch (event.kind) {
    case 'distracted': {
      if (event.streakNudges === 0 && event.focusedMin >= 50 && event.visits === 1) {
        return {
          text: fill(pick(p.tired, rand), event),
          mood: 'alert',
          offerBreak: true,
          allowTarget: allowable,
          autoHide: NUDGE_AUTO_HIDE_SEC,
        };
      }
      if (event.visits >= 3 && event.streakNudges === 0) {
        return {
          text: fill(pick(p.repeat, rand), event),
          mood: 'annoyed',
          offerBreak: true,
          allowTarget: allowable,
          autoHide: NUDGE_AUTO_HIDE_SEC,
        };
      }
      if (event.streakNudges === 0) {
        return {
          text: fill(pick(p.gentle, rand), event),
          mood: 'alert',
          offerBreak: true,
          allowTarget: allowable,
          autoHide: NUDGE_AUTO_HIDE_SEC,
        };
      }
      return {
        text: fill(pick(p.firm, rand), event),
        mood: 'annoyed',
        offerBreak: true,
        allowTarget: allowable,
        autoHide: NUDGE_AUTO_HIDE_SEC,
      };
    }
    case 'blocked':
      return {
        text: fill(pick(p.blocked, rand), event),
        mood: 'alert',
        offerBreak: false,
        allowTarget: allowable,
        autoHide: 6,
      };
    case 'back':
      return { text: fill(pick(p.back, rand), event), mood: 'happy', offerBreak: false, allowTarget: null, autoHide: 4 };
    case 'trayHello':
      return { text: pick(p.trayHello, rand), mood: 'happy', offerBreak: false, allowTarget: null, autoHide: 12 };
    case 'breakOver':
      return { text: fill(pick(p.breakOver, rand), event), mood: 'happy', offerBreak: false, allowTarget: null, autoHide: 8 };
    case 'milestone':
      return { text: fill(pick(p.milestone, rand), event), mood: 'happy', offerBreak: false, allowTarget: null, autoHide: 5 };
    case 'done':
      return { text: fill(pick(p.done, rand), event), mood: 'celebrate', offerBreak: false, allowTarget: null, autoHide: 10 };
    case 'motivate': {
      const custom = (event.customPhrases ?? []).map((s) => s.trim()).filter(Boolean);
      const pool = custom.length > 0 ? custom : p.motivate;
      return { text: pick(pool, rand), mood: 'happy', offerBreak: false, allowTarget: null, autoHide: 7 };
    }
    case 'test':
      return { text: fill(pick(p.test, rand), event), mood: 'alert', offerBreak: true, allowTarget: null, autoHide: 0 };
  }
}
