// The diary, with the way to delete it.
import { askFirst, button, h, icon, line, show } from '../../../desktop/src/ui/dom.ts';
import { accountsExist } from '../shared/server';
import { signedIn } from './account';
import { inGroup } from './friends';
import { send, tr } from '../ui/app';
import { backToThisWeek, week } from '../ui/week';

export function drawDiary(draw: () => void): void {
  const forget = () =>
    askFirst(
      { title: tr('diaryForgetTitle'), text: tr(signedIn() ? 'diaryAccountForget' : 'diaryBrowserForget'), yes: tr('diaryForget'), no: tr('keepIt') },
      () => {
        backToThisWeek();
        void send({ type: 'forget-diary' });
      },
    );
  const where = signedIn() ? 'diarySaved' : inGroup() ? 'diaryShared' : 'diaryBrowser';
  show(
    'page',
    week(draw),
    h(
      'div.line',
      {},
      icon('lock', true),
      h('span.grow', {}, h('b', {}, tr(where)), h('span.small.muted', {}, tr('diaryBrowserHint'))),
      button('tiny', [icon('trash'), tr('diaryForget')], forget, { 'data-k': 'forget' }),
    ),
    accountsExist() && !signedIn() && line(tr('accountOffer'), tr('accountOfferHint'), button('tiny', tr('accountOfferGo'), () => (location.hash = '#account'), { 'data-k': 'account-offer' }), icon('heart', true)),
  );
}
