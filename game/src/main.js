// Boot: read the seed, build the atoll, and either play or stage a screenshot scene.
import { Game } from './game.js';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7) || 7;

const canvas = document.getElementById('game');
let game;
try {
  game = new Game(canvas, { shot, seed });
  game.build(seed);
} catch (err) {
  const el = document.getElementById('err');
  el.classList.remove('hidden');
  el.textContent = `Tidewarden could not start: ${err.message}`;
  console.error(err);
  throw err;
}

window.__tidewarden = game;

function size() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  game.renderer.resize(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
}
window.addEventListener('resize', size);
size();

if (shot) {
  game.hud.setLoading(false);
  game.state = shot === 'title' ? 'title' : 'play';
  if (shot === 'title') {
    game.hud.showTitle(game.best);
  } else {
    game.hud.hideTitle();
    game.hud.el.vignette.classList.remove('hidden');
  }
  game.renderShot();
  let frames = 0;
  const fixedTime = 21.6;
  const frame = () => {
    game.renderer.time = fixedTime;
    if (game.options.shot === 'title') {
      // a slow, fixed orbital camera so the cover is the same every run
      game.camOverride = { pos: [30, 40, 112], target: [64, 39, 46], fov: 68 };
    }
    game.render();
    frames++;
    if (frames === 8) window.__shotReady = true;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
} else {
  game.loop();
  const begin = document.getElementById('begin');
  begin.addEventListener('click', () => game.startPlay());
  const again = document.getElementById('again');
  again.addEventListener('click', () => {
    game.restart();
    setTimeout(() => game.startPlay(), 60);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR' && game.state === 'end') {
      game.restart();
      setTimeout(() => game.startPlay(), 60);
    }
  });
}
