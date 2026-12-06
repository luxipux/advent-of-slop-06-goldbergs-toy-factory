# Goldberg’s Toy Factory: Marble Race

My [Advent of AI Slop](https://advent-of-slop.quesma.com) entry for day 6, “Goldberg’s toy factory”.

**Play:** https://luxipux.github.io/advent-of-slop-06-goldbergs-toy-factory/

![Marbles at the conveyor, toymaking machines at work and a half-built robot](public/preview.png)

A cozy Rube Goldberg toy factory built as a marble run, just under a minute from gate to bell. Four to six named,
numbered marbles race down a real 2D physics track: a domino run, a seesaw lever that sends each marble to the
trampoline or the spinning paddle wheel, a brass funnel, a conveyor belt, a bucket on a counterweight, a toy
train, a peg-and-gear garden, xylophone stairs that play a tune, a drawbridge, a flip-flop switch (express chute
or scenic pinball route), a zigzag tower with trapdoor shortcuts, a last-chance lock and a plinko board.

**Plot twists** keep the lead changing: the drawbridge stops whoever arrives while it is up, the switch alternates
marbles between the express and the scenic route, trapdoors open now and then for a lucky shortcut, and the
last-chance lock holds the leaders until the pack catches up before tipping them into the plinko together.

**Toymaking:** every contraption switches on a toymaking machine beside it (a saw, a lathe, a stamping press, a
robot arm or a paint sprayer). The machine makes one part of a wooden robot and sends it in a brass capsule down
the pneumatic tubes to the assembly bench at the finish, where the robot is put together in front of you: feet,
legs, heart (a spring or a gear, after the winner’s lane), body, arms, head, face, bow tie, wind-up key, stripes,
skates, medal, polka dots and antenna. When the winner rings the bell, the robot pops out of a gift box.

- **Cheer for a marble** before the start (big Start card, or the panel): it glows gold with a pennant, an arrow
  points to it when it is off screen, and the camera can follow it. If it wins: fireworks, a golden gift box and a
  dancing robot. Your cheer record is kept in this browser.
- **Start / Reset**: Reset replays the exact same race (seeded, fixed time step).
- **🎲 Seed**: a new random race. The seed is in the address (`#kora-417`), so a race can be shared.
- **Speed** 1×, 2×, 3× or ½× slow-mo, switchable mid-race; the result is the same at any speed. **Camera** (follow the leader, follow your marble, or the whole factory; drag or scroll to look
  around), **Sound** (muted by default).
- **Sandbox**: drag up to three pieces onto the track before the race (ramp, bumper, fan). Tap a piece to turn it,
  and drag it off the track to remove it.
- Live leaderboard, twist and lead-change announcements, photo-finish polaroid, confetti and a results card.
- Keyboard: Space start/reset, S speed, C camera, N new race, M sound.

All graphics are drawn in code on a canvas, and all sounds are synthesized with WebAudio: there are no image
or sound files apart from the share preview.

## Sources

- [matter-js](https://brm.io/matter-js/) 0.20.0 by Liam Brummitt ([GitHub](https://github.com/liabru/matter-js),
  MIT licence): the 2D physics engine, bundled from npm.
- [Vite](https://vite.dev/) and [TypeScript](https://www.typescriptlang.org/): the build.
- The badge script (`src/badge.ts`) and the publishing workflow come from the Advent of AI Slop template.

## How it was made

Built in one session by **Claude Opus 5.5** (Anthropic), working as an agent in Claude (a cloud Linux workspace
with shell, file and GitHub tools), from a prompt by the repository owner and a few follow-up requests (a longer
track with plot twists, a clearer Start button, toymaking machines, cheering for a marble). The agent designed the
track, ran hundreds of seeded races headlessly in Node to tune pacing (about 12 lead changes per race), then sped the whole factory up by 30% so the
winner arrives after about 56 seconds until every race finished without jams, checked the page in a headless Chrome, and
committed in milestones.

Notes from the build:

- The npm registry was not reachable from the workspace, so the matter-js entry in `pnpm-lock.yaml` was
  written by hand (with the published integrity hash) and the GitHub Actions build installs it. matter-js’s
  types are a small hand-written `src/matter.d.ts`.
- matter-js friction makes slow balls stick on slopes, so the marbles glide without friction and the renderer
  spins them.

Token usage for the first version (93 requests): about 24.6 million cached input tokens read, 253 thousand
written to the cache, 188 uncached input tokens and 180 thousand output tokens. The follow-up work (longer track,
machines, cheering) used more on top of that, which was not measured separately.

## Commands

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/
```
