// The wooden robot that the factory builds, one part per contraption, and its gift wrap.
import type { PartId } from './world';
import { mulberry32, shuffle } from './rng';
import { PASTELS, roundRect, gearPath } from './render';

export type HeartVariant = 'spring' | 'gear';

interface BuiltPart {
  at: number;
  by: string;
  byColor: string;
}

export const PART_ORDER: PartId[] = ['feet', 'legs', 'heart', 'torso', 'arms', 'head', 'face', 'antenna'];
export const PART_NAMES: Record<PartId, string> = {
  feet: 'feet',
  legs: 'legs',
  heart: 'heart',
  torso: 'body',
  arms: 'arms',
  head: 'head',
  face: 'face',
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
    this.colors = shuffle(mulberry32(seed ^ 0x5eed), PASTELS);
  }

  build(part: PartId, now: number, by: string, byColor: string, heart?: HeartVariant): void {
    if (this.parts.has(part)) return;
    if (heart) this.heart = heart;
    this.parts.set(part, { at: now, by, byColor });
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

  wrap(now: number, winnerName: string, winnerColor: string): void {
    for (const p of PART_ORDER) if (!this.parts.has(p)) this.parts.set(p, { at: now, by: winnerName, byColor: winnerColor });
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

    const wrapT = this.wrappedAt >= 0 ? (now - this.wrappedAt) / 1000 : -1;
    // Robot rises out of the gift box after the lid pops.
    let lift = 0;
    if (wrapT >= 0) lift = wrapT < 0.6 ? 0 : -Math.min(1, (wrapT - 0.6) / 0.35) * 34 + Math.max(0, Math.sin((wrapT - 0.95) * 9)) * Math.exp(-(wrapT - 0.95) * 3) * 10;
    if (wrapT >= 0) this.drawBoxBack(ctx, wrapT);
    ctx.save();
    ctx.translate(0, lift);
    if (wrapT < 0 || wrapT >= 0.6) this.drawRobot(ctx, now);
    ctx.restore();
    if (wrapT >= 0) this.drawBoxFront(ctx, wrapT, now);
    ctx.restore();
  }

  private pop(part: PartId, now: number): number {
    const p = this.parts.get(part);
    if (!p) return 0;
    const t = (now - p.at) / 450;
    if (t >= 1) return 1;
    // Overshoot pop.
    return Math.max(0.01, 1 + Math.sin(t * Math.PI) * 0.25 - (1 - t) * (1 - t) * 1.0);
  }

  private drawRobot(ctx: CanvasRenderingContext2D, now: number): void {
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
      const k = this.pop(id, now);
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
    const color = '#e0566e';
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
      ctx.fillStyle = '#c93d55';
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
      ctx.fillStyle = '#c93d55';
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
