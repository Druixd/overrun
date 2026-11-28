# Overrun

![Overrun cover art showing Saltback charging toward three zombies in the Evaporation Pan](assets/overrun-cover.webp)

Overrun is a first-person, round-based zombie shooter for desktop browsers. Keep moving through the Saltworks and the Glasshouse, build up your guns between rounds, and bait bosses into charging through their own horde. Built for Question 1 of the Lila Game Designer written test.

## How a run works

1. **Clear the round.** Kills earn points and XP. Spend points on gates, guns, tonics, and Forge upgrades. When you level up, draft a card between rounds to improve your build or unlock moves like wall-running and double jumping.
2. **Read the horde's response.** Between rounds, the director can counter a habit and tell you what tipped it off. Stay put too long and burrowers dig up behind you. Rely on one gun and plated zombies can show up with armour that resists it.
3. **Summon the boss.** After three clears on a map, the altar wakes. Line up three ordinary zombies in the boss's charge lane to stagger it and expose its weak point. Beat the boss to carry your build into the next map. The run ends when you die.

## Game modes

- **Daily outbreak** uses a shared seed that changes at midnight UTC. Compare your best run today with yesterday's.
- **Free run** starts with a random seed.
- **Boss practice** starts at the boss with a close-range or piercing build and skips record tracking.

## Play locally

From the repository root, start a static server with `pnpm dev` or Python. The game loads Three.js from a CDN and needs no build step. Browsers block its ES modules when you open `index.html` directly from disk.

```sh
pnpm dev
# or
python -m http.server 8000
```

Then open the printed address (for Python, http://localhost:8000).

## Controls

| Action | Input |
| --- | --- |
| Move, sprint, jump, slide, dash | `WASD`, `Shift`, `Space`, `Ctrl` or `C`, `X` |
| Shoot, aim down sights, reload | Left click, right click, `R` |
| Interact, switch guns, melee | `E`, `1`–`3`, `V` |
| Use an unlocked ability | `Q` |
| Throw or cycle a throwable | Tap `G` to throw, hold to aim and release to throw, `T` to cycle |
| Place a Tripwire or Sentry Post | `B` or `N` |
| View stats or pause | `Tab` or `Esc` |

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

## Design and credits

- [Question 1 prototype writeup](question-1-writeup.md)
- [Credits and licences](CREDITS.md)
