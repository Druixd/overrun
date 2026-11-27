# Overrun

A round-based zombie shooter prototype for the Lila Game Designer written test, Question 1. Desktop browser, mouse and keyboard.

- Writeup: [question-1-writeup.md](question-1-writeup.md)
- Credits and licences: [CREDITS.md](CREDITS.md)

## Play locally

The game is a static site (Three.js from a CDN through an import map, no build step). Browsers block ES modules on `file://`, so serve the folder:

```sh
npx serve .
# or
python -m http.server 8000
```

Then open the printed address (for Python, http://localhost:8000).

## Tests

The game logic (economy, cards, director, daily seed, boss stagger, maps and pathing) lives in pure modules under `src/logic/`. They're covered by `node --test` with no dependencies:

```sh
node --test
```

A headless smoke test drives the whole game (real Three.js, a fake DOM, a scripted aim-bot). It needs Three.js locally once:

```sh
pnpm add -D three@0.170.0
pnpm run smoke
```

## Layout

```
index.html, style.css   page, HUD and menus
src/main.js             renderer and loop
src/game/               Three.js layer: world, horde, player, combat, boss fight, HUD, audio, FX
src/logic/              pure rules, unit tested
tests/                  node --test suites
tools/smoke/            headless smoke test
```
