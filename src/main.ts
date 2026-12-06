import './style.css';
import { Race, STEP_MS, WORLD_W, WORLD_H, FINISH_X, FINISH_Y, TRACK_LENGTH, CONTRAPTIONS, type Piece, type PieceKind, type Marble, type ContraptionId } from './world';
import { Renderer, type Camera } from './render';
import { hashSeed, randomSeedText } from './rng';
import { Toy, PART_ORDER, PART_NAMES } from './toy';
import { Sound } from './audio';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

const MAX_PIECES = 3;

app.innerHTML = `
<div class="factory">
  <section class="stage" aria-label="Marble run">
    <canvas class="view" aria-label="The toy factory marble run"></canvas>
    <div class="flash" aria-hidden="true"></div>
    <div class="ticker" aria-hidden="true"></div>
    <div class="toasts" aria-live="polite"></div>
    <div class="palette" hidden>
      <p class="palette-title">Sandbox · drag up to ${MAX_PIECES} pieces onto the track</p>
      <div class="tiles">
        <button class="tile" data-piece="ramp" title="Ramp: tap it on the track to tilt">${icon('ramp')}<span>Ramp</span></button>
        <button class="tile" data-piece="bumper" title="Bumper: bounces marbles away">${icon('bumper')}<span>Bumper</span></button>
        <button class="tile" data-piece="fan" title="Fan: tap it on the track to turn">${icon('fan')}<span>Fan</span></button>
      </div>
      <p class="palette-hint">Tap a placed piece to turn it · drag it off the track to remove</p>
      <button class="clear-pieces">Clear pieces</button>
    </div>
    <div class="photo" hidden>
      <div class="polaroid">
        <img alt="Photo finish" />
        <p class="photo-title">Photo finish!</p>
        <p class="photo-sub"></p>
      </div>
    </div>
    <div class="results" hidden></div>
    <nav class="controls" aria-label="Race controls">
      <button class="ctl primary" data-act="start"><b>▶</b><span>Start</span></button>
      <button class="ctl" data-act="slow" aria-pressed="false"><b>🐢</b><span>Slow-mo</span></button>
      <button class="ctl" data-act="cam" aria-pressed="false"><b>🎥</b><span>Follow</span></button>
      <button class="ctl" data-act="seed" title="New random race"><b>🎲</b><span class="seed-text"></span></button>
      <button class="ctl" data-act="sandbox" aria-pressed="false"><b>🧰</b><span>Sandbox</span></button>
      <button class="ctl" data-act="sound" aria-pressed="false" title="Sound is off"><b>🔇</b><span>Sound</span></button>
    </nav>
  </section>
  <aside class="panel">
    <header class="title">
      <h1>Goldberg’s Toy Factory</h1>
      <p>Marble Race · every contraption a marble trips builds a piece of today’s toy</p>
    </header>
    <section class="card bet">
      <div class="card-head"><h2>Bet on a marble</h2><div class="count" role="group" aria-label="Number of marbles"><button data-n="4">4</button><button data-n="5">5</button><button data-n="6">6</button></div></div>
      <div class="chips"></div>
      <p class="bet-note"></p>
    </section>
    <section class="card board">
      <div class="card-head"><h2>Leaderboard</h2><span class="clock">0.00 s</span></div>
      <ol class="rows"></ol>
    </section>
    <section class="card workshop">
      <div class="card-head"><h2>Toy workshop</h2><span class="toy-name"></span></div>
      <div class="workshop-body">
        <canvas class="toy"></canvas>
        <ul class="parts"></ul>
      </div>
    </section>
  </aside>
</div>`;

function q<T extends Element>(sel: string): T {
  const el = app?.querySelector<T>(sel);
  if (!el) throw new Error('Missing ' + sel);
  return el;
}

