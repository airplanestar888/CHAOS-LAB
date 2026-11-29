# CHAOS LAB — Physics Playground

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/airplanestar888/CHAOS-LAB/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/airplanestar888/CHAOS-LAB/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A fully interactive 3D physics sandbox. Spawn parts, stack them, throw them,
change gravity, and blow it all up — then build it again.

Play it: https://xeno.envi.web.id/chaos/index.html

## What it is

An experimental laboratory where every object obeys real rigid-body physics
(cannon-es): gravity, collision, friction, restitution and mass. Nothing is
scripted — towers wobble, dominoes chain, and explosions scatter parts the way
physics says they should.

## How to play

- **Spawn** — click any part in the left panel (or press 1–0). It drops into the
  lab's drop zone. Wood crates, metal blocks, concrete, steel spheres, bouncy
  balls, barrels, explosive barrels, ramps, dominoes, heavy balls — each with
  its own weight, friction and bounciness.
- **Grab & throw** — drag any part with the mouse to move it, release to throw
  it. Scroll to zoom, right-drag to orbit the camera.
- **Detonate** — pick the Detonate tool and click anywhere for a blast, or click
  an explosive barrel. Explosives also go off on hard impacts, and nearby
  explosives chain.
- **Gravity** — strength slider (0–3×), six directions, and presets: Earth,
  Moon, Zero-G, Jupiter. Reverse gravity and watch the lab fall upward.
- **Delete** — pick the Delete tool and click a part, or press Del under the
  cursor. **Space** pauses, **R** resets the lab.
- **Challenges** — five optional lab experiments: Tallest tower, Domino run,
  Demolition (flatten a wall with 3 explosives), Long launch, and Survival
  (keep the core crate standing for 15 s under an explosive rain).

## Tech

- Three.js (vendored `game/vendor/three.module.min.js`) for 3D rendering.
- cannon-es (vendored `game/vendor/cannon-es.min.js`) for rigid-body physics.
- No build step, no network request: `game/index.html` opens in desktop
  Chrome and plays from its own static files.
- Object cap (120) and body sleeping keep the frame rate steady.

## Entry

Built for the make.fun bounty "Make the best physics sandbox game"
(https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).
`main.ts` hands the game in: it copies `game/` and `screenshots/` to
`/output` and writes `/output/dossier.json`.

## License

MIT — see LICENSE.
