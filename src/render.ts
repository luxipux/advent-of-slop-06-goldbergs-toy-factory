// Draws the factory on a 2D canvas: warm wood, brass, pastel paint, turning gears.
import { GEOM, MARBLE_R, WORLD_H, WORLD_W, FINISH_X, FINISH_Y, TRAIN_W, TRAIN_H, CONTRAPTIONS, type Race, type Segment, type Piece, type ContraptionId, type Vec, type PartId, type Door } from './world';
import type { Toy } from './toy';

export interface Camera {
  x: number; // world point at the centre of the view
  y: number;
  scale: number;
}

export interface Particle {
  kind: 'confetti' | 'puff' | 'spark' | 'note' | 'steam';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
}

export const PASTELS = ['#f5b5c8', '#a8e0c8', '#a9cdf0', '#f7e08b', '#cdb4e8', '#f8c79a'];
const WOOD_LIGHT = '#e3ad6c';
const WOOD = '#c98b4f';
const WOOD_DARK = '#8a5a2b';
const BRASS_LIGHT = '#f6dc8a';
const BRASS = '#d4a647';
const BRASS_DARK = '#9c7124';
const INK = '#4a3020';

interface BgGear {
  x: number;
  y: number;
  r: number;
  teeth: number;
  speed: number;
  color: string;
  depth: number;
}

type MachineKind = 'saw' | 'lathe' | 'press' | 'arm' | 'spray';

/** Each contraption's name plaque and the toymaking machine it switches on. */
const DECOR: Record<ContraptionId, { plaque: Vec; machine: (Vec & { kind: MachineKind }) | null }> = {
  dominoes: { plaque: { x: 476, y: 36 }, machine: { x: 850, y: 112, kind: 'saw' } },
  seesaw: { plaque: { x: 870, y: 262 }, machine: { x: 870, y: 336, kind: 'lathe' } },
  trampoline: { plaque: { x: 300, y: 640 }, machine: { x: 716, y: 664, kind: 'press' } },
  wheel: { plaque: { x: 880, y: 850 }, machine: { x: 716, y: 664, kind: 'press' } },
  funnel: { plaque: { x: 420, y: 1050 }, machine: { x: 430, y: 1152, kind: 'press' } },
  conveyor: { plaque: { x: 700, y: 1196 }, machine: { x: 620, y: 1288, kind: 'arm' } },
  bucket: { plaque: { x: 790, y: 1300 }, machine: { x: 770, y: 1405, kind: 'press' } },
  train: { plaque: { x: 600, y: 1470 }, machine: { x: 400, y: 1460, kind: 'spray' } },
  xylophone: { plaque: { x: 220, y: 2330 }, machine: { x: 200, y: 2442, kind: 'arm' } },
  drawbridge: { plaque: { x: 330, y: 2570 }, machine: { x: 770, y: 2725, kind: 'press' } },
  switch: { plaque: { x: 440, y: 2745 }, machine: { x: 400, y: 2965, kind: 'spray' } },
  trapdoor: { plaque: { x: 650, y: 3300 }, machine: { x: 600, y: 3452, kind: 'saw' } },
  lock: { plaque: { x: 480, y: 3880 }, machine: { x: 480, y: 3952, kind: 'press' } },
  plinko: { plaque: { x: 150, y: 4040 }, machine: { x: 150, y: 4132, kind: 'spray' } },
  bell: { plaque: { x: 150, y: 4215 }, machine: null },
};

const TUBE_L = 18;
const TUBE_R = 982;
const TUBE_FLOOR = WORLD_H - 46;
export const BENCH_IN = { x: 110, y: GEOM.bench.y - 160 };
const SHIP_SPEED = 1.5; // px per ms

