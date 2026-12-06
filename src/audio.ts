// Tiny WebAudio synth: clicks, clacks, boings, a toy-train toot and bells. Muted until switched on.

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private last = new Map<string, number>();
  muted = true;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted && !this.ctx) this.init();
    if (this.ctx && !muted && this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  private init(): void {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 0.2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  private ready(key: string, gapMs: number): AudioContext | null {
    if (this.muted || !this.ctx || !this.master) return null;
    const now = performance.now();
    if (now - (this.last.get(key) ?? 0) < gapMs) return null;
    this.last.set(key, now);
    return this.ctx;
  }

  click(strength: number, kind: 'wood' | 'brass' | 'marble' | 'wall'): void {
    const ctx = this.ready('click-' + kind, kind === 'marble' ? 40 : 30);
    if (!ctx || !this.noise || !this.master) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'brass' ? 3200 : kind === 'marble' ? 4200 : 1500;
    bp.Q.value = kind === 'brass' ? 12 : 4;
    const g = ctx.createGain();
    const vol = Math.min(0.5, 0.04 + strength * 0.03);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'brass' ? 0.12 : 0.05));
    src.connect(bp).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.1, 0.15);
  }

  domino(): void {
    const ctx = this.ready('domino', 45);
    if (!ctx || !this.master) return;
    this.tone(1800 + Math.random() * 300, 0.04, 'square', 0.06);
  }

  boing(): void {
    const ctx = this.ready('boing', 80);
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
  }

  toot(): void {
    const ctx = this.ready('toot', 400);
    if (!ctx) return;
    this.tone(523, 0.16, 'square', 0.07, 0);
    this.tone(659, 0.16, 'square', 0.07, 0);
    this.tone(523, 0.22, 'square', 0.07, 0.2);
    this.tone(659, 0.22, 'square', 0.07, 0.2);
  }

  ding(note = 0): void {
    const ctx = this.ready('ding' + note, 60);
    if (!ctx) return;
    const f = 880 * Math.pow(2, note / 12);
    this.tone(f, 0.5, 'sine', 0.14);
    this.tone(f * 2.76, 0.25, 'sine', 0.04);
  }

  bell(): void {
    const ctx = this.ready('bell', 120);
    if (!ctx) return;
    const base = 660;
    [1, 2.0, 2.76, 5.4].forEach((r, i) => this.tone(base * r, 1.6 / (i + 1), 'sine', 0.18 / (i + 1)));
  }

  fanfare(): void {
    const ctx = this.ready('fanfare', 1000);
    if (!ctx) return;
    [0, 4, 7, 12].forEach((n, i) => this.tone(523 * Math.pow(2, n / 12), 0.3, 'triangle', 0.12, i * 0.12));
    this.tone(523 * 2, 0.8, 'triangle', 0.12, 0.5);
  }

  pop(): void {
    const ctx = this.ready('pop', 50);
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(600, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.12);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}
