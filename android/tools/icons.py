"""Draws the app's icons from the shared pictures of Mofle in design/icon.

They become vectors made of whole squares, so Android can show them at any size without a blur:
the launcher icon, its one-colour version, and the status bar's. Run it after those pictures
change:  python android/tools/icons.py   (only needs Python itself)
"""
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "android/app/src/main/res/drawable"
SKY, MEADOW, GRASS = "#9DDCEA", "#B7DF9A", "#8CC97A"


def read_png(path):
    """Rows of (r, g, b, a) of an 8-bit RGBA picture."""
    data = path.read_bytes()
    at, packed = 8, b""
    while at < len(data):
        size, kind = struct.unpack(">I4s", data[at:at + 8])
        body = data[at + 8:at + 8 + size]
        if kind == b"IHDR":
            wide, high, depth, colour = struct.unpack(">IIBB", body[:10])
            assert (depth, colour) == (8, 6), "expected 8-bit RGBA"
        if kind == b"IDAT":
            packed += body
        at += size + 12
    raw, step, rows, above = zlib.decompress(packed), wide * 4, [], bytearray(wide * 4)
    for y in range(high):
        kind, line = raw[y * (step + 1)], bytearray(raw[y * (step + 1) + 1:(y + 1) * (step + 1)])
        for i in range(step):
            left = line[i - 4] if i >= 4 else 0
            corner = above[i - 4] if i >= 4 else 0
            if kind == 1:
                line[i] = (line[i] + left) & 255
            elif kind == 2:
                line[i] = (line[i] + above[i]) & 255
            elif kind == 3:
                line[i] = (line[i] + (left + above[i]) // 2) & 255
            elif kind == 4:
                guess = left + above[i] - corner
                near = min((left, above[i], corner), key=lambda v: abs(guess - v))
                line[i] = (line[i] + near) & 255
        rows.append([tuple(line[i:i + 4]) for i in range(0, step, 4)])
        above = line
    return rows


def path(cells):
    """Rectangles that cover `cells`, as wide and then as tall as they can be."""
    left, out = set(cells), []
    for y, x in sorted(left):
        if (y, x) not in left:
            continue
        w = 1
        while (y, x + w) in left:
            w += 1
        h = 1
        while all((y + h, x + i) in left for i in range(w)):
            h += 1
        left -= {(y + j, x + i) for j in range(h) for i in range(w)}
        out.append(f"M{x},{y}h{w}v{h}h-{w}z")
    return "".join(out)


def solid(rows):
    return {(y, x): p for y, row in enumerate(rows) for x, p in enumerate(row) if p[3]}


def shape(picture):
    """The silhouette with the face left open: the dark squares that don't belong to the outline."""
    ink = min(picture.values(), key=lambda p: sum(p[:3]))
    outline = [c for c, p in picture.items() if p == ink and any((c[0] + dy, c[1] + dx) not in picture for dy in (-1, 0, 1) for dx in (-1, 0, 1))]
    seen = set(outline)
    while outline:
        y, x = outline.pop()
        for c in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if c not in seen and picture.get(c) == ink:
                seen.add(c)
                outline.append(c)
    return [c for c, p in picture.items() if p != ink or c in seen]


def vector(side, body, note):
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        f"<!-- {note} Drawn by android/tools/icons.py: change that, not this. -->\n"
        '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
        f'    android:width="{side}dp"\n    android:height="{side}dp"\n'
        f'    android:viewportWidth="{side}"\n    android:viewportHeight="{side}">\n{body}</vector>\n'
    )


def fill(colour, data, pad="    "):
    return f'{pad}<path android:fillColor="{colour}" android:pathData="{data}" />\n'


def centred(inside, scale, cells=32, top=0.0):
    at = (108 - cells * scale) / 2
    return (
        f'    <group android:scaleX="{scale}" android:scaleY="{scale}" '
        f'android:translateX="{at:g}" android:translateY="{at + top:g}">\n{inside}    </group>\n'
    )


def main():
    head = solid(read_png(ROOT / "design/icon/32x32.png"))
    small = solid(read_png(ROOT / "design/icon/tray-24.png"))
    colours = {}
    for cell, p in head.items():
        colours.setdefault("#%02X%02X%02X" % p[:3], []).append(cell)
    # Each colour is painted over the ones before it, so no background shows between two squares.
    order = sorted(colours, key=lambda c: -len(colours[c]))
    layers, rest = "", set(head)
    for colour in order:
        layers += fill(colour, path(rest), "        ")
        rest -= set(colours[colour])
    white = "#FFFFFFFF"
    ground = fill(SKY, "M0,0h108v108h-108z") + fill(MEADOW, "M0,68h108v40h-108z")
    ground += fill(GRASS, "M0,68h108v2h-108z" + "".join(f"M{x},{y}h4v2h-4z" for x, y in ((20, 78), (84, 76), (30, 90), (74, 92), (52, 96))))
    files = {
        "ic_launcher_foreground": (108, centred(layers, 1.75, top=-1.75), "The launcher icon: the head of Mofle."),
        "ic_launcher_background": (108, ground, "The meadow behind it."),
        "ic_launcher_monochrome": (
            108, centred(fill(white, path(shape(head)), "        "), 1.75, top=-1.75),
            "For themed icons (Android 13+): the phone uses only its shape, in its own colours.",
        ),
        "ic_stat_pet": (24, fill(white, path(shape(small))), "Status bar: Android draws only its shape, in white."),
    }
    for name, (side, body, note) in files.items():
        (OUT / f"{name}.xml").write_text(vector(side, body, note), encoding="utf-8", newline="\n")


main()
