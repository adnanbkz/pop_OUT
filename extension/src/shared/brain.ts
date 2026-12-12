// The "smart" part, fully local. No AI model: a few rules that read the
// session and pick what the pet says and how it feels. Rules are instant
// and use no memory, which keeps pop_OUT tiny.
//
// Rules:
//  - First visit to a distracting site in a streak: gentle reminder (alert).
//  - Still there after more nudges, or a site you keep going back to: firmer (annoyed).
//  - A site visited 3+ times this session gets called out by name and count.
//  - Coming back to an allowed site after a nudge: happy "welcome back".
//  - Every 25% of the goal: short happy message. Goal reached: celebrate.
import { frenchSpaces, isolate } from './i18n';
import type { Lang, Mood } from './types';

export type Event =
  | { kind: 'distracted'; site: string; task: string; streakNudges: number; visits: number; focusedMin: number }
  | { kind: 'back'; task: string; leftMin: number }
  | { kind: 'milestone'; percent: number; leftMin: number; task: string }
  | { kind: 'done'; task: string; goalMin: number };

export interface Reaction {
  text: string;
  mood: Mood;
  offerBreak: boolean;
  autoHide: number;
}

/** Every language has every pool, so the pet never falls silent in one of them. */
type Pools = Record<'gentle' | 'firm' | 'repeat' | 'tired' | 'back' | 'milestone' | 'done', string[]>;

/** French typography: no-break spaces before ? ! : % and inside « » (see frenchSpaces). */
function frenchPools(pools: Pools): Pools {
  return Object.fromEntries(Object.entries(pools).map(([k, list]) => [k, list.map(frenchSpaces)])) as Pools;
}

