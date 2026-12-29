// The pieces of the board games, drawn with letters like the clothes (see pets/wardrobe.ts), and the pictures
// of the menu. They are light; the pet's are the same with other inks.
import type { Kind } from '../../../pets/games/chess.ts';

export const PIECES: Record<Kind, string[]> = {
  p: ['            ', '            ', '    ####    ', '   #wwws#   ', '   #wwws#   ', '    #ws#    ', '   ######   ', '    #ws#    ', '   #wwws#   ', '  #wwwwss#  ', '  ########  ', '            '],
  n: ['    # #     ', '   #w#w##   ', '  #wwwwww#  ', ' #ww#wwwws# ', '#wwwwwwwws# ', '#ww##wwwws# ', ' ## #wwwss# ', '   #wwwws#  ', '  #wwwwss#  ', '  ########  ', ' #wwwwwwss# ', ' ########## '],
  b: ['     ##     ', '    #ws#    ', '     ##     ', '    #ws#    ', '   #ww#s#   ', '  #ww#wws#  ', '  #wwwwss#  ', '   #wwss#   ', '    #ws#    ', '  ########  ', ' #wwwwwwss# ', ' ########## '],
  r: ['            ', ' ### ## ### ', ' #w###w##s# ', ' #wwwwwwss# ', ' ########## ', '   #wwss#   ', '   #wwss#   ', '   #wwss#   ', '   #wwss#   ', '  ########  ', ' #wwwwwwss# ', ' ########## '],
  q: [' ##  ##  ## ', '#ww##ws##ss#', ' ## #ws# ## ', ' #w##ws##s# ', ' #ww#ws#ws# ', ' #wwwwwwss# ', '  #wwwwss#  ', '  #wwwwss#  ', '   #wwss#   ', '  ########  ', ' #wwwwwwss# ', ' ########## '],
  k: ['     ##     ', '    #ws#    ', '   ##ws##   ', '   #wwss#   ', '   ##ws##   ', ' ### ## ### ', '#wwww##wwss#', '#wwwwwwwsss#', ' #wwwwwsss# ', '  ########  ', ' #wwwwwwss# ', ' ########## '],
};

const man = ['            ', '   ######   ', '  #wwwwww#  ', ' #wwssssww# ', ' #wswwwwsw# ', ' #wswwwwsw# ', ' #wwssssww# ', ' ##wwwwww## ', ' #s######s# ', '  #ssssss#  ', '   ######   ', '            '];
export const MAN = {
  man,
  king: ['            ', '   ######   ', '  #wwwwww#  ', ' #wywyywyw# ', ' #wyyyyyyw# ', ' #wyyyyyyw# ', ' #wwwwwwww# ', ' ##wwwwww## ', ' #s######s# ', '  #ssssss#  ', '   ######   ', '            '],
};

export const THUMBS = {
  sudoku: ['##############', '#www#www#bbb#s', '#wgw#www#bwb#s', '#www#wrw#bbb#s', '#############s', '#www#yyy#www#s', '#wvw#ywy#wgw#s', '#www#yyy#www#s', '#############s', '#rrr#www#www#s', '#rwr#wbw#wow#s', '#rrr#www#www#s', '##############'],
  checkers: man,
  chess: PIECES.n,
  rare: ['  #########   ', ' #wwwwwwwww#  ', '#wwwwbbbwwww# ', '#wwwbwwwbwww# ', '#wwwwwwwbwww# ', '#wwwwwbbwwww# ', '#wwwwwbwwwww# ', '#wwwwwwwwwww# ', '#wwwwwbwwwww# ', ' #wwwwwwwww#  ', '  ####ww###   ', '     #w#      ', '     ##       '],
};
