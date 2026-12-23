// What the window says when the rules (popout.wasm) cannot start. Nothing works without them, not even
// reading the saved settings, so the language is the computer's and the words live here.
import { closeOrHideWindow, launchedAtLogin, showMainWindow } from '../shared/bridge.ts';
import { detectLang, isRtl } from '../shared/i18n.ts';
import type { Lang } from '../shared/types.ts';
import { $, button, h, swap } from './dom.ts';

interface Words {
  title: string;
  text: string;
  again: string;
  close: string;
}

export const WORDS: Record<Lang, Words> = {
  en: {
    title: 'pop_OUT could not start',
    text: 'One of its files is missing or damaged. Your diary and your settings have not been touched. Try again and, if it still does not start, install pop_OUT again on top of this one.',
    again: 'Try again',
    close: 'Close',
  },
  zh: {
    title: 'pop_OUT 无法启动',
    text: '有一个程序文件丢失或损坏。你的日记和设置都没有改动。请重试；如果还是无法启动，请直接重新安装 pop_OUT。',
    again: '重试',
    close: '关闭',
  },
  es: {
    title: 'pop_OUT no ha podido arrancar',
    text: 'Falta uno de sus archivos o está dañado. Tu diario y tus ajustes siguen intactos. Prueba otra vez y, si sigue sin arrancar, vuelve a instalar pop_OUT encima de este.',
    again: 'Probar otra vez',
    close: 'Cerrar',
  },
  ar: {
    title: 'تعذّر تشغيل pop_OUT',
    text: 'أحد ملفات التطبيق مفقود أو تالف. لم تتغيّر يومياتك ولا إعداداتك. حاول مرة أخرى، وإن لم يعمل فأعد تثبيت pop_OUT فوق النسخة الحالية.',
    again: 'حاول مرة أخرى',
    close: 'إغلاق',
  },
  fr: {
    title: 'pop_OUT n’a pas pu démarrer',
    text: 'Un de ses fichiers manque ou est abîmé. Ton journal et tes réglages sont intacts. Réessaie et, si rien ne change, réinstalle pop_OUT par-dessus.',
    again: 'Réessayer',
    close: 'Fermer',
  },
};

export async function cannotStart(error: unknown): Promise<void> {
  const lang = detectLang();
  const words = WORDS[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtl(lang) ? 'rtl' : 'ltr';
  const view = $('view');
  view.className = 'page';
  swap(
    view,
    h(
      'section.col',
      { role: 'alert' },
      h('h1', {}, words.title),
      h('p', {}, words.text),
      // For whoever is asked for help; it names no file or page of the person.
      h('p.small.muted', { dir: 'ltr' }, String(error)),
      h(
        'div.row.wrap',
        {},
        button('main', words.again, () => location.reload(), { autofocus: true }),
        button('', words.close, () => void closeOrHideWindow()),
      ),
    ),
  );
  // Started when the user signed in, the window is in the tray and nobody would read this.
  if (await launchedAtLogin()) await showMainWindow();
}
