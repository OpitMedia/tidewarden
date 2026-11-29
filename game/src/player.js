// First-person movement: walking, swimming, falling and 1-block step-ups.
import { PLAYER, SY } from './config.js';
import { isSolid } from './blocks.js';

export class Player {
  constructor(world, spawn) {
    this.world = world;
    this.pos = [spawn.x, spawn.y, spawn.z];
    this.vel = [0, 0, 0];
    this.yaw = Math.PI * 0.78;
    this.pitch = -0.06;
    this.onGround = false;
    this.swimming = false;
    this.headUnder = false;
    this.oxygen = PLAYER.maxOxygen;
    this.maxOxygen = PLAYER.maxOxygen;
    this.bob = 0;
    this.walked = 0;
    this.invuln = 0;
  }

  get eye() {
    return [this.pos[0], this.pos[1] + PLAYER.eye + Math.sin(this.bob) * 0.045, this.pos[2]];
  }

  forward() {
    const cp = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp];
  }

  // Head space (for water, for air pockets).
  headPos() {
    return [this.pos[0], this.pos[1] + PLAYER.eye, this.pos[2]];
  }

  collides(x, y, z) {
    const w = PLAYER.width / 2;
    const minX = Math.floor(x - w);
    const maxX = Math.floor(x + w);
    const minY = Math.floor(y);
    const maxY = Math.floor(y + PLAYER.height);
    const minZ = Math.floor(z - w);
    const maxZ = Math.floor(z + w);
    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          if (this.world.solidAt(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  update(dt, input, waterLevel, bellsNearAir) {
    const speedTarget = this.swimming ? PLAYER.swim : (input.sprint ? PLAYER.sprint : PLAYER.walk);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    let mx = 0;
    let mz = 0;
    if (input.forward) { mx += fx; mz += fz; }
    if (input.back) { mx -= fx; mz -= fz; }
    if (input.left) { mx += fz; mz -= fx; }
    if (input.right) { mx -= fz; mz += fx; }
    const ml = Math.hypot(mx, mz);
    if (ml > 0) { mx /= ml; mz /= ml; }

    const accel = this.onGround ? 34 : (this.swimming ? 16 : 9);
    this.vel[0] += (mx * speedTarget - this.vel[0]) * Math.min(1, accel * dt);
    this.vel[2] += (mz * speedTarget - this.vel[2]) * Math.min(1, accel * dt);

    const feetInWater = this.pos[1] + 0.3 < waterLevel;
    this.swimming = feetInWater;
    this.headUnder = this.pos[1] + PLAYER.eye < waterLevel;

    if (this.swimming) {
      this.vel[1] -= PLAYER.buoyancy * dt;
      this.vel[1] = Math.max(this.vel[1], -4.5);
      if (input.jump) this.vel[1] = Math.min(this.vel[1] + 22 * dt, 4.2);
    } else {
      this.vel[1] -= PLAYER.gravity * dt;
      if (input.jump && this.onGround) {
        this.vel[1] = PLAYER.jump;
        this.onGround = false;
      }
    }
    this.vel[1] = Math.max(this.vel[1], -38);

    const step = (axis, amount) => {
      if (amount === 0) return;
      const next = this.pos.slice();
      next[axis] += amount;
      if (!this.collides(next[0], next[1], next[2])) {
        this.pos[axis] = next[axis];
        return;
      }
      // step up one block while walking
      if (axis !== 1 && this.onGround) {
        const up = next.slice();
        up[1] += 1.02;
        if (!this.collides(up[0], up[1], up[2])) {
          this.pos[1] = up[1];
          this.pos[axis] = next[axis];
          return;
        }
      }
      if (axis === 1) {
        if (amount < 0) this.onGround = true;
        this.vel[1] = 0;
      } else {
        this.vel[axis] = 0;
      }
    };

    const dx = this.vel[0] * dt;
    const dy = this.vel[1] * dt;
    const dz = this.vel[2] * dt;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / 0.24));
    this.onGround = false;
    for (let i = 0; i < steps; i++) {
      step(0, dx / steps);
      step(2, dz / steps);
      step(1, dy / steps);
    }

    // keep inside the reef's bounds and above the void
    this.pos[0] = Math.max(2, Math.min(this.world.sx - 2, this.pos[0]));
    this.pos[2] = Math.max(2, Math.min(this.world.sz - 2, this.pos[2]));
    if (this.pos[1] < -6) {
      this.pos[1] = SY + 6;
      this.vel[1] = -2;
      this.oxygen = Math.max(0, this.oxygen - 25);
    }

    const moving = Math.hypot(this.vel[0], this.vel[2]) > 0.6 && this.onGround;
    this.walked += moving ? Math.hypot(this.vel[0], this.vel[2]) * dt : 0;
    this.bob += dt * (moving ? 10.5 : 1.6);

    // oxygen: the sea only takes you when your head is under and no airstone is near
    if (this.headUnder && !bellsNearAir) {
      this.oxygen -= PLAYER.drownRate * dt;
      if (this.oxygen < 0) this.oxygen = 0;
    } else {
      this.oxygen = Math.min(this.maxOxygen, this.oxygen + PLAYER.refillRate * dt);
    }
  }

  placeBlock(world, target, blockId, inventory) {
    const px = target.x + target.nx;
    const py = target.y + target.ny;
    const pz = target.z + target.nz;
    if (!world.inside(px, py, pz)) return false;
    if (world.get(px, py, pz) !== 0) return false;
    if (inventory[blockId] === undefined || inventory[blockId] <= 0) return false;
    // never seal the player inside a block
    const w = PLAYER.width / 2;
    const overlapX = px + 1 > this.pos[0] - w && px < this.pos[0] + w;
    const overlapY = py + 1 > this.pos[1] && py < this.pos[1] + PLAYER.height;
    const overlapZ = pz + 1 > this.pos[2] - w && pz < this.pos[2] + w;
    if (overlapX && overlapY && overlapZ) return false;
    world.set(px, py, pz, blockId);
    if (isSolid(blockId)) world.recomputeColumn(px, pz);
    return { x: px, y: py, z: pz };
  }
}
