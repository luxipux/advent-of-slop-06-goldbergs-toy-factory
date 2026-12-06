// The factory: track, marbles, contraptions and race rules, on top of matter-js.
// Nothing here touches the DOM, so the race can also be run headless.
import Matter from 'matter-js';
import type { Body as MBody, Vector, IBodyDefinition, Pair } from 'matter-js';
import { mulberry32, range, shuffle, type Rng } from './rng';

const { Engine, Bodies, Body, Composite, Constraint, Events } = Matter;

export const WORLD_W = 1000;
export const WORLD_H = 4620;
export const MARBLE_R = 14;
/** Physics step in ms: two steps per 60 Hz frame. */
export const STEP_MS = 1000 / 120;
const K = STEP_MS / (1000 / 60); // fraction of a matter "base" step

export const CAT_WALL = 0x1;
export const CAT_MARBLE = 0x2;
export const CAT_DECOR = 0x4;
export const CAT_PART = 0x8;

export type Vec = { x: number; y: number };

export const MARBLE_ROSTER = [
  { name: 'Clementine', color: '#f28c5b' },
  { name: 'Bolt', color: '#5b8def' },
  { name: 'Pistachio', color: '#8cc97a' },
  { name: 'Marzipan', color: '#f2c14e' },
  { name: 'Juniper', color: '#9c7ad9' },
  { name: 'Biscuit', color: '#c98c5b' },
  { name: 'Cherry', color: '#e0566e' },
  { name: 'Tinker', color: '#4fbdb5' },
  { name: 'Pebble', color: '#9aa5b1' },
  { name: 'Figgy', color: '#d973b5' },
] as const;

export type ContraptionId =
  | 'dominoes'
  | 'seesaw'
  | 'trampoline'
  | 'wheel'
  | 'funnel'
  | 'conveyor'
  | 'bucket'
  | 'train'
  | 'xylophone'
  | 'drawbridge'
  | 'switch'
  | 'trapdoor'
  | 'lock'
  | 'plinko'
  | 'bell';

export const CONTRAPTIONS: Record<ContraptionId, { label: string; part: PartId }> = {
  dominoes: { label: 'Domino run', part: 'feet' },
  seesaw: { label: 'Seesaw lever', part: 'legs' },
  trampoline: { label: 'Trampoline', part: 'heart' },
  wheel: { label: 'Spinning wheel', part: 'heart' },
  funnel: { label: 'Brass funnel', part: 'torso' },
  conveyor: { label: 'Conveyor belt', part: 'arms' },
  bucket: { label: 'Bucket counterweight', part: 'head' },
  train: { label: 'Toy-train ramp', part: 'face' },
  xylophone: { label: 'Xylophone stairs', part: 'bowtie' },
  drawbridge: { label: 'Drawbridge', part: 'key' },
  switch: { label: 'Flip-flop switch', part: 'stripes' },
  trapdoor: { label: 'Trapdoor zigzag', part: 'skates' },
  lock: { label: 'Last-chance lock', part: 'medal' },
  plinko: { label: 'Plinko board', part: 'dots' },
  bell: { label: 'Finish bell', part: 'antenna' },
};

export type PartId = 'feet' | 'legs' | 'heart' | 'torso' | 'arms' | 'head' | 'face' | 'bowtie' | 'key' | 'stripes' | 'skates' | 'medal' | 'dots' | 'antenna';

export type SegKind = 'wood' | 'brass' | 'rail' | 'shelf';
export interface Segment {
  a: Vec;
  b: Vec;
  t: number;
  kind: SegKind;
}

export type PieceKind = 'ramp' | 'bumper' | 'fan';
export interface Piece {
  kind: PieceKind;
  x: number;
  y: number;
  /** Ramp: tilt in radians. Fan: blowing direction in radians (0 = right). */
  angle: number;
}

export interface Marble {
  index: number;
  name: string;
  number: number;
  color: string;
  body: MBody;
  progress: number;
  seg: number;
  finished: boolean;
  finishTime: number;
  place: number;
  lane: 'trampoline' | 'wheel' | null;
  route: 'express' | 'scenic' | null;
  merged: boolean;
  triggered: ContraptionId[];
  bestProgress: number;
  bestAt: number;
  nudges: number;
  nudgedAt: number;
  anchor: Vec;
  anchorAt: number;
  trail: Vec[];
  prevX: number;
}

export type RaceEvent =
  | { type: 'trigger'; id: ContraptionId; marble: number; x: number; y: number }
  | { type: 'hit'; strength: number; x: number; y: number; kind: 'wall' | 'marble' | 'brass' | 'wood' }
  | { type: 'boing'; x: number; y: number }
  | { type: 'domino'; x: number; y: number }
  | { type: 'toot'; x: number; y: number }
  | { type: 'nudge'; marble: number; x: number; y: number }
  | { type: 'finish'; marble: number; place: number; time: number }
  | { type: 'note'; k: number; x: number; y: number }
  | { type: 'twist'; kind: TwistKind; marble: number; x: number; y: number; count?: number }
  | { type: 'gate' };

export type TwistKind = 'drawbridge' | 'switch' | 'trapdoor' | 'lock' | 'lockOpen' | 'lead';

export interface Door {
  /** Hinge point, length and the closed and open angles of a swinging door. */
  hx: number;
  hy: number;
  len: number;
  closed: number;
  open: number;
  angle: number;
  body: MBody;
}

export interface Domino {
  body: MBody;
}

export interface Gear {
  body: MBody;
  x: number;
  y: number;
  r: number;
  omega: number;
  angle: number;
}

