# Oblomov: The Great Awakening

A browser-based 2D platformer inspired by Ivan Goncharov's novel *Oblomov*.

Explore three themed worlds, collect coins, avoid enemies and hazards, choose one of four difficulty levels, use the blanket ability, and face the multi-phase final boss: Great Oblomovshchina.

## Features

- Three playable chapters:
  1. **Room on Gorokhovaya Street** — wake up and escape the apartment.
  2. **Oblomovka** — cross the quiet countryside.
  3. **Nevsky Prospekt** — reach the final arena.
- Four difficulty modes: Easy, Medium, Hard, and Oblomovshchina.
- Platforming, coins, enemies, hazards, checkpoints, and lives.
- A defensive **Blanket** ability.
- A three-phase final boss encounter.
- Original music and sound effects generated with the Web Audio API.
- Progress saving with browser `localStorage`.
- Touch controls for mobile devices.
- No third-party JavaScript libraries or build step.

## Getting started

1. Download or clone this repository.
2. Start a local web server in the project directory (for example, run `python -m http.server 8000`).
3. Open `http://localhost:8000` in a modern browser.
4. Select a difficulty and start the journey.

A local server is required because the project loads its external JSON-free static assets (CSS, JavaScript, and artwork) as separate files. No third-party libraries or external services are required.

## Controls

| Action | Keyboard |
|---|---|
| Move | Left / Right arrows |
| Jump | Space |
| Run | Shift |
| Crouch | Down arrow |
| Use the blanket | Hold E |
| Pause / resume | P or Esc |

On touch devices, use the on-screen controls.

## Project structure

```text
.
├── index.html                 # Game interface and semantic markup
├── css/
│   └── style.css              # All presentation styles
├── js/
│   └── main.js                # Game logic and gameplay configuration
├── assets/
│   └── images/
│       └── boss-art.png       # Final boss artwork
├── history/
│   └── versions/              # Preserved historical standalone builds
├── README.md                  # English project documentation
├── README_RU.md               # Russian project documentation
└── CHANGELOG.md               # Project change history
```

The game configuration remains in JavaScript because it is tightly coupled to the gameplay logic. Browser save data is serialized as JSON in `localStorage`. A separate JSON configuration file is intentionally not introduced: loading it would add an extra asynchronous runtime dependency without improving the current small, fixed game configuration.

## Difficulty modes

| Mode | Starting lives | Lives restored between chapters |
|---|---:|---|
| Easy | 5 | Up to 5 |
| Medium | 4 | Up to 4 |
| Hard | 3 | Up to 3 |
| Oblomovshchina | 3 | No |

## The Blanket ability

Hold **E** (or the on-screen Blanket button) to wrap Oblomov in a blanket. While wrapped, he cannot move or jump. The first two enemy contacts are absorbed; the third breaks the protection and starts a 10-second cooldown. The ability does not protect against pits or ordinary environmental hazards.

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
