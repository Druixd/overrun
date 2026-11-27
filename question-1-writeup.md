# Overrun

Lila Game Designer Written Test · Question 1 · Prototype writeup

**Play:** [TK: GitHub Pages link] · **Code:** [TK: GitHub repo link] · Desktop browser, mouse and keyboard. No install.

## The pitch

Overrun is a first-person, round-based zombie shooter played at movement-shooter speed: slide, wall-run and double-jump through big rooms full of ledges and catwalks. You survive rounds, spend points on guns, doors and upgrades, then summon a boss and follow it down into a new map with your build intact. It's for players who like the round-based zombie genre and have already learned how to beat it. They know the camping spot, the loop to run, the one gun that carries every match, and that's exactly why they got bored.

The genre's problem is repetition. Every map has a solved route, and once you know it, each run plays the same. Variety alone doesn't fix that, because players keep finding the dominant strategy and repeating it. Overrun answers on three layers. Runs change: a boss sends you down a chain of maps with your build intact, and you choose each gun's upgrades yourself instead of taking a flat damage bump. The game also answers how you play, and the boss rewards what you built:

1. **The horde learns your habits, and tells you so.** Left 4 Dead's AI Director paces intensity out of sight, from how stressed and hurt you are. Ours is legible: after every round it reads your strategy, names the counter it's sending and why, and pays you 400 points for adapting. Camp the Loading Yard and burrowers dig up behind you. Let one gun do the work and plated zombies shrug it off.
2. **The boss is a weapon if you can aim it.** Each boss charges in a telegraphed lane. Every zombie it plows through slows it, and the third one stops it dead with its weak point open. You can dodge, or you can line the horde up so the boss stops where your build wants it. This is Saltback, the first boss from my Question 3 spec, made playable. The Q3 spec goes further: every boss attack leaves terrain that reshapes the arena.

Why someone plays: the genre's core pleasure (a crowd of zombies coming apart under a gun you built) is still the centre of every round. The director and the boss give that pleasure somewhere new to go each run.

## What's in the prototype

Everything in the plan's loop is playable:

| System | In the build |
|---|---|
| Rounds and points | Round count and health scale each round. 10 points per hit, 60 per kill, 100 for a headshot kill, 130 for a knife kill. |
| Two maps chained by bosses | The Saltworks (4 rooms) and The Glasshouse (5 rooms), each with at least 3,500 m² of floor, loops through every room, catwalks, stairs, jump pads, high ledges only movement can reach, and a landmark you can steer by. Clear 3 rounds on a map and its altar wakes. Summon the boss, kill it, drop into the other map with everything you own. After both, the chain loops at a higher tier. |
| Movement | You start with sprint, jump, a momentum slide and slide-hop, and jump pads. The rest is part of your build: level-up cards unlock a double jump, mantling onto ledges, air control (air-strafe gain and bunny hops that keep speed) and wall-running with wall-jumps. Until you own one, early level-ups always offer one. The camera widens its field of view at speed and rolls into slides and wall-runs. |
| Wall guns | Hornet pistol, Wasp SMG, Mule shotgun and Longreach rifle on chalk boards. Buying again refills ammo for half price. Gloved arms hold every gun, with per-gun reloads (mag, bolt, pump, breech), recoil, sway, a sprint pose, muzzle flash and spent brass. |
| Random crate | The Scrap Crate (950) rolls a gun. After a few uses it can wander to another spot and refund you. |
| Upgrade station | The Forge. Pick each gun's next upgrade yourself: 4 stat cards (Hollow Point, Hair Trigger, Through-and-Through, Drum Feed, Tight Choke, Heavy Slug) plus two elements (Arc Coil's hits jump to the two nearest enemies, Cinder Core's hits burn, bosses included). Up to 4 per gun, priced from 3,000. Each card adds a visible part to the gun and changes how it sounds. |
| Perks | Three tonic machines with stacking stats (fire rate, max health, reload and move speed). |
| Level-up cards | XP fills a bar; you pick 1 of 3 rarity-weighted cards between rounds only, never mid-fight. 21 cards, four of them movement, plus a melee build (Knuckle Duster) and an ability (Undertow, a gravity well on Q). Every card, Forge option and tonic shows your current stats and the new ones. Tab opens a full stat sheet. |
| Enemies | Chunky stylised undead with glowing eyes, each readable by silhouette: walkers, screaming sprinters, quadruped crawlers, and the director's burrowers, plated zombies (armour tinted to the gun they resist), cut-offs and leapers. Readable wind-ups before every swing, hit reactions, arm and leg loss, and a collapse that dissolves into embers. |
| Entrances | Nothing comes from nowhere. Zombies tear the boards off window barricades (hold E to rebuild them for points), crawl out of floor grates, drop from ceiling vents or burst out of the dirt. Each entrance gives a sound cue and a short telegraph, and nothing spawns close and in view. |
| Combat toys | Three throwables on G: the Shrapnel Can (a frag that bounces and beeps, and you can cook it by holding G), the Pitch Jar (a burning pool) and the Rattler (a lure the horde goes for, which then pops). Holding G shows the arc and where it lands. Two placeables: the Tripwire (B) and the Sentry Post (N), an auto-gun with a 180-round belt that the horde can wreck. Shunt (X) is a dash with two charges. Toy lockers in each map sell all of them with a stat preview, and you get a Shrapnel Can back every round. |
| Power-ups | Kills sometimes drop a glowing pickup: Double Take (double points), Glass Bones (every hit kills), Full Belt (full ammo), Hush (everything in sight drops) and Shutters (every window rebuilt). Each has its own icon, colour, chord and on-screen timer. |
| Director | Reads 12 signals, including time in the air and on high ground, plus how much of the killing your toys do. It runs 7 counters. A judgement lands as a sting, a red screen pulse and a big icon card with one line of reason. Tab shows what it sees. |
| Mid-round events | From round 2: a supply drop, a power surge (red lights, a faster horde, double points) or a brute. The lighting, fog and music escalate with the round. |
| Boss bait | Saltback and Thornmother, both running Saltback's charge-and-stagger rules from the Q3 spec. A Rattler thrown behind a crowd pulls the boss's aim onto it, so its charge runs through the crowd. That makes a stagger likely, at the cost of a toy. |
| Daily outbreak | One seed per UTC day: map order, layout, starting mutation, featured card, two banned cards. Records per day, today shown beside yesterday, three unlocks. |
| Feel | Hit markers and kill confirms, damage numbers, gore chunks and blood decals, head pops, limb breaks, screen shake, hit-stop and synthesised sound: layered gunshots with a reverb tail, reload foley, footsteps, and a distant horde bed that swells with the number alive. |