const canvas = q<HTMLCanvasElement>('canvas.view');
const stage = q<HTMLElement>('.stage');
const ticker = q<HTMLElement>('.ticker');
const toasts = q<HTMLElement>('.toasts');
const palette = q<HTMLElement>('.palette');
const photo = q<HTMLElement>('.photo');
const photoImg = q<HTMLImageElement>('.photo img');
const photoSub = q<HTMLElement>('.photo-sub');
const results = q<HTMLElement>('.results');
const chips = q<HTMLElement>('.chips');
const betNote = q<HTMLElement>('.bet-note');
const rows = q<HTMLOListElement>('.rows');
const clockEl = q<HTMLElement>('.clock');
const partsEl = q<HTMLUListElement>('.parts');
const toyName = q<HTMLElement>('.toy-name');
const btn = (act: string) => q<HTMLButtonElement>(`button[data-act="${act}"]`);
const label = (b: HTMLElement, sel: string) => b.querySelector(sel) as HTMLElement;

const renderer = new Renderer(canvas);
const toy = new Toy(q<HTMLCanvasElement>('canvas.toy'));
const sound = new Sound();

// ------------------------------------------------------------------ state

const debug = new URLSearchParams(location.search).has('debug');
let seedText = decodeURIComponent(location.hash.replace(/^#/, '')).replace(/[^\w-]/g, '').slice(0, 24) || randomSeedText();
let marbleCount = 6;
let pieces: Piece[] = [];
let race = new Race({ seed: hashSeed(seedText), marbleCount, pieces });
let bet: number | null = null;
let slow = false;
let camMode: 'follow' | 'full' = 'follow';
let sandbox = false;
const cam: Camera = { x: 330, y: 230, scale: 1 };
let manualPan: { x: number; y: number } | null = null;
let acc = 0;
let last = performance.now();
let photoPending = false;
let pulseUntil = 0; // real-time ms until which the photo-finish slow-down lasts
let lastBoard = 0;
let shownResults = false;
const score = loadScore();

function loadScore(): { wins: number; bets: number } {
  try {
    const raw = localStorage.getItem('gtf-score');
    if (raw) {
      const v = JSON.parse(raw) as { wins?: unknown; bets?: unknown };
      if (typeof v.wins === 'number' && typeof v.bets === 'number') return { wins: v.wins, bets: v.bets };
    }
  } catch {
    /* storage may be unavailable */
  }
  return { wins: 0, bets: 0 };
}

function saveScore(): void {
  try {
    localStorage.setItem('gtf-score', JSON.stringify(score));
  } catch {
    /* ignore */
  }
}

function rebuild(): void {
  race.dispose();
  race = new Race({ seed: hashSeed(seedText), marbleCount, pieces });
  toy.reset(race.seed);
  if (bet !== null && bet >= race.marbles.length) bet = null;
  renderer.highlight = bet;
  renderer.particles = [];
  photoPending = false;
  pulseUntil = 0;
  shownResults = false;
  if (!sandbox) manualPan = null;
  photo.hidden = true;
  results.hidden = true;
  toasts.replaceChildren();
  try {
    history.replaceState(null, '', '#' + seedText);
  } catch {
    /* ignore */
  }
  renderChips();
  renderParts();
  buildRows();
  updateControls();
}

// ------------------------------------------------------------------ controls

btn('start').addEventListener('click', () => {
  if (race.state === 'ready') {
    race.start();
    manualPan = null;
    renderChips();
    sound.pop();
    if (sandbox) setSandbox(false);
  } else {
    rebuild();
  }
  updateControls();
});

btn('slow').addEventListener('click', () => {
  slow = !slow;
  updateControls();
});

btn('cam').addEventListener('click', () => {
  camMode = camMode === 'follow' ? 'full' : 'follow';
  manualPan = null;
  updateControls();
});

btn('seed').addEventListener('click', () => {
  seedText = randomSeedText();
  rebuild();
});

btn('sandbox').addEventListener('click', () => setSandbox(!sandbox));

btn('sound').addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  if (!sound.muted) sound.ding(4);
  updateControls();
});

q<HTMLButtonElement>('.clear-pieces').addEventListener('click', () => {
  pieces = [];
  if (race.state === 'ready') rebuild();
  updateControls();
});

