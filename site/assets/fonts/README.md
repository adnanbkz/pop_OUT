# Pixel fonts

Two fonts under the SIL Open Font License 1.1 (full texts next to this file), cut down to the Latin
letters pop_OUT's English, Spanish and French texts use (Chinese and Arabic use the system fonts),
and saved as WOFF2, so they weigh about 30 KB together:

| File | Made from | License |
|---|---|---|
| `PopOutPixelTitle.woff2` | Press Start 2P by CodeMan38 (google/fonts, `ofl/pressstart2p`) | [OFL-PressStart2P.txt](OFL-PressStart2P.txt) |
| `PopOutPixelText.woff2` | VT323 by Peter Hull (google/fonts, `ofl/vt323`) | [OFL-VT323.txt](OFL-VT323.txt) |

They have new names because the OFL doesn't let a modified font (a subset counts) keep a Reserved
Font Name, and "Press Start 2P" is one.

How they were made, with fonttools 4.69:

```
pyftsubset <font>.ttf --unicodes="U+0020-007E,U+00A0-00FF,U+0152-0153,U+2010-2027,U+2030-203A,U+20AC,U+2122,U+2190-2193" --flavor=woff2 --layout-features='*'
```

and then the font's name records were changed to the new name.
