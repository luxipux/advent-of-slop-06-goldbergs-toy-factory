import './style.css';
import { Race, STEP_MS, WORLD_W, WORLD_H } from './world';
import { Renderer, type Camera } from './render';
import { hashSeed, randomSeedText } from './rng';
import { Toy } from './toy';
import { CONTRAPTIONS } from './world';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <div class="stage"><canvas class="view"></canvas>
    <div class="bar"><button class="start">▶ Start</button></div>
    <canvas class="toy"></canvas>
  </div>`;

const canvas = app.querySelector<HTMLCanvasElement>('canvas.view') as HTMLCanvasElement;
const startBtn = app.querySelector<HTMLButtonElement>('button.start') as HTMLButtonElement;
const renderer = new Renderer(canvas);
const toy = new Toy(app.querySelector<HTMLCanvasElement>('canvas.toy') as HTMLCanvasElement);
let seedText = randomSeedText();
let race = new Race({ seed: hashSeed(seedText), marbleCount: 6, pieces: [] });
toy.reset(race.seed);
const cam: Camera = { x: 300, y: 200, scale: 1 };
let acc = 0;
let last = performance.now();

startBtn.addEventListener('click', () => {
  if (race.state === 'ready') {
    race.start();
    startBtn.textContent = '↺ Reset';
  } else {
    race.dispose();
    seedText = randomSeedText();
    race = new Race({ seed: hashSeed(seedText), marbleCount: 6, pieces: [] });
    toy.reset(race.seed);
    startBtn.textContent = '▶ Start';
  }
});

function frame(now: number): void {
  const dt = Math.min(100, now - last);
  last = now;
  acc += dt;
  let n = 0;
  while (acc >= STEP_MS && n < 8) {
    race.step();
    acc -= STEP_MS;
    n++;
  }
  if (n >= 8) acc = 0;
  for (const e of race.drain()) {
    if (e.type === 'trigger') {
      const m = race.marbles[e.marble];
      if (!m) continue;
      const def = CONTRAPTIONS[e.id];
      if (e.id === 'bell') {
        toy.finalizeHeart(m.lane === 'wheel' ? 'gear' : m.lane === 'trampoline' ? 'spring' : null, now);
        toy.wrap(now, m.name, m.color);
        renderer.burst(e.x, e.y, 'confetti', 120, undefined, 6);
      } else {
        toy.build(def.part, now, m.name, m.color, e.id === 'wheel' ? 'gear' : e.id === 'trampoline' ? 'spring' : undefined);
        renderer.burst(e.x, e.y, 'spark', 14, ['#ffcf4a', '#fff3c4', m.color], 4);
      }
    } else if (e.type === 'nudge') {
      renderer.burst(e.x, e.y, 'puff', 8, ['#fff8e8'], 2);
    }
  }
  const leader = race.leader();
  cam.scale = Math.min(1.4, Math.max(0.5, renderer.width / 760));
  const halfW = renderer.width / 2 / cam.scale;
  const halfH = renderer.height / 2 / cam.scale;
  const tx = Math.min(WORLD_W - halfW, Math.max(halfW, leader.body.position.x));
  const ty = Math.min(WORLD_H - halfH, Math.max(halfH - 100, leader.body.position.y));
  cam.x += (tx - cam.x) * 0.08;
  cam.y += (ty - cam.y) * 0.08;
  renderer.updateParticles(dt / 16.67);
  renderer.draw(race, cam, now, true, false, -1);
  toy.draw(now);
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => {
  renderer.resize();
  toy.resize();
});
renderer.resize();
toy.resize();
requestAnimationFrame(frame);