for (const b of app.querySelectorAll<HTMLButtonElement>('.count button')) {
  b.addEventListener('click', () => {
    if (race.state === 'running') return;
    marbleCount = Number(b.dataset.n);
    rebuild();
  });
}

function setSandbox(on: boolean): void {
  sandbox = on;
  if (on && race.state !== 'ready') rebuild();
  if (on) camMode = 'follow';
  updateControls();
}

function updateControls(): void {
  const start = btn('start');
  const ready = race.state === 'ready';
  label(start, 'b').textContent = ready ? '▶' : '↺';
  label(start, 'span').textContent = ready ? 'Start' : 'Reset';
  start.title = ready ? 'Open the gate' : 'Run the same race again';
  btn('slow').setAttribute('aria-pressed', String(slow));
  btn('cam').setAttribute('aria-pressed', String(camMode === 'full'));
  label(btn('cam'), 'span').textContent = camMode === 'follow' ? 'Follow' : 'Full view';
  btn('sandbox').setAttribute('aria-pressed', String(sandbox));
  btn('sound').setAttribute('aria-pressed', String(!sound.muted));
  label(btn('sound'), 'b').textContent = sound.muted ? '🔇' : '🔊';
  btn('sound').title = sound.muted ? 'Sound is off' : 'Sound is on';
  label(btn('seed'), '.seed-text').textContent = seedText;
  palette.hidden = !sandbox;
  for (const t of palette.querySelectorAll<HTMLButtonElement>('.tile')) t.disabled = !ready || pieces.length >= MAX_PIECES;
  for (const b of app!.querySelectorAll<HTMLButtonElement>('.count button')) {
    b.classList.toggle('on', Number(b.dataset.n) === marbleCount);
    b.disabled = race.state === 'running';
  }
  for (const c of chips.querySelectorAll<HTMLButtonElement>('button')) c.disabled = !ready;
  stage.classList.toggle('sandboxing', sandbox && ready);
  q<HTMLElement>('.panel').classList.toggle('racing', !ready);
}

// ------------------------------------------------------------------ betting

function renderChips(): void {
  chips.replaceChildren(
    ...race.marbles.map((m) => {
      const b = document.createElement('button');
      b.className = 'chip' + (bet === m.index ? ' on' : '');
      b.innerHTML = `<i style="--c:${m.color}">${m.number}</i><span>${m.name}</span>`;
      b.setAttribute('aria-pressed', String(bet === m.index));
      b.disabled = race.state !== 'ready';
      b.addEventListener('click', () => {
        if (race.state !== 'ready') return;
        bet = bet === m.index ? null : m.index;
        renderer.highlight = bet;
        sound.ding(m.index);
        renderChips();
        updateBoard();
      });
      return b;
    }),
  );
  const pick = bet !== null ? race.marbles[bet] : undefined;
  const record = score.bets > 0 ? ` · your record ${score.wins}/${score.bets}` : '';
  const idle = race.state === 'ready' ? 'Pick a favourite before the gate opens' : 'No bet on this race';
  betNote.textContent = pick ? `You’re backing ${pick.name} (No. ${pick.number})${record}` : idle + record;
}

// ------------------------------------------------------------------ leaderboard

const ROW_H = 34;
const rowEls = new Map<number, HTMLLIElement>();

