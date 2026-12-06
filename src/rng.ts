// Small seeded random numbers, so a race seed always builds the same race.

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turns any text into a 32-bit seed (FNV-1a). */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const syllables = ['ti', 'ko', 'ra', 'mu', 'pe', 'zo', 'la', 'bi', 'nu', 'ga', 'fe', 'do', 'wi', 'su'];

/** A short, pronounceable seed such as "kora-417". */
export function randomSeedText(): string {
  const r = mulberry32((Math.random() * 2 ** 32) >>> 0);
  const pick = () => syllables[Math.floor(r() * syllables.length)] ?? 'ti';
  return `${pick()}${pick()}-${100 + Math.floor(r() * 900)}`;
}

export function range(r: Rng, min: number, max: number): number {
  return min + (max - min) * r();
}

export function shuffle<T>(r: Rng, items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}
