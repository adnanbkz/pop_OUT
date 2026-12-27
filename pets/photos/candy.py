#!/usr/bin/env python3
"""Makes the pictures of Candy, the only pet that is a photograph and not a drawing of crates/popout-pets.

    python3 pets/photos/candy.py        (needs Pillow and numpy)

It reads candy-source.webp (8 x 11 drawings of 192 x 208, from her real photos) and writes:
    pets/atlas/candy.webp               every movement, in cells of 144 px
    pets/evolved/candy-2.webp, -3.webp  the same with a star, and with a crown and a golden light
    pets/photos/candy.json              which row has each movement, for `petgen build`
    pets/photos/candy-face.png          her at 48 px, for the picture with all the faces

The small things around her (hearts, letters, the biscuit) are pixels of the same size as in the other pets:
a cell of 144 is one of 48 drawn three times bigger. Run `petgen build` afterwards.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
PETS = HERE.parent
COLUMNS, CELL, P = 10, 144, 3
SRC_W, SRC_H, SCALE = 192, 208, 0.675
FLOOR = 135  # where her paws are, in a cell: the ground of the other pets

KEY = {'#': (43, 32, 38), 'r': (229, 72, 79), 'b': (111, 183, 232), 'y': (246, 201, 69), 'w': (255, 253, 245), 'd': (107, 74, 53)}
HEART = ['r r', 'rrr', ' r ']
BIG_HEART = [' ## ## ', '#rr#rr#', '#rwrrr#', ' #rrr# ', '  #r#  ', '   #   ']
Z = ['bbbb', '  b ', ' b  ', 'bbbb']
SMALL_Z = ['bbb', ' b ', 'bbb']
ASK = [' ##### ', '#yyyyy#', '#yy#yy#', ' ###yy#', '  #yy# ', '  ####  ', '  #yy# ', '  #### ']
SPARK = ['  y  ', '  y  ', 'yywyy', '  y  ', '  y  ']
PUFF = [' ww ', 'wwww', ' ww ']
BISCUIT = [' ##   ## ', '#yy###yy#', '#yyyyyyy#', '#yy###yy#', ' ##   ## ']
STAR = ['   #   ', '  #y#  ', '##ywy##', '#yyyyy#', ' #yyy# ', ' #y#y# ', '  # #  ']
CROWN = [' #  ##  # ', '#y##yy##y#', '#yy#yy#yy#', '#yyyrryyy#', '#yyyyyyyy#', ' ######## ']

source = Image.open(HERE / 'candy-source.webp').convert('RGBA')


def stamp(cell, rows, x, y):
    """Pixel art, with its corner at a square of the 48 x 48 grid."""
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch in KEY:
                left, top = (int(x) + i) * P, (int(y) + j) * P
                cell.paste(KEY[ch] + (255,), (left, top, left + P, top + P))


def crown_spot(row, col):
    """Between her ears, in the squares of the 48 grid: the lowest point of her outline there."""
    if row in (1, 2):  # Running she is seen from the side: the head is at one end.
        x, y = (148, 72) if row == 1 else (44, 72)
    else:
        cut = np.array(source.crop((col * SRC_W, row * SRC_H, (col + 1) * SRC_W, (row + 1) * SRC_H)))[..., 3] > 128
        xs = np.where(cut.any(0))[0]
        middle = range(int(xs[0] + 0.36 * np.ptp(xs)), int(xs[0] + 0.62 * np.ptp(xs)))
        tops = {x: int(np.argmax(cut[:, x])) for x in middle}
        y = float(np.median(list(tops.values())))
        x = float(np.mean(middle))
    return (x * SCALE + 7) / P, y * SCALE / P


def frame(at, form, dx=0, dy=0, squash=1.0, tilt=0, cut=None, fx=()):
    """One drawing: a cell of the source, moved (in squares), and what is around her."""
    row, col = at
    cell = Image.new('RGBA', (CELL, CELL))
    dog = source.crop((col * SRC_W, row * SRC_H, (col + 1) * SRC_W, (row + 1) * SRC_H))
    # Squashed towards the floor, a little wider as it gets shorter.
    wide, tall = round(SRC_W * SCALE * squash**-0.5), round(FLOOR * squash)
    dog = dog.crop((0, 0, SRC_W, round(FLOOR / SCALE))).resize((wide, tall), Image.LANCZOS)
    body = Image.new('RGBA', (CELL, CELL))
    body.paste(dog, ((CELL - wide) // 2, FLOOR - tall))
    x, y = crown_spot(row, col)
    x, y = 24 + (x - 24) * squash**-0.5, 45 - (45 - y) * squash
    if form == 2:
        stamp(body, STAR, round(x - 11), round(max(0, y - 2)))
    if form == 3:
        stamp(body, CROWN, round(x - 5), round(max(0, y - 4)))
    if tilt:
        body = body.rotate(tilt, Image.BICUBIC, center=(CELL // 2, FLOOR // 2))
    moved = Image.new('RGBA', (CELL, CELL))
    moved.paste(body, (round(dx * P), round(dy * P)))
    if form == 3:
        shape = moved.getchannel('A')
        light = Image.new('RGBA', (CELL, CELL), (255, 214, 92, 0))
        light.putalpha(shape.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(5)).point(lambda a: int(a * 0.8)))
        cell = Image.alpha_composite(cell, light)
    cell = Image.alpha_composite(cell, moved)
    if cut is not None:
        cell.paste((0, 0, 0, 0), (0, cut * P, CELL, CELL))
    for rows, fx_x, fx_y in fx:
        stamp(cell, rows, fx_x, fx_y)
    return cell


CONFETTI = [(5, 4, 'r'), (12, 1, 'b'), (20, 5, 'y'), (30, 2, 'r'), (38, 4, 'b'), (43, 1, 'y'), (2, 12, 'y'), (45, 11, 'r')]


def confetti(i):
    return [([c * 2 if n % 2 else c, c if n % 3 else ''], x + (i + n) % 2, y + i * 4) for n, (x, y, c) in enumerate(CONFETTI) if y + i * 4 < 43]


def biscuit(i):
    """In front of her paws, and shorter with each bite."""
    left = [9, 9, 7, 7, 5, 3, 0, 0][i]
    return [([row[:left] for row in BISCUIT], 20 + (9 - left) // 2, 40)] if left else []


IDLE = [(0, i) for i in range(6)]
JUMP = [(4, i) for i in range(5)]
# name: (times in ms, does it repeat, the drawings as (cell of the source, changes))
ROWS = {
    'idle': ([170] * 6, True, [(at, {}) for at in IDLE]),
    'blink': ([70, 90, 70], False, [((0, 1), {}), ((0, 2), {}), ((0, 1), {})]),
    'look': ([260] * 6, False, [((0, 0), {}), ((10, 5), {}), ((10, 4), {}), ((0, 0), {}), ((9, 3), {}), ((9, 4), {})]),
    'walk': ([90] * 8, True, [((1, i), {}) for i in range(8)]),
    'sleep': ([360] * 6, True, [
        ((5, 4), dict(squash=s, fx=[(SMALL_Z, 36, 18 - i)] + ([(Z, 40, 12 - i)] if i > 1 else [])))
        for i, s in enumerate([1, 1.02, 1.04, 1.04, 1.02, 1])
    ]),
    'eat': ([170] * 8, False, [
        ((at), dict(fx=biscuit(i) + ([(SPARK, 40, 6)] if i == 7 else [])))
        for i, at in enumerate([(7, 1), (7, 2), (7, 1), (7, 2), (7, 1), (7, 2), (0, 2), (0, 0)])
    ]),
    'stretch': ([180, 180, 180, 180, 420, 180], False, [
        ((5, 2), {}), ((5, 4), dict(squash=0.95)), ((5, 3), {}), ((3, 0), {}), ((3, 0), dict(squash=1.02)), ((0, 0), {}),
    ]),
    'work': ([190] * 6, True, [((7, i), {}) for i in range(6)]),
    'peek': ([150, 150, 300, 300, 150, 500], False, [((0, 0), dict(dy=dy, cut=44)) for dy in (28, 22, 15, 12, 13, 12)]),
    'point': ([220] * 4, True, [((9, 3), {}), ((9, 4), dict(dx=1)), ((9, 4), dict(dx=1)), ((9, 3), {})]),
    'tap': ([120, 120, 120, 120, 120, 420], True, [((3, c), {}) for c in (1, 2, 1, 2, 1, 0)]),
    'upset': ([150] * 8, True, [((5, i), dict(fx=[(PUFF, 3 - i % 2, 12 - i // 2), (PUFF, 41 + i % 2, 12 - i // 2)] if 2 < i < 6 else [])) for i in range(8)]),
    'cheer': ([120] * 5, True, [(at, {}) for at in JUMP]),
    'wave': ([130] * 6, True, [((3, c), {}) for c in (1, 2, 2, 1, 2, 2)]),
    'celebrate': ([110] * 9 + [400], False, [((4, i % 5), dict(fx=confetti(i))) for i in range(10)]),
    'pat': ([140] * 6, True, [
        ((0, c), dict(squash=s, fx=[(BIG_HEART, 38, 14 - i * 2)] + ([(HEART, 5, 16 - i * 2)] if i > 1 else [])))
        for i, (c, s) in enumerate([(1, 1), (2, 0.97), (2, 0.94), (2, 0.94), (2, 0.97), (1, 1)])
    ]),
    'drag': ([140] * 4, True, [((4, 2), dict(tilt=t)) for t in (0, 5, 0, -5)]),
    'land': ([90, 90, 260, 90, 90], False, [
        ((4, 2), {}), ((0, 1), dict(squash=0.82)), ((0, 2), dict(squash=0.88)), ((0, 0), dict(squash=1.03)), ((0, 0), {}),
    ]),
    'curious': ([200, 200, 200, 420, 200, 200], False, [
        ((6, c), dict(fx=[(ASK, 40, y - 4)])) for c, y in ((0, 9), (1, 7), (2, 6), (2, 5), (1, 5), (0, 5))
    ]),
    # Her trick: she follows a smell all the way round.
    'sniff': ([150] * 9 + [320], False, [
        (at, {}) for at in ((9, 0), (9, 2), (9, 4), (9, 6), (10, 0), (10, 2), (10, 4), (10, 6), (9, 0), (0, 0))
    ]),
}
# The same drawings at another speed, or for another moment.
SAME = {'run': ('walk', [55] * 8, True), 'sit': ('idle', [260] * 6, True), 'bye': ('wave', [140] * 6, False)}


def sheet(form):
    image = Image.new('RGBA', (COLUMNS * CELL, len(ROWS) * CELL))
    for r, (_, _, frames) in enumerate(ROWS.values()):
        for c, (at, how) in enumerate(frames):
            image.paste(frame(at, form, **how), (c * CELL, r * CELL))
    return image


def main():
    for form, path in ((1, 'atlas/candy.webp'), (2, 'evolved/candy-2.webp'), (3, 'evolved/candy-3.webp')):
        sheet(form).save(PETS / path, quality=82, alpha_quality=90, method=6)
    frame((0, 0), 1).resize((48, 48), Image.LANCZOS).save(HERE / 'candy-face.png', optimize=True)
    row = {name: i for i, name in enumerate(ROWS)}
    clips = {name: {'row': row[name], 'ms': ms, 'loop': loop} for name, (ms, loop, _) in ROWS.items()}
    clips |= {name: {'row': row[of], 'ms': ms, 'loop': loop} for name, (of, ms, loop) in SAME.items()}
    about = {'signature': 'sniff', 'color': '#a98a74', 'clips': dict(sorted(clips.items()))}
    (HERE / 'candy.json').write_text(json.dumps(about) + '\n')


if __name__ == '__main__':
    main()