function buildRows(): void {
  rowEls.clear();
  rows.replaceChildren();
  for (const m of race.marbles) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="pos"></span><i style="--c:${m.color}">${m.number}</i><span class="name">${m.name}</span><span class="lane"></span><span class="status"></span>`;
    rows.append(li);
    rowEls.set(m.index, li);
  }
  rows.style.height = `${race.marbles.length * ROW_H}px`;
  updateBoard();
}

function updateBoard(): void {
  const standings = race.standings();
  const first = race.finishOrder[0];
  const winner = first !== undefined ? race.marbles[first] : undefined;
  standings.forEach((m, i) => {
    const li = rowEls.get(m.index);
    if (!li) return;
    li.style.transform = `translateY(${i * ROW_H}px)`;
    li.classList.toggle('bet', bet === m.index);
    li.classList.toggle('done', m.finished);
    label(li, '.pos').textContent = String(i + 1);
    const lane = label(li, '.lane');
    lane.textContent = m.lane === 'trampoline' ? '🤸' : m.lane === 'wheel' ? '⚙️' : '';
    lane.title = m.lane ? `took the ${m.lane === 'wheel' ? 'spinning wheel' : 'trampoline'} lane` : '';
    const status = label(li, '.status');
    if (m.finished) {
      const t = m.finishTime / 1000;
      status.textContent = winner && winner !== m ? `+${(t - winner.finishTime / 1000).toFixed(2)} s` : `${t.toFixed(2)} s`;
    } else {
      if (!status.querySelector('.bar')) status.innerHTML = '<span class="bar"><span></span></span>';
      const pct = Math.max(2, Math.min(100, (m.progress / TRACK_LENGTH) * 100));
      label(status, '.bar > span').style.width = `${pct}%`;
    }
  });
  clockEl.textContent = `${(race.time / 1000).toFixed(2)} s`;
  ticker.innerHTML =
    race.state === 'ready'
      ? ''
      : standings
          .slice(0, 3)
          .map((m, i) => `<span><b>${i + 1}</b><i style="--c:${m.color}">${m.number}</i>${m.name}</span>`)
          .join('');
}

// ------------------------------------------------------------------ toy parts list

function renderParts(): void {
  const byPart = new Map<string, ContraptionId[]>();
  for (const id of Object.keys(CONTRAPTIONS) as ContraptionId[]) {
    const part = CONTRAPTIONS[id].part;
    byPart.set(part, [...(byPart.get(part) ?? []), id]);
  }
  partsEl.replaceChildren(
    ...PART_ORDER.map((p) => {
      const li = document.createElement('li');
      const built = toy.parts.get(p);
      const sources = (byPart.get(p) ?? []).map((id) => CONTRAPTIONS[id].label).join(' / ');
      li.className = built ? 'built' : '';
      li.innerHTML = built ? `<b>${PART_NAMES[p]}</b><span><i style="--c:${built.byColor}"></i>${built.by}</span>` : `<b>${PART_NAMES[p]}</b><span>${sources}</span>`;
      return li;
    }),
  );
  toyName.textContent = `wooden robot · batch ${seedText}`;
}

// ------------------------------------------------------------------ toasts

function toast(html: string, color: string): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.setProperty('--c', color);
  el.innerHTML = html;
  toasts.prepend(el);
  const max = renderer.width < 600 ? 2 : 3;
  while (toasts.children.length > max) toasts.lastElementChild?.remove();
  window.setTimeout(() => el.classList.add('out'), 2600);
  window.setTimeout(() => el.remove(), 3200);
}

// ------------------------------------------------------------------ race events

const notes: Record<ContraptionId, number> = { dominoes: 0, seesaw: 2, trampoline: 4, wheel: 4, funnel: 5, conveyor: 7, bucket: 9, train: 11, bell: 12 };

function handleEvents(now: number): void {
  for (const e of race.drain()) {
    switch (e.type) {
      case 'trigger': {
        const m = race.marbles[e.marble];
        if (!m || e.id === 'bell') break;
        const def = CONTRAPTIONS[e.id];
        sound.ding(notes[e.id]);
        toy.build(def.part, now, m.name, m.color, e.id === 'wheel' ? 'gear' : e.id === 'trampoline' ? 'spring' : undefined);
        renderer.burst(e.x, e.y, 'spark', 16, ['#ffcf4a', '#fff3c4', m.color], 4);
        toast(`<b>${def.label}</b> built the <b>${PART_NAMES[def.part]}</b><span> · tripped by ${m.name}</span>`, m.color);
        renderParts();
        break;
      }
      case 'hit':
        sound.click(e.strength, e.kind);
        break;
      case 'boing':
        sound.boing();
        renderer.burst(e.x, e.y + 10, 'spark', 4, ['#f5b5c8', '#fff'], 2);
        break;
      case 'domino':
        sound.domino();
        break;
      case 'toot':
        sound.toot();
        break;
      case 'gate':
        renderer.burst(300, 150, 'puff', 10, ['#fff8e8'], 2);
        break;
      case 'nudge':
        renderer.burst(e.x, e.y, 'puff', 8, ['#fff8e8'], 2);
        break;
      case 'finish': {
        const m = race.marbles[e.marble];
        if (!m) break;
        sound.bell();
        renderer.burst(FINISH_X - 30, FINISH_Y - 40, 'note', 2, [m.color], 1);
        if (e.place === 1) onWinner(m, now);
        else if (e.place === 2) {
          const w = race.marbles[race.finishOrder[0] ?? -1];
          if (w) photoSub.innerHTML = `<b style="color:${w.color}">${w.name}</b> beats ${m.name} by ${((m.finishTime - w.finishTime) / 1000).toFixed(2)} s`;
        }
        break;
      }
    }
  }
}

function onWinner(m: Marble, now: number): void {
  sound.fanfare();
  const flash = q<HTMLElement>('.flash');
  flash.classList.remove('on');
  void flash.offsetWidth;
  flash.classList.add('on');
  renderer.burst(FINISH_X, FINISH_Y + 40, 'confetti', 160, undefined, 7);
  pulseUntil = now + 1400;
  photoPending = true;
  photoSub.innerHTML = `<b style="color:${m.color}">${m.name}</b> · No. ${m.number} · ${(m.finishTime / 1000).toFixed(2)} s`;
  toy.finalizeHeart(m.lane === 'wheel' ? 'gear' : m.lane === 'trampoline' ? 'spring' : null, now);
  toy.wrap(now, m.name, m.color);
  renderParts();
  toast(`🎁 The robot pops out gift-wrapped for <b>${m.name}</b>!`, m.color);
}

function showResults(): void {
  shownResults = true;
  const order = race.finishOrder.map((i) => race.marbles[i]).filter((m): m is Marble => !!m);
  const w = order[0];
  if (!w) return;
  let betLine = '';
  if (bet !== null) {
    const pick = race.marbles[bet];
    if (pick) {
      score.bets++;
      if (pick.place === 1) score.wins++;
      saveScore();
      betLine =
        pick.place === 1
          ? `<p class="win">Your bet on ${pick.name} came in first! Record ${score.wins}/${score.bets}</p>`
          : `<p>Your pick ${pick.name} finished ${ordinal(pick.place)}. Record ${score.wins}/${score.bets}</p>`;
    }
  }
  const medals = ['🥇', '🥈', '🥉'];
  results.innerHTML = `
    <div class="results-card">
      <h3>${w.name} wins race ${seedText}!</h3>
      <ol>${order
        .slice(0, 3)
        .map((m, i) => `<li><span>${medals[i]}</span><i style="--c:${m.color}">${m.number}</i>${m.name}<em>${(m.finishTime / 1000).toFixed(2)} s</em></li>`)
        .join('')}</ol>
      ${betLine}
      <div class="results-actions"><button data-r="again">↺ Replay</button><button data-r="new">🎲 New race</button><button data-r="close">✕</button></div>
    </div>`;
  results.hidden = false;
  photo.hidden = true;
  results.querySelector('[data-r="again"]')?.addEventListener('click', () => rebuild());
  results.querySelector('[data-r="new"]')?.addEventListener('click', () => {
    seedText = randomSeedText();
    rebuild();
  });
  results.querySelector('[data-r="close"]')?.addEventListener('click', () => (results.hidden = true));
  renderChips();
}

function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return n + 'th';
  return n + (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
}

// ------------------------------------------------------------------ camera

function followScale(): number {
  return Math.max(0.5, Math.min(1.35, Math.min(renderer.width / (renderer.width < 600 ? 560 : 720), renderer.height / 470)));
}

function updateCamera(dt: number): void {
  let target: { x: number; y: number; scale: number };
  if (camMode === 'full') {
    const scale = Math.min(renderer.width / (WORLD_W + 20), renderer.height / (WORLD_H + 40));
    target = { x: WORLD_W / 2, y: WORLD_H / 2 - 10, scale };
  } else {
    const scale = followScale();
    let p: { x: number; y: number };
    if (manualPan) p = manualPan;
    else if (race.state === 'ready') p = { x: 330, y: 230 };
    else if (pulseUntil > performance.now() || race.state === 'finished') p = { x: FINISH_X + 40, y: FINISH_Y + 20 };
    else {
      const l = race.leader();
      p = l.finished ? { x: FINISH_X + 40, y: FINISH_Y + 20 } : { x: l.body.position.x, y: l.body.position.y + 40 };
    }
    const halfW = renderer.width / 2 / scale;
    const halfH = renderer.height / 2 / scale;
    target = {
      x: halfW * 2 >= WORLD_W ? WORLD_W / 2 : Math.min(WORLD_W - halfW, Math.max(halfW, p.x)),
      y: Math.min(WORLD_H + 20 - halfH, Math.max(halfH - 60, p.y)),
      scale,
    };
    if (manualPan) {
      manualPan.x = target.x;
      manualPan.y = target.y;
    }
  }
  const k = manualPan ? 1 : 1 - Math.pow(0.9, dt / 16.67);
  cam.x += (target.x - cam.x) * k;
  cam.y += (target.y - cam.y) * k;
  cam.scale += (target.scale - cam.scale) * Math.min(1, k * 1.4);
}

// ------------------------------------------------------------------ pointer: panning and sandbox

type Drag =
  | { kind: 'pan'; sx: number; sy: number; cx: number; cy: number }
  | { kind: 'piece'; index: number; sx: number; sy: number; moved: boolean }
  | { kind: 'new'; piece: PieceKind; ghost: HTMLElement };
let drag: Drag | null = null;
let hoverPiece = -1;
let panTimer = 0;

function canvasPoint(e: PointerEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function pieceAt(wx: number, wy: number): number {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i] as Piece;
    const reach = p.kind === 'ramp' ? 80 : 40;
    if (Math.hypot(p.x - wx, p.y - wy) < reach) return i;
  }
  return -1;
}

function insideTrack(wx: number, wy: number): boolean {
  return wx > 60 && wx < 940 && wy > 40 && wy < 2180;
}

canvas.addEventListener('pointerdown', (e) => {
  const s = canvasPoint(e);
  const w = renderer.toWorld(cam, s.x, s.y);
  if (sandbox && race.state === 'ready') {
    const i = pieceAt(w.x, w.y);
    if (i >= 0) {
      drag = { kind: 'piece', index: i, sx: s.x, sy: s.y, moved: false };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
  }
  if (camMode === 'follow') {
    drag = { kind: 'pan', sx: s.x, sy: s.y, cx: cam.x, cy: cam.y };
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener('pointermove', (e) => {
  const s = canvasPoint(e);
  if (!drag) {
    if (sandbox) {
      const w = renderer.toWorld(cam, s.x, s.y);
      hoverPiece = pieceAt(w.x, w.y);
      canvas.style.cursor = hoverPiece >= 0 ? 'grab' : '';
    }
    return;
  }
  if (drag.kind === 'pan') {
    if (Math.hypot(s.x - drag.sx, s.y - drag.sy) < 4 && !manualPan) return;
    window.clearTimeout(panTimer);
    manualPan = { x: drag.cx - (s.x - drag.sx) / cam.scale, y: drag.cy - (s.y - drag.sy) / cam.scale };
  } else if (drag.kind === 'piece') {
    if (Math.hypot(s.x - drag.sx, s.y - drag.sy) > 6) drag.moved = true;
    if (drag.moved) {
      const w = renderer.toWorld(cam, s.x, s.y);
      for (const list of [pieces, race.pieces]) {
        const p = list[drag.index];
        if (p) {
          p.x = w.x;
          p.y = w.y;
        }
      }
    }
  }
});

function endDrag(e: PointerEvent): void {
  if (!drag) return;
  if (drag.kind === 'pan' && race.state === 'running' && manualPan) {
    // During a race the camera drifts back to the leader after a look around.
    panTimer = window.setTimeout(() => (manualPan = null), 1800);
  }
  if (drag.kind === 'piece') {
    const p = pieces[drag.index];
    if (p) {
      if (!drag.moved) {
        p.angle = p.kind === 'ramp' ? nextRampAngle(p.angle) : p.kind === 'fan' ? p.angle - Math.PI / 4 : 0;
        sound.pop();
      } else {
        const s = canvasPoint(e);
        const w = renderer.toWorld(cam, s.x, s.y);
        const off = s.x < 0 || s.y < 0 || s.x > renderer.width || s.y > renderer.height;
        if (off || !insideTrack(w.x, w.y)) pieces.splice(drag.index, 1);
      }
      rebuild();
    }
  }
  drag = null;
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener(
  'wheel',
  (e) => {
    if (camMode !== 'follow') return;
    e.preventDefault();
    manualPan = { x: cam.x + e.deltaX / cam.scale, y: cam.y + e.deltaY / cam.scale };
    window.clearTimeout(panTimer);
    if (race.state === 'running') panTimer = window.setTimeout(() => (manualPan = null), 1800);
  },
  { passive: false },
);

function nextRampAngle(a: number): number {
  const steps = [0.3, 0.6, 0, -0.3, -0.6];
  const i = steps.findIndex((s) => Math.abs(s - a) < 0.01);
  return steps[(i + 1) % steps.length] ?? 0;
}

for (const tile of palette.querySelectorAll<HTMLButtonElement>('.tile')) {
  tile.addEventListener('pointerdown', (e) => {
    if (tile.disabled) return;
    e.preventDefault();
    const kind = tile.dataset.piece as PieceKind;
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.innerHTML = icon(kind);
    document.body.append(ghost);
    moveGhost(ghost, e.clientX, e.clientY);
    drag = { kind: 'new', piece: kind, ghost };
    tile.setPointerCapture(e.pointerId);
  });
  tile.addEventListener('pointermove', (e) => {
    if (drag?.kind === 'new') moveGhost(drag.ghost, e.clientX, e.clientY);
  });
  tile.addEventListener('pointerup', (e) => {
    if (drag?.kind !== 'new') return;
    drag.ghost.remove();
    const r = canvas.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const target = document.elementFromPoint(e.clientX, e.clientY);
    const overPalette = !!target && palette.contains(target);
    if (!overPalette && sx >= 0 && sy >= 0 && sx <= r.width && sy <= r.height && pieces.length < MAX_PIECES) {
      const w = renderer.toWorld(cam, sx, sy);
      if (insideTrack(w.x, w.y)) {
        pieces.push({ kind: drag.piece, x: w.x, y: w.y, angle: drag.piece === 'fan' ? -Math.PI / 2 : drag.piece === 'ramp' ? 0.3 : 0 });
        sound.pop();
        rebuild();
      }
    }
    drag = null;
  });
  tile.addEventListener('pointercancel', () => {
    if (drag?.kind === 'new') drag.ghost.remove();
    drag = null;
  });
}

function moveGhost(g: HTMLElement, x: number, y: number): void {
  g.style.transform = `translate(${x - 28}px, ${y - 28}px)`;
}

// ------------------------------------------------------------------ main loop

function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  const pulse = now < pulseUntil;
  const timeScale = pulse ? 0.22 : slow ? 0.3 : 1;
  acc += dt * timeScale;
  let n = 0;
  while (acc >= STEP_MS && n < 8) {
    race.step();
    acc -= STEP_MS;
    n++;
  }
  if (n >= 8) acc = 0;
  handleEvents(now);
  updateCamera(dt);
  renderer.updateParticles((dt / 16.67) * (pulse ? 0.35 : slow ? 0.5 : 1));
  renderer.draw(race, cam, now, true, sandbox && race.state === 'ready', hoverPiece);
  if (photoPending) {
    // Snap once the winner is in the picture (or give up waiting after a moment).
    const w0 = race.marbles[race.finishOrder[0] ?? -1];
    const sp = w0 ? renderer.toScreen(cam, w0.body.position.x, w0.body.position.y) : { x: 0, y: 0 };
    const inView = sp.x > 40 && sp.x < renderer.width - 40 && sp.y > 40 && sp.y < renderer.height - 90;
    if (inView || now > pulseUntil - 200) {
      photoPending = false;
      takePhoto();
    }
  }
  toy.draw(now);
  if (now - lastBoard > 120) {
    lastBoard = now;
    updateBoard();
  }
  if (race.state === 'finished' && !shownResults && now > pulseUntil + 2500) {
    showResults();
    updateControls();
  }
  requestAnimationFrame(frame);
}

function takePhoto(): void {
  // A crop around the winner at the line, like a photo-finish camera.
  const w0 = race.marbles[race.finishOrder[0] ?? -1];
  const at = w0 ? w0.body.position : { x: FINISH_X, y: FINISH_Y + 80 };
  const s = renderer.toScreen(cam, at.x + 10, at.y - 30);
  const h = Math.min(renderer.height * 0.8, 240 * cam.scale);
  const w = h * 1.4;
  const c = document.createElement('canvas');
  c.width = 336;
  c.height = 240;
  const g = c.getContext('2d');
  if (!g) return;
  const d = renderer.dpr;
  g.fillStyle = '#f2dcb3';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(canvas, (s.x - w / 2) * d, (s.y - h / 2) * d, w * d, h * d, 0, 0, c.width, c.height);
  g.fillStyle = 'rgba(255,230,180,0.15)';
  g.fillRect(0, 0, c.width, c.height);
  photoImg.src = c.toDataURL('image/jpeg', 0.85);
  photo.hidden = false;
}

function resize(): void {
  renderer.resize();
  toy.resize();
}

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLElement && e.target.closest('button, input, a')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  const act = key === ' ' || key === 'enter' ? 'start' : key === 's' ? 'slow' : key === 'c' ? 'cam' : key === 'n' ? 'seed' : key === 'm' ? 'sound' : '';
  if (!act) return;
  e.preventDefault();
  btn(act).click();
});

window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(stage);
rebuild();
resize();
cam.scale = followScale();
requestAnimationFrame(frame);

if (debug) {
  // Testing helpers, only with ?debug in the address.
  (window as unknown as Record<string, unknown>).__gtf = {
    get race() {
      return race;
    },
    ff(ms: number) {
      const end = race.time + ms;
      while (race.time < end && race.state === 'running') {
        race.step();
        if (race.finishOrder.length === 0) handleEvents(performance.now());
      }
    },
    setPieces(p: Piece[]) {
      pieces = p;
      rebuild();
    },
    setSandbox,
    pan(x: number, y: number) {
      manualPan = { x, y };
    },
  };
}

// ------------------------------------------------------------------ icons

function icon(kind: PieceKind): string {
  if (kind === 'ramp')
    return `<svg viewBox="0 0 56 56" aria-hidden="true"><g transform="rotate(-18 28 28)"><rect x="6" y="24" width="44" height="9" rx="4.5" fill="#a8e0c8"/><rect x="12" y="27" width="8" height="3" fill="#5fae8c"/><rect x="28" y="27" width="8" height="3" fill="#5fae8c"/></g></svg>`;
  if (kind === 'bumper')
    return `<svg viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="17" fill="#e0566e"/><circle cx="28" cy="28" r="10" fill="#fff8e8"/><circle cx="28" cy="28" r="4.5" fill="#e0566e"/></svg>`;
  return `<svg viewBox="0 0 56 56" aria-hidden="true"><rect x="10" y="12" width="12" height="32" rx="5" fill="#a9cdf0"/><ellipse cx="24" cy="21" rx="3" ry="8" fill="#5b8def"/><ellipse cx="24" cy="35" rx="3" ry="8" fill="#5b8def"/><path d="M30 20h16M30 28h20M30 36h16" stroke="#a9cdf0" stroke-width="3" stroke-linecap="round"/></svg>`;
}
