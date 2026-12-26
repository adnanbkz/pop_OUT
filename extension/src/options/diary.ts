// The diary, with the way to delete it.
import { askFirst, button, h, icon, show } from '../../../desktop/src/ui/dom.ts';
import { inGroup } from './friends';
import { send, tr } from '../ui/app';
import { backToThisWeek, week } from '../ui/week';

export function drawDiary(draw: () => void): void {
  const forget = () =>
    askFirst(
      { title: tr('diaryForgetTitle'), text: tr('diaryBrowserForget'), yes: tr('diaryForget'), no: tr('keepIt') },
      () => {
        backToThisWeek();
        void send({ type: 'forget-diary' });
      },
    );
  show(
    'page',
    week(draw),
    h(
      'div.line',
      {},
      icon('lock', true),
      h('span.grow', {}, h('b', {}, tr(inGroup() ? 'diaryShared' : 'diaryBrowser')), h('span.small.muted', {}, tr('diaryBrowserHint'))),
      button('tiny', [icon('trash'), tr('diaryForget')], forget, { 'data-k': 'forget' }),
    ),
  );
}
