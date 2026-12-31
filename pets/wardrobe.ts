// What pets wear and eat, drawn with letters: each letter is a square of one colour (see INKS).
// dress.ts puts it on a pet, and the shop draws it by itself.

export const INKS: Record<string, string> = {
  '#': '#3b2430', w: '#fffdf5', s: '#cfd3de', S: '#8f93a6', k: '#2f2a3d', K: '#565069',
  r: '#e5484f', R: '#a82f3c', o: '#f2903c', O: '#c4661f', y: '#f6c945', Y: '#c98f2b',
  g: '#6dbb5e', G: '#3f8247', b: '#5b8def', B: '#3659ad', v: '#9a72d8', V: '#67459f',
  p: '#f9a3bd', P: '#d9648c', n: '#b57a48', N: '#7c4f33', c: '#fbe5c8',
};

export type Slot = 'head' | 'face' | 'neck';
export const SLOTS: readonly Slot[] = ['head', 'face', 'neck'];

interface Wear {
  slot: Slot;
  price: number;
  art: string[];
  /** A hat: its row that lies on the top of the head. */
  sits?: number;
  /** A scarf or collar: the column (or two, left and right) repeated until it goes around. */
  repeats?: number | readonly [number, number];
}

const WEAR = {
  // ---------- On the head ----------
  flower: {
    slot: 'head', price: 30, sits: 6,
    art: ['  ##  ## ', ' #pp##pp#', ' #ppPPpp#', '  #PyyP# ', ' #ppyypp#', ' #pp##pp#', '  ##  ## '],
  },
  party: {
    slot: 'head', price: 40, sits: 9,
    art: ['    ##    ', '   #yy#   ', '   #yy#   ', '   #bb#   ', '  #bwwb#  ', '  #bbbb#  ', ' #wbbwwb# ', ' #bbbbbb# ', '#bbwwbbww#', '##########'],
  },
  beanie: {
    slot: 'head', price: 60, sits: 8,
    art: ['      ##      ', '     #ww#     ', '     #ww#     ', '   ########   ', '  #rrRrrRrr#  ', ' #rrrRrrRrrr# ', ' #rrrRrrRrrr# ', '#wwswwswwswww#', '#wwswwswwswww#', ' ############ '],
  },
  cap: {
    slot: 'head', price: 80, sits: 6,
    art: ['     ####     ', '   ##bbbb##   ', '  #bbbwwbbb#  ', ' #bbbbwwbbbb# ', ' #bbbbbbbbbb##### ', ' #BBBBBBBBBBbbbbb#', '  ################'],
  },
  chef: {
    slot: 'head', price: 110, sits: 9,
    art: ['   ###  ###   ', '  #www##www#  ', ' #wwwwwwwwww# ', ' #wwwwwwwwww# ', ' #swwwwwwwws# ', '  #swwswwsw#  ', '  #swwswwsw#  ', '  #ssssssss#  ', '  #wwwwwwww#  ', '  ##########  '],
  },
  top: {
    slot: 'head', price: 150, sits: 9,
    art: ['   ##########   ', '   #KKkkkkkk#   ', '   #KKkkkkkk#   ', '   #KKkkkkkk#   ', '   #KKkkkkkk#   ', '   #rrrrrrrr#   ', '   #RRRRRRRR#   ', ' ###KKkkkkkk### ', '#KKkkkkkkkkkkkk#', ' ############## '],
  },
  grad: {
    slot: 'head', price: 250, sits: 8,
    art: ['        ##        ', '     ###KK###     ', '  ###KKKKKKKK###  ', '##KKKKKKyyKKKKKK##', '  ###kkkkkkyy###  ', '    #K####k#y#    ', '    #KkkkkkkyY#   ', '    #KkkkkkkyY#   ', '     #######yY#   ', '            ##    '],
  },
  wizard: {
    slot: 'head', price: 320, sits: 10,
    art: ['      ###       ', '     #vvv##     ', '     #vvvv#     ', '    #vvvV#      ', '    #vyvvV#     ', '   #vvvvvV#     ', '   #vvvvyvV#    ', '  #vvyvvvvV#    ', '  #yyyyyyyyY#   ', ' ##vvvvvvvVV### ', '#vvvvvvvvvvvVVV#', ' ############## '],
  },
  // ---------- On the eyes: one lens and the bridge are enough, dress.ts looks at where the eyes are ----------
  round: { slot: 'face', price: 50, art: [' ##### ', '#     #', '#     #', '#     #', '#     #', '#     #', ' ##### '] },
  shades: { slot: 'face', price: 90, art: ['#######', '#kkkkk#', '#kwKkk#', '#kKkkk#', ' #kkk# ', '  ###  '] },
  hearts: { slot: 'face', price: 140, art: [' ## ## ', '#pp#pp#', '#pwppp#', '#ppppp#', ' #ppp# ', '  #p#  ', '   #   '] },
  // ---------- Around the neck ----------
  bow: {
    slot: 'neck', price: 40,
    art: ['##      ##', '#r##  ##r#', '#rrr##rrr#', '#rRrRRrRr#', '#rrr##rrr#', '#r##  ##r#', '##      ##'],
  },
  scarf: {
    slot: 'neck', price: 70, repeats: 3,
    art: [' ########## ', '#gggggggggg#', '#gGgggGgggG#', ' ########## ', '      #gg#  ', '      #GG#  ', '      #gg#  ', '      #ww#  ', '       ##   '],
  },
  bell: {
    slot: 'neck', price: 100, repeats: [2, 11],
    art: [' ############ ', '#bbbbbbbbbbbb#', ' ############ ', '     #yy#     ', '    #ywyy#    ', '    #yyyY#    ', '    ##kk##    ', '     ####     '],
  },
  medal: {
    slot: 'neck', price: 200,
    art: ['##      ##', '#b#    #b#', ' #b#  #b# ', '  #b##b#  ', '  ##yy##  ', ' #ywyyyY# ', ' #yyyyyY# ', ' #yyyyYY# ', '  ######  '],
  },
} satisfies Record<string, Wear>;