Two boss-practice buttons on the title screen drop you straight into the Saltback fight with a close-range or a piercing build. They exist so a reviewer can reach the Q3 boss charge in 30 seconds.

## Core loop and first session

**The loop:** survive a round → earn points and XP → spend points in the world and pick a card at the break → the director reads the round and names a counter → the next round is harder → summon the boss → beat it → new map, same build → repeat until you die.

The first five minutes, as designed:

- 0:00. The title screen shows today's outbreak: which maps, which mutation, which card is featured, and your result from yesterday. One button starts it.
- 0:10. Round 1 in the Loading Yard with a pistol and 500 points. Boards rattle on a window and a zombie starts tearing through. Six slow walkers. Look at a wall gun, a barricade or a glowing tonic machine and a single prompt shows its price.
- 1:00 to 2:00. By round 2 or 3 you can afford a gun off the wall or the first door. You hit level 2, and at the round break you choose your first card. If you never left the starting room, the round break brings the director's first beat: a sting, a red pulse and a card reading "You held the Loading Yard for 92% of the round. They're digging."
- 3:00 to 5:00. You open the loop, find the Forge on the Pump Room mezzanine, and buy your first gun card. After round 3 the altar in Brine Hall wakes. Summoning Saltback is the first big decision: go now, or farm one more round for another Forge card.

The first session's emotional beat is the first stagger. The boss locks its lane, you sidestep, it smashes through three zombies, freezes, crumples, and the core lights up with "OPENING" across the screen. Nearly every design choice around the boss serves that moment: hit-stop on the third impact, camera punch, the plates swinging open, and a timer bar under the callout.

**What brings them back tomorrow:** a new outbreak with a different map order, mutation and card pool, today's result shown next to yesterday's, and an unlock that's usually one milestone away.

## Progression and metagame

### The day-1 hook I built

The daily outbreak. Everyone gets the same seed on the same UTC day, so a run is a shared puzzle, and you have a number to beat that resets every day. The title screen and the death screen both put today's best beside yesterday's. Three unlocks add new things to the pool for future runs:

| Unlock | How | What it adds |
|---|---|---|
| Chain Reaction | Reach round 6 | Level-up card: kills can explode |
| Thumper | Defeat a boss | Crate gun: a grenade launcher |
| Undertow | Reach round 10 | Level-up card: Q throws a gravity well |

