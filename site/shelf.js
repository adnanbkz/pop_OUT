// The shelf with every pet. Their data (assets/pets.js) and their small pictures (faces.png) arrive
// when the shelf comes near the screen, and the big picture of a pet when somebody picks it.

const shelf = $('shelf');
const guest = new Companion(petIn('meetPet'));
let allPets = PETS;
let met = MAIN_PET;
let meetSays = null;
/** Ids of the kinds on show, or none for all of them. */
let group = [];

function drawMet() {
  $('meetName').textContent = met.name;
  $('meetKind').textContent = met.species[currentLang];
  $('meetBio').textContent = met.bio[currentLang];
  $('meetWith').hidden = met !== myPet;
  $('meetChoose').hidden = met === myPet;
  $('meetBubble').hidden = !meetSays;
  $('meetSays').textContent = meetSays?.() ?? '';
}

function meet(pet) {
  met = pet;
  meetSays = null;
  guest.become(pet);
  // It shows its trick right away: that is why it was picked.
  guest.does('signature');
  drawMet();
  for (const face of shelf.querySelectorAll('.face')) {
    const on = face.dataset.pet === pet.id;
    face.setAttribute('aria-pressed', String(on));
    if (on) onlyStop(face);
  }
}

/** The whole shelf is one stop of the Tab key; the arrows move inside it. */
function onlyStop(face) {
  for (const other of shelf.querySelectorAll('.face[tabindex="0"]')) other.tabIndex = -1;
  face.tabIndex = 0;
}

function fillShelf() {
  allPets = petsFromBook(PET_BOOK, ART).map((p) => PETS.find((first) => first.id === p.id) ?? p);
  const shown = allPets.map((pet, i) => {
    const face = el('button', 'face');
    face.type = 'button';
    face.dataset.pet = pet.id;
    face.tabIndex = -1;
    const picture = el('span', 'face-pic');
    picture.style.setProperty('--at', i);
    face.append(picture, el('span', 'tag-name', pet.name));
    return face;
  });
  shelf.replaceChildren(...shown);
  shelf.classList.add('is-full');
  nameFaces();
  for (const face of shown) {
    const on = face.dataset.pet === met.id;
    face.setAttribute('aria-pressed', String(on));
    if (on) face.tabIndex = 0;
  }
}

function nameFaces() {
  for (const face of shelf.querySelectorAll('.face')) {
    const pet = allPets.find((p) => p.id === face.dataset.pet);
    face.setAttribute('aria-label', `${pet.name}, ${pet.species[currentLang]}`);
  }
}

const plain = (text) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

function sift() {
  const wanted = plain($('petSearch').value.trim());
  let shown = 0;
  for (const face of shelf.querySelectorAll('.face')) {
    const pet = allPets.find((p) => p.id === face.dataset.pet);
    const fits = (!group.length || group.includes(pet.kind)) && plain(`${pet.name} ${pet.species[currentLang]}`).includes(wanted);
    face.hidden = !fits;
    if (fits) shown += 1;
  }
  $('petsNone').textContent = shelf.classList.contains('is-full') && !shown ? tr('petsNone') : '';
  const visible = shelf.querySelector('.face[tabindex="0"]:not([hidden])') ?? shelf.querySelector('.face:not([hidden])');
  if (visible) onlyStop(visible);
  shelf.scrollLeft = 0;
}

shelf.addEventListener('click', (e) => {
  const face = e.target.closest('.face');
  if (!face) return;
  meet(allPets.find((p) => p.id === face.dataset.pet));
  // On a phone the pet stands above the shelf, maybe out of sight.
  $('meet').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'instant' : 'smooth' });
});

shelf.addEventListener('keydown', (e) => {
  const faces = [...shelf.querySelectorAll('.face:not([hidden])')];
  const at = faces.indexOf(document.activeElement);
  if (at < 0) return;
  // The faces go down each column, and the columns the way the language reads.
  const rows = getComputedStyle(shelf).gridTemplateRows.split(' ').length;
  const forward = document.documentElement.dir === 'rtl' ? -1 : 1;
  const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rows * forward, ArrowLeft: -rows * forward, Home: -at, End: faces.length - 1 - at }[e.key];
  if (step === undefined) return;
  e.preventDefault();
  const to = faces[Math.min(faces.length - 1, Math.max(0, at + step))];
  onlyStop(to);
  to.focus({ preventScroll: true });
  to.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
});

$('petSearch').addEventListener('input', sift);
$('petGroups').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  group = chip.dataset.group.split(' ').filter(Boolean);
  for (const other of $('petGroups').children) other.setAttribute('aria-pressed', String(other === chip));
  sift();
});

function care(what) {
  guest.does(what, what === 'pat' ? 2 : 1);
  if (what === 'pat') hearts($('meetPet'));
  // The page only has Pip's lines; the other pets answer with what they do.
  const moment = { pat: 'pat', eat: 'feed' }[what];
  const which = lastSaid[moment] ?? -1;
  meetSays = moment && met === MAIN_PET ? () => sameLine(moment, which) : null;
  drawMet();
}
for (const button of document.querySelectorAll('[data-care]')) button.addEventListener('click', () => care(button.dataset.care));
$('meetPet').addEventListener('click', () => care('pat'));
$('meetChoose').addEventListener('click', () => {
  takeAlong(met);
  guest.does('celebrate');
  drawMet();
  // The button has gone, so the focus goes to the next thing one can do.
  if (withKeyboard) $('meetPet').focus();
});

whenNear($('pets'), () => {
  document.documentElement.classList.remove('is-far');
  const script = document.createElement('script');
  script.src = 'assets/pets.js';
  script.addEventListener('load', fillShelf);
  document.head.append(script);
});
onLang.push(() => {
  drawMet();
  nameFaces();
  sift();
});
