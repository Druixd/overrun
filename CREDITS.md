# Credits

Overrun · Lila Game Designer Written Test · Question 1

## Third-party code and fonts

| What | Source | Licence | How it's used |
|---|---|---|---|
| Three.js 0.170.0 | https://threejs.org, loaded from `cdn.jsdelivr.net/npm/three@0.170.0` | MIT | 3D rendering |
| Three.js `RoomEnvironment` (examples/jsm) | Same package and CDN | MIT | Reflections on the first-person guns |
| Big Shoulders Display | Google Fonts, Patric King / XYZ Type | SIL Open Font License 1.1 | Numbers, headings, prompts |
| IBM Plex Mono | Google Fonts, IBM | SIL Open Font License 1.1 | Small HUD text and stat sheets |
| Kenney Impact Sounds | [Kenney](https://kenney.nl/assets/impact-sounds) | CC0 1.0 | Footsteps, impacts, reloads, glass and entry cues |
| Kenney Sci-fi Sounds | [Kenney](https://kenney.nl/assets/sci-fi-sounds) | CC0 1.0 | Layers for heavy weapons, blasts, dashes and the boss lock cue |

## Made for this prototype

- **Enemies and bosses.** Built from boxes in code (`src/game/models.js`) with jointed rigs, emissive eyes and a rim-light shader tweak. The style takes cues from reference images the user shared of a commercial undead character pack (stylised, chunky, purple / teal / bone, glowing eyes). Those images were style reference only; nothing from them was copied or downloaded.
- **Guns and arms.** Multi-part procedural models with moving mags, bolts and pumps (`src/game/guns.js`, `src/game/viewmodel.js`).
- **Levels and props.** Maps, barricades, grates, vents, lamps, light shafts, landmarks and machines are generated from map data (`src/game/world.js`). Textures are drawn on canvases at runtime (`src/game/textures.js`).
- **Icons.** Inline SVG, drawn for this project (`src/game/icons.js`).
- **Sound.** Overrun's gun synthesis, enemy voices, room ambience and adaptive score run in Web Audio (`src/game/audio.js`). The selected Kenney clips ship in `assets/sfx/` under their original filenames.
- **Names.** Maps, items, cards and bosses are original.

## Reviewed, not used

- **Pirate Nation art (https://github.com/proofofplay/piratenation-art, CC0-1.0).** The `Voxel Game Assets/Mob Enemies` folder holds sea creatures (foam monsters, a mist monster, an undead charybdis, an undead mosquito) as static voxel meshes. They don't fit a zombie roster and can't be animated the way the horde needs, so none ship. Any later use would be credited here.
- **Quaternius Zombie Apocalypse Kit and Kenney Blaster Kit.** The prototype uses procedural enemy and gun models.
