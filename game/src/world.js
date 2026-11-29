// The voxel volume: a flat Uint8 grid, its sky exposure, and a fast block picker.
import { SX, SY, SZ, CHUNK, CHUNKS_X, CHUNKS_Z } from './config.js';
import { AIR, isSolid, isOpaque } from './blocks.js';

export class World {
  constructor() {
    this.sx = SX;
    this.sy = SY;
    this.sz = SZ;
    this.data = new Uint8Array(SX * SY * SZ);
    this.sky = new Float32Array(SX * SZ); // height of the highest opaque block per column
    this.airstones = []; // {x,y,z}
  }

  index(x, y, z) {
    return (y * SZ + z) * SX + x;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < SX && y < SY && z < SZ;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.data[(y * SZ + z) * SX + x];
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    this.data[(y * SZ + z) * SX + x] = id;
  }

  solidAt(x, y, z) {
    return isSolid(this.get(x, y, z));
  }

  opaqueAt(x, y, z) {
    return isOpaque(this.get(x, y, z));
  }

  // Recompute how much sky reaches each block of a column (for baked ambient light).
  recomputeColumn(x, z) {
    let top = 0;
    for (let y = SY - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (isOpaque(id)) {
        top = y;
        break;
      }
    }
    this.sky[z * SX + x] = top;
  }

  recomputeAllSky() {
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) this.recomputeColumn(x, z);
  }

  // 0 = fully shadowed cave, 1 = open sky. Sampled a little above the block.
  skylight(x, y, z) {
    if (!this.inside(x, y, z)) return 1;
    const top = this.sky[z * SX + x];
    if (y > top) return 1;
    const d = top - y;
    return Math.max(0, 1 - d / 22);
  }

  /** Voxel DDA. Returns the first solid hit and the face normal, or null. */
  raycast(origin, dir, maxDist) {
    let x = Math.floor(origin[0]);
    let y = Math.floor(origin[1]);
    let z = Math.floor(origin[2]);
    const stepX = dir[0] > 0 ? 1 : -1;
    const stepY = dir[1] > 0 ? 1 : -1;
    const stepZ = dir[2] > 0 ? 1 : -1;
    const tDeltaX = dir[0] === 0 ? Infinity : Math.abs(1 / dir[0]);
    const tDeltaY = dir[1] === 0 ? Infinity : Math.abs(1 / dir[1]);
    const tDeltaZ = dir[2] === 0 ? Infinity : Math.abs(1 / dir[2]);
    const frac = (v) => v - Math.floor(v);
    let tMaxX = dir[0] === 0 ? Infinity : (dir[0] > 0 ? 1 - frac(origin[0]) : frac(origin[0])) * tDeltaX;
    let tMaxY = dir[1] === 0 ? Infinity : (dir[1] > 0 ? 1 - frac(origin[1]) : frac(origin[1])) * tDeltaY;
    let tMaxZ = dir[2] === 0 ? Infinity : (dir[2] > 0 ? 1 - frac(origin[2]) : frac(origin[2])) * tDeltaZ;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;
    for (let i = 0; i < 512; i++) {
      if (this.solidAt(x, y, z)) {
        return { x, y, z, nx, ny, nz, dist: t, id: this.get(x, y, z) };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (t > maxDist) break;
    }
    return null;
  }
}
