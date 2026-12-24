# The app's icon

Mofle, the first pet, drawn by the same code as the rest (`crates/popout-pets/src/app_icon.rs`). Never edit
these files by hand: change the code and draw them again.

```
cd crates
cargo run --release -p popout-pets --bin petgen -- app-icon ../design/icon
```

| File | Used for |
|---|---|
| `icon.ico` | Windows: the program, its windows and the installer |
| `icon.icns` | macOS |
| `32x32.png` … `icon.png` (512) | Linux, the extension and the site |
| `tray-16.png` … `tray-48.png` | the tray, one for each screen scale |
| `tile.png` (1024, no transparency) | phones and shared links |

16 and 24 px are drawn square by square, because a smaller copy of the big one is only a blur. The others are
the pet's own picture, each square two, four or eight pixels wide.