export const phrases: Record<Lang, Pools> = {
  en: {
    gentle: [
      'Hey! Weren\'t you doing "{task}"?',
      '{site}? That\'s not on the plan. Back to "{task}"?',
      'Psst… autopilot detected. "{task}" is waiting.',
      'Quick check: is {site} helping with "{task}"?',
    ],
    firm: [
      'Still on {site}. The timer is frozen until you go back.',
      'Come on, "{task}" won\'t do itself. Close {site}?',
      'This is the moment to pop out. Back to "{task}".',
    ],
    repeat: [
      'That\'s {visits} times on {site} this session. Notice the pattern?',
      '{site} again ({visits}×). Your hand opens it on autopilot.',
    ],
    tired: [
      'You\'ve focused {focusedMin} min. Need a real break? Take 5, then back.',
    ],
    back: [
      'Welcome back! Timer running again.',
      'There you are. {leftMin} min to go.',
      'Nice, back on "{task}".',
    ],
    milestone: [
      '{percent}% done! {leftMin} min left.',
      'Look at you: {percent}% of "{task}".',
    ],
    done: [
      'You did it! {goalMin} min of real focus on "{task}". 🎉',
      'Goal reached! "{task}": {goalMin} focused minutes.',
    ],
  },
  zh: {
    gentle: [
      '嘿！你刚才不是在做“{task}”吗？',
      '{site}？这不在计划里哦。回到“{task}”吧？',
      '嘘……检测到自动驾驶模式。“{task}”正在等你。',
      '灵魂一问：{site} 能帮你推进“{task}”吗？',
    ],
    firm: [
      '还在 {site} 呢。在你回去之前，计时器会一直暂停。',
      '加油，“{task}”不会自己完成。把 {site} 关掉吧？',
      '就是现在，跳出自动驾驶！回到“{task}”。',
    ],
    repeat: [
      '这次专注你已经打开 {site} {visits} 次了。发现规律了吗？',
      '又是 {site}（第 {visits} 次）。手又不自觉点开了对吧。',
    ],
    tired: [
      '你已经专注了 {focusedMin} 分钟。要不要正经休息 5 分钟再继续？',
    ],
    back: [
      '欢迎回来！计时器继续走了。',
      '你回来啦。还剩 {leftMin} 分钟。',
      '很好，回到“{task}”了。',
    ],
    milestone: [
      '已完成 {percent}%！还剩 {leftMin} 分钟。',
      '势头超棒：“{task}”已经完成 {percent}%！',
    ],
    done: [
      '你做到了！在“{task}”上真正专注了 {goalMin} 分钟。🎉',
      '目标达成！“{task}”：{goalMin} 分钟深度专注。',
    ],
  },
  es: {
    gentle: [
      '¡Ey! ¿No estabas con "{task}"?',
      '¿{site}? Eso no estaba en el plan. ¿Volvemos a "{task}"?',
      'Psst… piloto automático detectado. "{task}" te espera.',
      'Pregunta rápida: ¿{site} te ayuda con "{task}"?',
    ],
    firm: [
      'Sigues en {site}. El temporizador está congelado hasta que vuelvas.',
      'Venga, "{task}" no se hace sola. ¿Cierras {site}?',
      'Este es el momento de salir del piloto automático. A "{task}".',
    ],
    repeat: [
      'Llevas {visits} veces en {site} en esta sesión. ¿Ves el patrón?',
      '{site} otra vez ({visits}×). Tu mano lo abre en automático.',
    ],
    tired: [
      'Llevas {focusedMin} min de foco. ¿Necesitas un descanso de verdad? 5 min y vuelves.',
    ],
    back: [
      '¡Bienvenido de vuelta! El temporizador sigue.',
      'Ahí estás. Quedan {leftMin} min.',
      'Bien, de vuelta a "{task}".',
    ],
    milestone: [
      '¡{percent}% hecho! Quedan {leftMin} min.',
      'Mírate: {percent}% de "{task}".',
    ],
    done: [
      '¡Lo lograste! {goalMin} min de foco real en "{task}". 🎉',
      '¡Objetivo cumplido! "{task}": {goalMin} minutos en foco.',
    ],
  },
  ar: {
    gentle: [
      'مهلاً! ألم تكن تعمل على "{task}"؟',
      '{site}؟ هذا ليس ضمن الخطة. نعود إلى "{task}"؟',
      'تنبيه لطيف… تم رصد الطيار الآلي. "{task}" بانتظارك.',
      'سؤال سريع: هل يساعدك {site} في إنجاز "{task}"؟',
    ],
    firm: [
      'ما زلت في {site}. المؤقّت متجمّد حتى تعود.',
      'هيا، "{task}" لن تُنجَز وحدها. هل نغلق {site}؟',
      'هذه هي اللحظة للخروج من الطيار الآلي. لنعد إلى "{task}".',
    ],
    repeat: [
      'هذه المرة رقم {visits} في {site} خلال هذه الجلسة. هل تلاحظ النمط؟',
      '{site} مجدداً ({visits}×). يدك تفتحه تلقائياً.',
    ],
    tired: [
      'ركّزت {focusedMin} دقيقة. هل تحتاج استراحة حقيقية؟ خذ 5 دقائق ثم عُد.',
    ],
    back: [
      'أهلاً بعودتك! المؤقّت يعمل من جديد.',
      'ها أنت ذا. بقي {leftMin} دقيقة.',
      'رائع، عدت إلى "{task}".',
    ],
    milestone: [
      'أنجزت {percent}%! بقي {leftMin} دقيقة.',
      'انظر إلى نفسك: {percent}% من "{task}".',
    ],
    done: [
      'أحسنت! {goalMin} دقيقة من التركيز الحقيقي على "{task}". 🎉',
      'تحقق الهدف! "{task}": {goalMin} دقيقة من التركيز.',
    ],
  },
  fr: frenchPools({
    gentle: [
      'Hé ! Tu n’étais pas sur « {task} » ?',
      '{site} ? Ce n’était pas au programme. On retourne sur « {task} » ?',
      'Psst… pilote automatique détecté. « {task} » t’attend.',
      'Petite question : {site} t’aide vraiment pour « {task} » ?',
    ],
    firm: [
      'Toujours sur {site}. Le chrono reste gelé tant que tu ne reviens pas.',
      'Allez, « {task} » ne va pas se faire tout seul. On ferme {site} ?',
      'C’est le moment de sortir du pilote automatique. Cap sur « {task} ».',
    ],
    repeat: [
      'C’est déjà la {visits}e fois sur {site} cette session. Tu vois le réflexe ?',
      'Encore {site} ({visits}×). Ta main l’ouvre en automatique.',
    ],
    tired: [
      'Tu es concentré depuis {focusedMin} min. Besoin d’une vraie pause ? Prends 5 min, puis reviens.',
    ],
    back: [
      'Bon retour ! Le chrono repart.',
      'Te voilà. Plus que {leftMin} min.',
      'Bien, de retour sur « {task} ».',
    ],
    milestone: [
      '{percent} % fait ! Plus que {leftMin} min.',
      'Regarde-toi : {percent} % de « {task} ».',
    ],
    done: [
      'Bravo ! {goalMin} min de vraie concentration sur « {task} ». 🎉',
      'Objectif atteint ! « {task} » : {goalMin} minutes en focus.',
    ],
  }),
};