export type WearId = keyof typeof WEAR;
export const WEARS: ReadonlyArray<Wear & { id: WearId }> = Object.entries<Wear>(WEAR).map(([id, wear]) => ({ ...wear, id: id as WearId }));
export const wearOf = (id: unknown) => WEARS.find((wear) => wear.id === id);

interface Food {
  price: number;
  /** How much of the tummy it fills, out of 100. */
  fills: number;
  art: string[];
}

const FOOD = {
  apple: { price: 4, fills: 15, art: ['     #N#    ', '    #N#gg#  ', '  ###N#g##  ', ' #rrrrrrrr# ', '#rwwrrrrrrR#', '#rwrrrrrrrR#', '#rrrrrrrrrR#', '#rrrrrrrrRR#', ' #rrrrrrRR# ', '  #rrRRrR#  ', '   ##  ##   '] },
  cookie: { price: 6, fills: 20, art: ['   ######   ', ' ##nnnnnn## ', ' #nnNNnnnn# ', '#nnnNNnnnnN#', '#nnnnnnNNnN#', '#nNnnnnNNnN#', '#nnnnNnnnnN#', '#nnnnnnnnNN#', ' #nNNnnNnN# ', ' ##nnnnNN## ', '   ######   '] },
  rice: { price: 10, fills: 35, art: ['    ####    ', '   #wwww#   ', '  #wwwwww#  ', '  #wwwwww#  ', ' #wwwwwwww# ', ' #wwwwwwww# ', '#wwwkkkkwws#', '#wwwkkkkwws#', '#swwkkkkwss#', ' ########## '] },
  soup: { price: 14, fills: 50, art: ['   s   s    ', '    s   s   ', '   s   s    ', ' ########## ', '#oogoooyooo#', '#wwwwwwwwws#', '#wbwwbwwbws#', ' #wwwwwwws# ', '  #wwwwss#  ', '   ######   '] },
  pizza: { price: 16, fills: 60, art: ['############', '#nnnnnnnnnN#', ' #yyyyyyyy# ', ' #yrryyyyy# ', '  #rryyry#  ', '  #yyyyyy#  ', '   #yrry#   ', '   #yrry#   ', '    #yy#    ', '    #yy#    ', '     ##     '] },
  cake: { price: 25, fills: 100, art: ['     ##     ', '    #rr#    ', '   ##rr##   ', '  #pp##pp#  ', ' #pppppppp# ', '#pwppwppwpP#', '#cccccccccc#', '#PPPPPPPPPP#', '#cccccccccc#', '#cccccccccc#', ' ########## '] },
} satisfies Record<string, Food>;

export type FoodId = keyof typeof FOOD;
export const FOODS: ReadonlyArray<Food & { id: FoodId }> = Object.entries<Food>(FOOD).map(([id, food]) => ({ ...food, id: id as FoodId }));
export const foodOf = (id: unknown) => FOODS.find((food) => food.id === id);

export const COIN = ['  ######  ', ' #yyyyyy# ', '#yywwyyyY#', '#ywyyYyyY#', '#ywyyYyyY#', '#yyyyYyyY#', '#yyyyYyyY#', '#yyyyyyYY#', ' #YYYYYY# ', '  ######  '];

/** The squares of a drawing: where each one is and its colour. */
export function squares(art: readonly string[]): Array<[x: number, y: number, color: string]> {
  return art.flatMap((row, y) => [...row].flatMap((ink, x): Array<[number, number, string]> => (ink in INKS ? [[x, y, INKS[ink]]] : [])));
}

/** A pair of glasses, for the picture of the shop and for eyes this far from the middle. */
export function glasses(lens: readonly string[], gap: number): string[] {
  const wide = lens[0].length;
  const apart = Math.max(wide, Math.round(gap * 2));
  return lens.map((row, y) => {
    // The bridge goes over the nose, in the third row.
    const between = (y === 2 ? '#' : ' ').repeat(apart - wide);
    return apart > wide ? row + between + row : row + row.slice(1);
  });
}

/** What goes around something, as long as it has to be. */
export function around(art: readonly string[], column: number | readonly [number, number], wide: number): string[] {
  const more = Math.max(0, wide - art[0].length);
  if (typeof column === 'number') {
    return art.map((row) => row.slice(0, column) + (row[column] ?? ' ').repeat(more) + row.slice(column));
  }
  const [left, right] = column;
  // Round the left side up so it matches Math.round(wide / 2) in dress.ts for odd widths too.
  const before = Math.ceil(more / 2);
  const after = more - before;
  return art.map(
    (row) =>
      row.slice(0, left) +
      (row[left] ?? ' ').repeat(before) +
      row.slice(left, right) +
      (row[right] ?? ' ').repeat(after) +
      row.slice(right),
  );
}

/** The picture of something in the shop. */
export const pictureOf = (wear: Wear): string[] => (wear.slot === 'face' ? glasses(wear.art, 4.5) : wear.art);
