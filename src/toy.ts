// The wooden robot that the factory builds, one part per contraption, and its gift wrap.
import type { PartId } from './world';
import { mulberry32, shuffle } from './rng';
import { PASTELS, roundRect, gearPath } from './render';

export type HeartVariant = 'spring' | 'gear';

interface BuiltPart {
  at: number;
  /** When the part reaches the assembly bench in the factory. */
  arrive: number;
  by: string;
  byColor: string;
}

export const PART_ORDER: PartId[] = ['feet', 'legs', 'heart', 'torso', 'arms', 'head', 'face', 'bowtie', 'key', 'stripes', 'skates', 'medal', 'dots', 'antenna'];
export const PART_NAMES: Record<PartId, string> = {
  feet: 'feet',
  legs: 'legs',
  heart: 'heart',
  torso: 'body',
  arms: 'arms',
  head: 'head',
  face: 'face',
  bowtie: 'bow tie',
  key: 'wind-up key',
  stripes: 'stripes',
  skates: 'skates',
  medal: 'medal',
  dots: 'polka dots',
  antenna: 'antenna',
};

const INK = '#4a3020';
const WOOD = '#d79a5c';
const WOOD_DARK = '#8a5a2b';
const BRASS = '#d4a647';

export class Toy {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  parts = new Map<PartId, BuiltPart>();
  heart: HeartVariant = 'spring';
  heartSwapAt = -1;
  wrappedAt = -1;
  winnerName = '';
  winnerColor = '';
  /** The winner was the marble you cheered for: golden box and a little dance. */
  golden = false;
  private colors: string[] = PASTELS.slice();
  private w = 0;
  private h = 0;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  }

  reset(seed: number): void {
    this.parts.clear();
    this.wrappedAt = -1;
    this.heartSwapAt = -1;
    this.heart = 'spring';
    this.golden = false;
    this.colors = shuffle(mulberry32(seed ^ 0x5eed), PASTELS);
  }

  build(part: PartId, now: number, by: string, byColor: string, heart?: HeartVariant, arrive = now): void {
    if (this.parts.has(part)) return;
    if (heart) this.heart = heart;
    this.parts.set(part, { at: now, arrive, by, byColor });
  }

  /** At the finish the heart follows the winner's lane; a little poof if it changes. */
  finalizeHeart(variant: HeartVariant | null, now: number): void {
    if (variant && variant !== this.heart && this.parts.has('heart')) {
      this.heart = variant;
      this.heartSwapAt = now;
    } else if (variant) {
      this.heart = variant;
    }
  }

  wrap(now: number, winnerName: string, winnerColor: string, golden = false): void {
    for (const p of PART_ORDER) {
      const built = this.parts.get(p);
      if (!built) this.parts.set(p, { at: now, arrive: now, by: winnerName, byColor: winnerColor });
      else built.arrive = Math.min(built.arrive, now);
    }
    this.golden = golden;
    this.wrappedAt = now;
    this.winnerName = winnerName;
    this.winnerColor = winnerColor;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, rect.width);
    this.h = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  draw(now: number): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    // Workbench.
    ctx.fillStyle = '#c98b4f';
    ctx.fillRect(0, this.h - 16, this.w, 16);
    ctx.fillStyle = '#e3ad6c';
    ctx.fillRect(0, this.h - 16, this.w, 4);

    const s = Math.min(this.w / 200, this.h / 230);
    ctx.save();
    ctx.translate(this.w / 2, this.h - 16);
    ctx.scale(s, s);
    this.paint(ctx, now, false);
    ctx.restore();
  }

  /** Draws the robot (and gift box) standing at the origin, about 230 units tall. */
  paint(ctx: CanvasRenderingContext2D, now: number, bench: boolean): void {
    const wrapT = this.wrappedAt >= 0 ? (now - this.wrappedAt) / 1000 : -1;
    // Robot rises out of the gift box after the lid pops.
    let lift = 0;
    if (wrapT >= 0) lift = wrapT < 0.6 ? 0 : -Math.min(1, (wrapT - 0.6) / 0.35) * 34 + Math.max(0, Math.sin((wrapT - 0.95) * 9)) * Math.exp(-(wrapT - 0.95) * 3) * 10;
    if (this.golden && wrapT > 1.2) lift -= Math.abs(Math.sin(now * 0.008)) * 12;
    if (wrapT >= 0) this.drawBoxBack(ctx, wrapT);
    ctx.save();
    ctx.translate(0, lift);
    if (this.golden && wrapT > 1.2) ctx.rotate(Math.sin(now * 0.008) * 0.08);
    if (wrapT < 0 || wrapT >= 0.6) this.drawRobot(ctx, now, bench);
    ctx.restore();
    if (wrapT >= 0) this.drawBoxFront(ctx, wrapT, now);
  }

  private pop(part: PartId, now: number, bench: boolean): number {
    const p = this.parts.get(part);
    if (!p) return 0;
    const at = bench ? p.arrive : p.at;
    if (now < at) return 0;
    const t = (now - at) / 450;
    if (t >= 1) return 1;
    // Overshoot pop.
    return Math.max(0.01, 1 + Math.sin(t * Math.PI) * 0.25 - (1 - t) * (1 - t) * 1.0);
  }

  private drawRobot(ctx: CanvasRenderingContext2D, now: number, bench: boolean): void {
    const c = (i: number) => this.colors[i] ?? '#a9cdf0';
    const cLegs = c(0);
    const cBody = c(1);
    const cArms = c(2);
    const cHead = c(3);
    const ghost = (draw: () => void) => {
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#8a6a45';
      ctx.lineWidth = 1.5;
      draw();
      ctx.stroke();
      ctx.restore();
    };
    const part = (id: PartId, cx: number, cy: number, shape: () => void, paint: () => void) => {
      const k = this.pop(id, now, bench);
      if (k === 0) {
        ghost(shape);
        return;
      }
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.translate(-cx, -cy);
      paint();
      ctx.restore();
    };

    // Antenna.
    part(
      'antenna',
      0,
      -196,
      () => {
        ctx.beginPath();
        ctx.moveTo(0, -176);
        ctx.lineTo(0, -198);
        ctx.arc(0, -204, 7, Math.PI / 2, Math.PI * 2.5);
      },
      () => {
        ctx.strokeStyle = BRASS;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, -176);
        ctx.lineTo(0, -198);
        ctx.stroke();
        const blink = Math.sin(now * 0.008) > 0;
        ctx.fillStyle = blink ? '#ff6b6b' : '#e0566e';
        ctx.beginPath();
        ctx.arc(0, -204, 8, 0, Math.PI * 2);
        ctx.fill();
        if (blink) {
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          ctx.beginPath();
          ctx.arc(-2.5, -206.5, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        if (this.wrappedAt >= 0) this.drawBow(ctx, 0, -214, 0.7, this.winnerColor || '#e0566e');
      },
    );

    // Legs.
    part(
      'legs',
      0,
      -40,
      () => {
        roundRect(ctx, -30, -66, 20, 50, 8);
        roundRect(ctx, 10, -66, 20, 50, 8);
      },
      () => {
        for (const x of [-30, 10]) {
          ctx.fillStyle = cLegs;
          roundRect(ctx, x, -66, 20, 50, 8);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(x + 4, -60, 4, 38);
          ctx.fillStyle = BRASS;
          ctx.beginPath();
          ctx.arc(x + 10, -42, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    );

    // Feet.
    part(
      'feet',
      0,
      -9,
      () => {
        roundRect(ctx, -40, -18, 34, 18, 7);
        roundRect(ctx, 6, -18, 34, 18, 7);
      },
      () => {
        for (const x of [-40, 6]) {
          ctx.fillStyle = WOOD;
          roundRect(ctx, x, -18, 34, 18, 7);
          ctx.fill();
          ctx.fillStyle = WOOD_DARK;
          ctx.fillRect(x + 4, -5, 26, 3);
        }
      },
    );

    // Roller skates under the feet.
    part(
      'skates',
      0,
      0,
      () => {
        ctx.beginPath();
        for (const x of [-34, -12, 12, 34]) {
          ctx.moveTo(x + 5, 2);
          ctx.arc(x, 2, 5, 0, Math.PI * 2);
        }
      },
      () => {
        ctx.fillStyle = '#9aa5b1';
        ctx.fillRect(-42, -5, 38, 4);
        ctx.fillRect(4, -5, 38, 4);
        for (const x of [-34, -12, 12, 34]) {
          ctx.save();
          ctx.translate(x, 2);
          ctx.rotate(now * 0.01);
          ctx.fillStyle = '#e0566e';
          ctx.beginPath();
          ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff8e8';
          ctx.fillRect(-1, -4, 2, 8);
          ctx.restore();
        }
      },
    );

    // Arms (behind the torso edge).
    part(
      'arms',
      0,
      -100,
      () => {
        roundRect(ctx, -66, -126, 16, 52, 8);
        roundRect(ctx, 50, -126, 16, 52, 8);
      },
      () => {
        const wave = this.wrappedAt >= 0 ? Math.sin(now * 0.01) * 0.35 : Math.sin(now * 0.003) * 0.08;
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * 52, -124);
          ctx.rotate(side * (0.18 + (side > 0 ? wave + (this.wrappedAt >= 0 ? -2.2 : 0) : 0)));
          ctx.fillStyle = cArms;
          roundRect(ctx, -8, 0, 16, 46, 8);
          ctx.fill();
          ctx.fillStyle = BRASS;
          ctx.beginPath();
          ctx.arc(0, 2, 7, 0, Math.PI * 2);
          ctx.fill();
          // Claw.
          ctx.strokeStyle = '#9aa5b1';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-5, 46);
          ctx.lineTo(-8, 56);
          ctx.moveTo(5, 46);
          ctx.lineTo(8, 56);
          ctx.stroke();
          ctx.restore();
        }
      },
    );

    // Torso.
    part(
      'torso',
      0,
      -96,
      () => roundRect(ctx, -50, -132, 100, 70, 14),
      () => {
        ctx.fillStyle = cBody;
        roundRect(ctx, -50, -132, 100, 70, 14);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        roundRect(ctx, -44, -126, 12, 58, 6);
        ctx.fill();
        ctx.fillStyle = BRASS;
        for (const [x, y] of [
          [-42, -124],
          [42, -124],
          [-42, -70],
          [42, -70],
        ] as const) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        // Chest window.
        ctx.fillStyle = '#fff8e8';
        roundRect(ctx, -24, -120, 48, 44, 10);
        ctx.fill();
        ctx.strokeStyle = BRASS;
        ctx.lineWidth = 3;
        ctx.stroke();
      },
    );

    // Painted stripes across the body, above and below the chest window.
    part(
      'stripes',
      0,
      -96,
      () => {
        ctx.beginPath();
        ctx.rect(-50, -129, 100, 7);
        ctx.rect(-50, -72, 100, 7);
      },
      () => {
        ctx.fillStyle = c(4);
        ctx.fillRect(-50, -129, 100, 7);
        ctx.fillRect(-50, -72, 100, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        for (let x = -46; x < 46; x += 12) {
          ctx.fillRect(x, -127, 5, 3);
          ctx.fillRect(x + 6, -70, 5, 3);
        }
      },
    );

    // A star medal on the chest.
    part(
      'medal',
      -37,
      -104,
      () => {
        ctx.beginPath();
        ctx.arc(-37, -100, 8, 0, Math.PI * 2);
      },
      () => {
        ctx.fillStyle = '#5b8def';
        ctx.beginPath();
        ctx.moveTo(-41, -122);
        ctx.lineTo(-33, -122);
        ctx.lineTo(-35, -108);
        ctx.lineTo(-39, -108);
        ctx.fill();
        ctx.fillStyle = '#ffcf4a';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const rr = i % 2 ? 3.5 : 8;
          ctx.lineTo(-37 + Math.cos(a) * rr, -100 + Math.sin(a) * rr);
        }
        ctx.fill();
        ctx.strokeStyle = '#9c7124';
        ctx.lineWidth = 1;
        ctx.stroke();
      },
    );

    // Wind-up key on the side, turning slowly.
    part(
      'key',
      62,
      -100,
      () => {
        ctx.beginPath();
        ctx.rect(50, -103, 12, 6);
        ctx.ellipse(70, -100, 6, 12, 0, 0, Math.PI * 2);
      },
      () => {
        ctx.fillStyle = BRASS;
        ctx.fillRect(48, -103, 14, 6);
        ctx.save();
        ctx.translate(66, -100);
        ctx.scale(Math.cos(now * 0.004), 1);
        ctx.beginPath();
        ctx.ellipse(-6, 0, 6, 12, 0, 0, Math.PI * 2);
        ctx.ellipse(6, 0, 6, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      },
    );

    // Heart in the chest window: a spring (trampoline) or a gear (spinning wheel).
    const swap = this.heartSwapAt >= 0 ? (now - this.heartSwapAt) / 500 : 2;
    part(
      'heart',
      0,
      -98,
      () => {
        ctx.beginPath();
        ctx.arc(0, -98, 14, 0, Math.PI * 2);
      },
      () => {
        ctx.save();
        if (swap < 1) {
          const k = Math.abs(Math.cos(swap * Math.PI));
          ctx.translate(0, -98);
          ctx.scale(k, k);
          ctx.translate(0, 98);
        }
        const variant = swap < 0.5 ? (this.heart === 'gear' ? 'spring' : 'gear') : this.heart;
        if (variant === 'gear') {
          ctx.translate(0, -98);
          ctx.rotate(now * 0.002);
          gearPath(ctx, 16, 10);
          ctx.fillStyle = '#f8c79a';
          ctx.fill();
          ctx.fillStyle = BRASS;
          ctx.beginPath();
          ctx.arc(0, 0, 5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const bounce = Math.sin(now * 0.01) * 3;
          ctx.strokeStyle = '#e0566e';
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let i = 0; i <= 8; i++) {
            const y = -112 + i * (28 + bounce) / 8;
            ctx.lineTo(i % 2 ? 9 : -9, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      },
    );

    // Head.
    part(
      'head',
      0,
      -156,
      () => roundRect(ctx, -38, -178, 76, 50, 14),
      () => {
        ctx.fillStyle = BRASS;
        ctx.fillRect(-10, -132, 20, 6);
        for (const side of [-1, 1]) {
          ctx.fillStyle = BRASS;
          roundRect(ctx, side * 38 - (side < 0 ? 8 : 0), -164, 8, 20, 3);
          ctx.fill();
        }
        ctx.fillStyle = cHead;
        roundRect(ctx, -38, -178, 76, 50, 14);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        roundRect(ctx, -32, -172, 10, 38, 5);
        ctx.fill();
      },
    );

    // Polka dots painted on the head.
    part(
      'dots',
      0,
      -160,
      () => {
        ctx.beginPath();
        for (const [x, y] of [
          [-26, -170],
          [24, -171],
          [-29, -137],
          [28, -138],
          [0, -174],
        ] as const) {
          ctx.moveTo(x + 3, y);
          ctx.arc(x, y, 3, 0, Math.PI * 2);
        }
      },
      () => {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        for (const [x, y, r] of [
          [-26, -170, 3.5],
          [24, -171, 3],
          [-29, -137, 2.5],
          [28, -138, 3.5],
          [0, -174, 2.5],
          [-16, -134, 2],
          [14, -133, 2],
        ] as const) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    );

    // Face.
    part(
      'face',
      0,
      -152,
      () => {
        ctx.beginPath();
        ctx.arc(-14, -158, 7, 0, Math.PI * 2);
        ctx.moveTo(21, -158);
        ctx.arc(14, -158, 7, 0, Math.PI * 2);
      },
      () => {
        const blink = (now % 3200) < 120;
        for (const x of [-14, 14]) {
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.ellipse(x, -158, 8, blink ? 1.5 : 8, 0, 0, Math.PI * 2);
          ctx.fill();
          if (!blink) {
            ctx.fillStyle = INK;
            ctx.beginPath();
            ctx.arc(x + 1.5, -157, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(x + 3, -159, 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.fillStyle = 'rgba(224,86,110,0.35)';
        for (const x of [-24, 24]) {
          ctx.beginPath();
          ctx.ellipse(x, -146, 5, 3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -148, 7, 0.2, Math.PI - 0.2);
        ctx.stroke();
      },
    );
    this.drawBowtie(ctx, now, bench);
  }

  private drawBowtie(ctx: CanvasRenderingContext2D, now: number, bench: boolean): void {
    const k = this.pop('bowtie', now, bench);
    if (k === 0) return;
    ctx.save();
    ctx.translate(0, -129);
    ctx.scale(k, k);
    ctx.fillStyle = '#e0566e';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-15, -8);
    ctx.lineTo(-15, 8);
    ctx.closePath();
    ctx.moveTo(0, 0);
    ctx.lineTo(15, -8);
    ctx.lineTo(15, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff8e8';
    for (const x of [-10, 9]) {
      ctx.beginPath();
      ctx.arc(x, -2, 1.5, 0, Math.PI * 2);
      ctx.arc(x + 1, 3, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#b8455a';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBoxBack(ctx: CanvasRenderingContext2D, t: number): void {
    // Inside of the box, visible once the lid is off.
    if (t < 0.6) return;
    ctx.fillStyle = '#b8455a';
    ctx.fillRect(-62, -86, 124, 10);
  }

  private drawBoxFront(ctx: CanvasRenderingContext2D, t: number, now: number): void {
    const rise = Math.min(1, t / 0.35);
    const boxH = t < 0.6 ? 230 * rise : 80;
    const color = this.golden ? '#e8b931' : '#e0566e';
    const y0 = -boxH;
    ctx.save();
    // Box.
    ctx.fillStyle = color;
    roundRect(ctx, -64, y0, 128, boxH, 6);
    ctx.fill();
    // Stripes.
    ctx.save();
    roundRect(ctx, -64, y0, 128, boxH, 6);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let x = -120; x < 120; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 10, 0);
      ctx.lineTo(x + 10 + boxH * 0.5, y0);
      ctx.lineTo(x + boxH * 0.5, y0);
      ctx.fill();
    }
    ctx.restore();
    // Ribbon.
    ctx.fillStyle = '#f7e08b';
    ctx.fillRect(-9, y0, 18, boxH);
    ctx.fillRect(-64, y0 + boxH * 0.45, 128, 14);
    // Gift tag.
    if (t >= 0.6 && this.winnerName) {
      ctx.save();
      ctx.translate(36, y0 + 26);
      ctx.rotate(-0.12 + Math.sin(now * 0.004) * 0.05);
      ctx.fillStyle = '#fff8e8';
      roundRect(ctx, -22, -9, 50, 20, 4);
      ctx.fill();
      ctx.fillStyle = this.winnerColor;
      ctx.beginPath();
      ctx.arc(-16, 1, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.winnerName.slice(0, 8), 5, 1.5);
      ctx.restore();
    }
    // Lid: on top while closed, then pops off and spins away.
    if (t < 0.6) {
      ctx.fillStyle = this.golden ? '#c9971c' : '#c93d55';
      roundRect(ctx, -70, y0 - 14, 140, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#f7e08b';
      ctx.fillRect(-9, y0 - 14, 18, 18);
      if (rise >= 1) this.drawBow(ctx, 0, y0 - 16, 1, '#f7e08b');
    } else if (t < 1.6) {
      const k = t - 0.6;
      ctx.save();
      ctx.translate(70 * k, -230 - 120 * k + 260 * k * k);
      ctx.rotate(k * 5);
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.fillStyle = this.golden ? '#c9971c' : '#c93d55';
      roundRect(ctx, -70, -9, 140, 18, 5);
      ctx.fill();
      this.drawBow(ctx, 0, -10, 1, '#f7e08b');
      ctx.restore();
    }
    ctx.restore();
  }

  private drawBow(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = color;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(side * 24, -22, side * 34, 4, 0, 0);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, -1, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
