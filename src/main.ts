import './style.css';
import { Race, STEP_MS, WORLD_W, WORLD_H } from './world';
import { Renderer, type Camera } from './render';
import { hashSeed, randomSeedText } from './rng';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <div class="stage"><canvas class="view"></canvas>
    <div class="bar"><button class="start">▶ Start</button></div>
  </div>`;

const canvas = app.querySelector<HTMLCanvasElement>('canvas.view') as HTMLCanvasElement;
const startBtn = app.querySelector<HTMLButtonElement>('button.start') as HTMLButtonElement;
const renderer = new Renderer(canvas);
let seedText = randomSeedText();
let race = new Race({ seed: hashSeed(seedText), marbleCount: 6, pieces: [] });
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
  race.drain();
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
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => renderer.resize());
renderer.resize();
requestAnimationFrame(frame);
