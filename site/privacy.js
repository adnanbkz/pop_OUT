// The short version of the policy, in the reader's language. The policy itself needs no script.

function applyLanguage(lang) {
  showLang(lang);
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = I18N[lang][el.dataset.i18n];
  for (const el of document.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', I18N[lang][el.dataset.i18nLabel]);
}

fitPixels();
initLangButtons(applyLanguage);
applyLanguage(detectLang());
new Companion(document.getElementById('policyPet'), PETS.find((pet) => pet.id === 'guardo'));
