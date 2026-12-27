// The three forms of a pet and what is missing for the next one. The extension uses it too.
import { inForm, nextStep, STEPS, type Form, type Grown } from '../../../pets/growth.ts';
import { framePosition, type Pet } from '../../../pets/player.ts';
import { h } from './dom.ts';

type Key = 'petForms' | 'petForm' | 'petFormLater' | 'petGrows' | 'petSoFar' | 'petGrown';

interface Words {
  tr: (key: Key, vars?: Record<string, string | number>) => string;
  minutes: (min: number) => string;
}

const FORMS: Form[] = [1, ...STEPS.map((step) => step.form)];

/** `days`: the days in a row. The forms that have not come yet are only a shadow. */
export function formsOf(pet: Pet, grown: Grown, days: number, { tr, minutes }: Words): HTMLElement {
  const next = nextStep(grown.form);
  const picture = (form: Form) => {
    const { sheet, clips } = inForm(pet, form);
    const where = framePosition(sheet, clips.idle.row, 0);
    return h(form > grown.form ? 'div.later' : 'div', form === grown.form ? { 'aria-current': 'true' } : {}, [
      h('div.pet', {
        role: 'img',
        'aria-label': tr(form > grown.form ? 'petFormLater' : 'petForm', { n: form }),
        style: `background-image:url("${sheet.url}");background-size:${sheet.columns * 100}% ${sheet.rows * 100}%;background-position:${where};image-rendering:${sheet.pixelated ? 'pixelated' : 'auto'}`,
      }),
    ]);
  };
  return h(
    'section.forms',
    { 'aria-label': tr('petForms') },
    h('div.all', {}, FORMS.map(picture)),
    next
      ? h(
          'p.small',
          {},
          tr('petGrows', { days: next.days, time: minutes(next.hours * 60) }),
          ' ',
          h('span.muted', {}, tr('petSoFar', { days, time: minutes(Math.floor(grown.ms / 60_000)) })),
        )
      : h('p.small', {}, tr('petGrown')),
  );
}