let lastPicked = '';

function pick(pool: string[], rand: () => number): string {
  if (pool.length === 1) return pool[0];
  let choice = pool[Math.floor(rand() * pool.length)];
  if (choice === lastPicked) choice = pool[(pool.indexOf(choice) + 1) % pool.length];
  lastPicked = choice;
  return choice;
}

/** Used when a page has no site name, so the pet never says "? That's not on the plan". */
const unnamedSite: Record<Lang, string> = {
  en: 'this page',
  zh: '这个页面',
  es: 'esta página',
  ar: 'هذه الصفحة',
  fr: 'cette page',
};

/** Put the session's values into a phrase. In Arabic each one is isolated (see isolate in i18n.ts). */
function fill(template: string, vars: Record<string, string | number>, lang: Lang): string {
  return template.replace(/\{(\w+)\}/g, (_, k) => isolate(lang, vars[k] ?? ''));
}

/** Capitalize the first letter, after a leading "¿" in Spanish. */
function capitalize(text: string): string {
  return text.replace(/^(¿?)(\p{Ll})/u, (_, mark: string, letter: string) => mark + letter.toUpperCase());
}

export function react(event: Event, lang: Lang, rand: () => number = Math.random): Reaction {
  const p = phrases[lang];
  switch (event.kind) {
    case 'distracted': {
      const named = event.site !== '';
      const vars = { ...event, site: named ? event.site : unnamedSite[lang] };
      const say = (pool: string[]) => {
        const text = fill(pick(pool, rand), vars, lang);
        return named ? text : capitalize(text); // "this page? …" starts a sentence: "This page? …"
      };
      // Long focus run: suggest a proper break instead of nagging.
      if (event.streakNudges === 0 && event.focusedMin >= 50 && event.visits === 1) {
        return { text: say(p.tired), mood: 'alert', offerBreak: true, autoHide: 0 };
      }
      if (event.visits >= 3 && event.streakNudges === 0) {
        return { text: say(p.repeat), mood: 'annoyed', offerBreak: true, autoHide: 0 };
      }
      if (event.streakNudges === 0) {
        return { text: say(p.gentle), mood: 'alert', offerBreak: true, autoHide: 0 };
      }
      return { text: say(p.firm), mood: 'annoyed', offerBreak: true, autoHide: 0 };
    }
    case 'back':
      return { text: fill(pick(p.back, rand), event, lang), mood: 'happy', offerBreak: false, autoHide: 4 };
    case 'milestone':
      return { text: fill(pick(p.milestone, rand), event, lang), mood: 'happy', offerBreak: false, autoHide: 5 };
    case 'done':
      // Stays until dismissed, so it's still there if you were in another app when it happened.
      return { text: fill(pick(p.done, rand), event, lang), mood: 'celebrate', offerBreak: false, autoHide: 0 };
  }
}
