// Turns something that happened into what the pet's bubble shows: its words, its buttons and what
// each button asks for. The script in the page only draws it, so the rules are all on this side.
import type { Event, Reaction } from './brain';
import { t, tf } from './i18n';
import { bubbleColors } from './themes';
import type { Command, Lang, PopButton, PopMessage, Settings } from './types';

/** What a nudge can offer. */
export interface Offers {
  /** There is a tab with the work in it, and it is not this one. */
  goBack?: boolean;
  /** The site this is about, to say it goes with the task. */
  allowHost?: string;
  /** The profile's name, to say that it always does. */
  presetName?: string;
}

/** Profile names can be long; the button has to fit in the bubble. */
const short = (name: string) => (name.length > 18 ? `${name.slice(0, 17).trimEnd()}…` : name);

/** The small line above a nudge: where they are, and for how long they have been away. */
export function aboutOf(event: Event, lang: Lang): string {
  if (event.kind !== 'distracted') return '';
  const seconds = Math.round((event.awayMs ?? 0) / 1000);
  if (seconds < 5) return event.site;
  const time = seconds < 90 ? tf(lang, 'seconds', { n: seconds }) : tf(lang, 'minutesShort', { n: Math.round(seconds / 60) });
  return tf(lang, 'aboutAstray', { target: event.site, time });
}

function buttonsFor(event: Event, kind: Reaction['kind'], lang: Lang, { goBack, allowHost, presetName }: Offers): PopButton[] {
  // The test shows the same buttons, but they only close it: nothing it says may change a session.
  const send = (cmd: Command) => (event.kind === 'test' ? {} : { send: cmd });
  if (kind === 'news') return [];
  if (kind === 'pause') {
    return [
      { label: t(lang, 'resume'), look: 'main', icon: 'play', ...send({ type: 'resume' }) },
      { label: t(lang, 'stillPaused'), look: 'small' },
      { label: t(lang, 'stop'), look: 'plain', ...send({ type: 'stop' }) },
    ];
  }
  const back: PopButton =
    goBack || event.kind === 'test'
      ? { label: t(lang, 'takeBack'), look: 'main', icon: 'back', ...send({ type: 'back-to-work' }) }
      : { label: t(lang, 'imOnIt'), look: 'main' };
  const five: PopButton = { label: t(lang, 'giveMe5'), look: 'small', ...send({ type: 'pause', minutes: 5 }) };
  if (!allowHost) return [back, five];
  const once: PopButton = { label: t(lang, 'itIsWork'), look: 'small', ...send({ type: 'allow-host', host: allowHost }) };
  const always: PopButton[] = presetName
    ? [
        {
          label: tf(lang, 'alwaysAllowIn', { preset: short(presetName) }),
          look: 'plain',
          ...send({ type: 'allow-host', host: allowHost, toPreset: true }),
        },
      ]
    : [];
  // A site nobody said anything about: the likely answer goes first.
  return kind === 'ask' ? [{ ...once, look: 'main' }, { ...back, look: 'small' }, five, ...always] : [back, five, once, ...always];
}

/** Everything but the pet's picture and the letters, which background.ts reads from the extension. */
export function popMessage(event: Event, reaction: Reaction, settings: Settings, offers: Offers = {}): Omit<PopMessage, 'pet' | 'font'> {
  const { lang, theme } = settings;
  return {
    type: 'pop',
    kind: reaction.kind,
    text: reaction.text,
    about: aboutOf(event, lang),
    clip: reaction.clip,
    times: reaction.kind === 'news' ? 2 : 3,
    lang,
    closeLabel: t(lang, 'close'),
    buttons: buttonsFor(event, reaction.kind, lang, offers),
    colors: bubbleColors(theme),
    autoHide: reaction.autoHide,
  };
}
