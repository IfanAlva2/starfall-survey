# Starfall Survey

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/IfanAlva2/starfall-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/IfanAlva2/starfall-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

A 2D space exploration game in the fictional Halcyon Deep system, built for the [make.fun bounty "Make the best space exploration game"](https://make.fun/bounty/best-space-exploration-game-20261204-1200).

Pilot the survey ship **Vesper** across 8 planets — Aurel, Brine, Cinder, Frostfall, Verdant, Umbra, Zephyr, Hollow — plus home station Hearthgate and the derelict SS Meridian. Thrust with drift physics, scan planets, survey them for ore and data, and dock home before your fuel runs out. Survey all 8 worlds and return to Hearthgate to win.

## Play

- **WASD / arrows** — thrust (with drift inertia)
- **Space** — scan
- **E** — survey / dock
- **Click** — set a waypoint (autopilot) or click a planet to scan it
- **P / Esc** — pause, **M** — mute, **Enter** — start / restart

Fuel empty means stranded. Three anomalies dot the map: a Fuel Cache (+25 fuel), a Relic Beacon (+50 data), and an Ion Storm (drains fuel). Distant planets pay more ore and data.

## Run

`main.ts` (Node 22, standard library only) hands the game in: it copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library.

Serve it locally:

```
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. The game is plain static files — no network request, no library, no audio files (WebAudio synth SFX only).

## Files

- `game/` — the playable game (index.html + ES modules, one clear job per file)
- `game/src/` — config, world, ship, scan, resources, discovery log, audio, input, render, main
- `screenshots/` — 4 real renders of the game's own code (cover first)
- `main.ts` — the hand-in program
- `vendor/makefun-game.ts` — vendored make.fun library, unchanged

Referral code: `nybv12xe`
