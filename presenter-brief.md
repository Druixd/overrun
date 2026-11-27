# Presenter brief: Question 1 (Overrun)

For you, before the interview. The writeup is the submission; this is how to talk about it.

## What we chose, in one breath

A first-person, round-based zombie shooter at movement-shooter speed. It uses the genre's loop (rounds, points, wall guns, a random crate, perks, an upgrade station) with per-gun upgrade cards, between-round cards and a chain of maps linked by bosses, and adds two bigger ideas:

1. **A legible horde director.** After each round it reads your strategy and names a counter, with the reason on screen, and pays you for adapting. Camp, and burrowers dig up behind you. Lean on one gun, and plated zombies resist it.
2. **Boss bait.** Saltback from the Q3 spec, playable. The boss charges down a telegraphed lane. Three zombies in that lane stop it and open its weak point.

The day-1 hook is the **daily outbreak**: one seed per UTC day, today's result beside yesterday's, and unlocks that land in the first runs.

## Why these choices

- **The genre's problem is repetition.** More random content doesn't fix that, because players still find the dominant strategy and repeat it. The director goes after the strategy itself, and it says what it's doing so it feels fair, not random.
- **Boss bait links Q1 and Q3.** Under the camera, Overrun is a survivor-like (hordes, build picks, varied runs). Building Q3's first boss in Q1 lets them play part of the spec instead of reading it.
- **Rule-based, not an LLM, in the prototype.** Deterministic means testable, explainable on screen and fair on a shared daily seed. The LLM layer comes later as announcer lines and offline counter proposals that designers review.
- **The daily over a long meta.** Lila asked for a day-1 hook, and a shared seed with yesterday's score beside today's is the smallest thing that creates "one more run tomorrow".

## Demo script: the first 3 minutes

Serve it from GitHub Pages and have it open before the call. Turn the volume up: the sound sells the hits.

| Time | Do | Say |
|---|---|---|
| 0:00 | Title screen. Point at the daily panel. | "Every day has one seed: map order, a starting mutation, a featured card and two banned ones. Here's today next to yesterday, and the unlocks I'm working toward." |
| 0:20 | Click **Boss practice · close-range build**. | "Normally you reach the boss after three rounds. This skips straight to it so you can see the Q3 boss charge." |
| 0:30 | Let Saltback track you. Point at the dashed lane and the edge arrow. | "Dashed lane: it's aiming at me. The arrow and the rising tone tell me even when it's behind me." |
| 0:40 | At the clack, the lane turns striped. Sidestep with zombies between you and the boss. | "Locked. Now I step out and leave the horde in the lane." |
| 0:45 | It smashes through three zombies and stops. | "Three impacts: hit-stop, the plates open, OPENING. Now the core takes triple damage." Shotgun the core. |
| 1:05 | Press **G** with the Rattler selected and throw it behind the next crowd. | "A lure. The horde goes for it, and so does the boss's aim, so the charge runs through the crowd. That makes a stagger likely, and it costs me a toy." |
| 1:15 | Keep fighting. Miss one charge on purpose. | "If I just dodge into open floor, it runs the full lane and recovers. No reward. The bait is the skill." |
| 1:45 | Kill it, or press Esc and quit to the title. | |
| 2:00 | Start **Play today's outbreak**. Watch a window: boards rattle, then get torn off. Sprint, slide, double-jump onto the dock. Look at a wall gun. | "Nothing spawns out of nowhere: windows, grates, vents, dirt, all with a cue first. Movement is a shooter's, not a zombie game's. And one prompt, only for what I'm looking at, with what it does to my stats." |
| 2:20 | Hold **G** to show the arc, let a Shrapnel Can cook a beat, then throw it into a group. Press **X** to dash out. | "Throwables show where they'll land, and holding the frag cooks it: the beeps speed up, and if you hold it too long it goes off in your hand. Toy lockers sell the rest, each with a stat preview." |
| 2:30 | Hold **Tab**. | "Left, my real numbers: damage, fire rate, DPS, magazine, reload. Right, what the director sees: which room I hold, time in the air and on high ground, which gun does the work. Red rows are over a threshold." |
| 2:50 | Stand still in the yard until round 1 ends. | "It judges once per round: a sting, a red pulse, one card, one line of reason. Then it shows up in the world: here, burrowers will surface behind me. If I adapt, it goes away and pays 400." |