The first unlock is meant to land in a new player's first or second run, so the first death screen usually says "Unlocked" and names the next target. Unlocks change future runs, never the current one, so a run's difficulty stays fair to its seed.

### What would keep someone playing for months

These are not built:

- More maps in the chain. Each new map carries its own boss and a new rule for the charge, the way Thornmother's thorns punish dodging without baiting. The chain gets deeper instead of just harder.
- A director that grows a vocabulary. New counters for new habits (hoarding points, never using the crate, always summoning the boss on the first available round), with a season's counters announced up front so players can plan around them.
- Weekly outbreaks with leaderboards. A harder seed with a fixed loadout, ranked by deepest map then round. The daily is for habit; the weekly is for bragging.
- Co-op for up to four players. Boss bait gets richer with friends: one player herds, another holds the firing lane. I left it out of the prototype because networking would have cost the time I spent on feel.
- Collection. Gun skins, card art and boss trophies earned by milestone, all cosmetic.

## Money

I'd sell it as a premium PC game at a low price with a free demo, and follow it with paid map packs once the chain has proven itself. Premium suits this game better than free-to-play because the whole pitch shows up in ten minutes of play: a horde that answers you, and a boss you turn on itself. A demo lets players feel that before paying. Small co-op horde games commonly sell this way, with a demo that spreads through friend groups. Free-to-play would need a reason to spend inside runs, and this design has none. A run is the product. Anything that sells power inside a run would break the daily outbreak, because a shared seed only works when the seed is the only thing that differs.

If Lila wanted free-to-play, the first purchase would be a starter pack of gun skins and a boss-trophy banner for the daily screen, and the rest stays cosmetic: gun skins, character skins, kill effects, and a season track earned through dailies, with the director's counters and the outbreak seed identical for payers and non-payers. The line I would not cross is selling revives, rerolls or extra Forge cards. Those feel like a cash grab in a game whose whole promise is that your build is your doing.

## AI

### How AI built it

[TK: confirm or correct this summary of your process]

- Planning: an AI agent drafted the system table and core loop that the plan locked. I chose the two directions: boss bait, carried over from Q3, and the horde director.
- Build: Claude Code (Claude Opus 5.5) wrote the game and its tests from the locked plan inside T3 Code, with a second agent thread reviewing the code. That review added three things: the "training" counter, the edge-of-screen boss arrow, and the rule that arena zombies spawn beyond the boss so there's always a crowd to bait through.
- Playtest pass: after playing the first build, I asked for better guns, arms and sound, far less on-screen text, a director you feel rather than read, bigger maps with height, movement-shooter controls, real stat previews, better enemies, and visible spawn entrances. The second build is that list.
- Verification: The game logic (economy, cards, director, daily seed, boss state machine, maps and pathing) lives in pure modules covered by 107 `node --test` unit tests, including the movement controller (slide-hop, air-strafe gain, wall-run, mantle) and spawn choice. The boss tests check the Q3 spec's numbers directly: 1.2 s tracking, 0.65 s lock, speed dropping from 12 to 10 to 8 tiles per second, a stop at the third zombie, 50% extra damage while staggered, and at least 8 s of pursuit between charges. A headless run of the whole game with a scripted bot player went through rounds, buying, the Forge, the crate, boss kills with both practice builds and in a normal run, the map chain, death and the records. That run caught two real bugs: boss hit boxes lagging a frame behind, and the arena having no ammo. It now lives in the repo as `pnpm run smoke` and also covers movement, windows, events, the stat sheet and every combat toy: a cooked can and one held too long, the locker, a Tripwire trip, the Sentry Post firing, each power-up, the dash, Scatter, both elements, and a Rattler in each practice fight that the boss turns toward.
- This writeup: Drafted by AI from the plan, the Q3 spec and the built game, then edited.

The plan, not the AI, decided what the game is for: answer "repetitive" with a director that explains itself, and make the boss something the player can use.

### Is AI in the game?

Yes. **The director is a rule-based game master: it reads your habits each round and answers them on screen, with its reasoning.** It tracks time per room, time spent moving, time in the air and on high ground, wall-run time, kill bursts, each gun's share of kills, average kill distance, knife kills, damage from behind, doors and machines used, and how much of the killing your toys do. Seven counters answer seven habits, and you can see or hear each one coming:

