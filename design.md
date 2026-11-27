# Overrun: design

Author: Nitish

## Look

Silent Hill-style gloom with readable contrast: fog that fades distance in a near-neutral dark, a cool key light from above, a warm low fill, coloured key lamps with visible light shafts, debris, hanging chains, and lamps that flicker more as rounds climb. One strong colour per lamp (cyan, sodium orange and purple in the Saltworks; green, magenta and yellow in the Glasshouse; red in the arenas). Glowing things are interactive: tonic panels, the Forge's furnace, the crate's purple plume, the altar ring, jump-pad beams.

## Decks, stairs and cover

- Each deck kind has its own surface, so you can tell at a glance what you are standing on. Catwalks and balconies are steel grating over dark open framing with cross-bracing, so they read as raised rather than as solid blocks. The mezzanine is planks on the same framing. Docks and ledges are stained concrete with pour lines and a darker footing. Stairs are diamond plate on steel stringers. Textures tile per 2 m cell at any size, and every side face carries its fascia band at the lip.
- Edges follow one rule set on every map:
  - Yellow nosing on the top and a yellow line on the riser: a step you can walk up or down (0.8 m or less).
  - A thin amber line on top and an amber-and-black chevron band on the face: a drop. The band is a pattern as well as a colour, so it still reads for colour-blind players.
- Every stair tread has a painted chevron pointing uphill, so a run of steps shows its direction from across a room.
- Cover is waist-high (1.2 m). Its collision follows the grid footprint, and the top is low enough for walkers to reach you. Each room uses cover that fits its purpose:
  - Cargo (Saltworks yards and sheds): pallets of strapped salt sacks, or four-drum clusters with rims.
  - Machinery (Saltworks halls): a riveted housing on a hazard-striped plinth, a motor along the top, a pipe into the floor, a valve wheel, a gauge, and an amber or green status lamp.
  - Planters (Glasshouse): cast-concrete troughs with a rim, dark soil and low leaves.
  - Benches (Glasshouse potting rooms): a closed plank cabinet with a dark worktop and terracotta pots.
- Dressing is seeded per cell, so a map looks the same every time it loads.

## Enemies

Stylised, chunky undead in a purple, teal and bone palette with emissive eyes, tattered cloth, exposed ribs and, for plated zombies, armour tinted to the gun they resist. A rim-light term separates every enemy from the fog. Each type reads by silhouette alone: shambling walker, lean forward-leaning sprinter, low quadruped crawler, wide plated brute, clawed burrower, hooded cut-off, crouched leaper, hulking brute. Animation: limping shamble, pumping sprint, diagonal crawl, a readable wind-up (arms high, eyes flare) before every swing, twist-and-snap hit reactions, staggers on big hits, arm and leg loss, and a collapse that dissolves into embers.

## Entrances

Nothing appears from nowhere. Windows rattle, then boards are torn off one by one; grates rattle; vents clang and drop dust; burrowers raise a shaking mound of dirt. Every cue is positional audio. While a round is live, a distant horde bed swells with the number alive.

## Type and colour

- Big Shoulders Display for numbers, headings, prompts and toasts. IBM Plex Mono for small HUD text and stat sheets.
- Bone `#e8e2c8` on near-black. Blood red `#d42a1f` for the round and danger, gold `#ffd24f` for rewards and the boss opening, green `#6dff8a` and red `#ff7a6a` for stat deltas, cyan for shock, orange for fire, purple for unlocks, events and the daily mutation.
- Favicon (`favicon.svg`): a blood-red reticle ring and ticks closing on a bone skull, on a near-black rounded tile, so it reads on light and dark tab bars down to 16 px. The browser theme colour matches the tile (`#121014`).

## HUD

Icons and colour before words. Round number top left with a skull and the count left; a counter icon tray top right (dashed purple for the daily mutation); points with a coin icon, plus health and XP bars, bottom left; gun name with its element tag under it (icon and name, cyan or orange), big ammo count, card pips (gold diamonds, cyan or orange for elements) and slot numbers bottom right. Above the gun sits a toy row: three throwable chips (the selected one outlined in its colour, empty ones dimmed), the Tripwire and Sentry Post chips (with the Sentry's rounds left once it's placed) and the dash pips, each with its key. The only world-anchored text is the station markers (see Interaction). One screen-space prompt appears only when you look at something within reach, in the form "[E] Wasp SMG · 1,000", with stat deltas where they matter.

