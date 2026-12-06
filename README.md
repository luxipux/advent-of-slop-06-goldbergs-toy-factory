# Goldberg’s Toy Factory: Marble Race

My [Advent of AI Slop](https://advent-of-slop.quesma.com) entry for day 6, “Goldberg’s toy factory”.

**Play:** https://luxipux.github.io/advent-of-slop-06-goldbergs-toy-factory/

![Marbles queuing on the conveyor while the robot is half built](public/preview.png)

A cozy Rube Goldberg toy factory built as a marble run. Four to six named, numbered marbles race down a
real 2D physics track. On the way they trip a domino run, a seesaw lever that sends each one to the
trampoline or the spinning paddle wheel, a brass funnel, a conveyor belt, a bucket on a counterweight
that works the belt gate, a toy train that shunts them along its ramp, a garden of brass pegs and gears, and
the finish bell. Each contraption, the first time it is tripped, builds a piece of a wooden robot: feet, legs,
heart (a spring if the winner took the trampoline lane, a gear if they took the wheel), body, arms, head, face
and antenna. At the finish the robot pops out of a gift box with the winner’s name on its tag.

- **Start / Reset**: Reset replays the exact same race (seeded, fixed time step).
- **🎲 Seed**: a new random race. The seed is in the address (`#kora-417`), so a race can be shared.
- **Bet on a marble** before the gate opens; your record is kept in this browser.
- **Slow-mo**, **Follow / Full view** camera (drag or scroll to look around), **Sound** (muted by default).
- **Sandbox**: drag up to three pieces onto the track before the race (ramp, bumper, fan). Tap a piece to turn
  it, and drag it off the track to remove it.
- Live leaderboard, photo-finish polaroid, confetti and a results card.
- Keyboard: Space start/reset, S slow-mo, C camera, N new race, M sound.

All graphics are drawn in code on a canvas, and all sounds are synthesized with WebAudio: there are no image
or sound files apart from the share preview.

## Sources

- [matter-js](https://brm.io/matter-js/) 0.20.0 by Liam Brummitt ([GitHub](https://github.com/liabru/matter-js),
  MIT licence): the 2D physics engine, bundled from npm.
- [Vite](https://vite.dev/) and [TypeScript](https://www.typescriptlang.org/): the build.
- The badge script (`src/badge.ts`) and the publishing workflow come from the Advent of AI Slop template.

## How it was made

Built in one session by **Claude Opus 5.5** (Anthropic), working as an agent in Claude (a cloud Linux workspace
with shell, file and GitHub tools), from a single prompt by the repository owner. The agent designed the track,
ran dozens of seeded races headlessly in Node to tune it until every race finished without jams, checked the page
in a headless Chrome, and committed in four milestones.

Notes from the build:

- The npm registry was not reachable from the workspace, so the matter-js entry in `pnpm-lock.yaml` was
  written by hand (with the published integrity hash) and the GitHub Actions build installs it. matter-js’s
  types are a small hand-written `src/matter.d.ts`.
- matter-js friction makes slow balls stick on slopes, so the marbles glide without friction and the renderer
  spins them.

Token usage at the time of writing (93 requests): about 24.6 million cached input tokens read, 253 thousand
written to the cache, 188 uncached input tokens and 180 thousand output tokens.

## Commands

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/
```