| Habit | Counter | What the player reads |
|---|---|---|
| Camping one room | Burrowers dig up behind you, after a rumble and a shaking mound of dirt | "You held the Loading Yard for 92% of the round. They're digging." |
| Training the horde in a loop | Cut-offs drop from the vents ahead of your path | "You ran them in circles around the Atrium. Some will be waiting ahead of you." |
| One gun doing most of the killing | Plated zombies wear armour tinted to that gun and spark when it hits | "Wasp did 82% of the killing. Some of them grew plating against it." |
| Killing at long range | Sprinters, who scream when they see you | "You kept them 15 m away. The fast ones are coming." |
| Living on ledges or in the air | Leapers jump onto high ground and pounce | "You spent 60% of the round on high ground. They've learned to jump." |
| Never using the knife | Crawler swarms | "40 kills and not one with the knife. Watch your ankles." |
| Letting toys do the killing | Scatter: the horde fans out on flank lines, spreads wider, steps around live cans, armed Tripwires and fire, and goes for a Sentry Post it walks near | "Shrapnel Can did 41% of the killing. They've learned to spread out." |

The rules keep it fair. At most one new counter per round and two at once. Adapting removes the counter and pays 400 points. A short round isn't judged. And it won't add burrowers if you're already being hit from behind.

The prototype keeps the director deterministic on purpose: the same round always gets the same answer, so it can be unit-tested, shown on screen without surprises, and trusted on a shared daily seed. A language model layer would sit on top of it, not replace it:

1. Announcer lines. An LLM rewrites each counter's line in the director's voice using the round's real numbers, constrained to state only the reason the rules produced. The fallback is the hand-written line shown today.
2. Counter generation within guardrails. An LLM proposes new counters offline, each as a signal, a threshold and a spawn change drawn from a fixed set of levers. Designers review, test and ship the good ones as rules. Players never meet an unreviewed counter.

### The bigger idea: player-authored outbreaks

This is the AI feature I'd build for the months-long game. It isn't in the prototype.

A player describes a mutation in plain language: "zombies that only move while you're reloading", or "every third kill splits into two crawlers". An LLM compiles that sentence into the director's fixed levers: spawn mix, speed, health, which signal triggers it, and when. The result is a seed anyone can play, with the author's name and their sentence on the title card. The daily outbreak stops being only ours and becomes something players make and trade.

The guardrails:

- Levers only. The model's output is a small structured file, never code. Anything that names a lever the game doesn't have is rejected.
- The validator decides what's fair, not the model. It clamps every number to a designer-set range, rejects outbreaks that make a round unwinnable (for example, every zombie plated against every gun), and runs the seed through the same headless bot the prototype was tested with. If the bot can't clear round 3, the outbreak doesn't publish.
- Compiled once, offline. The LLM runs when an outbreak is created, not while anyone plays. Everyone who plays a shared seed gets the same rules, the game works without a connection, and the cost doesn't grow with playtime.
- Moderation on the text. The player's sentence is shown publicly, so it goes through a standard content filter before it's attached.

Cost is small because each outbreak is one short request with a few thousand tokens of rules and a structured answer. My assumption is under a cent per compile on a small model, plus a few seconds of bot validation on a server. [TK: confirm the cost estimate against current model pricing]

## Shipping

### What I'd test first

1. Does the director feel smart or unfair? Run 8 to 10 genre players for three runs each. After each run, ask them to explain why the last counter appeared. If they can say it back ("I camped, so they dug"), it reads. If they say "random" or "cheap", the announcement or the rule needs work.
2. Do players discover boss bait on their own? Give no hint beyond the in-game callout, then ask what caused the stagger. Track intentional staggers separately from lucky ones.
3. Is the first boss reachable in a first session? The altar wakes after 3 rounds, roughly 4 to 6 minutes in. Measure how many first-time players get there.

### What would make me kill it or change direction

- Players can't tell what the director did, even with the reasons on screen. Then the director becomes noise layered on randomness, which is the complaint we set out to fix. I'd simplify to one counter at a time before cutting it.
- Staggers stay accidental after three boss fights. If players never aim the charge, the boss is just a dodge check, and boss bait fails in first person. I'd test a top-down camera variant before dropping the mechanic.
- The daily doesn't pull people back. If day-2 return is no better for players who saw yesterday's result than for those who didn't, the hook isn't the outbreak.

### Numbers I'd watch at soft launch