If something breaks live, stay in boss practice. It's the most self-contained part.

## Likely questions, short answers

**Why movement-shooter controls in a zombie game?**
The genre usually walks, and walking is part of why it gets repetitive: every map is solved by the same kiting loop. Slides, wall-runs and ledges open routes the horde can't follow, and the director answers that too, with leapers. It keeps the round-based loop and changes how the space plays.

**Where do the zombies come from?**
Windows you can rebuild, floor grates, vents and the dirt, always with a sound and a short telegraph first. Spawns prefer nearby points you can't see and never pop in close and in view.

**What's borrowed, and what's new?**
The round-based grammar comes from CoD Zombies-style games, the card picks and boss-to-stage runs from survivor-likes and roguelites. The names, maps, items, cards and bosses are ours. The director, boss bait, the daily outbreak and the between-rounds-only card rule are our additions.

**So it's the Left 4 Dead AI Director?**
Same family, different job. L4D's director paces intensity from your stress and health, and you never see it. Ours reads your strategy, tells you what it's countering and why, and pays 400 points when you change. L4D's makes runs feel different; ours exists to break the one strategy you'd otherwise repeat forever.

**Don't the toys make it easy?**
They're capped and cost points, and the director watches them like any other habit. If toys do 30% of the killing, Scatter kicks in: the horde fans out so one can catches fewer of them, steps around live explosives and fire, and goes for your Sentry Post. Power-ups are rare (3% a kill, at most 4 a round) and never drop in boss arenas.

**Isn't the director just difficulty scaling?**
No. Difficulty scaling makes everything harder. The director counters one specific habit, says which habit and why, and backs off when you change. It's closer to a game master than a slider.

**Won't players feel punished?**
That's the first thing I'd test. The guardrails: one new counter per round, two at most, a 400-point reward for adapting, no judging short rounds, and no burrowers if you're already being hit from behind. If testers can't explain why a counter appeared, I'd simplify to one counter at a time.

**Where is the AI in the game?**
The director is the game's AI: rule-based, deterministic and explained on screen. An LLM would sit on top of it to write announcer lines from the real numbers, and to propose new counters offline for designers to review. It wouldn't replace it, because a shared daily seed needs the same answer for everyone.

**Isn't a rule-based director "not really AI"?**
The rules are the trusted core. The big AI feature is player-authored outbreaks: a player writes a mutation in plain language ("zombies only move while you reload"), an LLM compiles it into the director's fixed levers, and a validator clamps the numbers and runs the seed through the test bot before it can be shared. It's compiled once, offline, so every player of that seed gets the same rules and the cost is per outbreak (under a cent by my estimate), not per minute played. That turns the daily into player-made content.

**How did you use AI to build it?**
An agent drafted the system table and loop with me. Claude Code wrote the game and its tests from the locked plan, and a second agent reviewed it. The game logic is covered by 107 unit tests, including the Q3 timings and the movement controller. A headless bot run of the whole game, now in the repo, caught two real bugs (boss hitboxes a frame behind, and no ammo in the arena). After I played the first build, a second pass rebuilt guns, movement, maps, enemies, entrances and the HUD from my notes. [TK: add anything you did by hand]

**What about mobile?**
PC first. But the director, daily, cards and boss rules are pure logic with no input code, so they port unchanged. On phones: auto-fire with aim assist, a twin-stick top-down mode (which also solves charge readability), and shorter rounds with the altar after 2. A shared seed would let PC and phone players compete on the same outbreak.

**Why first person when Q3 is a mobile survivor-like?**
First person makes the horde feel close and the boss feel huge, and the brief asked for a prototype of one idea. Boss bait carries over: the lane, lock and three-hit stagger are the same rules with a tile scaled to 1.4 m. The risk is readability behind you, which is why there's an edge arrow, a side vignette, a rising tone and a hard clack at the lock.

