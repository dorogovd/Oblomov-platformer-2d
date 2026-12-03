# Oblomov: The Great Awakening

A browser-based 2D platformer inspired by Ivan Goncharov's novel *Oblomov*.

The game opens in the bedroom itself: Oblomov snores in bed, wakes up, and gets to his feet without switching to a separate cutscene screen.

Explore three themed worlds, collect coins, avoid enemies and hazards, choose one of four difficulty levels, use the blanket ability, and face the multi-phase final boss: Great Oblomovshchina.

## Features

- Three playable chapters:
  1. **Room on Gorokhovaya Street** — wake up in bed, then cross six furniture platforms (a travel chest, bookcase, tea table, writing desk, ottoman, and sideboard); Zakhar speaks when approached, while dust clouds, mice, spiders, and low hanging covers make the room a playable obstacle course.
  2. **Oblomovka** — explore an open country estate with an orchard, a wooden manor, fences, paths, and a wide ravine. Cross it using a lower stepping-stone route or a more demanding elevated route; the emphasis is on exploration, not enemy density.
  3. **Vyborg Side** — travel through a house frontage, courtyard, and household service yard. Complete three optional chores (stack firewood, close the gate, put away a laundry basket) with **F** to earn bonus coins, then reach the final arena.
- Four difficulty modes: Easy, Medium, Hard, and Oblomovshchina.
- Platforming, coins, enemies, world-specific crouch obstacles, checkpoints, and lives.
- An animated opening sequence shows Oblomov waking and getting up from his bed; press Enter, Space, Esc, or click the game canvas to skip it.
- Detailed animated scenery in all three worlds, with clear space reserved around every exit door.
- Different obstacle layouts for each world and difficulty level.
- A defensive **Blanket** ability.
- A three-phase final boss encounter.
- Separate original menu and world music themes plus sound effects generated with the Web Audio API; music and effects have independent on/off controls.
- Progress saving with browser `localStorage`.
- Optional household interactions in Vyborg Side, with a dedicated touch button.
- Touch controls for mobile devices.
- No third-party JavaScript libraries or build step.

## Getting started

1. Download or clone this repository.
2. Start a local web server in the project directory (for example, run `python -m http.server 8000`).
3. Open `http://localhost:8000` in a modern browser.
4. Select a difficulty and start the journey. A short illustrated wake-up scene plays before control is handed to the player.

A local HTTP server is required to load the external JSON configuration file. No installation, build step, third-party libraries, or external services are required.

## User guide

[Open the separate Russian user guide (PDF)](https://github.com/dorogovd/Oblomov-platformer-2d/blob/manual/oblomov-user-guide-ru-final.pdf). The guide is stored separately from the game source and is not included in the project archive.

The current PDF remains available; its cover and illustrations will be synchronized with the new game artwork after the final images are approved.

## Controls

| Action | Keyboard |
|---|---|
| Move | Left / Right arrows |
| Jump | Space |
| Run | Shift |
| Crouch | Down arrow |
| Use the blanket | Hold E |
| Complete a household chore (Vyborg Side) | F |
| Pause / resume | P or Esc |

On touch devices, use the on-screen controls.

## Project structure

```text
.
├── index.html                 # Game interface and semantic markup
├── css/
│   └── style.css              # All presentation styles
├── js/
│   └── main.js                # Game logic
├── data/
│   └── game-data.json         # Levels, difficulty settings, and music themes
├── assets/
│   └── images/
│       ├── boss-art.png       # Final boss artwork
│       └── header-vignette.svg # Temporary storybook vignette; replaceable with final character art
├── history/
│   └── versions/              # Preserved historical standalone builds
├── README.md                  # English project documentation
├── README_RU.md               # Russian project documentation
└── CHANGELOG.md               # Project change history
```

Static game data (level layouts, difficulty settings, and music themes) is stored in `data/game-data.json`, separately from the gameplay logic. Browser save data is also serialized as JSON in `localStorage`.

## Difficulty modes

| Mode | Starting lives | Lives restored between chapters |
|---|---:|---|
| Easy | 5 | Up to 5 |
| Medium | 4 | Up to 4 |
| Hard | 3 | Up to 3 |
| Oblomovshchina | 3 | No |

## The Blanket ability

Hold **E** (or the on-screen Blanket button) to wrap Oblomov in a blanket. While wrapped, he cannot move or jump. Releasing **E** ends the activation and starts a 10-second cooldown. The same cooldown starts if the blanket is torn after the third enemy contact or the activation is interrupted by damage. The first two enemy contacts are absorbed; the third new contact breaks the protection without damaging the player or costing a life. One continuous pass by the same enemy counts as a single contact. Further collisions during cooldown can damage the player. The ability does not protect against pits or ordinary environmental hazards.

## Results leaderboard

The open-book main menu includes a local leaderboard from the first launch. After winning, a player can enter a name and save the run. Each record stores the actual number of collected coins, active play time, difficulty, and final score.

**Score formula:**

- 1,000 points for completing the game;
- 100 points for each collected coin;
- 50 points for each enemy defeated by jumping on it;
- 250 points for each remaining life;
- a time bonus: \(\max(0, 3600 - 6 \times \text{elapsed seconds})\).

Paused time and menu screens are excluded. Results are stored in the browser's local storage on the current device; they are not synchronized between users or devices.

## Final boss

The Great Oblomovshchina has three phases:

1. **"Stay at Home!"** — dodge pillows thrown at different heights.
2. **"There Is Always Tomorrow!"** — evade two aimed blanket-roll charges. Watch the arena warning and jump cue.
3. **"Five More Minutes!"** — reach the exposed clock face using the pillow platform.

## Historical versions

Twenty preserved standalone builds are available in [`history/versions/`](history/versions/). Each version can be opened independently. The root `index.html` is the current, modular project build.

See [CHANGELOG.md](CHANGELOG.md) for development notes. The repository's Git commit history also records each published project update.

## Technology

- HTML5
- CSS3
- JavaScript
- Canvas 2D
- Web Audio API
- Browser Local Storage

## Literary context

This game is a creative interpretation inspired by *Oblomov* by **Ivan Alexandrovich Goncharov**. It is an independent fan project and is not an official adaptation.

## Language

The game interface is currently in Russian. Russian project documentation is available in [README_RU.md](README_RU.md).