[TK: confirm these targets; they're my assumptions, not benchmarks]

- D1 retention, split by whether the first session reached the first boss. I'd want a clear gap in favour of boss reachers, and a D1 of around 35% for a PC demo audience.
- Daily outbreak replays per player per day. Above 2 means the seed is a puzzle worth retrying. Near 1 means it's just a start button.
- Intentional stagger rate on a player's third boss fight, from a small sample of recorded sessions.

## Reference games

**Call of Duty Zombies-style round shooters.** I borrowed the genre's grammar: rounds that escalate, the points economy (10 per hit, bigger payouts for kills and headshots), barricaded windows the horde tears through and you rebuild, doors with prices, guns bought off the wall, a random weapon box that wanders off, perk machines, an upgrade station, power-up drops (double points, one-hit kills, max ammo, a screen-clearing blast, a free barricade rebuild), round-1 shamblers turning into runners around round 4, and regenerating health. What Overrun does differently: the upgrade station is a choice of cards for each gun instead of one fixed upgrade, the maps chain through bosses instead of being one long siege, and the horde reacts to how you play. [TK: which modes and maps you actually played, and what you noticed when you pulled them apart]

**Survivor-likes and roguelites.** From card-drafting games I took the level-up pick: one of three rarity-weighted cards that shape a build, a featured card and banned cards that change the pool per run, and unlocks that add to the pool over time. From stage-based roguelites I took the run structure, where beating a boss moves you to a new stage with everything you've earned. What Overrun does differently: cards wait for the round break and never interrupt a fight, each gun gets its own upgrade path, and the daily seed makes one run a shared puzzle.

**Left 4 Dead's AI Director.** The obvious comparison for any game where the horde reacts to you. L4D's director watches each survivor's stress (damage taken, nearby kills, being incapacitated) and paces the horde through build-up, peak and relief, and the player never sees it work. Ours does a different job. It reacts to your strategy rather than your stress, it announces each counter with the reason, and it pays you to change. L4D's director makes every playthrough feel different without explaining anything. Ours is meant to be read and argued with, because the problem it solves is players repeating one strategy until the game is boring.

**Movement shooters.** Titanfall and Megabonk for how movement should feel (momentum slides, wall-runs, air control), and Doom for arenas built around that movement (loops, flanks, ledges, jump pads, landmarks). Silent Hill set the atmosphere (fog, light shafts, decay). What Overrun does differently: round-based zombie maps are usually built for walking and kiting, so speed here opens routes the horde can't follow, and the director answers that too, with leapers. [TK: say which of these you've played]

**What we did differently:**

- The game answers your strategy, out loud. The genre's dominant strategies, camping a corner and training the horde in a circle, are what the director watches for. It names them and counters them, and pays you for changing.
- The boss uses the horde. Most bosses in the genre are damage sponges, and the horde is a distraction while you shoot. Here the horde is ammunition for the boss's own weakness.
- Cards wait for the break. Level-up picks never interrupt a fight, which answers the complaint that upgrade pop-ups break your flow.
- The daily seed. One shared run per day, with yesterday's result beside today's.

## Mobile

PC comes first, but most of Overrun isn't tied to it. The director, the daily outbreak, the records, the cards and the boss rules are pure logic modules with no input or rendering code, so they would run unchanged on a phone. What changes is the hands:

- Aim assist and auto-fire. On touch, guns fire when the reticle is on a zombie, with assist that pulls toward heads. Skill moves from aim to positioning, which is where boss bait lives anyway.
- A twin-stick mode. A top-down camera with move and aim sticks makes the charge lane fully visible, the readability problem first person has. It's also the Q3 survivor-like's camera, so Saltback and the arena-shaping bosses from that spec would carry over.
- Shorter rounds. Fewer, tougher zombies per round and the altar after 2 rounds instead of 3, so a session fits a commute.
- Movement. Slide and double jump become buttons, and wall-runs trigger automatically, as they already do, when you skim a wall at speed.

A shared daily seed would let PC and phone players compete on the same outbreak.

## Assumptions

- Platform: Desktop browser for the test, and PC first as the launch decision. See "Mobile" above.
- Single player: Co-op is the first post-prototype feature.
- Tuning: All numbers (prices, health, boss health, director thresholds) are first guesses that need playtesting. The boss charge uses timings from an earlier Q3 draft (1.2 s tracking, 0.65 s lock) with one tile scaled to 1.4 m for first person.
- Assets: Every model is built from boxes at runtime and every sound is synthesised. The enemy style takes cues from reference images of a commercial undead pack, used for style only. A CC0 voxel art repo was reviewed, but its sea creatures didn't fit the roster. The only third-party pieces are Three.js (MIT) and two Google Fonts (SIL Open Font License). See `CREDITS.md`.
- Pausing: Single player, so the Forge and card screens pause the game.
