// What the extension takes from the rest of the repository. The Windows app uses the same pets, look
// and list of the day, so there is one copy of each.
//
// Three places read this list, so they can't disagree: build.mjs (what it copies), the source archive
// for Mozilla's reviewers (package.json, "source:zip") and the tests, which build in a folder that has
// only these files. A shared file that is missing here makes those tests fail.

/** Copied as they are into the finished extension: from the repository → to the extension. */
export const COPIED = {
  'design/retro.css': 'retro.css',
  'design/fonts/Jersey10.woff2': 'fonts/Jersey10.woff2',
  'design/fonts/Jersey15.woff2': 'fonts/Jersey15.woff2',
  'design/fonts/Jersey20.woff2': 'fonts/Jersey20.woff2',
  'design/fonts/OFL.txt': 'fonts/OFL.txt', // the letters' licence must travel with them
  'pets/evolved': 'art/evolved',
  'pets/atlas': 'art',
  'pets/voices': 'voices',
  'design/icon/tray-16.png': 'icons/icon-16.png',
  'design/icon/32x32.png': 'icons/icon-32.png',
  'design/icon/tray-48.png': 'icons/icon-48.png',
  'design/icon/128x128.png': 'icons/icon-128.png',
};

/** Imported by the scripts in src/. */
export const IMPORTED = [
  'pets/player.ts',
  'pets/growth.ts',
  'pets/achievements.ts',
  'desktop/src/shared/pixel.ts',
  'desktop/src/ui/dom.ts',
  'desktop/src/ui/forms.ts',
  'desktop/src/ui/achievements.ts',
];

export const SHARED = [...Object.keys(COPIED), ...IMPORTED];
