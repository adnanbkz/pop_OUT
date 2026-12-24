// Bring your own pet: the request to give to an image AI, and the picture that comes back.
import { button, h, icon, openDialog } from '../../../windows/src/ui/dom.ts';
import { buildPrompt, importErrorText, normalizeSheet, validateManifest } from '../shared/bring';
import { addCustomPet, customPets } from '../shared/petstore';
import { manifestFor, unusedName } from '../shared/pets';
import { change, lang, tr } from '../ui/app';

function filePicker(label: string, accept: string): { el: HTMLElement; file: () => File | undefined } {
  const name = h('span.cut', {}, label);
  const input = h('input.sr', {
    type: 'file',
    accept,
    onchange: () => {
      name.textContent = input.files?.[0]?.name ?? label;
    },
  });
  return { el: h('label.btn', {}, input, icon('plus'), name), file: () => input.files?.[0] };
}

/** `came` gets the id of the new pet, just before it is chosen. */
export function bringYours(came: (id: string) => void): void {
  const name = h('input', { maxLength: 40, placeholder: tr('bringName'), 'data-k': 'bring-name' });
  const looks = h('input', { maxLength: 300, placeholder: tr('bringLooks'), 'data-k': 'bring-looks' });
  const copied = h('span.small', { role: 'status' });
  const picture = filePicker(tr('bringPicture'), 'image/png,image/webp');
  const json = filePicker(tr('bringJson'), 'application/json,.json');
  const result = h('p', { role: 'status' });

  const copy = async () => {
    const text = buildPrompt(name.value.trim() || tr('customPetName'), looks.value);
    const ok = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
    copied.textContent = tr(ok ? 'bringCopied' : 'copyRefused');
  };
  let coming = false;
  const bring = async () => {
    const sheet = picture.file();
    if (!sheet) {
      result.textContent = tr('importMissingImage');
      return;
    }
    // One at a time: the name of the next one depends on this one being saved.
    if (coming) return;
    coming = true;
    try {
      const fromFile = sheet.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
      const fallback = unusedName(fromFile || tr('customPetName'), await customPets());
      const file = json.file();
      const manifest = validateManifest(
        file ? JSON.parse(await file.text()) : manifestFor(name.value.trim() || fallback),
      );
      const id = await addCustomPet(await normalizeSheet(sheet, manifest));
      came(id);
      await change((s) => (s.petId = id));
      box.close();
    } catch (err) {
      result.textContent = importErrorText(err, lang());
    } finally {
      coming = false;
    }
  };

  const box = openDialog(
    tr('petBring'),
    tr('close'),
    h(
      'div.col',
      {},
      h('p', {}, tr('bringIntro')),
      h('h3', {}, tr('bringStep1')),
      h('label.field', {}, h('span.sr', {}, tr('bringName')), name),
      h('label.field', {}, h('span.sr', {}, tr('bringLooks')), looks),
      h('div.row.wrap', {}, button('', tr('bringCopy'), () => void copy()), copied),
      h('h3', {}, tr('bringStep2')),
      h('p.small.muted', {}, tr('importHelp')),
      h('div.row.wrap', {}, picture.el, json.el),
      result,
      button('main', tr('bringIt'), () => void bring(), { 'data-k': 'bring-it' }),
    ),
  );
}
