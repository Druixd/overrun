# Overrun: project

Author: Nitish

## What it is

A first-person, round-based zombie shooter prototype for the Lila Game Designer written test (Question 1). It plays at movement-shooter speed in a desktop browser with mouse and keyboard, served as a static site. It builds on the round-based zombie genre, with card drafting and boss-linked stages from survivor-likes and roguelites.

## Loop

Survive a round → earn points and XP → spend points (doors, wall guns, Scrap Crate, tonics, the Forge, toy lockers) and pick a level-up card at the break → the director names a counter → next round → after 3 rounds on a map the altar wakes → summon the boss → kill it → the next map, build kept → repeat until death.

## Features

- The Saltworks has 40 rooms and The Glasshouse has 50. Each map spans ten wings linked by purchasable gates. Wings use two hand-built layouts per map, with mirrored approaches and seeded gate locations. Every raised deck has two stair routes that walkers can climb. Low cover breaks sightlines, and walkers can close in from either side if you jump onto it. Landmarks include evaporator tanks, container stacks and dead trees. Saltback and Thornmother each have their own arena. After both maps, the chain loops at a higher tier and the wings switch layouts.
- The first active round you spend in each wing beyond the start adds three to five reinforcements to that round. The altar still wakes after three clears, and the gate network gives you more than one way to reach it.
- Movement: everyone starts with sprint, jump, a momentum slide and slide-hop, and jump pads. Four movement cards unlock the rest during a run: Second Leap (double jump), Climber (mantling), Air Control (air-strafe gain and speed-keeping bunny hops) and Wallrunner (wall-runs and wall-jumps, rare). The first 8 level-ups always offer a movement card you don't own yet, with Wallrunner twice as likely to be that card. A wall-run starts when you're airborne at speed and a wall is beside you or 45° ahead of you, and it runs along the wall's real face. FOV kicks at speed; the camera rolls on slides and wall-runs.
- Zombies tear boards off windows, crawl out of grates, drop from vents or burst out of the dirt. Each entry has a sound cue and a short telegraph. The seed picks which entrances open in each room. During a round, the horde favors nearby, hidden entrances with a short route to the player. Rebuilding windows earns 10 points per board.
- Enemies, each readable by silhouette: walker, sprinter (screams on sight), crawler (quadruped), plated (armour tinted to the gun it resists), burrower (claws, surfaces behind campers), cut-off (drops from vents ahead of your path), leaper (jumps onto ledges and pounces), and the brute (elite event).
- The arsenal has 16 guns, including the Shrike burst rifle, Hailstorm rotary and Anvil anti-materiel rifle. Each room stocks one of the ten wall guns, selected by the run seed. The Scrap Crate is the only source for six guns, including the unlockable Thumper. Crate rolls are fresh on every attempt (not part of the daily seed) and never give the same gun twice in a row.
- Recoil moves the aim and changes where the next shot goes. Each weapon has its own climb and sideways pattern. Aiming down sights reduces both, and a mouse pull against the climb reduces how far the aim returns on its own.
- The Forge: per-gun cards (6 stat cards, 2 elements), 4 per gun, from 3,000 points (+1,500 per card). Each card adds a visible part to the gun and changes its sound. A gun takes one element, and it uses a card slot. Arc Coil: every hit jumps to the 2 nearest enemies within 6 m for 40% of its damage, including hits on a boss. Cinder Core: every hit burns for 35% of its damage per second for 3 s; a new hit refreshes the burn at the stronger rate instead of stacking, and bosses burn too. The Forge shows each element's numbers for the gun in hand (per pellet on the Mule).
- Three stacking tonic machines; 21 level-up cards (4 of them movement) offered between rounds only. Every card and tonic shows current → new stats.
- Combat toys. Throwables (G throws, a held G shows the arc and landing ring, T cycles): the Shrapnel Can (frag; bounces and beeps, 2.2 s fuse that starts on the press, so holding cooks it and holding past the fuse blows it up in your hand), the Pitch Jar (shatters into a 2.6 m burning pool for 7 s) and the Rattler (a lure: zombies within 18 m go for it for 5 s, then it pops; in a boss fight it also steals the boss's tracking, so its charge goes through the crowd around the lure). Placeables: the Tripwire (B; arms after 1 s and blows when a zombie crosses it) and the Sentry Post (N; one at a time, 180 rounds, 400 health, shoots the nearest zombie it can see). Toy damage scales +8% a round, capped at 2.5×.
- Two toy lockers per wing sell all five toys and show their stats and carry counts. One locker is in the starting room. You start with two Shrapnel Cans, get one back each round and get one of each throwable from a supply drop. Boss practice starts with three cans, two Rattlers and a Tripwire.
- Power-ups: a kill has a 3% chance to drop one (guaranteed after 40 dry kills, at most 4 a round, never the same one twice running, never in boss arenas). Each one floats on the floor for 22 s under a light beam, with its own icon, colour and pickup chord: Double Take (double points, 20 s), Glass Bones (any hit kills an ordinary zombie, 15 s, never a boss), Full Belt (all guns and cans refilled), Hush (everything in sight or within 12 m drops, +400) and Shutters (every window rebuilt, 50 a window). Picking up a timed one again resets its timer; the two don't stack.
- Shunt (X): a dash along your WASD input, or straight ahead with no input. Two charges, each back after 3.2 s.
- Horde director: 12 signals (including airborne, high-ground and wall-run time) plus toy share and toy use, 7 counters (burrowers, cut-offs, leapers, plated, sprinters, crawler swarm, and Scatter), at most one new per round and two active; adapting pays 400. Each judgement plays a sting, a screen pulse and a 2-second icon card with one line of reasoning. Tab shows a stat sheet and what the director sees. Scatter is the answer to toys: when toys get 30% of the kills (or 15% with six or more toys used), the horde fans out on flank lines, spaces itself wider, steers around live cans, armed Tripwires, fire and popping Rattlers, and goes for a Sentry Post within 10 m.
- Mid-round events from round 2: supply drop (max ammo and +50 health), power surge (red lights, faster horde, double points for 12 s), brute.
- Escalation: fog, red tint, lamp flicker and music density rise with the round.
- Audio starts after player input. Bundled foley layers load in the background, and synthesized cues play while samples load or if decoding fails. The score follows combat intensity and goes quiet under overlays along with the room and horde beds.
- Boss bait, per the Q3 spec: track 1.2 s, lock 0.65 s, charge 10 tiles (1 tile = 1.4 m) at 12/10/8 tiles/s; the third ordinary zombie staggers it for 3 s at +50% damage (the open core doubles that). Elites don't count. Arena zombies keep coming from beyond the boss. Ammo refills on summon and partly on each stagger.
- Between charges each boss uses telegraphed acts (`ACTS` in `src/logic/boss.js`), never during a track, lock, charge or stagger, and never so close to the next charge that they overlap. Saltback: Brine Slam (0.95 s wind-up, then shockwave rings rolling out at 10 m/s, 30 damage; a jump or a deck clears them), Salt Hurl (a boulder lobbed at where you're heading, 2.4 m blast, 28 damage) and Roar. Thornmother: Root Burst (roots erupt under you and to both sides 0.9 s after the marker, 26 damage), Seed Pod (a hurl that leaves a thorn patch) and Roar. It slams when you're close and hurls when you keep away; otherwise it cycles.
- Phases at 66% and 33% health. Each opens with a banner and a roar that summons 3 + 2 per phase walkers around the boss, which is more bait for the charge. Each phase makes it 25% quicker to pursue and swipe, and shortens tracking and the act cooldown (4.5 s, then 3.2 s, then 2.4 s). The slam fires two rings in the last phase, and a missed charge chains straight into a quicker second one, once per miss.
- Arenas: the boss keeps to its own floor (`bossBounds`), and the raised decks are yours. The Evaporation Pan is a sunken floor with a 1.6 m salt terrace in the middle of each wall, two stairs each, and open corners with jump pads where the windows feed in bait. The Compost Pit is a long trench between two 2.4 m galleries with two stairs each, pads on the trench floor and windows at both ends. Decks keep you out of the charge and the slam rings; hurls and the roar's walkers still reach you there.
- Daily outbreak: UTC-day seed for map order, layout, mutation, featured card and two bans. Per-day records, today vs yesterday, three unlocks (round 6, first boss kill, round 10) that apply to future runs.
- Modes: daily, free run (random seed), boss practice (close-range or piercing build; no records).

## Architecture

- `src/logic/`: pure ES modules with no Three.js or DOM: maps, navigation, movement, economy, cards, weapons, director, events, boss, daily, toys (throw physics shared by the arc preview and the real throw, cooking, lures, mines, the Sentry Post, power-up rolls, the dash, Scatter steering). Unit tested.
- `src/game/`: the Three.js and DOM layer that calls the logic. The viewmodel renders in its own pass after the world.
- No build step. Three.js 0.170.0 (and its `examples/jsm` addons) from jsDelivr via an import map.
- Performance: instanced walls, deck edging, debris, gore and decals (decals capped at 120). Deck and cover geometry is merged by material. Distant prop groups are hidden in the fog, and six pooled point lights follow the player.

## Invariants

- Wing passages leave enough wall intact for every locker, tonic and window to face exactly one floor cell.
- Same seed → same layout, spawn mix, events, card draws and director decisions. Crate rolls are deliberately outside the seed.
- Unlocks earned during a run apply to the next run, never the current one.
- Practice runs never write records or unlocks.
- Level-up cards never appear mid-fight.
- No enemy appears without a telegraph, and none appears close and in plain view.
- A round can't stall on one lost zombie. Any zombie more than 6 m away that closes less than 1.5 m in each of three 4-second windows (five if you can see it) re-enters through the ground 8–18 m from you, out of view, keeping its health. Zombies chasing a decoy or mid-swing never count (`src/logic/straggler.js`).
- The director is deterministic; any future LLM layer only rewrites text or proposes counters offline.
- The aim arc and the real throw use the same physics step, so a throw lands where the arc says.
- Overlays (level-up cards, the Forge, lockers, pause, game over) ignore clicks and keys for 0.4 s after opening and never focus a choice for you, so a held jump, a number key or a shot fired as the screen appears can't pick or buy anything. Space only presses a button you tabbed to.
- Refunds (the crate moving) bypass Double Take; Glass Bones never applies to bosses; power-ups never drop in boss arenas or practice.

## Verification

- `node --test` runs the logic unit tests for maps and navigation, movement, events and spawn choice, director, boss rules, daily, economy and cards, and toys. The map tests check ten-wing connectivity, both stair approaches to every deck, seed variation and one wall gun per room.
- `pnpm run smoke` runs a headless bot through the whole game with real Three.js and a fake DOM: rounds, buying, the Forge, the crate, movement, windows, events, a boss kill, the map chain, death records, both practice builds (each throws a Rattler and checks the boss turns to it), and the combat toys: a cooked and a cooked-off Shrapnel Can, locker purchases, a Tripwire trip, the Sentry Post firing, a power-up from a kill, Double Take, Glass Bones, Hush, Shutters, Full Belt, the dash and Scatter, and both elements (a burn that kills and chars, the Arc Coil's parts, lightning and HUD tag). It needs `pnpm add -D three@0.170.0` once.
- No dev server or build is run by agents. To play locally: `pnpm dev` in `q1/` (a static server via `pnpm dlx serve .`; there is no build step).