/** The track centre line, used to measure how far along each marble is. */
const PATH: Vec[] = [
  { x: 100, y: 165 },
  { x: 620, y: 278 },
  { x: 716, y: 440 },
  { x: 650, y: 900 },
  { x: 650, y: 1062 },
  { x: 870, y: 1115 },
  { x: 912, y: 1440 },
  { x: 900, y: 1548 },
  { x: 230, y: 1584 },
  { x: 220, y: 1712 },
  { x: 760, y: 1806 },
  { x: 760, y: 2010 },
  { x: 160, y: 2096 },
  { x: 90, y: 2170 },
  { x: 880, y: 2460 },
  { x: 935, y: 2572 },
  { x: 270, y: 2640 },
  { x: 220, y: 2745 }, // the switch
  { x: 110, y: 3165 }, // where the express and scenic routes meet again
  { x: 930, y: 3252 },
  { x: 945, y: 3335 },
  { x: 110, y: 3405 },
  { x: 55, y: 3485 },
  { x: 890, y: 3555 },
  { x: 945, y: 3635 },
  { x: 110, y: 3705 },
  { x: 55, y: 3785 },
  { x: 890, y: 3855 },
  { x: 820, y: 3940 },
  { x: 720, y: 4445 },
  { x: 230, y: 4512 },
];
const SWITCH_SEG = 17;
/** The scenic route from the switch through the pinball bay, measured as part of the switch segment. */
const SCENIC: Vec[] = [
  { x: 220, y: 2745 },
  { x: 300, y: 2800 },
  { x: 640, y: 2840 },
  { x: 760, y: 2990 },
  { x: 950, y: 3085 },
  { x: 560, y: 3125 },
  { x: 560, y: 3180 },
];
const PATH_LEN: number[] = [0];
for (let i = 1; i < PATH.length; i++) {
  const a = PATH[i - 1] as Vec;
  const b = PATH[i] as Vec;
  PATH_LEN.push((PATH_LEN[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
}
export const TRACK_LENGTH = PATH_LEN[PATH_LEN.length - 1] as number;
const SCENIC_LEN: number[] = [0];
for (let i = 1; i < SCENIC.length; i++) {
  const a = SCENIC[i - 1] as Vec;
  const b = SCENIC[i] as Vec;
  SCENIC_LEN.push((SCENIC_LEN[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
}
const SCENIC_TOTAL = SCENIC_LEN[SCENIC_LEN.length - 1] as number;
export const FINISH_X = 230;
export const FINISH_Y = 4400;
const SC_END = 560;
const LOCK = { xl: 700, xr: 952, y: 3962, yr: 3945 };

// Geometry shared with the renderer.
export const GEOM = {
  ramp1: { a: { x: 40, y: 180 }, b: { x: 620, y: 290 } },
  gate: { x: 300, yClosed: 184, yOpen: 100, h: 72 },
  shelf: { a: { x: 340, y: 110 }, b: { x: 612, y: 110 } },
  seesaw: { x: 716, y: 470, len: 260, maxTilt: 0.3 },
  trampoline: { x: 524, y: 772, w: 124, angle: -0.1 },
  wheel: { x: 872, y: 690, r: 80 },
  funnel: { l: [{ x: 370, y: 880 }, { x: 612, y: 1050 }], r: [{ x: 950, y: 880 }, { x: 688, y: 1050 }] },
  belt: { x1: 560, x2: 860, y: 1140, h: 18 },
  beltGate: { x: 866, yClosed: 1106, yOpen: 1036, h: 46 },
  bucket: { xl: 874, xr: 952, yTop: 1150, yBottom: 1400, depth: 64, pulley: { x: 913, y: 1010 }, weightX: 990 },
  track: { a: { x: 975, y: 1560 }, b: { x: 240, y: 1600 } },
  r4: { a: { x: 40, y: 1690 }, b: { x: 760, y: 1820 } },
  r5: { a: { x: 965, y: 1980 }, b: { x: 150, y: 2110 } },
  xylo: { x0: 110, y0: 2190, dx: 118, dy: 46, w: 112, n: 7, angle: 0.06 },
  bridge: { hx: 540, hy: 2622, len: 100 },
  switchPivot: { x: 220, y: 2750, len: 150, tilt: 0.4 },
  bumpers: [
    { x: 700, y: 2930 },
    { x: 860, y: 2925 },
    { x: 790, y: 3005 },
    { x: 905, y: 3040 },
  ],
  zig: [
    { a: { x: 960, y: 3345 }, b: { x: 100, y: 3415 }, door: { from: 310, to: 230 } },
    { a: { x: 40, y: 3495 }, b: { x: 900, y: 3565 } },
    { a: { x: 960, y: 3645 }, b: { x: 100, y: 3715 }, door: { from: 460, to: 380 } },
    { a: { x: 40, y: 3795 }, b: { x: 900, y: 3865 } },
  ],
  lock: LOCK,
  plinko: { y0: 4030, dy: 52, rows: 8, x0: 300, dx: 64 },
  final: { a: { x: 960, y: 4470 }, b: { x: 40, y: 4535 } },
  bell: { x: FINISH_X, y: 4350 },
  bench: { x: 120, y: 4460 },
} as const;

const TRAIN_W = 116;
const TRAIN_H = 40;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function ease(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function trackSurfaceY(x: number): number {
  const { a, b } = GEOM.track;
  return lerp(a.y, b.y, (x - a.x) / (b.x - a.x)) - 8;
}

export interface RaceOptions {
  seed: number;
  marbleCount: number;
  pieces: Piece[];
}

export class Race {
  readonly engine = Matter.Engine.create({ positionIterations: 8, velocityIterations: 6, enableSleeping: false });
  readonly rng: Rng;
  readonly seed: number;
  readonly segments: Segment[] = [];
  readonly marbles: Marble[] = [];
  readonly dominoes: Domino[] = [];
  readonly gears: Gear[] = [];
  readonly pegs: Vec[] = [];
  readonly pieces: Piece[];
  readonly pieceBodies: MBody[] = [];
  events: RaceEvent[] = [];

  state: 'ready' | 'running' | 'finished' = 'ready';
  time = 0; // ms of race time
  steps = 0;
  finishOrder: number[] = [];
  triggered = new Map<ContraptionId, { marble: number; time: number }>();

  gate!: MBody;
  gateY: number = GEOM.gate.yClosed;
  gateOpenAt = -1;
  seesaw!: MBody;
  trampoline!: MBody;
  trampolineSquash = 0;
  wheel!: MBody;
  wheelAngle = 0;
  wheelOmega: number;
  belt!: MBody;
  beltSpeed: number;
  beltOffset = 0;
  beltGate!: MBody;
  beltGateY: number = GEOM.beltGate.yOpen;
  bucketParts!: { left: MBody; right: MBody; floor: MBody };
  bucketY: number = GEOM.bucket.yTop;
  bucketPhase: 'waiting' | 'loaded' | 'down' | 'open' | 'up' = 'waiting';
  bucketTimer = 0;
  floorAngle = 0;
  train!: MBody;
  trainX: number;
  trainSpeed: number;
  trainWait = 0;
  tootCooldown = 0;
  bellSwing = 0;
  bellRings = 0;
  dominoesDone = false;
  fanFlow = 0;

  // Lower factory.
  xyloBars: MBody[] = [];
  bridge!: Door;
  bridgePhase: 'down' | 'raising' | 'up' | 'lowering' = 'down';
  bridgeTimer = 0;
  bridgeTwisted = false;
  flipper!: MBody;
  switchState: 'express' | 'scenic' = 'scenic';
  switchAngle = 0;
  switchCount = 0;
  doors: (Door & { phase: 'closed' | 'opening' | 'open' | 'closing'; timer: number })[] = [];
  private fellThrough = new Set<string>();
  lockDoor!: Door;
  lockPhase: 'closed' | 'open' | 'closing' = 'closed';
  lockFirstAt = -1;
  lockTimer = 0;
  lockCycles = 0;
  leaderIndex = -1;
  leadChanges = 0;
  twists = 0;

  constructor(opts: RaceOptions) {
    this.seed = opts.seed;
    this.rng = mulberry32(opts.seed);
    const r = this.rng;
    this.engine.gravity.y = 1;
    this.wheelOmega = -range(r, 0.045, 0.07);
    this.beltSpeed = range(r, 3.6, 4.8);
    this.trainSpeed = range(r, 4.2, 5.4);
    this.trainX = range(r, 300, 900);
    this.pieces = opts.pieces.map((p) => ({ ...p }));
    this.buildTrack();
    this.buildContraptions();
    this.buildPieces();
    this.buildMarbles(opts.marbleCount);
    Events.on(this.engine, 'collisionStart', (e) => this.onCollisions(e.pairs, true));
    Events.on(this.engine, 'collisionActive', (e) => this.onCollisions(e.pairs, false));
  }

  // ---------------------------------------------------------------- building

  private add(body: MBody | MBody[]): void {
    Composite.add(this.engine.world, body);
  }

  private wall(a: Vec, b: Vec, t = 16, kind: SegKind = 'wood', opts: IBodyDefinition = {}): MBody {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const body = Bodies.rectangle((a.x + b.x) / 2, (a.y + b.y) / 2, len + t, t, {
      isStatic: true,
      angle: Math.atan2(dy, dx),
      friction: 0.02,
      frictionStatic: 0.1,
      restitution: kind === 'brass' ? 0.4 : 0.25,
      chamfer: { radius: t / 2 - 0.5 },
      label: kind === 'brass' ? 'brass' : 'wood',
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE | CAT_DECOR },
      ...opts,
    });
    this.segments.push({ a, b, t, kind });
    this.add(body);
    return body;
  }

  private buildTrack(): void {
    const g = GEOM;
    // Factory frame.
    this.wall({ x: 20, y: -200 }, { x: 20, y: WORLD_H }, 40, 'wood');
    this.segments.pop();
    this.wall({ x: 980, y: -200 }, { x: 980, y: WORLD_H }, 40, 'wood');
    this.segments.pop();
    this.wall({ x: 0, y: WORLD_H - 10 }, { x: 1000, y: WORLD_H - 10 }, 40, 'wood');
    this.segments.pop();

    this.wall(g.ramp1.a, g.ramp1.b, 16, 'wood');
    // Backstop after the first ramp.
    this.wall({ x: 740, y: 210 }, { x: 740, y: 372 }, 14, 'wood');
    // A little roof under the seesaw sends every marble to one of the two lanes.
    this.wall({ x: 650, y: 600 }, { x: 716, y: 562 }, 12, 'wood');
    this.wall({ x: 716, y: 562 }, { x: 782, y: 600 }, 12, 'wood');
    // Guard left of the trampoline.
    this.wall({ x: 446, y: 430 }, { x: 446, y: 744 }, 12, 'wood');
    // Funnel.
    this.wall(g.funnel.l[0], g.funnel.l[1], 16, 'brass');
    this.wall(g.funnel.r[0], g.funnel.r[1], 16, 'brass');
    // Stop at the start of the conveyor.
    this.wall({ x: 552, y: 1076 }, { x: 552, y: 1126 }, 10, 'wood');
    // Train track.
    this.wall(g.track.a, g.track.b, 16, 'rail');
    this.wall(g.r4.a, g.r4.b, 16, 'wood');
    this.wall(g.r5.a, g.r5.b, 16, 'wood');
    this.buildLowerFactory();

    // Brass pegs and spinning gears above the last ramp.
    const r = this.rng;
    const rows = [
      { y: 1880, xs: [712, 776, 840, 904] },
      { y: 1930, xs: [744, 808, 872] },
    ];
    const gearSlots = new Set(shuffle(r, [0, 1, 2, 3, 4, 5, 6]).slice(0, 2));
    let slot = 0;
    for (const row of rows) {
      for (const x0 of row.xs) {
        const x = x0 + range(r, -4, 4);
        const y = row.y + range(r, -4, 4);
        if (gearSlots.has(slot)) {
          const rad = 17;
          const body = Bodies.circle(x, y, rad, {
            isStatic: true,
            label: 'gear',
            friction: 0.6,
            restitution: 0.3,
            collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
          });
          this.add(body);
          this.gears.push({ body, x, y, r: rad, omega: (r() < 0.5 ? -1 : 1) * range(r, 0.06, 0.12), angle: 0 });
        } else {
          this.pegs.push({ x, y });
          this.add(
            Bodies.circle(x, y, 7, {
              isStatic: true,
              label: 'brass',
              restitution: 0.5,
              friction: 0.01,
              collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
            }),
          );
        }
        slot++;
      }
    }
  }

  private doorBody(hx: number, hy: number, len: number, angle: number, t = 16): MBody {
    const body = Bodies.rectangle(hx + (Math.cos(angle) * len) / 2, hy + (Math.sin(angle) * len) / 2, len, t, {
      isStatic: true,
      angle,
      label: 'door',
      friction: 0.02,
      restitution: 0.2,
      chamfer: { radius: 5 },
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
    });
    this.add(body);
    return body;
  }

  private setDoor(d: Door, angle: number): void {
    d.angle = angle;
    Body.setPosition(d.body, { x: d.hx + (Math.cos(angle) * d.len) / 2, y: d.hy + (Math.sin(angle) * d.len) / 2 }, true);
    Body.setAngle(d.body, angle, true);
  }

  private buildLowerFactory(): void {
    const g = GEOM;
    const r = this.rng;
    // Xylophone stairs: bars that ring a note when a marble lands.
    for (let k = 0; k < g.xylo.n; k++) {
      const bar = Bodies.rectangle(g.xylo.x0 + k * g.xylo.dx, g.xylo.y0 + k * g.xylo.dy, g.xylo.w, 12, {
        isStatic: true,
        angle: g.xylo.angle,
        label: 'xylo',
        restitution: 0.45,
        chamfer: { radius: 5 },
        collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
      });
      bar.plugin = { note: k };
      this.xyloBars.push(bar);
      this.add(bar);
    }

    // Drawbridge ramp.
    const br = g.bridge;
    this.wall({ x: 960, y: 2580 }, { x: br.hx, y: br.hy }, 16, 'wood');
    this.wall({ x: br.hx - br.len, y: br.hy + 10 }, { x: 260, y: 2650 }, 16, 'wood');
    const bClosed = Math.atan2(10, -br.len);
    this.bridge = { hx: br.hx, hy: br.hy, len: br.len, closed: bClosed, open: Math.PI * 1.5, angle: bClosed, body: this.doorBody(br.hx, br.hy, br.len, bClosed) };
    this.bridgePhase = r() < 0.5 ? 'down' : 'up';
    this.bridgeTimer = range(r, 600, 2600);
    if (this.bridgePhase === 'up') this.setDoor(this.bridge, this.bridge.open);

    // Flip-flop switch: every marble that passes flips it for the next one.
    const sp = g.switchPivot;
    this.switchState = r() < 0.5 ? 'express' : 'scenic';
    this.switchAngle = this.switchState === 'express' ? -sp.tilt : sp.tilt;
    this.flipper = Bodies.rectangle(sp.x, sp.y, sp.len, 12, {
      isStatic: true,
      angle: this.switchAngle,
      label: 'flipper',
      friction: 0.02,
      chamfer: { radius: 5 },
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
    });
    this.add(this.flipper);
    // Express chute on the left, scenic route through the pinball bay on the right.
    this.wall({ x: 205, y: 2815 }, { x: 205, y: 3110 }, 12, 'wood');
    this.wall({ x: 300, y: 2810 }, { x: 640, y: 2850 }, 16, 'wood');
    this.wall({ x: 585, y: 2868 }, { x: 585, y: 3068 }, 12, 'brass');
    for (const b of g.bumpers) {
      this.add(
        Bodies.circle(b.x, b.y, 18, {
          isStatic: true,
          label: 'bumper',
          restitution: 1,
          collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
        }),
      );
    }
    this.wall({ x: 955, y: 3095 }, { x: SC_END, y: 3125 }, 16, 'wood');
    this.wall({ x: 40, y: 3175 }, { x: 900, y: 3261 }, 16, 'wood');

    // Zigzag tower with trapdoor shortcuts.
    for (const z of g.zig) {
      if (!('door' in z) || !z.door) {
        this.wall(z.a, z.b, 16, 'wood');
        continue;
      }
      const yAt = (x: number) => lerp(z.a.y, z.b.y, (x - z.a.x) / (z.b.x - z.a.x));
      const { from, to } = z.door;
      this.wall(z.a, { x: from, y: yAt(from) }, 16, 'wood');
      this.wall({ x: to, y: yAt(to) }, z.b, 16, 'wood');
      const len = Math.hypot(from - to, yAt(from) - yAt(to));
      const closed = Math.atan2(yAt(to) - yAt(from), to - from);
      const body = this.doorBody(from, yAt(from), len, closed);
      this.doors.push({ hx: from, hy: yAt(from), len, closed, open: Math.PI / 2, angle: closed, body, phase: 'closed', timer: range(r, 400, 3000) });
    }

    // Last-chance lock: a basin with a trapdoor floor.
    const lk = g.lock;
    this.wall({ x: lk.xl - 10, y: 3885 }, { x: lk.xl - 10, y: 3970 }, 12, 'brass');
    const lClosed = Math.atan2(lk.yr - lk.y, lk.xr - lk.xl);
    this.lockDoor = { hx: lk.xl, hy: lk.y, len: Math.hypot(lk.xr - lk.xl, lk.yr - lk.y), closed: lClosed, open: Math.PI / 2, angle: lClosed, body: this.doorBody(lk.xl, lk.y, Math.hypot(lk.xr - lk.xl, lk.yr - lk.y), lClosed) };

    // Plinko board.
    const pk = g.plinko;
    for (let row = 0; row < pk.rows; row++) {
      const y = pk.y0 + row * pk.dy;
      const odd = row % 2 === 1;
      const count = 10;
      for (let k = 0; k < count; k++) {
        const x = pk.x0 + (odd ? pk.dx / 2 : 0) + k * pk.dx + range(r, -3, 3);
        this.pegs.push({ x, y });
        this.add(
          Bodies.circle(x, y, 7, {
            isStatic: true,
            label: 'brass',
            restitution: 0.5,
            friction: 0.01,
            collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
          }),
        );
      }
    }
    this.wall({ x: 270, y: 4000 }, { x: 270, y: 4465 }, 12, 'wood');
    // The home straight and the finish tray.
    this.wall(g.final.a, g.final.b, 16, 'wood');
  }

  private buildContraptions(): void {
    const g = GEOM;
    const r = this.rng;

    // Start gate.
    this.gate = Bodies.rectangle(g.gate.x, g.gate.yClosed, 12, g.gate.h, {
      isStatic: true,
      label: 'wood',
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
    });
    this.add(this.gate);

    // Domino shelf: dominoes only collide with the shelf and each other.
    this.add(
      Bodies.rectangle((g.shelf.a.x + g.shelf.b.x) / 2, g.shelf.a.y, g.shelf.b.x - g.shelf.a.x, 10, {
        isStatic: true,
        label: 'shelf',
        friction: 0.6,
        collisionFilter: { category: CAT_DECOR, mask: CAT_DECOR },
      }),
    );
    this.segments.push({ a: g.shelf.a, b: g.shelf.b, t: 10, kind: 'shelf' });
    for (let i = 0; i < 9; i++) {
      const body = Bodies.rectangle(360 + i * 28, g.shelf.a.y - 5 - 24, 8, 48, {
        density: 0.002,
        friction: 0.5,
        frictionAir: 0.01,
        restitution: 0.05,
        label: 'domino',
        collisionFilter: { category: CAT_DECOR, mask: CAT_DECOR },
      });
      this.dominoes.push({ body });
      this.add(body);
    }

    // Seesaw on a pivot.
    const s = g.seesaw;
    this.seesaw = Bodies.rectangle(s.x, s.y, s.len, 14, {
      density: 0.003,
      friction: 0.05,
      frictionAir: 0.02,
      restitution: 0.2,
      label: 'seesaw',
      angle: (r() < 0.5 ? -1 : 1) * s.maxTilt,
      collisionFilter: { category: CAT_PART, mask: CAT_MARBLE },
    });
    this.add(this.seesaw);
    Composite.add(this.engine.world, Constraint.create({ pointA: { x: s.x, y: s.y }, bodyB: this.seesaw, pointB: { x: 0, y: 0 }, length: 0, stiffness: 1 }));

    // Trampoline.
    const t = g.trampoline;
    this.trampoline = Bodies.rectangle(t.x, t.y, t.w, 12, {
      isStatic: true,
      angle: t.angle,
      label: 'trampoline',
      restitution: 0.9,
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
    });
    this.add(this.trampoline);

    // Spinning paddle wheel (kinematic).
    const w = g.wheel;
    const parts: MBody[] = [Bodies.circle(w.x, w.y, 18, { label: 'wheel' })];
    const paddles = 5;
    for (let i = 0; i < paddles; i++) {
      const a = (i / paddles) * Math.PI * 2;
      const len = w.r - 14;
      parts.push(
        Bodies.rectangle(w.x + Math.cos(a) * (14 + len / 2), w.y + Math.sin(a) * (14 + len / 2), len, 10, {
          angle: a,
          label: 'wheel',
          chamfer: { radius: 4 },
        }),
      );
    }
    this.wheel = Body.create({
      parts,
      isStatic: true,
      label: 'wheel',
      friction: 0.4,
      restitution: 0.2,
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
    });
    for (const p of this.wheel.parts) p.collisionFilter = { category: CAT_WALL, mask: CAT_MARBLE, group: 0 };
    this.add(this.wheel);

    // Conveyor belt.
    const b = g.belt;
    this.belt = Bodies.rectangle((b.x1 + b.x2) / 2, b.y, b.x2 - b.x1, b.h, {
      isStatic: true,
      label: 'belt',
      friction: 0.3,
      restitution: 0.1,
      chamfer: { radius: 8 },
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
    });
    this.add(this.belt);
    const bg = g.beltGate;
    this.beltGate = Bodies.rectangle(bg.x, bg.yOpen, 10, bg.h, {
      isStatic: true,
      label: 'brass',
      collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
    });
    this.add(this.beltGate);

    // Bucket on a counterweight.
    const k = g.bucket;
    const opt: IBodyDefinition = { isStatic: true, label: 'bucket', friction: 0.05, restitution: 0.1, collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE } };
    this.bucketParts = {
      left: Bodies.rectangle(k.xl, k.yTop + k.depth / 2, 8, k.depth, opt),
      right: Bodies.rectangle(k.xr, k.yTop + k.depth / 2, 8, k.depth, opt),
      floor: Bodies.rectangle((k.xl + k.xr) / 2, k.yTop + k.depth, k.xr - k.xl, 8, opt),
    };
    this.add([this.bucketParts.left, this.bucketParts.right, this.bucketParts.floor]);

    // Toy train (kinematic), drives right to left along its track.
    this.train = Bodies.rectangle(this.trainX, trackSurfaceY(this.trainX) - TRAIN_H / 2 - 1, TRAIN_W, TRAIN_H, {
      isStatic: true,
      label: 'train',
      friction: 0.5,
      restitution: 0.1,
      chamfer: { radius: [12, 4, 4, 4] },
      collisionFilter: { category: CAT_PART, mask: CAT_MARBLE },
    });
    this.add(this.train);
  }

  private buildPieces(): void {
    for (const p of this.pieces) {
      let body: MBody;
      if (p.kind === 'ramp') {
        body = Bodies.rectangle(p.x, p.y, 150, 14, {
          isStatic: true,
          angle: p.angle,
          label: 'wood',
          friction: 0.02,
          restitution: 0.25,
          chamfer: { radius: 6 },
          collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
        });
      } else if (p.kind === 'bumper') {
        body = Bodies.circle(p.x, p.y, 22, {
          isStatic: true,
          label: 'bumper',
          restitution: 1,
          collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
        });
      } else {
        // Fans push with air rather than a solid body; this small hub is solid.
        body = Bodies.circle(p.x, p.y, 16, {
          isStatic: true,
          label: 'fan',
          collisionFilter: { category: CAT_WALL, mask: CAT_MARBLE },
        });
      }
      this.pieceBodies.push(body);
      this.add(body);
    }
  }

  private buildMarbles(count: number): void {
    const r = this.rng;
    const roster = shuffle(r, MARBLE_ROSTER).slice(0, count);
    const numbers = shuffle(r, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);
    const order = shuffle(
      r,
      roster.map((_, i) => i),
    );
    const { a, b } = GEOM.ramp1;
    roster.forEach((m, i) => {
      const slot = order.indexOf(i);
      const x = GEOM.gate.x - 8 - MARBLE_R - 1 - slot * (MARBLE_R * 2 + 2);
      const y = lerp(a.y, b.y, (x - a.x) / (b.x - a.x)) - 8.2 - MARBLE_R;
      const body = Bodies.circle(x, y, MARBLE_R, {
        label: 'marble',
        density: 0.004,
        restitution: range(r, 0.3, 0.42),
        // matter-js friction makes slow balls stick on slopes, so marbles glide; the renderer spins them.
        friction: 0,
        frictionStatic: 0,
        frictionAir: range(r, 0.0055, 0.0065),
        collisionFilter: { category: CAT_MARBLE, mask: CAT_WALL | CAT_MARBLE | CAT_PART },
      });
      body.plugin = { marble: i };
      this.add(body);
      this.marbles.push({
        index: i,
        name: m.name,
        number: numbers[i] ?? i + 1,
        color: m.color,
        body,
        progress: 0,
        seg: 0,
        finished: false,
        finishTime: 0,
        place: 0,
        lane: null,
        route: null,
        merged: false,
        triggered: [],
        bestProgress: 0,
        bestAt: 0,
        nudges: 0,
        nudgedAt: 0,
        anchor: { x, y },
        anchorAt: 0,
        trail: [],
        prevX: x,
      });
    });
    for (const m of this.marbles) this.measure(m);
  }

  // ---------------------------------------------------------------- running

  start(): void {
    if (this.state !== 'ready') return;
    this.state = 'running';
    this.gateOpenAt = 0;
    // matter-js lets a ball that starts exactly at rest on a slope creep; a small push gets them rolling.
    for (const m of this.marbles) Body.setVelocity(m.body, { x: 0.9, y: 0.17 });
    this.events.push({ type: 'gate' });
  }

  /** Advances the race by one fixed physics step. */
  step(): void {
    if (this.state === 'ready') return;
    const dt = STEP_MS;
    this.updateKinematics(dt);
    this.applyFields();
    Engine.update(this.engine, dt);
    this.time += dt;
    this.steps++;
    this.afterStep(dt);
  }

  private updateKinematics(dt: number): void {
    const g = GEOM;
    // Gate lifts.
    if (this.gateOpenAt >= 0) {
      const t = (this.time - this.gateOpenAt) / 300;
      this.gateY = lerp(g.gate.yClosed, g.gate.yOpen, ease(t));
      Body.setPosition(this.gate, { x: g.gate.x, y: this.gateY }, true);
    }

    // Seesaw: a spring pulls it back to level, stops limit the tilt.
    const s = this.seesaw;
    Body.setAngularVelocity(s, s.angularVelocity - s.angle * 0.0035 * K);
    if (Math.abs(s.angle) > g.seesaw.maxTilt) {
      Body.setAngle(s, Math.sign(s.angle) * g.seesaw.maxTilt);
      Body.setAngularVelocity(s, -s.angularVelocity * 0.2);
    }

    // Wheel and gears.
    this.wheelAngle += this.wheelOmega * K;
    Body.setAngle(this.wheel, this.wheelAngle, true);
    for (const gear of this.gears) {
      gear.angle += gear.omega * K;
      Body.setAngle(gear.body, gear.angle, true);
    }

    this.beltOffset = (this.beltOffset + this.beltSpeed * K) % 1000;
    this.trampolineSquash *= 0.9;

    this.updateBucket(dt);
    this.updateTrain(dt);
    this.updateLower(dt);
    this.bellSwing *= 0.985;
  }

  private inBox(m: Marble, x0: number, x1: number, y0: number, y1: number): boolean {
    const p = m.body.position;
    return !m.finished && p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1;
  }

  private inBasin(m: Marble): boolean {
    return this.inBox(m, GEOM.lock.xl - 5, 958, GEOM.lock.y - 87, GEOM.lock.y);
  }

  private updateLower(dt: number): void {
    const r = this.rng;
    // Drawbridge.
    const b = this.bridge;
    this.bridgeTimer -= dt;
    switch (this.bridgePhase) {
      case 'down':
        if (this.bridgeTimer <= 0 && !this.marbles.some((m) => this.inBox(m, 425, 548, 2550, 2660))) {
          this.bridgePhase = 'raising';
          this.bridgeTimer = 450;
          this.bridgeTwisted = false;
        }
        break;
      case 'raising':
        this.setDoor(b, lerp(b.closed, b.open, ease(1 - this.bridgeTimer / 450)));
        if (this.bridgeTimer <= 0) {
          this.bridgePhase = 'up';
          this.bridgeTimer = range(r, 2600, 3800);
        }
        break;
      case 'up':
        if (this.bridgeTimer <= 0) {
          this.bridgePhase = 'lowering';
          this.bridgeTimer = 450;
        }
        break;
      case 'lowering':
        this.setDoor(b, lerp(b.open, b.closed, ease(1 - this.bridgeTimer / 450)));
        if (this.bridgeTimer <= 0) {
          this.bridgePhase = 'down';
          this.bridgeTimer = range(r, 2200, 3200);
        }
        break;
    }
    if (this.bridgePhase === 'up' && !this.bridgeTwisted) {
      const held = this.marbles.filter((m) => this.inBox(m, 545, 700, 2540, 2625));
      const leader = held.find((m) => m.index === this.leaderIndex);
      if (leader) {
        this.bridgeTwisted = true;
        this.twist('drawbridge', leader);
      }
    }

    // Flip-flop switch.
    const target = this.switchState === 'express' ? -GEOM.switchPivot.tilt : GEOM.switchPivot.tilt;
    this.switchAngle += clamp(target - this.switchAngle, -0.012 * dt, 0.012 * dt);
    Body.setAngle(this.flipper, this.switchAngle, true);
    Body.setPosition(this.flipper, { x: GEOM.switchPivot.x, y: GEOM.switchPivot.y }, true);

    // Trapdoors.
    for (const d of this.doors) {
      d.timer -= dt;
      if (d.phase === 'closed' && d.timer <= 0) {
        d.phase = 'opening';
        d.timer = 150;
      } else if (d.phase === 'opening') {
        this.setDoor(d, lerp(d.closed, d.open, ease(1 - d.timer / 150)));
        if (d.timer <= 0) {
          d.phase = 'open';
          d.timer = range(r, 700, 1100);
        }
      } else if (d.phase === 'open' && d.timer <= 0) {
        d.phase = 'closing';
        d.timer = 250;
      } else if (d.phase === 'closing') {
        this.setDoor(d, lerp(d.open, d.closed, ease(1 - d.timer / 250)));
        if (d.timer <= 0) {
          d.phase = 'closed';
          d.timer = range(r, 2200, 3600);
        }
      }
    }

    // Last-chance lock.
    const lk = this.lockDoor;
    this.lockTimer -= dt;
    if (this.lockPhase === 'closed') {
      const waiting = this.marbles.filter((m) => this.inBasin(m));
      if (waiting.length > 0) {
        if (this.lockFirstAt < 0) {
          this.lockFirstAt = this.time;
          const first = waiting[0] as Marble;
          this.trigger('lock', first);
          if (this.lockCycles === 0) this.twist('lock', this.marbles.find((m) => m.index === this.leaderIndex && this.inBasin(m)) ?? first);
        }
        const remaining = this.marbles.filter((m) => !m.finished && m.body.position.y < GEOM.lock.y + 4).length;
        const need = this.lockCycles === 0 ? Math.max(2, Math.ceil(remaining * 0.5)) : remaining;
        const wait = this.lockCycles === 0 ? 9000 : 3500;
        // Wait until the queue has stopped rolling before tipping.
        const settled = waiting.every((m) => m.body.speed < 1.2);
        if ((waiting.length >= need && settled) || this.time - this.lockFirstAt > wait) {
          this.lockPhase = 'open';
          this.lockTimer = 1200;
          this.twist('lockOpen', waiting[0] as Marble, waiting.length);
        }
      }
    } else if (this.lockPhase === 'open') {
      this.setDoor(lk, Math.min(lk.open, lk.angle + dt * 0.005));
      // Close only once nothing is above or below the door any more.
      const clear = !this.marbles.some((m) => this.inBox(m, GEOM.lock.xl - 5, 958, GEOM.lock.y - 160, GEOM.lock.y + 270));
      if (this.lockTimer <= 0 && clear) {
        this.lockPhase = 'closing';
      }
    } else {
      const a = Math.max(lk.closed, lk.angle - dt * 0.004);
      this.setDoor(lk, a);
      if (a <= lk.closed) {
        this.lockPhase = 'closed';
        this.lockFirstAt = -1;
        this.lockCycles++;
      }
    }
  }

  private twist(kind: TwistKind, m: Marble, count?: number): void {
    this.twists++;
    this.events.push({ type: 'twist', kind, marble: m.index, x: m.body.position.x, y: m.body.position.y, count });
  }

  private marbleInBucket(m: Marble): boolean {
    const k = GEOM.bucket;
    const p = m.body.position;
    return p.x > k.xl && p.x < k.xr && p.y > this.bucketY - 6 && p.y < this.bucketY + k.depth;
  }

  private updateBucket(dt: number): void {
    const k = GEOM.bucket;
    this.bucketTimer += dt;
    const speed = (k.yBottom - k.yTop) / 650; // px per ms
    switch (this.bucketPhase) {
      case 'waiting': {
        const loaded = this.marbles.some((m) => this.marbleInBucket(m));
        if (loaded) {
          this.bucketPhase = 'loaded';
          this.bucketTimer = 0;
        }
        break;
      }
      case 'loaded':
        if (this.bucketTimer > 260) {
          this.bucketPhase = 'down';
          this.bucketTimer = 0;
          const first = this.marbles.find((m) => this.marbleInBucket(m));
          if (first) this.trigger('bucket', first);
        }
        break;
      case 'down':
        this.bucketY = Math.min(k.yBottom, this.bucketY + speed * dt);
        if (this.bucketY >= k.yBottom) {
          this.bucketPhase = 'open';
          this.bucketTimer = 0;
        }
        break;
      case 'open':
        this.floorAngle = Math.min(Math.PI / 2, this.floorAngle + dt / 90);
        if (this.bucketTimer > 650 && !this.marbles.some((m) => this.marbleInBucket(m))) {
          this.bucketPhase = 'up';
          this.bucketTimer = 0;
        }
        break;
      case 'up':
        this.floorAngle = Math.max(0, this.floorAngle - dt / 90);
        if (this.floorAngle <= 0) this.bucketY = Math.max(k.yTop, this.bucketY - speed * dt);
        if (this.bucketY <= k.yTop) {
          this.bucketPhase = 'waiting';
          this.bucketTimer = 0;
        }
        break;
    }
    const gateTarget = this.bucketPhase === 'waiting' ? GEOM.beltGate.yOpen : GEOM.beltGate.yClosed;
    this.beltGateY += clamp(gateTarget - this.beltGateY, -dt * 0.4, dt * 0.4);
    Body.setPosition(this.beltGate, { x: GEOM.beltGate.x, y: this.beltGateY }, true);

    const { left, right, floor } = this.bucketParts;
    Body.setPosition(left, { x: k.xl, y: this.bucketY + k.depth / 2 }, true);
    Body.setPosition(right, { x: k.xr, y: this.bucketY + k.depth / 2 }, true);
    // The floor is a trapdoor hinged at its left end.
    const half = (k.xr - k.xl) / 2;
    const hx = k.xl;
    const hy = this.bucketY + k.depth;
    Body.setPosition(floor, { x: hx + Math.cos(this.floorAngle) * half, y: hy + Math.sin(this.floorAngle) * half }, true);
    Body.setAngle(floor, this.floorAngle, true);
  }

  private updateTrain(dt: number): void {
    if (this.trainWait > 0) {
      this.trainWait -= dt;
      if (this.trainWait <= 0) this.trainX = 1060;
      return;
    }
    this.trainX -= this.trainSpeed * K;
    if (this.trainX < -90) {
      this.trainWait = 700;
    }
    const { a, b } = GEOM.track;
    const angle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI;
    const x = this.trainX;
    const y = trackSurfaceY(Math.max(x, GEOM.track.b.x)) - TRAIN_H / 2 - 1;
    Body.setPosition(this.train, { x, y }, true);
    Body.setAngle(this.train, angle - Math.PI, false);
    this.tootCooldown -= dt;
  }

  private applyFields(): void {
    // Fans blow on marbles in front of them.
    let flow = 0;
    this.pieces.forEach((p) => {
      if (p.kind !== 'fan') return;
      const dir = { x: Math.cos(p.angle), y: Math.sin(p.angle) };
      for (const m of this.marbles) {
        const dx = m.body.position.x - p.x;
        const dy = m.body.position.y - p.y;
        const along = dx * dir.x + dy * dir.y;
        const side = Math.abs(-dx * dir.y + dy * dir.x);
        if (along > 0 && along < 230 && side < 46) {
          const f = 0.0011 * m.body.mass * (1 - along / 260);
          Body.applyForce(m.body, m.body.position, { x: dir.x * f, y: dir.y * f });
          flow++;
        }
      }
    });
    this.fanFlow = flow;
  }

  private onCollisions(pairs: Pair[], starting: boolean): void {
    for (const pair of pairs) {
      const a = pair.bodyA.parent ?? pair.bodyA;
      const b = pair.bodyB.parent ?? pair.bodyB;
      const ma = a.label === 'marble' ? a : null;
      const mb = b.label === 'marble' ? b : null;
      if (!ma && !mb) {
        if (starting && (a.label === 'domino' || b.label === 'domino')) {
          const d = a.label === 'domino' ? a : b;
          if (Math.abs(d.angularVelocity) > 0.02) this.events.push({ type: 'domino', x: d.position.x, y: d.position.y });
        }
        continue;
      }
      if (ma && mb) {
        if (starting) {
          const rel = Math.hypot(ma.velocity.x - mb.velocity.x, ma.velocity.y - mb.velocity.y);
          if (rel > 1.5) this.events.push({ type: 'hit', strength: rel, x: ma.position.x, y: ma.position.y, kind: 'marble' });
        }
        continue;
      }
      const mbody = (ma ?? mb) as MBody;
      const other = ma ? b : a;
      const marble = this.marbles[mbody.plugin.marble as number];
      if (!marble) continue;
      this.onMarbleTouch(marble, other, starting);
    }
  }

  private onMarbleTouch(m: Marble, other: MBody, starting: boolean): void {
    const v = m.body.velocity;
    switch (other.label) {
      case 'seesaw':
        if (starting) this.trigger('seesaw', m);
        break;
      case 'trampoline':
        if (starting) {
          const jitter = range(this.rng, -0.3, 0.3);
          Body.setVelocity(m.body, { x: 2.7 + jitter, y: -9.2 + range(this.rng, -0.3, 0.3) });
          this.trampolineSquash = 1;
          this.events.push({ type: 'boing', x: m.body.position.x, y: m.body.position.y });
          if (!m.lane) m.lane = 'trampoline';
          this.trigger('trampoline', m);
        }
        break;
      case 'wheel':
        if (starting) {
          if (!m.lane) m.lane = 'wheel';
          this.trigger('wheel', m);
        }
        break;
      case 'belt': {
        const target = this.beltSpeed;
        Body.setVelocity(m.body, { x: v.x + (target - v.x) * 0.25, y: v.y });
        if (starting) this.trigger('conveyor', m);
        break;
      }
      case 'train':
        if (starting) {
          this.trigger('train', m);
          if (this.tootCooldown <= 0) {
            this.events.push({ type: 'toot', x: other.position.x, y: other.position.y });
            this.tootCooldown = 1500;
          }
        }
        break;
      case 'xylo':
        if (starting) {
          this.trigger('xylophone', m);
          if (m.body.speed > 0.8) this.events.push({ type: 'note', k: (other.plugin.note as number) ?? 0, x: m.body.position.x, y: m.body.position.y });
        }
        break;
      case 'bumper':
        if (starting) {
          const dx = m.body.position.x - other.position.x;
          const dy = m.body.position.y - other.position.y;
          const d = Math.hypot(dx, dy) || 1;
          Body.setVelocity(m.body, { x: (dx / d) * 8, y: (dy / d) * 8 });
          this.events.push({ type: 'boing', x: m.body.position.x, y: m.body.position.y });
        }
        break;
      default:
        if (starting) {
          const speed = Math.hypot(v.x, v.y);
          if (speed > 2) {
            const kind = other.label === 'brass' || other.label === 'gear' || other.label === 'bucket' ? 'brass' : 'wood';
            this.events.push({ type: 'hit', strength: speed, x: m.body.position.x, y: m.body.position.y, kind });
          }
        }
    }
  }

  trigger(id: ContraptionId, m: Marble): void {
    if (!m.triggered.includes(id)) m.triggered.push(id);
    if (this.triggered.has(id)) return;
    this.triggered.set(id, { marble: m.index, time: this.time });
    this.events.push({ type: 'trigger', id, marble: m.index, x: m.body.position.x, y: m.body.position.y });
  }

  private measure(m: Marble): void {
    const p = m.body.position;
    if (m.route === 'scenic' && !m.merged) {
      if (p.y > 3165) {
        m.merged = true;
      } else {
        // Measure along the scenic route, scaled onto the switch segment.
        let best = Infinity;
        let along = 0;
        for (let i = 0; i < SCENIC.length - 1; i++) {
          const a = SCENIC[i] as Vec;
          const b = SCENIC[i + 1] as Vec;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const l2 = dx * dx + dy * dy;
          const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
          const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
          if (d < best) {
            best = d;
            along = (SCENIC_LEN[i] as number) + Math.sqrt(l2) * t;
          }
        }
        m.seg = SWITCH_SEG;
        const a = PATH[SWITCH_SEG] as Vec;
        const b = PATH[SWITCH_SEG + 1] as Vec;
        m.progress = (PATH_LEN[SWITCH_SEG] as number) + Math.hypot(b.x - a.x, b.y - a.y) * (along / SCENIC_TOTAL);
        return;
      }
    }
    let best = m.seg;
    let bestD = Infinity;
    let bestT = 0;
    const lo = Math.max(0, m.seg - 1);
    const hi = Math.min(PATH.length - 2, m.seg + 2);
    for (let i = lo; i <= hi; i++) {
      const a = PATH[i] as Vec;
      const b = PATH[i + 1] as Vec;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
      const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
      // Small bias towards staying on the current segment avoids flicker at corners.
      const score = d + (i < m.seg ? 30 : 0);
      if (score < bestD) {
        bestD = score;
        best = i;
        bestT = t;
      }
    }
    m.seg = best;
    const a = PATH[best] as Vec;
    const b = PATH[best + 1] as Vec;
    m.progress = (PATH_LEN[best] as number) + Math.hypot(b.x - a.x, b.y - a.y) * bestT;
  }

  private waitingAtGate(m: Marble): boolean {
    const p = m.body.position;
    const onBelt = p.x > 552 && p.x < 870 && p.y > 1060 && p.y < 1135;
    const atBridge = this.bridgePhase !== 'down' && p.x > 540 && p.x < 720 && p.y > 2540 && p.y < 2630;
    const atLock = this.lockPhase === 'closed' && this.inBasin(m);
    return onBelt || atBridge || atLock || this.marbleInBucket(m) || (this.bucketPhase !== 'waiting' && p.y > 1050 && p.y < 1135);
  }

  private afterStep(dt: number): void {
    // Funnel trigger: the first marble through the neck.
    for (const m of this.marbles) {
      const p = m.body.position;
      if (!this.triggered.has('funnel') && p.y > 1040 && p.y < 1100 && p.x > 600 && p.x < 700) this.trigger('funnel', m);
      if (!this.triggered.has('dominoes') && p.x > 336 && p.y < 320) {
        this.trigger('dominoes', m);
        const first = this.dominoes[0];
        if (first) {
          Body.setAngularVelocity(first.body, 0.09);
          Body.setVelocity(first.body, { x: 1.2, y: 0 });
        }
      }
      if (p.y > 1040 && p.y < 1100 && p.x > 600 && p.x < 700 && !m.triggered.includes('funnel')) m.triggered.push('funnel');
      if (p.x > 336 && p.y < 320 && !m.triggered.includes('dominoes')) m.triggered.push('dominoes');
    }

    this.afterStepLower();

    for (const m of this.marbles) {
      const p = m.body.position;
      if (this.steps % 3 === 0) {
        m.trail.push({ x: p.x, y: p.y });
        if (m.trail.length > 10) m.trail.shift();
      }
      if (m.finished) {
        m.prevX = p.x;
        continue;
      }
      this.measure(m);

      // Finish line.
      if (p.y > FINISH_Y && p.x < FINISH_X && m.prevX >= FINISH_X) {
        const frac = clamp((m.prevX - FINISH_X) / Math.max(0.001, m.prevX - p.x), 0, 1);
        m.finished = true;
        m.finishTime = this.time - dt + dt * frac;
        m.progress = TRACK_LENGTH;
        this.finishOrder.push(m.index);
        m.place = this.finishOrder.length;
        if (!m.triggered.includes('bell')) m.triggered.push('bell');
        this.bellSwing = 1;
        this.bellRings++;
        if (m.place === 1) this.trigger('bell', m);
        this.events.push({ type: 'finish', marble: m.index, place: m.place, time: m.finishTime });
      }
      m.prevX = p.x;

      // Anti-jam: a factory elf gives a stuck marble a gentle nudge.
      if (m.progress > m.bestProgress + 4) {
        m.bestProgress = m.progress;
        m.bestAt = this.time;
      } else if (this.waitingAtGate(m)) {
        m.bestAt = this.time;
      }
      const outside = p.x < 30 || p.x > 970 || p.y > WORLD_H || p.y < -150;
      const stuckFor = this.time - m.bestAt;
      if (outside || stuckFor > 6500) {
        this.rescue(m);
      } else if (Math.hypot(p.x - m.anchor.x, p.y - m.anchor.y) > 24 || this.waitingAtGate(m)) {
        m.anchor = { x: p.x, y: p.y };
        m.anchorAt = this.time;
      } else if (stuckFor > 2000 && this.time - m.anchorAt > 1500 && this.time - m.nudgedAt > 1200) {
        const next = PATH[Math.min(PATH.length - 1, m.seg + 1)] as Vec;
        const dx = next.x - p.x;
        const d = Math.abs(dx) || 1;
        Body.setVelocity(m.body, { x: (dx / d) * 2.5 + range(this.rng, -1, 1), y: -4 });
        m.nudgedAt = this.time;
        m.nudges++;
        this.events.push({ type: 'nudge', marble: m.index, x: p.x, y: p.y });
      }
    }

    if (!this.dominoesDone && this.dominoes.length > 0) {
      const last = this.dominoes[this.dominoes.length - 1];
      if (last && Math.abs(last.body.angle) > 1.2) this.dominoesDone = true;
    }

    if (this.state === 'running' && this.marbles.every((m) => m.finished)) this.state = 'finished';
    // Safety: nobody waits forever.
    if (this.state === 'running' && this.time > 120000) {
      for (const m of this.marbles) if (!m.finished) this.rescue(m);
    }
  }

  private afterStepLower(): void {
    if (this.steps % 6 === 0 && this.state === 'running') {
      const l = this.leader();
      if (l.index !== this.leaderIndex) {
        if (this.leaderIndex >= 0 && this.time > 4000 && !l.finished) {
          this.leadChanges++;
          this.events.push({ type: 'twist', kind: 'lead', marble: l.index, x: l.body.position.x, y: l.body.position.y });
        }
        this.leaderIndex = l.index;
      }
    }
    for (const m of this.marbles) {
      if (m.finished) continue;
      const p = m.body.position;
      if (!this.triggered.has('drawbridge') && p.x < 700 && p.y > 2540 && p.y < 2640) this.trigger('drawbridge', m);
      // Which way did the switch send this marble?
      if (m.route === null && p.y > 2790 && p.y < 3180) {
        const route = p.x < 205 ? 'express' : p.x > 280 ? 'scenic' : null;
        if (route) {
          m.route = route;
          if (route === 'express') m.merged = true;
          this.switchCount++;
          this.switchState = this.switchState === 'express' ? 'scenic' : 'express';
          this.trigger('switch', m);
          if (route === 'scenic' && m.index === this.leaderIndex) this.twist('switch', m);
        }
      }
      // Trapdoor shortcuts.
      this.doors.forEach((d, i) => {
        const key = `${m.index}-${i}`;
        if (this.fellThrough.has(key)) return;
        if (p.x < d.hx + 4 && p.x > d.hx - d.len - 4 && p.y > d.hy + 18 && p.y < d.hy + 70) {
          this.fellThrough.add(key);
          this.trigger('trapdoor', m);
          this.twist('trapdoor', m);
        }
      });
      if (!this.triggered.has('trapdoor') && m.seg >= 26) this.trigger('trapdoor', m);
      if (!this.triggered.has('plinko') && p.y > GEOM.plinko.y0 - 10 && p.x > 275 && p.y < GEOM.final.a.y) this.trigger('plinko', m);
    }
  }

  private rescue(m: Marble): void {
    const idx = Math.min(PATH.length - 2, m.seg + 1);
    const target = PATH[idx] as Vec;
    Body.setPosition(m.body, { x: target.x, y: target.y - 30 });
    Body.setVelocity(m.body, { x: 0, y: 0 });
    m.seg = idx;
    m.bestAt = this.time;
    m.prevX = target.x;
    m.trail = [];
    m.nudges++;
    this.events.push({ type: 'nudge', marble: m.index, x: target.x, y: target.y });
  }

  // ---------------------------------------------------------------- queries

  /** Marbles in race order: finished ones by place, then by distance travelled. */
  standings(): Marble[] {
    return this.marbles.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  leader(): Marble {
    return this.standings()[0] as Marble;
  }

  trainPose(): { x: number; y: number; angle: number; visible: boolean } {
    return { x: this.train.position.x, y: this.train.position.y, angle: this.train.angle, visible: this.trainWait <= 0 };
  }

  drain(): RaceEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  dispose(): void {
    Composite.remove(this.engine.world, Composite.allBodies(this.engine.world));
    Engine.clear(this.engine);
  }
}

export function pathPoint(progress: number): Vec {
  for (let i = 1; i < PATH.length; i++) {
    const l = PATH_LEN[i] as number;
    if (progress <= l) {
      const a = PATH[i - 1] as Vec;
      const b = PATH[i] as Vec;
      const l0 = PATH_LEN[i - 1] as number;
      const t = (progress - l0) / (l - l0 || 1);
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
    }
  }
  return PATH[PATH.length - 1] as Vec;
}

export { trackSurfaceY, TRAIN_W, TRAIN_H };
export type { Vector };