**How does it make money?**
A low-priced premium PC game with a free demo, then map packs. Ten minutes of a demo shows the whole pitch, and small co-op horde games commonly spread that way. Free-to-play would need something to sell inside runs, and the daily seed forbids that. If free-to-play, the first purchase is a starter pack of gun skins and a trophy banner; everything stays cosmetic. Never revives, rerolls or extra Forge cards, because the daily seed only works if every player gets the same run.

**What would make you kill it?**
Players can't explain the director's counters, staggers stay accidental after three boss fights, or the daily doesn't bring people back on day 2.

**What numbers at soft launch?**
D1 retention split by whether the first session reached a boss, daily replays per player per day (above 2 is good), and the intentional stagger rate by the third boss fight. The targets are assumptions to confirm.

**Why no co-op?**
Time. Networking would have eaten the time spent on feel. Co-op is the first thing I'd add, and it makes boss bait richer: one player herds, another holds the firing lane.

## What we'd do with more time

1. Co-op for up to four players.
2. Real art: a licensed or commissioned animated undead pack in the style the prototype builds toward, and recorded gun audio.
3. A third map and boss, each boss bending one charge rule.
4. More director counters (hoarding points, never using the crate, rushing the boss), the LLM announcer behind a fallback, and player-authored outbreaks.
5. Weekly outbreaks with an online leaderboard. Daily records are local only right now.
6. A proper playtest of the director and boss bait using the Q3 plan, then tuning prices, health and thresholds. Every number in the build is a first guess.
7. Accessibility: remappable keys, a colour-blind check on the telegraphs (they already use pattern, not just colour) and a reduced-shake option.

## Reference games, in one line each

- **Survivor-likes and roguelites:** card drafts, featured and banned cards, unlocks, boss-to-next-stage runs.
- **CoD Zombies-style games:** the points economy, priced barricades, wall ammo at half price, a wandering box.
- **Left 4 Dead's AI Director:** the reacting horde, made visible and aimed at strategy instead of stress.

## Things to know cold

- Rounds: 6 zombies in round 1, about 3 more each round. Runners from round 4. Altar after 3 rounds on a map. Events (supply, surge, brute) from round 2.
- Movement: walk 5.2 m/s, sprint 7.4, a slide adds 3.2, slide-hops keep speed, jump pads. Unlocked by cards during a run: Second Leap (double jump), Climber (mantle up to 1.8 m), Air Control (air-strafe gain, bunny hops keep speed), Wallrunner (wall-runs up to 1.6 s, wall-jumps).
- Counters: burrowers (camping), cut-offs (looping), leapers (high ground or air time), plated (one gun), sprinters (long range), crawler swarm (no knife), Scatter (toys doing 30% of the killing).
- Toys: Shrapnel Can 500 for 2, carry 4, 2.2 s fuse, 5 m blast. Pitch Jar 450, 7 s pool. Rattler 500, 18 m pull for 5 s. Tripwire 750, arms in 1 s. Sentry Post 2,000, one at a time, 180 rounds. Toy damage grows 8% a round. Keys: G throw, T cycle, B Tripwire, N Sentry Post, X dash (two charges, 3.2 s each).
- Power-ups: 3% a kill, guaranteed after 40 dry kills, at most 4 a round, none in boss arenas. Double Take 20 s, Glass Bones 15 s (not bosses), Full Belt, Hush (+400), Shutters (50 a window).
- Prices: doors 750 to 1,250, guns 500 to 1,500, crate 950, tonics from 1,500, Forge cards from 3,000 (+1,500 each).
- Boss rules: 1.2 s tracking, 0.65 s lock, 10-tile reach, speed 12 → 10 → 8 tiles/s per hit, third hit stops it, 3 s stagger at +50% damage (the core doubles it again), 8 s pursuit before the next charge. Thornmother tracks in 1.0 s, reaches 12 tiles and leaves thorns when a charge hits nothing.
- Unlocks: Chain Reaction (round 6), Thumper (first boss kill), Undertow (round 10).
- Records are saved in the browser (localStorage), so they're per device.
