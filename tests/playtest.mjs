// Real-browser play-test of Tidewarden: keyboard, mouse, pointer lock, collision, mining,
// placement, the tide, breath, bells, win, lose, restart and frame rate.
// Run it on Ubuntu under Xvfb with a headful Chromium: `xvfb-run -a node tests/playtest.mjs`.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const base = process.env.GAME_URL || 'http://127.0.0.1:8080';
const results = [];
const failures = [];

function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  if (!ok) failures.push(`${name}: ${detail}`);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch({
  headless: false,
  args: [
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage', '--window-size=1280,720',
    // Xvfb has no window manager, so Chromium would otherwise throttle rAF as occluded.
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
    '--force-device-scale-factor=1',
  ],
});
// A smaller viewport keeps the software rasteriser fast enough to drive real input on CI
// (the judged screenshots are captured separately at 1280x720).
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${base}/?seed=7`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__tidewarden && window.__tidewarden.world, null, { timeout: 90000 });
await page.waitForTimeout(700);

check('game boots with WebGL2', await page.evaluate(() => {
  const g = window.__tidewarden;
  return !!g && !!g.renderer && g.renderer.chunks.length > 0 && g.renderer.chunks.some((c) => c.count > 0);
}), 'chunks meshed with geometry');

check('title screen is visible', await page.locator('#title').isVisible());
const glState = await page.evaluate(() => {
  const c = document.getElementById('game');
  const gl = c.getContext('webgl2');
  return { err: gl.getError(), verts: window.__tidewarden.renderer.chunks.reduce((n, ch) => n + ch.count, 0) };
});
check('the terrain is drawn without WebGL errors', glState.err === 0 && glState.verts > 100000, `${glState.verts} vertices, GL error ${glState.err}`);
const titleShot = await page.screenshot();
check('the rendered frame is a detailed image, not a flat fill', titleShot.length > 30000, `${titleShot.length} bytes of PNG`);

await page.setViewportSize({ width: 640, height: 360 });
await page.click('#begin');
await page.waitForTimeout(700);
check('play begins and HUD shows', await page.locator('#hud.on').count() === 1);
check('pointer lock captured', await page.evaluate(() => !!document.pointerLockElement));

// ---- keyboard movement
const p0 = await page.evaluate(() => [...window.__tidewarden.player.pos]);
await page.keyboard.down('KeyW');
await page.waitForTimeout(2600);
await page.keyboard.up('KeyW');
const p1 = await page.evaluate(() => [...window.__tidewarden.player.pos]);
const moved = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
check('WASD moves the player', moved > 0.5, `moved ${moved.toFixed(2)} blocks`);

// ---- collision against the Bellspire wall
await page.evaluate(() => {
  const g = window.__tidewarden;
  g.player.pos = [64, 34, 72];
  g.player.vel = [0, 0, 0];
  g.player.yaw = Math.PI; // face -z, toward the spire
});
await page.keyboard.down('KeyW');
await page.waitForTimeout(1600);
await page.keyboard.up('KeyW');
const zAfter = await page.evaluate(() => window.__tidewarden.player.pos[2]);
check('solid blocks stop the player', zAfter > 68.0, `stopped at z=${zAfter.toFixed(2)}`);

// ---- mining a real block with the real mouse
const mine = await page.evaluate(async () => {
  const g = window.__tidewarden;
  // a dry square of the city terrace, feet on the real surface
  const x = 52;
  const z = 34;
  const top = g.topAt(x, z);
  g.player.pos = [x + 0.5, top + 1.05, z + 0.5];
  g.player.vel = [0, 0, 0];
  g.player.yaw = 0;
  g.player.pitch = -1.35;
  await new Promise((r) => setTimeout(r, 400));
  const hit = g.world.raycast(g.player.eye, g.player.forward(), 6.2);
  return hit ? { x: hit.x, y: hit.y, z: hit.z, id: hit.id } : null;
});
check('raycast finds a block under the crosshair', !!mine, mine ? `block ${mine.id} at ${mine.x},${mine.y},${mine.z}` : 'none');
if (mine) {
  await page.mouse.move(480, 270);
  await page.mouse.down();
  await page.waitForTimeout(6500);
  await page.mouse.up();
  const after = await page.evaluate((m) => {
    const g = window.__tidewarden;
    return { id: g.world.get(m.x, m.y, m.z), mined: g.stats.mined, score: g.score };
  }, mine);
  check('holding LMB breaks the block', after.mined > 0, `block now ${after.id}, mined ${after.mined}`);
  check('mining scores and yields a block', after.mined > 0 && after.score > 0, `score ${after.score}`);
}

// ---- placing a block
const place = await page.evaluate(async () => {
  const g = window.__tidewarden;
  // stand on the lighthouse rock and face its outer wall: the placement cell is
  // a free block in front of the wall, never one the player occupies
  const x = 88;
  const z = 48;
  g.player.pos = [x + 0.5, g.topAt(x, z) + 1.05, z + 0.5];
  g.player.vel = [0, 0, 0];
  g.player.yaw = Math.PI;
  g.player.pitch = 0;
  g.selected = 0;
  await new Promise((r) => setTimeout(r, 500));
  const before = g.inventory[1];
  const hit = g.world.raycast(g.player.eye, g.player.forward(), 6.2);
  const cell = hit ? g.world.get(hit.x + hit.nx, hit.y + hit.ny, hit.z + hit.nz) : null;
  return { before, hit, cell, feet: g.player.pos };
});
// a right-click can be the click that recaptures the pointer, so try it a few times
let placed = { placed: 0, inv: place.before };
for (let attempt = 0; attempt < 4 && placed.placed === 0; attempt++) {
  await page.mouse.move(480, 270);
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(800);
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(600);
  placed = await page.evaluate(() => {
    const g = window.__tidewarden;
    return { placed: g.stats.placed, inv: g.inventory[1], locked: g.input.locked };
  });
}
check('RMB places a block and spends inventory', placed.placed > 0 && placed.inv < place.before, `placed ${placed.placed}, limestone ${placed.inv}, pointer lock ${placed.locked}, cell was ${place.cell}`);

// ---- the tide actually raises the sea and floods the city
const tide = await page.evaluate(async () => {
  const g = window.__tidewarden;
  const low = g.tide.levelAt(10);
  const high = g.tide.levelAt(70);
  g.tide.t = 66;
  g.tide.level = g.tide.levelAt(66);
  g.player.pos = [60.5, 24.5, 40.5];
  await new Promise((r) => setTimeout(r, 1600));
  return { low, high, level: g.tide.level, headUnder: g.player.headUnder, oxygen: g.player.oxygen };
});
check('tide raises the whole sea six blocks', tide.high - tide.low > 5.5, `${tide.low.toFixed(1)} → ${tide.high.toFixed(1)}`);
check('high tide submerges the streets', tide.headUnder, `sea ${tide.level.toFixed(1)}, head under ${tide.headUnder}`);
check('breath drains under water', tide.oxygen < 100, `oxygen ${tide.oxygen.toFixed(1)}`);

// ---- an airstone makes a breathable pocket
const air = await page.evaluate(async () => {
  const g = window.__tidewarden;
  g.player.pos = [60.5, 21.5, 40.5];
  g.player.vel = [0, 0, 0];
  g.player.oxygen = 20;
  g.world.airstones.push({ x: 60, y: 22, z: 40 });
  await new Promise((r) => setTimeout(r, 3000));
  return g.player.oxygen;
});
check('an airstone refills breath below the tide', air > 35, `oxygen ${air.toFixed(1)}`);

// ---- ring a bell with E
const bell = await page.evaluate(async () => {
  const g = window.__tidewarden;
  g.tide.t = 10; g.tide.level = g.tide.levelAt(10);
  const b = g.bells.find((x) => !x.rung);
  g.player.pos = [b.x + 0.5, b.y - 0.6, b.z + 2.2];
  g.player.vel = [0, 0, 0];
  await new Promise((r) => setTimeout(r, 900));
  return { name: b.name, x: b.x, y: b.y, z: b.z, before: g.stats.bells };
});
await page.keyboard.press('KeyE');
await page.waitForTimeout(1200);
const bellAfter = await page.evaluate(() => {
  const g = window.__tidewarden;
  return { bells: g.stats.bells, score: g.score, maxOxygen: g.player.maxOxygen };
});
check('E rings the bell you stand beside', bellAfter.bells > bell.before, `bells ${bellAfter.bells}/${6} after ${bell.name}`);
check('a rung bell raises max breath', bellAfter.maxOxygen > 100, `max oxygen ${bellAfter.maxOxygen}`);

// ---- win: all bells, then the Great Bell at the crown
const won = await page.evaluate(async () => {
  const g = window.__tidewarden;
  g.bells.forEach((b, i) => { if (i > 0) b.rung = true; });
  g.stats.bells = 6;
  g.tide.t = 10; g.tide.level = g.tide.levelAt(10);
  g.player.pos = [g.info.spire.x + 0.5, g.info.spire.y + 2.2, g.info.spire.z + 0.5];
  g.player.vel = [0, 0, 0];
  await new Promise((r) => setTimeout(r, 500));
  return g.stats.bells;
});
await page.keyboard.press('KeyE');
await page.waitForTimeout(900);
check('ringing the Great Bell wins the run', await page.locator('#end').isVisible());
const winText = await page.locator('#endtitle').textContent();
check('win card names the win', /TIDE ANSWERS/i.test(winText || ''), winText);

// ---- restart
await page.keyboard.press('KeyR');
await page.waitForTimeout(1400);
check('R restarts to a fresh atoll', await page.evaluate(() => {
  const g = window.__tidewarden;
  return g.stats.bells === 0 && g.bells.every((b) => !b.rung);
}));

// ---- lose by drowning
await page.click('#begin').catch(() => {});
await page.waitForTimeout(400);
await page.evaluate(() => {
  const g = window.__tidewarden;
  g.state = 'play';
  const b = g.bells[0];
  g.player.pos = [b.x + 0.5, 16.5, b.z + 0.5];
  g.player.oxygen = 0.5;
  g.tide.t = 66; g.tide.level = g.tide.levelAt(66);
});
await page.waitForTimeout(1200);
check('running out of breath loses the run', await page.locator('#end').isVisible());
const loseText = await page.locator('#endtitle').textContent();
check('lose card says the sea kept you', /SEA KEPT YOU/i.test(loseText || ''), loseText);

// ---- frame rate
await page.evaluate(() => { window.__frames = 0; const tick = () => { window.__frames++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
await page.waitForTimeout(4000);
const frames = await page.evaluate(() => window.__frames);
// GitHub's runner has no GPU: SwiftShader is a CPU rasteriser, so this only proves the
// loop keeps running and never stalls. Real frame rate is measured on a GPU browser.
check('the frame loop keeps running without stalling', frames > 4, `${(frames / 4).toFixed(1)} fps at 960x540 under SwiftShader (CPU only; a GPU browser is far faster)`);

check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

writeFileSync(new URL('../test-results/playtest.json', import.meta.url), JSON.stringify({ results, failures, errors }, null, 2));
await page.screenshot({ path: new URL('../test-results/last-frame.png', import.meta.url).pathname });
await browser.close();
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
