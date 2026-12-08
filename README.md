# Tiny Planet

A tiny, interactive 3D planet you can explore with a character you control.
Walk around your little world and gather all the hidden gems.

![preview](preview.png)

## How to play

**Option 1 — just open it**

Double-click `index.html` (or drag it into a browser). No install, no build step.

**Option 2 — serve it**

```bash
# any static server works, e.g.:
python3 -m http.server 8000
# then open http://localhost:8000
```

## Controls

| Action            | Keys                  |
| ----------------- | --------------------- |
| Move              | `W A S D` or arrows   |
| (touch)           | on-screen d-pad        |

Walk over a gem to collect it. Collect all of them to win.

## What's inside

- `index.html` — page shell, HUD, overlay
- `style.css` — UI styling
- `three.min.js` — vendored Three.js r128 (UMD build, ~600KB)
- `world.js` — procedural 3D planet generation: displaced sphere terrain with
  vertex colors, water sphere, atmosphere, decorations (trees, rocks, flowers,
  bushes), and gems
- `player.js` — the character: boxy 3D figure, sphere-surface movement,
  walk animation
- `game.js` — game loop, camera, input, gem pickup, particles, sound, HUD

Everything is drawn with Three.js — no images, no external dependencies.
The planet is generated with 3D value noise, so every playthrough has a
different world.

## Testing hooks (optional)

Open `index.html?auto=1` to skip the title screen and start immediately
(useful for screenshots / quick testing).