## The director, felt

When the director reacts at a round break: a reversed swell into a brass stab, a red screen pulse, and a big icon card for about 2 seconds with the counter's name and one line of reason. Adapting gets the same beat in gold. Mid-round events use the same card in purple.

## Movement and camera

Movement is part of the build: you start grounded (sprint, jump, slide) and earn double jump, mantling, air control and wall-running as level-up cards, marked with a cyan edge and a "movement" tag. FOV widens with speed (up to 14° extra), speed lines appear above 8 m/s, the camera rolls into slides and away from walls on wall-runs, and landings dip the view and the gun.

## Viewmodel

Gloved arms hold every gun, rendered in a separate pass with their own lights and reflections. Layers: idle breathing, mouse sway, walk and sprint bob, a sprint pose, spring recoil (kick, pitch, roll, return), slide tilt, landing dip, holster and draw, a knife swing, per-gun reloads (mag out and in, bolt, pump with shells, breech), muzzle flash, and spent brass that clinks. ADS lines up the real sight.

## Aiming and recoil

- Aiming down sights puts the sight's centre exactly on the screen centre, hides the crosshair, narrows the field of view a little and cuts sway by 70%. The sight stays on centre while you fire: aimed recoil moves the view, not the gun. The gun only shoves back (65% of its hip kick) and rolls slightly, and its tilt is cut by 92%.
- Red-dot sights are hollow housings with a clear tinted pane and a glowing dot. Iron sights line the front post or bead up with the rear notch; the Ram and the Hailstorm use a ghost ring. The Longreach and the Anvil switch to a full-screen scope (black surround, crosshair, red dot, about 3× zoom) and hide the gun.
- Recoil moves your aim. Every shot lifts the view and pushes it sideways, so bullets go where the recoil takes the crosshair, and a spray has to be pulled down with the mouse. Each gun has its own pattern:
  - a vertical climb per shot that can grow over a spray
  - a side-to-side pattern with some random variation (the Hound and Hailstorm drift right, the Wasp and Sawtooth drift left)
  - a heavier or gentler first shot (the Shrike's burst opens soft and ramps)
- Part of the climb settles after you stop firing (40% on the Hailstorm, 90% on the Thumper). Pulling down with the mouse reduces that automatic correction. Each shot uses the current aim, including recoil and mouse movement from that frame.
- Aiming down sights cuts vertical recoil by about a third and horizontal by nearly half. It never removes it.
- What you see on top: each shot snaps the gun back, up and into a small roll, then a damped spring returns it. Automatic fire stacks the visual kick up to a cap. The camera gets a small punch that springs back, plus a screen shake per gun. Sway, bob, landing, recoil and aim all add together.
- Feel per gun: the Hornet snaps, the Magpie buzzes and wanders, the Kestrel bucks hard once, the Wasp climbs steadily, the Hound climbs and walks right, the Shrike punches in threes, the Heron kicks and ramps, the Mule and Ox heave, the Longreach and Anvil throw the view, the Hailstorm shakes and walks. Heavier Forge cards climb and kick harder; faster ones kick less per shot but climb more.

## Arsenal

- Sixteen guns, each a different kind, with no two sharing damage, rate and magazine. Ten hang on walls, cheapest first: Hornet (pistol), Magpie (machine pistol), Kestrel (revolver), Wasp (SMG), Ox (double barrel), Mule (pump shotgun), Shrike (burst rifle), Hound (assault rifle), Longreach (bolt rifle), Heron (marksman rifle). The crate also has the Sawtooth (LMG), Ram (auto shotgun), Gale (PDW), Anvil (anti-materiel rifle), Hailstorm (rotary) and the Thumper (launcher, once unlocked).
- Two fire mechanics are new. The Shrike fires a three-round burst per click at a fast cyclic rate, then pauses. The Hailstorm starts at 30% of its rate and spins up over about half a second while you hold the trigger, and its barrels visibly spin.
- Every model has its own silhouette and accent colour: the revolver's fluted cylinder swings out to load, the Ox's twin barrels break open, the Hound has a curved mag and slotted handguard, the Shrike keeps its mag behind the grip, the Anvil has a slotted brake and a deployed bipod. Each gun has its own shot sound, from the Magpie's thin snap to the Anvil's long crack.

## Gun materials

Procedural textures, drawn at load: blued steel with brushing and edge wear, stippled polymer and wood grain, each with roughness and bump maps, on bevelled parts with environment reflections. Wall-board and crate guns use the same materials with a faint glow.

## Combat audio

- Shots open with a sharp crack, followed by a shorter distorted body and a room reflection. Heavy guns add a low blast. Reload latches, concrete footsteps and metal treads have their own texture.
- Body hits land with a dull thump. Headshots have a sharper, falling confirmation, armour rings, and missed shots scatter debris from the surface they hit. Keep these cues short so they read through a burst.
- The Saltworks has a low machinery hum. The Glasshouse has a thinner hiss. Creature voices and entrance noises stay positional over both.
- The score pares back between rounds, then adds a distorted bass riff, drums and brighter percussion as the horde escalates. Boss fights use a faster pattern. Gunfire and the boss lock cue briefly lower the music.

## Elements

- Both elements are real parts on the gun, on the side you see and below the sight line, so aiming stays clear.
- Cinder Core: a caged fuel cell with a glowing core, a copper feed line and a collar round the muzzle, with a small pilot flame under it. Firing heats the gun: the core and collar glow brighter, the flame grows and embers drift up, then it cools over about 2 seconds. Orange tracers and a whoosh under the shot. A hit throws out a burst of flame. A burning zombie glows orange and flickers, with flames rising off it. One that burns to death flares, chars black and smoulders as it sinks. Bosses burn too.
- Arc Coil: a copper coil round the barrel, a capacitor with a three-bar cyan charge meter that drains as you fire and refills, and a spark gap at the muzzle that crackles at rest and flares on a shot as the coil lights up. Cyan tracers, and a crack with a buzz. A hit makes the body crackle with a short bolt and flicker cyan with a jolt. Thick forked lightning (a cyan glow with a white-hot core) jumps to the next targets, with sparks, a flash and a run of snaps.
- In the Forge, element cards carry their icon, a coloured glow, "element · one per gun", the numbers for the gun in hand and a line saying what you will see on the gun and in the world. Buying one plays a toast in its colour that says what hits now do.

## Supply drops

A siren and a falling whistle, a green edge arrow, a crate on a parachute under a green smoke beacon that shows over walls, a slam with dust and shake, and a handful of zombies that burst up around it. Hold E to open (a progress ring fills), the lid pops with a green burst and loot icons, and the reserve count rolls up. A ring on the floor shrinks as the 35-second timer runs out.

## Boss telegraphs

- Tracking: dashed amber outline on the floor, rising tone, edge-of-screen arrow and side vignette toward the boss.
- Locked: solid red-and-white striped lane with white edges, a hard metallic clack, "LOCKED · MOVE".
- Impacts: three notches above the boss (hollow → filled squares).
- Stagger: hit-stop, camera punch, the boss crumples, plates swing open, the core pulses gold, "OPENING" with a draining timer.
- Tracking and locked differ by pattern (dashed vs striped), not only colour.
- Acts each have their own pose, sound and floor marker. A marker is a pulsing ring that fills in as the hit comes, so the time left reads from its shape as well as its colour.
  - Slam: both arms overhead, a red ring around the boss, "JUMP". The slam drops the body, kicks up debris and sends out a glowing orange ring with a low wall of light, so it reads as something to jump.
  - Hurl: one arm cocked back, and an orange ring (purple for the Thornmother) at the landing spot. A tumbling boulder or seed pod arcs over and bursts.
  - Roots: arms up, a rumble, and purple rings under and beside you. Thorny roots spike up and sink back.
  - Roar: the boss rears back with a long roar, screen shake and "ROAR". Walkers dig up around it.
- New phase: a red banner ("Saltback enraged") with one line on what changed, and the boss's hide brightens. A chained charge shows "AGAIN".
- Arenas: the boss floor stays clear. Decks follow the deck language (concrete salt terraces in the Pan, grated galleries in the Pit) with the usual step and drop edges.

## Combat toys

- Each toy has its own colour, used on its HUD chip, arc, landing ring and locker card: olive for the Shrapnel Can, orange for the Pitch Jar, green for the Rattler, red for the Tripwire, cyan for the Sentry Post.
- Throwing: hold G and the gun dips low and right while a coloured arc and a landing ring (sized to the blast or pool) show where it goes. A cooking can puts a fuse ring around the crosshair that turns red and blinks near the end, with beeps that speed up. Release to throw, with a whoosh and a clink on every bounce.
- Shrapnel Can: a hard crack with a deep body and falling debris, a big orange flash, a short hit-stop and camera punch near you, sparks, chunks, gibs, a scorch mark and a shockwave ring on the floor.
- Pitch Jar: breaking glass and a whoosh, then a glowing pool with rising flames and a crackle. Zombies that walk through catch fire.
- Rattler: a green beacon that rattles and squeals in two tones, sends out green rings and shakes harder when zombies maul it. In its last second it rattles faster, then pops in a green blast.
- Tripwire: a puck with a red wire between two stakes. It arms with a two-tone beep and then blinks; a click comes 0.15 s before the blast.
- Sentry Post: a braced tripod with foot pads, a post and a yoke holding an armoured head: a front shield plate, a cyan stripe, a vented barrel shroud with a flash hider, and an olive ammo can feeding a brass belt. The head turns on the post, and the sensor lens glows blue, turning red when it has a target. It fires tracers with a muzzle flash, winds down when its belt runs dry, flashes red when hit, and breaks apart in a blast if the horde wrecks it.
- Power-ups: a floating icon in its colour over a glow, a spinning floor ring and a light beam visible across the room, announced by a chime. They blink faster as the 22 s run out. A pickup plays its own chord, tints the screen edge in its colour (Hush flashes the whole screen white) and shows a big card with the name and effect. Timed ones sit as chips at the top centre of the screen, each with a draining bar and seconds left; the chip blinks for the last 3 seconds, with a tick each second, and a falling chime plays when it ends.
- Shunt: a whoosh, a FOV punch, cyan streaks behind you and speed lines. Its pips refill with a soft ping.
- Scatter has its own tray icon (a burst) and the usual director card.

## Interaction

- Overlays (cards, Forge, pause, game over, title) free the mouse and pause the game. Cards and Forge options take number keys; every option is a focusable button and shows current → new stats.
- Overlays often open mid-action, so for the first 0.4 s they ignore clicks and keys. They open with focus on the panel, not on a choice, so a jump you were still pressing can't pick a card. Tab moves to the options, and Enter or Space then presses the one you're on.
- Hold E at a broken window to rebuild it.
- Station markers: a round icon in the station's colour, its name and its distance in metres, pinned above it. The Forge (orange hammer) and Scrap Crate (purple) always show and stick to the screen edge when they're off-screen. The nearest toy locker (yellow-green grenade) and the nearest of each tonic show within 45 m. The two nearest wall guns show within 18 m. Markers fade to 45% behind walls, drop their name beyond 22 m, and disappear within 3 m, where the use prompt takes over. They hide in boss fights, in overlays and while scoped.
- Toy lockers are green steel cabinets with an amber stripe and stencilled toys, lit by a warm lamp. E opens a five-card overlay: icon, name, what it does, stat rows, carry count (current → after) and price. Number keys buy, cards you can't afford or have full are dimmed, and Esc closes.
- Toy keys: G throw (hold to aim and cook), T cycle throwable, B Tripwire, N Sentry Post, X dash. They are listed on the title's controls card and in a toast at the start of a run.
- Esc pauses. Settings: mouse sensitivity and volume, saved locally.
- `prefers-reduced-motion` stops the pulsing HUD animations, the power-up flash and the blinking timers.
