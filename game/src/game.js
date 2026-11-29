// The game: one atoll, six bells, a sea that keeps time.
import { SX, SY, SZ, CHUNK, PLAYER, WIN_BELLS, TIDE } from './config.js';
import { AIR, BLOCKS, HOTBAR, STACK_START, isSolid } from './blocks.js';
import { World } from './world.js';
import { generateAtoll } from './worldgen.js';
import { meshChunk, FLOATS_PER_VERTEX } from './mesher.js';
import { Renderer } from './renderer.js';
import { Player } from './player.js';
import { Tide } from './tide.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { Particles } from './fx.js';
import { Hud } from './hud.js';

const SAVE_KEY = 'tidewarden-best';

export class Game {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = options;
    this.renderer = new Renderer(canvas);
    this.hud = new Hud();
    this.audio = new Audio();
    this.input = new Input(canvas, (locked) => {
      if (!locked && this.state === 'play' && !this.won && !this.dead) {
        this.hud.toast('Click the sea to keep playing · R starts a new atoll', 3.5);
      }
    });
    this.particles = new Particles(900);
    this.state = 'title';
    this.seed = options.seed ?? 7;
    this.selected = 0;
    this.inventory = {};
    this.time = 0;
    this.shotMode = options.shot ?? null;
    this.shotReadyFrames = 0;
    this.dirty = new Set();
    this.mineTarget = null;
    this.mineProgress = 0;
    this.lastMineBlock = null;
    this.best = Number(localStorage.getItem(SAVE_KEY) || 0);
    this.beam = 0;
    this.moteTimer = 0;
    this.bubbleTimer = 0;
    this.camOverride = null;
    this.stats = { mined: 0, placed: 0, bells: 0, salt: 0, deepest: 0, started: 0 };
    this.hints = {};
    this.hud.showTitle(this.best);
    this.hud.setLoading(true);
  }

  build(seed) {
    this.seed = seed;
    const world = new World();
    const info = generateAtoll(world, seed);
    this.world = world;
    this.info = info;
    this.bells = info.bells.map((b) => ({ ...b, rung: false, y: b.y }));
    this.player = new Player(world, info.spawn);
    this.tide = new Tide(18);
    this.inventory = {};
    HOTBAR.forEach((id, i) => { this.inventory[id] = STACK_START[i] ?? 0; });
    this.score = 0;
    this.stats = { mined: 0, placed: 0, bells: 0, salt: 0, deepest: 0, started: 0 };
    this.hints = {};
    this.won = false;
    this.dead = false;
    this.greatBellRung = false;
    this.mineTarget = null;
    this.mineProgress = 0;
    this.dirty.clear();
    this.particles.list.length = 0;
    this.beam = 0;
    this.elapsed = 0;
    this.camOverride = null;
    this.seedShown = false;

    this.renderer.chunks.length = 0;
    for (let cz = 0; cz < SZ / CHUNK; cz++) {
      for (let cx = 0; cx < SX / CHUNK; cx++) {
        this.rebuildChunk(cx, cz);
      }
    }
    this.renderer.setHeightsFromWorld(world);
    this.renderer.time = this.time;
    this.hud.setLoading(false);
    if (!this.options.shot) this.state = 'title';
  }

  rebuildChunk(cx, cz) {
    const arr = [];
    meshChunk(this.world ? this.world : new World(), cx, cz, arr);
    this.renderer.uploadChunk(cx, cz, new Float32Array(arr), arr.length / FLOATS_PER_VERTEX);
  }

  markDirty(x, y, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.dirty.add(`${cx},${cz}`);
    const lx = x % CHUNK;
    const lz = z % CHUNK;
    if (lx === 0) this.dirty.add(`${cx - 1},${cz}`);
    if (lx === CHUNK - 1) this.dirty.add(`${cx + 1},${cz}`);
    if (lz === 0) this.dirty.add(`${cx},${cz - 1}`);
    if (lz === CHUNK - 1) this.dirty.add(`${cx},${cz + 1}`);
  }

  flushDirty(max = 2) {
    let n = 0;
    for (const key of this.dirty) {
      const [cx, cz] = key.split(',').map(Number);
      if (cx < 0 || cz < 0 || cx >= SX / CHUNK || cz >= SZ / CHUNK) { this.dirty.delete(key); continue; }
      this.rebuildChunk(cx, cz);
      this.dirty.delete(key);
      if (++n >= max) break;
    }
  }

  addScore(points) {
    this.score += points;
  }

  nearestBell() {
    let best = null;
    for (const b of this.bells) {
      if (b.rung) continue;
      const d = Math.hypot(b.x + 0.5 - this.player.pos[0], b.z + 0.5 - this.player.pos[2], b.y + 0.5 - this.player.pos[1]);
      if (!best || d < best.dist) best = { ...b, dist: d, near: d < 3.6 };
    }
    return best;
  }

  nearbyAirstone() {
    const h = this.player.headPos();
    for (const a of this.world.airstones) {
      const d = Math.hypot(a.x + 0.5 - h[0], a.y + 0.5 - h[1], a.z + 0.5 - h[2]);
      if (d < PLAYER.airBubbleRadius) return true;
    }
    return false;
  }

  startPlay() {
    if (this.state === 'play') return;
    this.audio.start();
    this.hud.hideTitle();
    this.hud.hideEnd();
    this.state = 'play';
    this.player.pos = [this.info.spawn.x, this.info.spawn.y, this.info.spawn.z];
    this.player.vel = [0, 0, 0];
    this.player.oxygen = this.player.maxOxygen;
    this.input.requestLock();
    this.hud.toast('Ring the six bells. The compass knows the nearest.', 4.5);
  }

  restart() {
    this.input.exitLock();
    this.hud.hideEnd();
    this.build((this.seed + 17) % 1000 + 1);
    this.state = 'title';
    this.hud.showTitle(this.best);
    this.particles.list.length = 0;
  }

  mineAt(dt) {
    const eye = this.player.eye;
    const dir = this.player.forward();
    const hit = this.world.raycast(eye, dir, PLAYER.reach);
    this.mineTarget = hit;
    if (!hit) {
      this.mineProgress = 0;
      this.lastMineBlock = null;
      return;
    }
    if (!this.input.mouse[0]) {
      this.mineProgress = 0;
      return;
    }
    const key = `${hit.x},${hit.y},${hit.z}`;
    if (key !== this.lastMineBlock) {
      this.lastMineBlock = key;
      this.mineProgress = 0;
    }
    const id = this.world.get(hit.x, hit.y, hit.z);
    // a bell's brass is a landmark, not a resource: it cannot be quarried
    if (id === 9) {
      this.mineProgress = 0;
      return;
    }
    const hardness = BLOCKS[id].hardness;
    this.mineProgress += dt;
    if (Math.random() < dt * 22) {
      const c = BLOCKS[id].color;
      this.particles.burst(hit.x + (1 - hit.nx) * 0.5, hit.y + (1 - hit.ny) * 0.5, hit.z + (1 - hit.nz) * 0.5, c, 2, 1.8);
    }
    if (Math.random() < dt * 9) this.audio.mineTick(hardness);
    if (this.mineProgress >= hardness) {
      this.breakBlock(hit.x, hit.y, hit.z);
      this.mineProgress = 0;
      this.lastMineBlock = null;
    }
  }

  breakBlock(x, y, z) {
    const id = this.world.get(x, y, z);
    if (id === AIR) return;
    const block = BLOCKS[id];
    this.world.set(x, y, z, AIR);
    this.world.recomputeColumn(x, z);
    this.renderer.updateHeightAt(this.world, x, z);
    this.markDirty(x, y, z);
    this.particles.burst(x, y, z, block.color, 13, 3.1);
    this.audio.blockBreak(id);
    this.stats.mined++;
    this.addScore(2);
    if (id === 5) {
      this.stats.salt++;
      this.addScore(35);
      this.hud.toast('Saltglass — the city remembers in glass.', 2.2);
    }
    if (id !== 5 && id !== 7) this.inventory[id] = (this.inventory[id] ?? 0) + 1;
    if (id === 5) this.inventory[5] = (this.inventory[5] ?? 0) + 1;
    if (id === 7) {
      this.world.airstones = this.world.airstones.filter((a) => !(a.x === x && a.y === y && a.z === z));
      this.audio.bubble();
    }
  }

  placeAt() {
    const hit = this.mineTarget ?? this.world.raycast(this.player.eye, this.player.forward(), PLAYER.reach);
    if (!hit || hit.dist > PLAYER.reach) return;
    const id = HOTBAR[this.selected];
    const before = this.inventory[id] ?? 0;
    if (before <= 0) {
      this.audio.ui();
      this.hud.toast(`No ${BLOCKS[id].name.toLowerCase()} left — mine more.`, 2);
      return;
    }
    const placed = this.player.placeBlock(this.world, hit, id, this.inventory);
    if (!placed) return;
    this.inventory[id]--;
    this.stats.placed++;
    this.markDirty(placed.x, placed.y, placed.z);
    this.world.recomputeColumn(placed.x, placed.z);
    this.renderer.updateHeightAt(this.world, placed.x, placed.z);
    this.particles.burst(placed.x, placed.y, placed.z, BLOCKS[id].color, 6, 1.4);
    this.audio.place();
    if (id === 7) {
      this.world.airstones.push({ x: placed.x, y: placed.y, z: placed.z });
      this.audio.bubble();
      this.hud.toast('Airstone set — its pocket holds breath.', 2.6);
    }
    this.addScore(1);
  }

  ringBell(bell) {
    bell.rung = true;
    this.stats.bells++;
    this.addScore(600);
    this.player.maxOxygen += 14;
    this.player.oxygen = Math.min(this.player.maxOxygen, this.player.oxygen + 40);
    this.particles.bellFire(bell.x + 0.5, bell.y + 0.5, bell.z + 0.5);
    this.audio.bell(this.stats.bells);
    this.hud.toast(`${bell.name} — ${this.stats.bells} of ${WIN_BELLS} bells ring.`, 3.4);
    if (this.stats.bells >= WIN_BELLS) {
      this.beam = 1;
      this.hud.toast('All six bells. Climb the Bellspire and ring the Great Bell.', 6);
      this.audio.win();
    }
  }

  ringGreatBell() {
    this.greatBellRung = true;
    this.addScore(1500);
    this.particles.bellFire(this.info.spire.x + 0.5, this.info.spire.y + 4, this.info.spire.z + 0.5);
    this.audio.bell(6);
    this.finish(true);
  }

  finish(win) {
    if (this.state === 'end') return;
    this.state = 'end';
    this.input.exitLock();
    this.won = win;
    const timeBonus = win ? Math.max(0, Math.round(900 - this.elapsed) * 2) : 0;
    this.addScore(timeBonus);
    if (win) this.addScore(1200);
    const total = this.score;
    if (total > this.best) {
      this.best = total;
      localStorage.setItem(SAVE_KEY, String(total));
    }
    const stats = [
      ['Bells rung', `${this.stats.bells} / ${WIN_BELLS}`],
      ['Saltglass', String(this.stats.salt)],
      ['Blocks mined', String(this.stats.mined)],
      ['Blocks placed', String(this.stats.placed)],
      ['Deepest point', `${this.stats.deepest.toFixed(0)} m`],
      ['Time', `${Math.floor(this.elapsed / 60)}:${String(Math.floor(this.elapsed % 60)).padStart(2, '0')}`],
    ];
    if (win) stats.push(['Final ascent bonus', `+${timeBonus + 1200}`]);
    this.hud.showEnd(win, total, stats);
    if (!win) this.audio.lose();
  }

  update(dt) {
    this.time += dt;
    this.renderer.time = this.time;
    this.hud.tickToast(dt);

    if (this.state === 'title') {
      this.updateTitleCamera(dt);
      this.flushDirty(3);
      return;
    }

    if (this.state === 'end') {
      this.particles.update(dt, this.tide.level);
      return;
    }

    // pointer-lock look
    if (this.input.locked) {
      this.player.yaw -= this.input.dx * 0.0022;
      this.player.pitch -= this.input.dy * 0.0022;
      this.player.pitch = Math.max(-1.45, Math.min(1.45, this.player.pitch));
    }

    if (this.input.takePress('KeyR')) {
      this.restart();
      return;
    }
    if (this.input.takePress('Escape')) this.input.exitLock();

    for (let i = 0; i < HOTBAR.length; i++) {
      if (this.input.takePress(`Digit${i + 1}`)) {
        this.selected = i;
        this.audio.ui();
      }
    }
    if (this.input.wheel !== 0) {
      this.selected = (this.selected + this.input.wheel + HOTBAR.length) % HOTBAR.length;
      this.audio.ui();
    }

    if (!this.input.locked) {
      // keep the world alive but stop the run while the pointer is free
      this.flushDirty(3);
      this.particles.update(dt, this.tide.level);
      return;
    }

    this.elapsed += dt;
    this.tide.update(dt);
    const wasUnder = this.player.headUnder;
    this.player.update(dt, this.input, this.tide.level, this.nearbyAirstone());

    const depth = Math.max(0, this.tide.level - (this.player.pos[1] + 0.2));
    this.stats.deepest = Math.max(this.stats.deepest, depth);
    if (wasUnder !== this.player.headUnder) {
      if (this.player.headUnder) {
        this.audio.splash();
        this.particles.splash(this.player.pos[0], this.tide.level, this.player.pos[2], 14);
      } else {
        this.audio.splash();
      }
    }

    // mining and placing
    if (this.player.headUnder && !this.hints.dive) {
      this.hints.dive = true;
      this.hud.toast('Breath drains below the waterline. An Airstone (5) holds a pocket of air.', 5.5);
    }
    if (this.tide.rising && this.tide.level > 27.5 && !this.hints.flood) {
      this.hints.flood = true;
      this.hud.toast('The flood is here. Get above the waterline, or build a pocket.', 5);
    }
    this.mineAt(dt);
    if (this.input.clicked[2] || (this.input.mouse[2] && this.placeCooldown <= 0)) {
      this.placeAt();
      this.placeCooldown = 0.18;
    }
    this.placeCooldown = Math.max(0, (this.placeCooldown ?? 0) - dt);

    // bells
    const near = this.nearestBell();
    if (near && near.near && this.input.takePress('KeyE')) this.ringBell(near);
    if (this.stats.bells >= WIN_BELLS) {
      const crown = { x: this.info.spire.x + 0.5, y: this.info.spire.y + 4.5, z: this.info.spire.z + 0.5 };
      const d = Math.hypot(crown.x - this.player.pos[0], crown.z - this.player.pos[2], crown.y - this.player.pos[1]);
      if (!this.greatBellRung && d < 7.6 && this.input.takePress('KeyE')) this.ringGreatBell();
      this.beam = Math.min(1, this.beam + dt * 0.5);
    }

    // ambient life
    this.moteTimer -= dt;
    if (this.moteTimer <= 0) {
      this.moteTimer = 0.09;
      const p = this.player.pos;
      this.particles.mote(p[0] + (Math.random() - 0.5) * 26, this.tide.level + Math.random() * 7 - 1, p[2] + (Math.random() - 0.5) * 26);
    }
    this.bubbleTimer -= dt;
    if (this.bubbleTimer <= 0) {
      this.bubbleTimer = 0.07;
      for (const a of this.world.airstones) {
        if (Math.random() < 0.5) this.particles.bubble(a.x + 0.5, a.y + 1.1, a.z + 0.5);
      }
      for (const b of this.bells) {
        if (!b.rung && Math.random() < 0.55) {
          this.particles.spawn(b.x + 0.5, b.y + 0.5, b.z + 0.5,
            (Math.random() - 0.5) * 0.2, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.2,
            2.4, [1.0, 0.78, 0.38], 0.028, -0.1, 0.99);
        }
      }
    }

    this.particles.update(dt, this.tide.level);
    this.flushDirty(2);

    if (this.player.oxygen <= 0 && !this.dead) {
      this.dead = true;
      this.finish(false);
    }
  }

  updateTitleCamera(dt) {
    this.orbit = (this.orbit ?? 0) + dt * 0.045;
    const r = 74;
    const cam = [64 + Math.cos(this.orbit) * r, 44 + Math.sin(this.orbit * 0.7) * 5, 64 + Math.sin(this.orbit) * r];
    this.camOverride = { pos: cam, target: [64, 34, 64], fov: 62 };
    if (!this.tide) {
      this.tide = new Tide(10);
    }
    this.tide.update(dt * 0.6);
  }

  // The top of the highest opaque block in a column, so a staged camera can stand on real ground.
  topAt(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    for (let y = SY - 1; y >= 0; y--) {
      if (this.world.opaqueAt(ix, y, iz)) return y;
    }
    return 0;
  }

  renderShot() {
    const name = this.options.shot;
    const p = this.player;
    if (name === 'title') {
      // an establishing view from the south-west reef: the drowned city left, the Bellspire right
      this.camOverride = { pos: [26, 45, 108], target: [64, 38, 42], fov: 64 };
    } else if (name === 'play') {
      const x = 92.5;
      const z = 95.5;
      p.pos = [x, this.topAt(x, z) + 1.2, z];
      p.yaw = Math.atan2(60 - x, 48 - z);
      p.pitch = -0.07;
      this.tide = new Tide(12);
      this.bells[0].rung = true;
      this.bells[1].rung = true;
      this.stats.bells = 2;
      this.score = 2110;
      this.inventory[5] = 7;
      this.stats.salt = 7;
      this.stats.mined = 34;
      // look across the lagoon at the drowned city and the spire behind it
      this.camOverride = { pos: [x, this.topAt(x, z) + 3.2, z], target: [60, 34, 44], fov: 72 };
    } else if (name === 'flood') {
      // on a rooftop at the city's edge, looking back across the flooded street
      const x = 76;
      const z = 26;
      p.pos = [x, this.topAt(x, z) + 1.1, z];
      p.yaw = Math.atan2(54 - x, 54 - z);
      p.pitch = -0.18;
      this.tide = new Tide(TIDE.period * 0.66);
      for (const i of [2, 3, 4]) this.bells[i].rung = true;
      this.stats.bells = 3;
      this.score = 3480;
      this.inventory[5] = 11;
      this.stats.salt = 11;
      this.stats.mined = 58;
      this.world.airstones.push({ x: 64, y: 27, z: 42 }, { x: 58, y: 27, z: 46 });
      this.camOverride = { pos: [72.5, 36.4, 30.5], target: [58, 27.5, 48], fov: 70 };
    } else if (name === 'climax') {
      // the crown of the Bellspire: the Great Bell in frame, the whole atoll beyond it
      p.pos = [64.5, 59.2, 64.5];
      p.yaw = 0;
      p.pitch = -0.05;
      this.tide = new Tide(8);
      for (const b of this.bells) b.rung = true;
      this.stats.bells = 6;
      this.score = 6210;
      this.inventory[5] = 14;
      this.stats.salt = 14;
      this.stats.mined = 132;
      this.beam = 1;
      this.camOverride = { pos: [69.5, 61.2, 69.5], target: [34, 32, 44], fov: 74 };
    }
  }

  camera() {
    if (this.camOverride) return this.camOverride;
    const eye = this.player.eye;
    const f = this.player.forward();
    return { pos: eye, target: [eye[0] + f[0], eye[1] + f[1], eye[2] + f[2]], fov: 74 };
  }

  render() {
    if (!this.world) return;
    const cam = this.camera();
    const near = this.nearestBell ? this.nearestBell() : null;
    const state = {
      camPos: cam.pos,
      target: cam.target,
      fov: cam.fov,
      waterLevel: this.tide.level,
      particles: this.particles.list,
      airstones: this.world.airstones,
      highlight: this.mineTarget && this.state === 'play' ? this.mineTarget : null,
      underwater: this.state !== 'title' && cam.pos[1] < this.tide.level,
      oxygen: this.player ? this.player.oxygen : 100,
    };
    this.renderer.render(state);

    if (this.state === 'play') {
      this.hud.update({
        tide: this.tide,
        player: this.player,
        bellsRung: this.stats.bells,
        score: this.score,
        saltglass: this.stats.salt,
        target: this.mineTarget,
        selected: this.selected,
        inventory: this.inventory,
        depth: Math.max(0, this.tide.level - (this.player.pos[1] + 0.2)),
        nearestBell: near && near.near ? { ...near, near: true } : near,
        spire: { x: this.info.spire.x, z: this.info.spire.z },
      });
    }
  }

  // staged scenes for the four screenshots
  stageShot() {
    this.renderShot();
    this.render();
    this.shotReadyFrames++;
    if (this.shotReadyFrames > 4) {
      window.__shotReady = true;
      if (!this.titleShownForShot) {
        this.titleShownForShot = true;
        if (this.options.shot === 'title') this.hud.showTitle(this.best);
      }
    }
  }

  loop() {
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.update(dt);
      this.render();
      this.input.endFrame();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
}