interface Shipment {
  part: PartId;
  color: string;
  pts: Vec[];
  lens: number[];
  total: number;
  start: number;
  dur: number;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  dpr = 1;
  width = 0;
  height = 0;
  particles: Particle[] = [];
  private spin = new Map<number, number>();
  private gearSprites = new Map<string, HTMLCanvasElement>();
  private plankPattern: CanvasPattern | null = null;
  private bgGears: BgGear[] = [];
  highlight: number | null = null; // the marble you cheer for
  toy: Toy | null = null;
  private machineFired = new Map<string, number>();
  private shipments: Shipment[] = [];
  private noteHit = new Map<number, number>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.makePlanks();
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 44; i++) {
      const r = 30 + rnd() * 90;
      this.bgGears.push({
        x: rnd() * WORLD_W,
        y: rnd() * WORLD_H,
        r,
        teeth: Math.round(r / 7) + 6,
        speed: (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.5) * (40 / r),
        color: PASTELS[i % PASTELS.length] as string,
        depth: 0.55 + rnd() * 0.25,
      });
    }
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  toWorld(cam: Camera, sx: number, sy: number): Vec {
    return { x: cam.x + (sx - this.width / 2) / cam.scale, y: cam.y + (sy - this.height / 2) / cam.scale };
  }

  toScreen(cam: Camera, wx: number, wy: number): Vec {
    return { x: (wx - cam.x) * cam.scale + this.width / 2, y: (wy - cam.y) * cam.scale + this.height / 2 };
  }

  private makePlanks(): void {
    const c = document.createElement('canvas');
    c.width = 180;
    c.height = 240;
    const g = c.getContext('2d');
    if (!g) return;
    const tones = ['#f4dfb8', '#efd6aa', '#f2dbb2'];
    for (let i = 0; i < 3; i++) {
      g.fillStyle = tones[i] as string;
      g.fillRect(i * 60, 0, 60, 240);
      g.fillStyle = 'rgba(120,80,40,0.16)';
      g.fillRect(i * 60, 0, 2, 240);
      g.strokeStyle = 'rgba(150,100,50,0.10)';
      g.lineWidth = 1;
      for (let k = 0; k < 5; k++) {
        g.beginPath();
        const x0 = i * 60 + 10 + k * 10;
        g.moveTo(x0, 0);
        for (let y = 0; y <= 240; y += 20) g.lineTo(x0 + Math.sin((y + k * 37 + i * 50) / 30) * 2.5, y);
        g.stroke();
      }
      // A knot.
      g.fillStyle = 'rgba(140,90,40,0.18)';
      g.beginPath();
      g.ellipse(i * 60 + 30, 60 + i * 70, 5, 9, 0, 0, Math.PI * 2);
      g.fill();
      // Nail heads.
      g.fillStyle = 'rgba(110,80,50,0.35)';
      for (const y of [12, 228]) {
        g.beginPath();
        g.arc(i * 60 + 8, y, 1.6, 0, Math.PI * 2);
        g.arc(i * 60 + 52, y, 1.6, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Horizontal seam.
    g.fillStyle = 'rgba(120,80,40,0.14)';
    g.fillRect(0, 238, 180, 2);
    this.plankPattern = this.ctx.createPattern(c, 'repeat');
  }

  private gearSprite(r: number, teeth: number, color: string, alpha: number): HTMLCanvasElement {
    const key = `${r.toFixed(0)}-${teeth}-${color}-${alpha}`;
    const cached = this.gearSprites.get(key);
    if (cached) return cached;
    const size = Math.ceil(r * 2 + 16);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.translate(size / 2, size / 2);
    g.globalAlpha = alpha;
    gearPath(g, r, teeth);
    g.fillStyle = color;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(90,60,30,0.35)';
    g.stroke();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    g.fill();
    const holes = r > 50 ? 5 : 4;
    for (let i = 0; i < holes; i++) {
      const a = (i / holes) * Math.PI * 2;
      g.beginPath();
      g.arc(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * 0.16, 0, Math.PI * 2);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    g.beginPath();
    g.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(90,60,30,0.3)';
    g.stroke();
    this.gearSprites.set(key, c);
    return c;
  }

  draw(race: Race, cam: Camera, clock: number, showLabels: boolean, sandbox: boolean, hoverPiece: number): void {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Background: plank wall with a slow parallax.
    ctx.fillStyle = '#f2dcb3';
    ctx.fillRect(0, 0, W, H);
    if (this.plankPattern) {
      ctx.save();
      const px = -(cam.x * cam.scale * 0.6) % 180;
      const py = -(cam.y * cam.scale * 0.6) % 240;
      ctx.translate(px, py);
      ctx.fillStyle = this.plankPattern;
      ctx.fillRect(-180, -240, W + 360, H + 480);
      ctx.restore();
    }
    // Background gears.
    for (const g of this.bgGears) {
      const sx = (g.x - cam.x) * cam.scale * g.depth + W / 2;
      const sy = (g.y - cam.y) * cam.scale * g.depth + H / 2;
      const r = g.r * cam.scale * g.depth;
      if (sx < -r - 10 || sx > W + r + 10 || sy < -r - 10 || sy > H + r + 10) continue;
      const sprite = this.gearSprite(g.r, g.teeth, g.color, 0.32);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(clock * 0.001 * g.speed);
      const s = (cam.scale * g.depth * sprite.width) / 2;
      ctx.drawImage(sprite, -s, -s, s * 2, s * 2);
      ctx.restore();
    }
    // Warm vignette.
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(255,240,210,0)');
    vg.addColorStop(1, 'rgba(120,70,30,0.22)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    // World.
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.x, -cam.y);
    const view = {
      x0: cam.x - W / 2 / cam.scale - 60,
      x1: cam.x + W / 2 / cam.scale + 60,
      y0: cam.y - H / 2 / cam.scale - 120,
      y1: cam.y + H / 2 / cam.scale + 120,
    };
    const visible = (y0: number, y1: number) => y1 >= view.y0 && y0 <= view.y1;

    this.drawPipes(ctx, clock, visible);
    this.drawMachines(ctx, race, clock, visible);
    this.drawPlaques(ctx, race, clock, visible);
    if (visible(-200, 330)) this.drawStart(ctx, race);
    if (visible(0, 140)) this.drawDominoes(ctx, race);
    if (visible(380, 900)) this.drawSeesaw(ctx, race);
    if (visible(560, 820)) this.drawTrampoline(ctx, race);
    if (visible(560, 820)) this.drawWheel(ctx, race);
    if (visible(1000, 1200)) this.drawConveyor(ctx, race);
    if (visible(950, 1500)) this.drawBucket(ctx, race);
    for (const s of race.segments) {
      const y0 = Math.min(s.a.y, s.b.y) - 20;
      const y1 = Math.max(s.a.y, s.b.y) + 20;
      if (visible(y0, y1)) this.drawSegment(ctx, s);
    }
    if (visible(1450, 1650)) this.drawTrain(ctx, race, clock);
    if (visible(1840, 1980) || visible(4000, 4430)) this.drawGarden(ctx, race, visible);
    this.drawLower(ctx, race, clock, visible);
    if (visible(4150, WORLD_H)) this.drawFinish(ctx, race, clock);
    this.drawPieces(ctx, race.pieces, clock, sandbox, hoverPiece);
    this.drawMarbles(ctx, race, cam, showLabels, clock);
    this.drawParticles(ctx);
    this.drawFrame(ctx, visible);
    this.drawTubes(ctx, clock, visible);
    ctx.restore();
    this.drawCheerArrow(ctx, race, cam);

  }

  // ------------------------------------------------------------------ pieces of the factory

  private drawFrame(ctx: CanvasRenderingContext2D, visible: (a: number, b: number) => boolean): void {
    for (const x of [0, 960]) {
      const grad = ctx.createLinearGradient(x, 0, x + 40, 0);
      grad.addColorStop(0, WOOD_DARK);
      grad.addColorStop(0.35, WOOD);
      grad.addColorStop(0.7, WOOD_LIGHT);
      grad.addColorStop(1, WOOD_DARK);
      ctx.fillStyle = grad;
      ctx.fillRect(x, -400, 40, WORLD_H + 400);
      // Brass plates and bolts every so often.
      for (let y = 120; y < WORLD_H; y += 300) {
        if (!visible(y - 30, y + 30)) continue;
        ctx.fillStyle = BRASS;
        roundRect(ctx, x + 6, y - 22, 28, 44, 5);
        ctx.fill();
        ctx.fillStyle = BRASS_DARK;
        for (const dy of [-13, 13]) {
          ctx.beginPath();
          ctx.arc(x + 20, y + dy, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Floor.
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(0, WORLD_H - 30, WORLD_W, 300);
    ctx.fillStyle = WOOD;
    ctx.fillRect(0, WORLD_H - 30, WORLD_W, 10);
    // Train tunnels in the frame.
    if (visible(1480, 1620)) {
      for (const x of [0, 960]) {
        ctx.fillStyle = '#7a4a2a';
        roundRect(ctx, x - 6, 1500, 52, 72, 26);
        ctx.fill();
        ctx.fillStyle = '#2b1a10';
        roundRect(ctx, x + 2, 1510, 36, 64, 18);
        ctx.fill();
      }
    }
  }

  private drawPipes(ctx: CanvasRenderingContext2D, clock: number, visible: (a: number, b: number) => boolean): void {
    // Decorative brass pipes along the back wall.
    const pipes: Vec[][] = [
      [{ x: 60, y: 300 }, { x: 60, y: 520 }, { x: 200, y: 520 }, { x: 200, y: 980 }],
      [{ x: 940, y: 1250 }, { x: 990, y: 1250 }],
      [{ x: 90, y: 1200 }, { x: 90, y: 1460 }, { x: 330, y: 1460 }],
      [{ x: 480, y: 1900 }, { x: 480, y: 2030 }, { x: 620, y: 2030 }],
    ];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const p of pipes) {
      const ys = p.map((q) => q.y);
      if (!visible(Math.min(...ys), Math.max(...ys))) continue;
      ctx.beginPath();
      p.forEach((q, i) => (i === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
      ctx.strokeStyle = 'rgba(156,113,36,0.55)';
      ctx.lineWidth = 16;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(246,220,138,0.55)';
      ctx.lineWidth = 5;
      ctx.stroke();
      for (const q of p) {
        ctx.fillStyle = 'rgba(156,113,36,0.7)';
        ctx.beginPath();
        ctx.arc(q.x, q.y, 11, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // A pressure gauge with a wobbling needle.
    if (visible(560, 640)) {
      const gx = 200;
      const gy = 600;
      ctx.fillStyle = BRASS;
      ctx.beginPath();
      ctx.arc(gx, gy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff8e8';
      ctx.beginPath();
      ctx.arc(gx, gy, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e0566e';
      ctx.lineWidth = 2.5;
      const a = -2.2 + 1.2 + Math.sin(clock * 0.002) * 0.6;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(a) * 16, gy + Math.sin(a) * 16);
      ctx.stroke();
    }
  }

  private drawPlaques(ctx: CanvasRenderingContext2D, race: Race, clock: number, visible: (a: number, b: number) => boolean): void {
    ctx.font = '700 13px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [id, d] of Object.entries(DECOR) as [ContraptionId, (typeof DECOR)[ContraptionId]][]) {
      const p = { id, x: d.plaque.x, y: d.plaque.y };
      if (!visible(p.y - 30, p.y + 30)) continue;
      const label = CONTRAPTIONS[p.id].label.toUpperCase();
      const w = ctx.measureText(label).width + 34;
      const on = race.triggered.has(p.id);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (on) {
        ctx.shadowColor = 'rgba(255,214,120,0.9)';
        ctx.shadowBlur = 14 + Math.sin(clock * 0.006) * 4;
      }
      ctx.fillStyle = on ? '#fff3c4' : '#f6ead2';
      roundRect(ctx, -w / 2, -14, w, 28, 8);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 3;
      ctx.strokeStyle = BRASS;
      ctx.stroke();
      // Lamp.
      ctx.fillStyle = on ? '#ffcf4a' : '#b9a98c';
      ctx.beginPath();
      ctx.arc(-w / 2 + 12, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.fillText(label, 8, 1);
      ctx.restore();
    }
  }

  private drawSegment(ctx: CanvasRenderingContext2D, s: Segment): void {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len = Math.hypot(dx, dy) + s.t;
    const ang = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate((s.a.x + s.b.x) / 2, (s.a.y + s.b.y) / 2);
    ctx.rotate(ang);
    const h = s.t;
    if (s.kind === 'brass') {
      const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      g.addColorStop(0, BRASS_LIGHT);
      g.addColorStop(0.5, BRASS);
      g.addColorStop(1, BRASS_DARK);
      ctx.fillStyle = g;
      roundRect(ctx, -len / 2, -h / 2, len, h, h / 2);
      ctx.fill();
      ctx.fillStyle = BRASS_DARK;
      for (let x = -len / 2 + 16; x < len / 2 - 8; x += 34) {
        ctx.beginPath();
        ctx.arc(x, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (s.kind === 'shelf') {
      ctx.fillStyle = '#cdb4e8';
      roundRect(ctx, -len / 2, -h / 2, len, h, 3);
      ctx.fill();
      ctx.fillStyle = 'rgba(80,50,90,0.25)';
      ctx.fillRect(-len / 2, h / 2 - 3, len, 3);
      // Brackets.
      ctx.fillStyle = BRASS_DARK;
      for (const x of [-len / 2 + 20, len / 2 - 20]) {
        ctx.beginPath();
        ctx.moveTo(x - 4, h / 2);
        ctx.lineTo(x + 4, h / 2);
        ctx.lineTo(x, h / 2 + 18);
        ctx.fill();
      }
    } else {
      const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      g.addColorStop(0, WOOD_LIGHT);
      g.addColorStop(0.6, WOOD);
      g.addColorStop(1, WOOD_DARK);
      ctx.fillStyle = g;
      roundRect(ctx, -len / 2, -h / 2, len, h, Math.min(6, h / 2));
      ctx.fill();
      // Grain.
      ctx.strokeStyle = 'rgba(110,65,25,0.25)';
      ctx.lineWidth = 1;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        const yy = -h / 4 + k * (h / 2.5);
        ctx.moveTo(-len / 2 + 6, yy);
        for (let x = -len / 2 + 6; x < len / 2 - 6; x += 24) ctx.lineTo(x, yy + Math.sin(x * 0.05 + k) * 1.2);
        ctx.stroke();
      }
      if (s.kind === 'rail') {
        // Rails on top of sleepers.
        ctx.fillStyle = '#6b4a35';
        for (let x = -len / 2 + 10; x < len / 2 - 6; x += 22) ctx.fillRect(x, -h / 2 - 3, 9, 5);
        ctx.fillStyle = '#9aa5b1';
        ctx.fillRect(-len / 2 + 4, -h / 2 - 5, len - 8, 3);
      }
      // Brass bolts at the ends.
      ctx.fillStyle = BRASS;
      for (const x of [-len / 2 + h / 2 + 2, len / 2 - h / 2 - 2]) {
        ctx.beginPath();
        ctx.arc(x, 0, Math.min(3.5, h / 4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawStart(ctx: CanvasRenderingContext2D, race: Race): void {
    // Hopper roof and sign.
    ctx.fillStyle = '#f5b5c8';
    roundRect(ctx, 40, 66, 240, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    for (let x = 52; x < 270; x += 28) {
      ctx.beginPath();
      ctx.arc(x, 79, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = INK;
    ctx.font = '800 15px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 160, 108);
    // Gate.
    const g = GEOM.gate;
    ctx.fillStyle = '#e0566e';
    roundRect(ctx, g.x - 6, race.gateY - g.h / 2, 12, g.h, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 3; i++) ctx.fillRect(g.x - 6, race.gateY - g.h / 2 + 10 + i * 22, 12, 8);
  }

  private drawDominoes(ctx: CanvasRenderingContext2D, race: Race): void {
    race.dominoes.forEach((d, i) => {
      ctx.save();
      ctx.translate(d.body.position.x, d.body.position.y);
      ctx.rotate(d.body.angle);
      ctx.fillStyle = PASTELS[i % PASTELS.length] as string;
      roundRect(ctx, -4, -24, 8, 48, 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74,48,32,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.fillRect(-3, -1, 6, 2);
      ctx.beginPath();
      ctx.arc(0, -12, 1.6, 0, Math.PI * 2);
      ctx.arc(0, 12, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  private drawSeesaw(ctx: CanvasRenderingContext2D, race: Race): void {
    const s = GEOM.seesaw;
    // Post down to the roof.
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(s.x - 7, s.y, 14, 92);
    ctx.save();
    ctx.translate(race.seesaw.position.x, race.seesaw.position.y);
    ctx.rotate(race.seesaw.angle);
    const g = ctx.createLinearGradient(0, -7, 0, 7);
    g.addColorStop(0, '#a9cdf0');
    g.addColorStop(1, '#6f9ccc');
    ctx.fillStyle = g;
    roundRect(ctx, -s.len / 2, -7, s.len, 14, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    for (let x = -s.len / 2 + 20; x < s.len / 2 - 10; x += 40) ctx.fillRect(x, -2, 18, 4);
    ctx.restore();
    // Pivot.
    ctx.fillStyle = BRASS;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = BRASS_DARK;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawTrampoline(ctx: CanvasRenderingContext2D, race: Race): void {
    const t = GEOM.trampoline;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.angle);
    const sq = race.trampolineSquash;
    // Springs.
    ctx.strokeStyle = '#9aa5b1';
    ctx.lineWidth = 3;
    for (const x of [-t.w / 2 + 14, 0, t.w / 2 - 14]) {
      ctx.beginPath();
      const top = 6 + sq * 6;
      ctx.moveTo(x, top);
      for (let k = 0; k <= 6; k++) ctx.lineTo(x + (k % 2 ? 7 : -7), top + k * ((34 - top) / 6));
      ctx.stroke();
    }
    // Base.
    ctx.fillStyle = WOOD_DARK;
    roundRect(ctx, -t.w / 2 - 6, 32, t.w + 12, 12, 5);
    ctx.fill();
    // Pad.
    ctx.translate(0, sq * 6);
    ctx.fillStyle = '#f5b5c8';
    roundRect(ctx, -t.w / 2, -6, t.w, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#e0566e';
    for (let x = -t.w / 2 + 8; x < t.w / 2 - 4; x += 16) {
      ctx.beginPath();
      ctx.arc(x, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawWheel(ctx: CanvasRenderingContext2D, race: Race): void {
    const w = GEOM.wheel;
    // Rim (decor) behind the paddles.
    ctx.strokeStyle = 'rgba(156,113,36,0.5)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.r - 4, 0, Math.PI * 2);
    ctx.stroke();
    // Stand.
    ctx.fillStyle = WOOD_DARK;
    ctx.beginPath();
    ctx.moveTo(w.x - 6, w.y);
    ctx.lineTo(w.x - 40, w.y + 140);
    ctx.lineTo(w.x - 28, w.y + 140);
    ctx.lineTo(w.x, w.y + 20);
    ctx.lineTo(w.x + 28, w.y + 140);
    ctx.lineTo(w.x + 40, w.y + 140);
    ctx.lineTo(w.x + 6, w.y);
    ctx.fill();
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(race.wheelAngle);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i / 5) * Math.PI * 2);
      ctx.fillStyle = PASTELS[i] as string;
      roundRect(ctx, 14, -5, w.r - 14, 10, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(74,48,32,0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = BRASS;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = BRASS_DARK;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawConveyor(ctx: CanvasRenderingContext2D, race: Race): void {
    const b = GEOM.belt;
    const y = b.y;
    const x1 = b.x1;
    const x2 = b.x2;
    // Legs.
    ctx.fillStyle = WOOD_DARK;
    for (const x of [x1 + 30, x2 - 30]) ctx.fillRect(x - 5, y, 10, 50);
    // Belt body.
    ctx.fillStyle = '#5a4636';
    roundRect(ctx, x1, y - b.h / 2, x2 - x1, b.h, b.h / 2);
    ctx.fill();
    // Moving treads.
    ctx.save();
    roundRect(ctx, x1, y - b.h / 2, x2 - x1, b.h, b.h / 2);
    ctx.clip();
    ctx.fillStyle = '#f7e08b';
    const off = race.beltOffset % 24;
    for (let x = x1 - 24 + off; x < x2 + 24; x += 24) ctx.fillRect(x, y - b.h / 2, 10, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    for (let x = x2 + 24 - off; x > x1 - 24; x -= 24) ctx.fillRect(x, y + b.h / 2 - 4, 10, 4);
    ctx.restore();
    // Rollers.
    for (const x of [x1 + b.h / 2, x2 - b.h / 2]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(race.beltOffset / (b.h / 2));
      ctx.fillStyle = BRASS;
      ctx.beginPath();
      ctx.arc(0, 0, b.h / 2 - 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = BRASS_DARK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 6);
      ctx.stroke();
      ctx.restore();
    }
    // Gate at the end of the belt, worked by the bucket.
    const g = GEOM.beltGate;
    ctx.fillStyle = BRASS;
    roundRect(ctx, g.x - 5, race.beltGateY - g.h / 2, 10, g.h, 3);
    ctx.fill();
    ctx.fillStyle = '#e0566e';
    ctx.fillRect(g.x - 5, race.beltGateY - 6, 10, 12);
  }

  private drawBucket(ctx: CanvasRenderingContext2D, race: Race): void {
    const k = GEOM.bucket;
    const cx = (k.xl + k.xr) / 2;
    const top = race.bucketY;
    const travel = race.bucketY - k.yTop;
    const p = k.pulley;
    // Rope: bucket up to the pulley, over, down to the counterweight.
    const weightY = 1260 - travel;
    ctx.strokeStyle = '#8a6a45';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, top - 26);
    ctx.lineTo(cx, p.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x + 22, p.y);
    ctx.lineTo(p.x + 22, weightY - 22);
    ctx.stroke();
    // Bail (the handle).
    ctx.strokeStyle = BRASS_DARK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(k.xl, top + 6);
    ctx.quadraticCurveTo(cx, top - 44, k.xr, top + 6);
    ctx.stroke();
    // Pulley.
    ctx.save();
    ctx.translate(p.x + 11, p.y);
    ctx.rotate(travel / 18);
    ctx.fillStyle = BRASS;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = BRASS_DARK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.stroke();
    ctx.restore();
    // Counterweight (hidden partly behind the frame).
    ctx.fillStyle = '#6b5a4a';
    roundRect(ctx, p.x + 8, weightY - 22, 28, 44, 5);
    ctx.fill();
    ctx.fillStyle = '#f7e08b';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1kg', p.x + 22, weightY);
    // Bucket body: tapered pastel pail.
    ctx.fillStyle = 'rgba(168,224,200,0.92)';
    ctx.beginPath();
    ctx.moveTo(k.xl - 6, top);
    ctx.lineTo(k.xr + 6, top);
    ctx.lineTo(k.xr + 4, top + k.depth);
    ctx.lineTo(k.xl - 4, top + k.depth);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(k.xl + 4, top + 6, 6, k.depth - 14);
    ctx.fillStyle = BRASS;
    ctx.fillRect(k.xl - 7, top - 3, k.xr - k.xl + 14, 6);
    ctx.fillRect(k.xl - 5, top + k.depth * 0.55, k.xr - k.xl + 10, 4);
    // Trapdoor.
    ctx.save();
    ctx.translate(k.xl, top + k.depth);
    ctx.rotate(race.floorAngle);
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(0, -4, k.xr - k.xl, 8);
    ctx.restore();
  }

  private drawTrain(ctx: CanvasRenderingContext2D, race: Race, clock: number): void {
    const pose = race.trainPose();
    if (!pose.visible) return;
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.angle);
    const w = TRAIN_W;
    const h = TRAIN_H;
    // Cab at the back (right), boiler at the front (left).
    ctx.fillStyle = '#e0566e';
    roundRect(ctx, w / 2 - 40, -h / 2 - 16, 40, h + 6, 5);
    ctx.fill();
    ctx.fillStyle = '#fff8e8';
    roundRect(ctx, w / 2 - 32, -h / 2 - 9, 22, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#5b8def';
    roundRect(ctx, -w / 2 + 6, -h / 2 + 2, w - 46, h - 14, 12);
    ctx.fill();
    ctx.fillStyle = '#f7e08b';
    for (let x = -w / 2 + 22; x < w / 2 - 44; x += 18) ctx.fillRect(x, -h / 2 + 2, 4, h - 14);
    // Chimney.
    ctx.fillStyle = '#3d3a4a';
    ctx.fillRect(-w / 2 + 16, -h / 2 - 16, 12, 18);
    ctx.fillRect(-w / 2 + 12, -h / 2 - 20, 20, 6);
    // Cow catcher.
    ctx.fillStyle = BRASS;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, h / 2 - 14);
    ctx.lineTo(-w / 2 - 8, h / 2);
    ctx.lineTo(-w / 2 + 14, h / 2);
    ctx.fill();
    // Wheels.
    const spin = -pose.x / 9;
    for (const x of [-w / 2 + 22, -w / 2 + 50, w / 2 - 22]) {
      ctx.save();
      ctx.translate(x, h / 2 - 8);
      ctx.rotate(spin);
      ctx.fillStyle = '#3d3a4a';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = BRASS_LIGHT;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    // Steam puffs.
    if (Math.floor(clock / 140) !== Math.floor((clock - 17) / 140)) {
      this.particles.push({ kind: 'steam', x: pose.x - w / 2 + 22, y: pose.y - h / 2 - 22, vx: 0.6, vy: -0.8, life: 0, max: 70, size: 7, color: '#fff', rot: 0, vr: 0 });
    }
  }

  private drawGarden(ctx: CanvasRenderingContext2D, race: Race, visible: (a: number, b: number) => boolean): void {
    if (visible(4000, 4430)) {
      // Plinko backboard.
      ctx.fillStyle = 'rgba(205,180,232,0.35)';
      roundRect(ctx, 278, 4000, 680, 420, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(156,113,36,0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    for (const p of race.pegs) {
      if (!visible(p.y - 10, p.y + 10)) continue;
      ctx.fillStyle = BRASS;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = BRASS_LIGHT;
      ctx.beginPath();
      ctx.arc(p.x - 2, p.y - 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const g of race.gears) {
      const sprite = this.gearSprite(g.r + 3, 10, '#f8c79a', 1);
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);
      ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
      ctx.restore();
    }
  }

  private drawFinish(ctx: CanvasRenderingContext2D, race: Race, clock: number): void {
    const x = FINISH_X;
    const f = GEOM.final;
    const groundY = f.a.y + ((f.a.x - x) / (f.a.x - f.b.x)) * (f.b.y - f.a.y) - 8;
    // Checkered finish post with a flag.
    const h = groundY - FINISH_Y;
    for (let i = 0; i * 8 < h; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#fff8e8' : INK;
        ctx.fillRect(x - 6 + j * 6, FINISH_Y + i * 8, 6, Math.min(8, h - i * 8));
      }
    }
    // Bell on a bracket.
    const b = GEOM.bell;
    ctx.strokeStyle = WOOD_DARK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x, FINISH_Y + 4);
    ctx.lineTo(x, b.y - 36);
    ctx.lineTo(x + 34, b.y - 36);
    ctx.stroke();
    ctx.save();
    ctx.translate(x + 34, b.y - 34);
    ctx.rotate(Math.sin(clock * 0.02) * race.bellSwing * 0.6);
    const g = ctx.createLinearGradient(-20, 0, 20, 0);
    g.addColorStop(0, BRASS_DARK);
    g.addColorStop(0.4, BRASS_LIGHT);
    g.addColorStop(1, BRASS);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.quadraticCurveTo(-8, 22, -20, 34);
    ctx.lineTo(20, 34);
    ctx.quadraticCurveTo(8, 22, 6, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = BRASS_DARK;
    ctx.beginPath();
    ctx.arc(0, 36, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Flag.
    ctx.fillStyle = '#e0566e';
    ctx.beginPath();
    ctx.moveTo(x, FINISH_Y - 34);
    ctx.lineTo(x - 34, FINISH_Y - 24 + Math.sin(clock * 0.006) * 3);
    ctx.lineTo(x, FINISH_Y - 14);
    ctx.fill();
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(x - 2, FINISH_Y - 40, 4, 44);

    // Assembly bench where the parts arrive and the robot is put together.
    const bx = GEOM.bench.x;
    const by = GEOM.bench.y - 20;
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(40, by + 12, 24, 4);
    ctx.beginPath();
    ctx.moveTo(40, by + 12);
    ctx.lineTo(40, by + 40);
    ctx.lineTo(70, by + 12);
    ctx.fill();
    const gb = ctx.createLinearGradient(0, by, 0, by + 14);
    gb.addColorStop(0, WOOD_LIGHT);
    gb.addColorStop(1, WOOD);
    ctx.fillStyle = gb;
    roundRect(ctx, 36, by, 172, 14, 4);
    ctx.fill();
    // Tube outlet over the bench.
    ctx.fillStyle = BRASS;
    roundRect(ctx, BENCH_IN.x - 16, BENCH_IN.y - 10, 32, 20, 6);
    ctx.fill();
    if (this.toy) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(0.55, 0.55);
      this.toy.paint(ctx, clock, true);
      ctx.restore();
    }
    ctx.fillStyle = INK;
    ctx.font = '800 11px "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ASSEMBLY BENCH', bx, by + 28);
  }

  // ------------------------------------------------------------------ lower factory

  noteHitAt(k: number, now: number): void {
    this.noteHit.set(k, now);
  }

  private drawDoor(ctx: CanvasRenderingContext2D, d: Door, style: 'hazard' | 'bridge' | 'lock'): void {
    ctx.save();
    ctx.translate(d.hx, d.hy);
    ctx.rotate(d.angle);
    if (style === 'bridge') {
      ctx.fillStyle = WOOD;
      roundRect(ctx, 0, -8, d.len, 16, 4);
      ctx.fill();
      ctx.fillStyle = WOOD_DARK;
      for (let x = 12; x < d.len - 4; x += 18) ctx.fillRect(x, -8, 3, 16);
    } else if (style === 'hazard') {
      ctx.fillStyle = '#f7e08b';
      roundRect(ctx, 0, -8, d.len, 16, 4);
      ctx.fill();
      ctx.save();
      roundRect(ctx, 0, -8, d.len, 16, 4);
      ctx.clip();
      ctx.fillStyle = INK;
      for (let x = -10; x < d.len + 10; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, 8);
        ctx.lineTo(x + 8, 8);
        ctx.lineTo(x + 16, -8);
        ctx.lineTo(x + 8, -8);
        ctx.fill();
      }
      ctx.restore();
    } else {
      const g = ctx.createLinearGradient(0, -8, 0, 8);
      g.addColorStop(0, BRASS_LIGHT);
      g.addColorStop(1, BRASS_DARK);
      ctx.fillStyle = g;
      roundRect(ctx, 0, -8, d.len, 16, 5);
      ctx.fill();
      ctx.fillStyle = BRASS_DARK;
      for (let x = 20; x < d.len; x += 40) {
        ctx.beginPath();
        ctx.arc(x, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = BRASS_DARK;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawLower(ctx: CanvasRenderingContext2D, race: Race, clock: number, visible: (a: number, b: number) => boolean): void {
    // Xylophone stairs.
    const xy = GEOM.xylo;
    if (visible(xy.y0 - 30, xy.y0 + xy.n * xy.dy + 30)) {
      const colors = ['#e0566e', '#f8c79a', '#f7e08b', '#a8e0c8', '#a9cdf0', '#cdb4e8', '#f5b5c8'];
      for (let k = 0; k < xy.n; k++) {
        const hit = clock - (this.noteHit.get(k) ?? -9999);
        const wob = hit < 400 ? Math.sin(hit * 0.08) * (1 - hit / 400) * 2.5 : 0;
        ctx.save();
        ctx.translate(xy.x0 + k * xy.dx, xy.y0 + k * xy.dy + wob);
        ctx.rotate(xy.angle);
        // Resonator tube below.
        ctx.fillStyle = 'rgba(156,113,36,0.45)';
        ctx.fillRect(-6, 6, 12, 26 - k * 2);
        ctx.fillStyle = colors[k] as string;
        if (hit < 250) {
          ctx.shadowColor = colors[k] as string;
          ctx.shadowBlur = 16;
        }
        roundRect(ctx, -xy.w / 2, -6, xy.w, 12, 5);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(74,48,32,0.5)';
        for (const xx of [-xy.w / 2 + 10, xy.w / 2 - 10]) {
          ctx.beginPath();
          ctx.arc(xx, 0, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    // Drawbridge with its chain and winch.
    if (visible(2440, 2680)) {
      const d = race.bridge;
      const tip = { x: d.hx + Math.cos(d.angle) * d.len, y: d.hy + Math.sin(d.angle) * d.len };
      ctx.fillStyle = WOOD_DARK;
      ctx.fillRect(d.hx - 6, 2470, 12, d.hy - 2470);
      ctx.strokeStyle = '#6b6b78';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(d.hx, 2478);
      ctx.lineTo(tip.x, tip.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = BRASS;
      ctx.beginPath();
      ctx.arc(d.hx, 2478, 11, 0, Math.PI * 2);
      ctx.fill();
      this.drawDoor(ctx, d, 'bridge');
      // Signal lamp.
      const up = race.bridgePhase !== 'down';
      ctx.fillStyle = up ? '#e0566e' : '#8cc97a';
      ctx.beginPath();
      ctx.arc(d.hx + 22, 2500, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // Flip-flop switch.
    if (visible(2680, 3180)) {
      const sp = GEOM.switchPivot;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(race.switchAngle);
      const g = ctx.createLinearGradient(0, -6, 0, 6);
      g.addColorStop(0, BRASS_LIGHT);
      g.addColorStop(1, BRASS_DARK);
      ctx.fillStyle = g;
      roundRect(ctx, -sp.len / 2, -6, sp.len, 12, 6);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#e0566e';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 8, 0, Math.PI * 2);
      ctx.fill();
      // Route signs.
      ctx.font = '800 12px "Trebuchet MS", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const next = race.switchState;
      for (const [label, x, y, on] of [
        ['EXPRESS', 120, 2900, next === 'express'],
        ['SCENIC', 470, 2880, next === 'scenic'],
      ] as const) {
        ctx.fillStyle = on ? '#fff3c4' : 'rgba(246,234,210,0.8)';
        roundRect(ctx, x - 40, y - 11, 80, 22, 6);
        ctx.fill();
        ctx.strokeStyle = on ? BRASS : 'rgba(156,113,36,0.4)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = on ? INK : 'rgba(74,48,32,0.5)';
        ctx.fillText(label, x, y + 1);
      }
      for (const bmp of GEOM.bumpers) {
        ctx.fillStyle = '#e0566e';
        ctx.beginPath();
        ctx.arc(bmp.x, bmp.y, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff8e8';
        ctx.beginPath();
        ctx.arc(bmp.x, bmp.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f7e08b';
        ctx.beginPath();
        ctx.arc(bmp.x, bmp.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Trapdoors.
    for (const d of race.doors) if (visible(d.hy - 40, d.hy + 90)) this.drawDoor(ctx, d, 'hazard');
    // Last-chance lock.
    const lk = GEOM.lock;
    if (visible(lk.y - 140, lk.y + 280)) {
      this.drawDoor(ctx, race.lockDoor, 'lock');
      const closed = race.lockPhase === 'closed';
      const px = lk.xl - 10;
      const py = lk.y - 120;
      ctx.fillStyle = BRASS;
      roundRect(ctx, px - 14, py, 28, 22, 5);
      ctx.fill();
      ctx.strokeStyle = BRASS_DARK;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(px, py - (closed ? 0 : 6), 9, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.fillRect(px - 2, py + 7, 4, 8);
      if (closed && race.lockFirstAt >= 0) {
        // Countdown dial.
        const t = Math.min(1, (race.time - race.lockFirstAt) / (race.lockCycles === 0 ? 9000 : 3500));
        ctx.strokeStyle = '#e0566e';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(px, py + 40, 11, -Math.PI / 2, -Math.PI / 2 + t * Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // ------------------------------------------------------------------ toymaking machines and tubes

  /** A contraption switches on its machine; the part it makes is sent down the tubes. Returns arrival time. */
  fireMachine(id: ContraptionId, part: PartId, color: string, now: number): number {
    const d = DECOR[id].machine;
    if (!d) return now;
    this.machineFired.set(`${d.x},${d.y}`, now);
    const start = now + 1200;
    const pts: Vec[] = d.x < 500 ? [{ x: d.x, y: d.y }, { x: TUBE_L, y: d.y }, { x: TUBE_L, y: BENCH_IN.y }, BENCH_IN] : [{ x: d.x, y: d.y }, { x: TUBE_R, y: d.y }, { x: TUBE_R, y: TUBE_FLOOR }, { x: TUBE_L, y: TUBE_FLOOR }, { x: TUBE_L, y: BENCH_IN.y }, BENCH_IN];
    const lens = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1] as Vec;
      const b = pts[i] as Vec;
      lens.push((lens[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
    }
    const total = lens[lens.length - 1] as number;
    const dur = Math.max(1200, total / SHIP_SPEED);
    this.shipments.push({ part, color, pts, lens, total, start, dur });
    return start + dur;
  }

  clearShipments(): void {
    this.shipments = [];
    this.machineFired.clear();
  }

  private drawMachines(ctx: CanvasRenderingContext2D, race: Race, clock: number, visible: (a: number, b: number) => boolean): void {
    const seen = new Set<string>();
    for (const [id, d] of Object.entries(DECOR) as [ContraptionId, (typeof DECOR)[ContraptionId]][]) {
      const m = d.machine;
      if (!m) continue;
      const key = `${m.x},${m.y}`;
      if (seen.has(key) || !visible(m.y - 60, m.y + 60)) continue;
      seen.add(key);
      // Pipe from the machine to the nearest wall tube.
      const tx = m.x < 500 ? TUBE_L : TUBE_R;
      ctx.strokeStyle = 'rgba(156,113,36,0.75)';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x, m.y - 20);
      ctx.lineTo(m.x, m.y - 44);
      ctx.lineTo(tx, m.y - 44);
      ctx.stroke();
      const fired = this.machineFired.get(key);
      const t = fired !== undefined ? (clock - fired) / 1600 : -1;
      const part = CONTRAPTIONS[id === 'wheel' ? 'trampoline' : id].part;
      const label = part === 'heart' ? (race.triggered.has('wheel') && !race.triggered.has('trampoline') ? 'GEAR HEART' : 'HEART') : part.toUpperCase();
      this.drawMachine(ctx, m.x, m.y, m.kind, label, t >= 0 && t < 1 ? t : -1, clock, fired !== undefined);
    }
  }

  private drawMachine(ctx: CanvasRenderingContext2D, x: number, y: number, kind: MachineKind, label: string, t: number, clock: number, done: boolean): void {
    const active = t >= 0;
    const w = 78;
    const h = 46;
    ctx.save();
    ctx.translate(x, y);
    // Body.
    ctx.fillStyle = 'rgba(70,40,20,0.18)';
    roundRect(ctx, -w / 2 + 3, -h / 2 + 5, w, h, 10);
    ctx.fill();
    const body = { saw: '#a9cdf0', lathe: '#a8e0c8', press: '#f5b5c8', arm: '#f7e08b', spray: '#cdb4e8' }[kind];
    ctx.fillStyle = body;
    roundRect(ctx, -w / 2, -h / 2, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Label plate.
    ctx.fillStyle = '#fff8e8';
    roundRect(ctx, -w / 2 + 6, h / 2 - 17, w - 12, 12, 4);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = '800 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, h / 2 - 10.5);
    // Status lamp.
    ctx.fillStyle = active ? (Math.floor(clock / 120) % 2 ? '#ffcf4a' : '#e0566e') : done ? '#8cc97a' : '#b9a98c';
    ctx.beginPath();
    ctx.arc(w / 2 - 9, -h / 2 + 9, 4, 0, Math.PI * 2);
    ctx.fill();
    const speed = active ? 1 : 0.06;
    // The working bit on top.
    ctx.translate(0, -h / 2);
    switch (kind) {
      case 'saw': {
        ctx.save();
        ctx.translate(-6, -4);
        ctx.rotate(clock * 0.03 * speed);
        gearPath(ctx, 16, 14);
        ctx.fillStyle = '#d9dee4';
        ctx.fill();
        ctx.fillStyle = BRASS_DARK;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        // Wood block sliding into the blade.
        const bx = active ? 20 - t * 30 : 22;
        ctx.fillStyle = WOOD_LIGHT;
        ctx.fillRect(bx, -10, 18, 10);
        if (active && Math.random() < 0.5) this.burst(x - 6, y - h / 2 - 4, 'spark', 1, ['#e3ad6c', '#f2dcb3'], 2);
        break;
      }
      case 'lathe': {
        ctx.fillStyle = BRASS_DARK;
        ctx.fillRect(-30, -14, 8, 14);
        ctx.fillRect(22, -14, 8, 14);
        ctx.save();
        ctx.translate(0, -8);
        ctx.scale(1, Math.abs(Math.cos(clock * 0.04 * speed)) * 0.4 + 0.6);
        ctx.fillStyle = WOOD_LIGHT;
        roundRect(ctx, -22, -5, 44, 10, 5);
        ctx.fill();
        ctx.restore();
        if (active) {
          ctx.fillStyle = '#9aa5b1';
          ctx.fillRect(-10 + Math.sin(t * 12) * 12, -24, 6, 12);
        }
        break;
      }
      case 'press': {
        const stroke = active ? Math.abs(Math.sin(t * Math.PI * 4)) : 0;
        ctx.fillStyle = BRASS_DARK;
        ctx.fillRect(-26, -40, 6, 40);
        ctx.fillRect(20, -40, 6, 40);
        ctx.fillRect(-26, -44, 52, 6);
        ctx.fillStyle = '#9aa5b1';
        ctx.fillRect(-4, -38, 8, 10 + stroke * 16);
        ctx.fillStyle = '#6b6b78';
        roundRect(ctx, -16, -28 + stroke * 16, 32, 8, 3);
        ctx.fill();
        if (active && stroke > 0.97) this.burst(x, y - h / 2, 'puff', 2, ['#fff8e8'], 1.5);
        break;
      }
      case 'arm': {
        const a1 = -1.1 + (active ? Math.sin(t * Math.PI * 3) * 0.7 : Math.sin(clock * 0.001) * 0.1);
        const a2 = 1.4 + (active ? Math.cos(t * Math.PI * 3) * 0.6 : 0);
        ctx.fillStyle = BRASS_DARK;
        ctx.beginPath();
        ctx.arc(-14, 0, 8, Math.PI, 0);
        ctx.fill();
        ctx.save();
        ctx.translate(-14, -2);
        ctx.rotate(a1);
        ctx.fillStyle = '#e0566e';
        roundRect(ctx, 0, -4, 30, 8, 4);
        ctx.fill();
        ctx.translate(30, 0);
        ctx.rotate(a2);
        ctx.fillStyle = '#f8c79a';
        roundRect(ctx, 0, -3, 24, 6, 3);
        ctx.fill();
        ctx.strokeStyle = '#6b6b78';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(24, 0);
        ctx.lineTo(30, -5);
        ctx.moveTo(24, 0);
        ctx.lineTo(30, 5);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'spray': {
        ctx.fillStyle = '#6b6b78';
        ctx.fillRect(-20, -12, 10, 12);
        ctx.fillStyle = BRASS;
        ctx.fillRect(-14, -18, 26, 8);
        ctx.beginPath();
        ctx.moveTo(12, -18);
        ctx.lineTo(20, -20);
        ctx.lineTo(20, -8);
        ctx.lineTo(12, -10);
        ctx.fill();
        if (active && Math.random() < 0.7) this.burst(x + 22, y - h / 2 - 14, 'puff', 1, [PASTELS[Math.floor(clock / 200) % PASTELS.length] as string], 1.5);
        break;
      }
    }
    ctx.restore();
  }

  private drawTubes(ctx: CanvasRenderingContext2D, clock: number, visible: (a: number, b: number) => boolean): void {
    // Glass tubes down both walls and along the floor to the bench.
    const tube = (x0: number, y0: number, x1: number, y1: number) => {
      ctx.strokeStyle = 'rgba(156,113,36,0.85)';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(235,248,255,0.85)';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0 - (y1 !== y0 ? 2 : 0), y0 - (y1 === y0 ? 2 : 0));
      ctx.lineTo(x1 - (y1 !== y0 ? 2 : 0), y1 - (y1 === y0 ? 2 : 0));
      ctx.stroke();
    };
    tube(TUBE_L, 60, TUBE_L, TUBE_FLOOR);
    tube(TUBE_R, 60, TUBE_R, TUBE_FLOOR);
    if (visible(TUBE_FLOOR - 20, TUBE_FLOOR + 20)) tube(TUBE_L, TUBE_FLOOR, TUBE_R, TUBE_FLOOR);
    if (visible(BENCH_IN.y - 20, BENCH_IN.y + 20)) tube(TUBE_L, BENCH_IN.y, BENCH_IN.x, BENCH_IN.y);
    // Capsules on their way.
    this.shipments = this.shipments.filter((sh) => clock < sh.start + sh.dur + 200);
    for (const sh of this.shipments) {
      const t = (clock - sh.start) / sh.dur;
      if (t < 0) continue;
      const dist = Math.min(1, t) * sh.total;
      let i = 1;
      while (i < sh.pts.length - 1 && (sh.lens[i] as number) < dist) i++;
      const a = sh.pts[i - 1] as Vec;
      const b = sh.pts[i] as Vec;
      const l0 = sh.lens[i - 1] as number;
      const seg = (sh.lens[i] as number) - l0 || 1;
      const k = (dist - l0) / seg;
      const px = a.x + (b.x - a.x) * k;
      const py = a.y + (b.y - a.y) * k;
      if (!visible(py - 20, py + 20)) continue;
      const vertical = Math.abs(b.x - a.x) < Math.abs(b.y - a.y);
      ctx.save();
      ctx.translate(px, py);
      if (!vertical) ctx.rotate(Math.PI / 2);
      ctx.fillStyle = BRASS;
      roundRect(ctx, -6, -13, 12, 26, 6);
      ctx.fill();
      ctx.fillStyle = sh.color;
      roundRect(ctx, -4, -6, 8, 12, 3);
      ctx.fill();
      ctx.restore();
      if (t >= 1) this.burst(px, py + 10, 'spark', 1, ['#ffcf4a', sh.color], 2);
    }
  }

  private drawCheerArrow(ctx: CanvasRenderingContext2D, race: Race, cam: Camera): void {
    if (this.highlight === null || race.state === 'ready') return;
    const m = race.marbles[this.highlight];
    if (!m) return;
    const p = this.toScreen(cam, m.body.position.x, m.body.position.y);
    const pad = 26;
    if (p.x > pad && p.x < this.width - pad && p.y > pad && p.y < this.height - pad) return;
    const cx = Math.max(pad, Math.min(this.width - pad, p.x));
    const cy = Math.max(pad + 30, Math.min(this.height - pad - 70, p.y));
    const ang = Math.atan2(p.y - cy, p.x - cx);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(255,207,74,0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(m.number), 0, 0.5);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(255,207,74,0.95)';
    ctx.beginPath();
    ctx.moveTo(28, 0);
    ctx.lineTo(16, -9);
    ctx.lineTo(16, 9);
    ctx.fill();
    ctx.restore();
  }

  private drawPieces(ctx: CanvasRenderingContext2D, pieces: Piece[], clock: number, sandbox: boolean, hover: number): void {
    pieces.forEach((p, i) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (sandbox) {
        ctx.strokeStyle = i === hover ? 'rgba(224,86,110,0.9)' : 'rgba(91,141,239,0.6)';
        ctx.setLineDash([6, 5]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, p.kind === 'ramp' ? 84 : 40, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (p.kind === 'ramp') {
        ctx.rotate(p.angle);
        ctx.fillStyle = '#a8e0c8';
        roundRect(ctx, -75, -7, 150, 14, 7);
        ctx.fill();
        ctx.fillStyle = '#5fae8c';
        for (let x = -60; x < 70; x += 30) ctx.fillRect(x, -2, 14, 4);
      } else if (p.kind === 'bumper') {
        const pulse = 1 + Math.sin(clock * 0.008) * 0.04;
        ctx.scale(pulse, pulse);
        ctx.fillStyle = '#e0566e';
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff8e8';
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0566e';
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.rotate(p.angle);
        // Air stream.
        ctx.strokeStyle = 'rgba(169,205,240,0.55)';
        ctx.lineWidth = 2;
        for (let k = -2; k <= 2; k++) {
          const off = (clock * 0.25 + k * 31) % 200;
          ctx.beginPath();
          ctx.moveTo(24 + off, k * 14);
          ctx.lineTo(54 + off, k * 14);
          ctx.stroke();
        }
        ctx.fillStyle = '#a9cdf0';
        roundRect(ctx, -14, -34, 22, 68, 8);
        ctx.fill();
        ctx.save();
        ctx.translate(10, 0);
        ctx.scale(0.35, 1);
        ctx.rotate(clock * 0.03);
        ctx.fillStyle = '#5b8def';
        for (let k = 0; k < 4; k++) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.ellipse(0, 14, 7, 14, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    });
  }

  private drawMarbles(ctx: CanvasRenderingContext2D, race: Race, cam: Camera, showLabels: boolean, clock: number): void {
    const standings = race.standings();
    const leader = standings[0];
    // Zoomed far out, marbles are drawn bigger so they stay visible.
    const R = Math.max(MARBLE_R, 4.5 / cam.scale);
    const order = race.marbles.slice().sort((a, b) => (a.index === this.highlight ? 1 : 0) - (b.index === this.highlight ? 1 : 0));
    for (const m of order) {
      const p = m.body.position;
      const cheer = this.highlight === m.index;
      // Trail.
      if (m.trail.length > 1 && race.state !== 'ready') {
        ctx.strokeStyle = cheer ? '#ffcf4a' : m.color;
        ctx.lineCap = 'round';
        for (let i = 1; i < m.trail.length; i++) {
          const a = m.trail[i - 1] as Vec;
          const b = m.trail[i] as Vec;
          ctx.globalAlpha = (i / m.trail.length) * (cheer ? 0.6 : 0.35);
          ctx.lineWidth = R * (i / m.trail.length) * (cheer ? 1.6 : 1.2);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (cheer && race.state === 'running' && m.body.speed > 1 && Math.random() < 0.3) this.burst(p.x, p.y, 'spark', 1, ['#ffcf4a', '#fff3c4'], 1);
      }
      const spin = (this.spin.get(m.index) ?? 0) + m.body.velocity.x / MARBLE_R / 2;
      this.spin.set(m.index, spin);
      if (cheer) {
        // Pulsing golden halo.
        const pulse = 1 + Math.sin(clock * 0.008) * 0.12;
        const halo = ctx.createRadialGradient(p.x, p.y, R * 0.8, p.x, p.y, R * 2.6 * pulse);
        halo.addColorStop(0, 'rgba(255,207,74,0.75)');
        halo.addColorStop(1, 'rgba(255,207,74,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, R * 2.6 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      // Shadow.
      ctx.fillStyle = 'rgba(70,40,20,0.18)';
      ctx.beginPath();
      ctx.ellipse(p.x + 3, p.y + 5, R, R * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.rotate(spin);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 1.2, R * 0.35, 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const gl = ctx.createRadialGradient(-R * 0.35, -R * 0.42, 1, 0, 0, R);
      gl.addColorStop(0, 'rgba(255,255,255,0.85)');
      gl.addColorStop(0.25, 'rgba(255,255,255,0.15)');
      gl.addColorStop(1, 'rgba(40,20,10,0.35)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      if (R <= MARBLE_R * 1.5) {
        ctx.fillStyle = '#fff8e8';
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.font = '800 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(m.number), 0, 0.5);
      }
      if (cheer) {
        ctx.strokeStyle = '#ffcf4a';
        ctx.lineWidth = Math.max(3, 2 / cam.scale);
        ctx.beginPath();
        ctx.arc(0, 0, R + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      if (cheer && race.state !== 'ready') {
        // A pennant on a little pole, readable at any zoom.
        const s = 1 / Math.max(cam.scale, 0.6);
        ctx.save();
        ctx.translate(p.x, p.y - R - 4);
        ctx.scale(s, s);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -42);
        ctx.stroke();
        const wave = Math.sin(clock * 0.01) * 3;
        ctx.font = '800 12px "Trebuchet MS", system-ui, sans-serif';
        const label = `★ ${m.name}`;
        const w = ctx.measureText(label).width + 16;
        ctx.fillStyle = '#ffcf4a';
        ctx.beginPath();
        ctx.moveTo(0, -42);
        ctx.lineTo(w, -38 + wave);
        ctx.lineTo(w - 6, -30 + wave * 0.5);
        ctx.lineTo(w, -22 + wave);
        ctx.lineTo(0, -20);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 5, -30 + wave * 0.5);
        if (leader && leader.index === m.index && race.state === 'running') drawCrown(ctx, 0, -50);
        ctx.restore();
      } else if (showLabels && cam.scale > 0.45) {
        const s = 1 / Math.max(cam.scale, 0.75);
        ctx.save();
        ctx.translate(p.x, p.y - R - 12 * s);
        ctx.scale(s, s);
        ctx.font = '700 12px "Trebuchet MS", system-ui, sans-serif';
        const label = m.name;
        const w = ctx.measureText(label).width + 12;
        ctx.fillStyle = 'rgba(255,248,232,0.88)';
        roundRect(ctx, -w / 2, -9, w, 18, 9);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0.5);
        if (leader && leader.index === m.index && race.state !== 'ready') drawCrown(ctx, 0, -19);
        ctx.restore();
      }
    }
  }

  // ------------------------------------------------------------------ particles

  burst(x: number, y: number, kind: Particle['kind'], count: number, colors: string[] = PASTELS, speed = 3): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random());
      this.particles.push({
        kind,
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - (kind === 'confetti' ? speed : 0),
        life: 0,
        max: kind === 'confetti' ? 140 + Math.random() * 60 : kind === 'note' ? 70 : 40,
        size: kind === 'confetti' ? 5 + Math.random() * 4 : kind === 'puff' ? 6 + Math.random() * 6 : 4 + Math.random() * 3,
        color: colors[i % colors.length] as string,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.3,
      });
    }
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }

  updateParticles(dtFrames: number): void {
    for (const p of this.particles) {
      p.life += dtFrames;
      p.x += p.vx * dtFrames;
      p.y += p.vy * dtFrames;
      p.rot += p.vr * dtFrames;
      if (p.kind === 'confetti') {
        p.vy += 0.12 * dtFrames;
        p.vx *= 0.99;
        p.vy *= 0.985;
      } else if (p.kind === 'puff' || p.kind === 'steam') {
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.size += 0.15 * dtFrames;
      } else if (p.kind === 'note') {
        p.vy = -0.8;
        p.vx = Math.sin(p.life * 0.1) * 0.6;
      } else {
        p.vx *= 0.93;
        p.vy *= 0.93;
      }
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const t = p.life / p.max;
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'confetti') {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else if (p.kind === 'puff' || p.kind === 'steam') {
        ctx.globalAlpha *= p.kind === 'steam' ? 0.5 : 0.7;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'note') {
        ctx.font = '700 18px serif';
        ctx.fillText('♪', 0, 0);
      } else {
        star(ctx, p.size);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}

// ------------------------------------------------------------------ helpers

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function gearPath(ctx: CanvasRenderingContext2D, r: number, teeth: number): void {
  const inner = r * 0.84;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = ((i + 0.5) / teeth) * Math.PI * 2;
    const da = (Math.PI * 2) / teeth;
    ctx.lineTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
    ctx.lineTo(Math.cos(a0 + da * 0.12) * r, Math.sin(a0 + da * 0.12) * r);
    ctx.lineTo(Math.cos(a1 - da * 0.12) * r, Math.sin(a1 - da * 0.12) * r);
    ctx.lineTo(Math.cos(a1) * inner, Math.sin(a1) * inner);
  }
  ctx.closePath();
}

function star(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = '#ffcf4a';
  ctx.strokeStyle = '#9c7124';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 8, y + 4);
  ctx.lineTo(x - 9, y - 4);
  ctx.lineTo(x - 4, y);
  ctx.lineTo(x, y - 6);
  ctx.lineTo(x + 4, y);
  ctx.lineTo(x + 9, y - 4);
  ctx.lineTo(x + 8, y + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}
