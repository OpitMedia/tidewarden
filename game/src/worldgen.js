// World generation for the atoll: a broken ring of limestone around a drowned city,
// a spiralling Bellspire at its centre, and six bells hidden in the ruins.
import { mulberry32, fbm2, valueNoise2, hash3 } from './rng.js';
import {
  AIR, LIMESTONE, BASALT, SAND, CORAL, SALTGLASS, MOSS, AIRSTONE,
  KELP, BRASS, BONE, SHELL,
} from './blocks.js';
import { SX, SY, SZ } from './config.js';

const CX = SX / 2;
const CZ = SZ / 2;

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
const dist2 = (x, z, cx, cz) => Math.hypot(x - cx, z - cz);

export function generateAtoll(world, seed) {
  const rand = mulberry32(seed);
  const bells = [];
  const heights = new Int16Array(SX * SZ);

  // ---- 1. The ring, the lagoon and the ocean floor -------------------------
  for (let z = 0; z < SZ; z++) {
    for (let x = 0; x < SX; x++) {
      const d = dist2(x, z, CX, CZ);
      const ang = Math.atan2(z - CZ, x - CX);
      const wobble = (fbm2(x * 0.035, z * 0.035, seed + 11, 3) - 0.5) * 9;
      const ringR = 45 + wobble;
      const ringW = 8.5 + (valueNoise2(x * 0.06, z * 0.06, seed + 5) - 0.5) * 4;
      const ring = smoothstep(ringR - ringW, ringR - ringW + 3.5, d) * (1 - smoothstep(ringR + ringW - 2, ringR + ringW + 3, d));
      const lagoon = 1 - smoothstep(ringR - ringW - 6, ringR - ringW + 2, d);
      const lagoonFloor = 19.5 + fbm2(x * 0.08, z * 0.08, seed + 41, 3) * 3.2;
      const ridge = fbm2(x * 0.045, z * 0.045, seed + 71, 3);
      const ocean = 13 + fbm2(x * 0.05, z * 0.05, seed + 91, 3) * 3.5;
      let h = ocean;
      if (d < ringR - ringW) h = lagoonFloor + (lagoonFloor - 19.5) * 0.4;
      h += ring * (12.5 + ridge * 5.5);
      // the reef's flat crown and its shallow inner shelf
      h = Math.max(h, ring * 29.5 + (1 - ring) * h);
      h = Math.max(h, lagoon * (18 + fbm2(x * 0.09, z * 0.09, seed + 17, 2) * 3));
      heights[z * SX + x] = Math.max(4, Math.min(SY - 12, Math.round(h)));
    }
  }

  // Two smoothing passes: a reef reads as shelves, not as static.
  for (let pass = 0; pass < 2; pass++) {
    const copy = heights.slice();
    for (let z = 1; z < SZ - 1; z++) {
      for (let x = 1; x < SX - 1; x++) {
        let sum = copy[z * SX + x] * 3;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (dx || dz) sum += copy[(z + dz) * SX + (x + dx)];
        }
        heights[z * SX + x] = Math.round(sum / 11);
      }
    }
  }
  // Terraces: two-block shelves so the stone reads as strata rather than noise.
  for (let z = 0; z < SZ; z++) {
    for (let x = 0; x < SX; x++) {
      const d = dist2(x, z, CX, CZ);
      if (d > 40 && d < 60) {
        const h = heights[z * SX + x];
        heights[z * SX + x] = Math.max(24, Math.round(h / 2) * 2);
      }
    }
  }

  // Flatten a district for the drowned city (north-east arc of the lagoon).
  const city = { x0: 44, x1: 86, z0: 26, z1: 56, y: 25 };
  for (let z = city.z0; z <= city.z1; z++) {
    for (let x = city.x0; x <= city.x1; x++) {
      const edge = Math.min(
        smoothstep(city.x0, city.x0 + 5, x),
        smoothstep(city.x1, city.x1 - 5, x),
        smoothstep(city.z0, city.z0 + 5, z),
        smoothstep(city.z1, city.z1 - 5, z),
      );
      const tgt = city.y + (fbm2(x * 0.12, z * 0.12, seed + 55, 2) - 0.5) * 1.4;
      heights[z * SX + x] = Math.round(heights[z * SX + x] * (1 - edge) + tgt * edge);
    }
  }

  // Central island for the Bellspire.
  for (let z = 0; z < SZ; z++) {
    for (let x = 0; x < SX; x++) {
      const d = dist2(x, z, CX, CZ);
      if (d < 13) {
        const t = smoothstep(13, 5.5, d);
        heights[z * SX + x] = Math.round(22 + t * 8);
      }
    }
  }

  // ---- 2. Fill columns -----------------------------------------------------
  for (let z = 0; z < SZ; z++) {
    for (let x = 0; x < SX; x++) {
      const h = heights[z * SX + x];
      const d = dist2(x, z, CX, CZ);
      const inCity = x >= city.x0 && x <= city.x1 && z >= city.z0 && z <= city.z1;
      for (let y = 0; y <= h; y++) {
        let id = BASALT;
        const n = valueNoise2(x * 0.18 + y * 0.7, z * 0.18, seed + 3);
        if (y < h - 6) id = n > 0.62 ? LIMESTONE : BASALT;
        else if (y < h - 2) id = n > 0.5 ? LIMESTONE : SAND;
        else id = inCity ? LIMESTONE : (d > 52 ? BASALT : SAND);
        if (y === h) {
          if (inCity) id = (n > 0.72 ? MOSS : LIMESTONE);
          else if (d > 47 && d < 60) id = n > 0.55 ? MOSS : LIMESTONE;
          else if (n > 0.86) id = SHELL;
          else if (n > 0.7) id = SAND;
          else id = d < 26 ? SAND : LIMESTONE;
        }
        world.set(x, y, z, id);
        if (y > 0 && y < h - 4 && y < 22) {
          const v = hash3(x, y, z, seed);
          if (v > 0.982) world.set(x, y, z, SALTGLASS);
        }
      }
    }
  }

  // ---- 3. Sea stacks beyond the reef (the far silhouette) ------------------
  for (let i = 0; i < 14; i++) {
    const ang = rand() * Math.PI * 2;
    const r = 64 + rand() * 26;
    const bx = Math.round(CX + Math.cos(ang) * r);
    const bz = Math.round(CZ + Math.sin(ang) * r);
    const bh = 4 + Math.floor(rand() * 8);
    const rad = 1 + Math.floor(rand() * 2);
    for (let y = 8; y < 8 + bh; y++) {
      const rr = rad * (1 - (y - 8) / (bh + 3));
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dz * dz <= rr * rr + 0.4) world.set(bx + dx, y, bz + dz, y > 8 + bh - 2 ? MOSS : BASALT);
        }
      }
    }
  }

  // ---- 4. The Bellspire ----------------------------------------------------
  const spireBase = 30;
  const spireTop = 57;

  // a plaza at the tower's foot, with a mosaic of shell and basalt
  for (let dz = -12; dz <= 12; dz++) {
    for (let dx = -12; dx <= 12; dx++) {
      const dd = Math.hypot(dx, dz);
      if (dd > 12) continue;
      const ground = 26 + Math.round((1 - dd / 12) * 4);
      for (let y = 22; y <= ground; y++) {
        let id = LIMESTONE;
        if (y === ground) id = ((dx + dz) % 4 === 0) ? SHELL : ((dd > 10.5) ? BASALT : BONE);
        world.set(CX + dx, y, CZ + dz, id);
      }
      for (let y = ground + 1; y <= ground + 6; y++) world.set(CX + dx, y, CZ + dz, AIR);
    }
  }

  // the shaft: pale limestone, arched windows in six bays, brass ribs and ledges
  for (let y = spireBase; y <= spireTop; y++) {
    const t = (y - spireBase) / (spireTop - spireBase);
    const r = 6.0 - t * 1.7;
    const inner = r - 1.3;
    for (let dz = -7; dz <= 7; dz++) {
      for (let dx = -7; dx <= 7; dx++) {
        const dd = Math.hypot(dx, dz);
        const px = CX + Math.floor(dx);
        const pz = CZ + Math.floor(dz);
        if (dd <= inner) {
          world.set(px, y, pz, AIR);
        } else if (dd <= r) {
          const ang = Math.atan2(dz, dx);
          const bay = Math.abs(((ang / (Math.PI * 2)) * 6 + 0.5) % 1 - 0.5);
          const band = (y - spireBase) % 11;
          const window = bay < 0.085 && band >= 3 && band <= 7;
          world.set(px, y, pz, window ? AIR : (y < 34 && dd > r - 1.1 && hash3(px, y, pz, seed) > 0.55 ? MOSS : LIMESTONE));
        } else if (dd <= r + 0.85 && (y - spireBase) % 9 === 0) {
          world.set(px, y, pz, BONE); // a ledge you can stand on
        }
      }
    }
    // a spiral stair up the inside, one step per block
    const stairA = (y / 5) * Math.PI * 2;
    for (const off of [0, 0.55]) {
      const rr = 2.5;
      const sx = Math.round(CX + Math.cos(stairA + off) * rr);
      const sz = Math.round(CZ + Math.sin(stairA + off) * rr);
      world.set(sx, y, sz, BONE);
    }
  }
  // four brass ribs running the shaft's full height
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    for (let y = spireBase + 1; y <= spireTop; y++) {
      const t = (y - spireBase) / (spireTop - spireBase);
      const rr = 6.0 - t * 1.7 + 0.15;
      world.set(Math.round(CX + Math.cos(a) * rr), y, Math.round(CZ + Math.sin(a) * rr), BRASS);
    }
  }

  // the crown: a ring terrace around an open stairwell, its edge balustraded
  for (let dz = -8; dz <= 8; dz++) {
    for (let dx = -8; dx <= 8; dx++) {
      const rr = Math.hypot(dx, dz);
      if (rr > 7.4 || rr < 3.2) continue;
      world.set(CX + dx, spireTop, CZ + dz, rr > 6.6 && (dx + dz) % 4 === 0 ? SHELL : BONE);
      if (rr > 6.9 && (dx + dz) % 2 === 0) world.set(CX + dx, spireTop + 1, CZ + dz, BONE);
    }
  }
  // four brass posts and a beam carry the Great Bell over the stairwell
  for (const [ox, oz] of [[-5, -5], [-5, 5], [5, -5], [5, 5]]) {
    for (let y = spireTop + 1; y <= spireTop + 9; y++) world.set(CX + ox, y, CZ + oz, BRASS);
  }
  for (let i = -5; i <= 5; i++) {
    world.set(CX + i, spireTop + 9, CZ - 5, BRASS);
    world.set(CX + i, spireTop + 9, CZ + 5, BRASS);
    world.set(CX - 5, spireTop + 9, CZ + i, BRASS);
    world.set(CX + 5, spireTop + 9, CZ + i, BRASS);
  }
  // the Great Bell: a solid bronze bell with a flared mouth and a narrow crown
  const bellProfile = [2.9, 2.5, 1.9, 1.35, 0.85];
  for (let k = 0; k < bellProfile.length; k++) {
    const y = spireTop + 3 + k;
    const r = bellProfile[k];
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        if (Math.hypot(dx, dz) <= r) world.set(CX + dx, y, CZ + dz, BRASS);
      }
    }
  }
  world.set(CX, spireTop + 8, CZ, BRASS); // the crown and its chain
  world.set(CX, spireTop + 2, CZ, BRASS); // the clapper below the mouth

  // ---- 4b. The Moon Gate on the western reef ------------------------------
  const gate = { x: 20, z: 64, half: 9, base: 30, rise: 15 };
  for (const side of [-1, 1]) {
    const gz = gate.z + side * gate.half;
    for (let y = gate.base - 2; y <= gate.base + gate.rise; y++) {
      const w = y < gate.base + 4 ? 3 : 2;
      for (let dz = -w; dz <= w; dz++) for (let dx = -3; dx <= 3; dx++) {
        const dd = Math.hypot(dx, dz);
        if (dd > w + 0.4) continue;
        const id = (y % 6 === 0 && dd > w - 0.6) ? MOSS : (y % 5 === 0 ? LIMESTONE : BONE);
        world.set(gate.x + dx, y, gz + dz, id);
      }
    }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) world.set(gate.x + dx, gate.base + gate.rise + 1, gz + dz, BRASS);
  }
  for (let i = -gate.half; i <= gate.half; i++) {
    const y = gate.base + gate.rise - Math.round((1 - Math.cos((i / gate.half) * Math.PI * 0.5)) * 3);
    for (let dz = -1; dz <= 1; dz++) world.set(gate.x + dz, y, gate.z + i, i === 0 ? BRASS : BONE);
    if (Math.abs(i) % 4 === 0) world.set(gate.x, y - 1, gate.z + i, BONE);
  }

  // a basalt pier from the city's waterfront to the spire's plaza
  for (let z = 52; z <= 74; z++) {
    for (let dx = -1; dx <= 1; dx++) {
      world.set(CX + dx, 27, z, (z % 4 === 0) ? BONE : BASALT);
      for (let y = 28; y <= 31; y++) world.set(CX + dx, y, z, AIR);
    }
    if (z % 6 === 0) {
      world.set(CX - 1, 26, z, BASALT);
      world.set(CX + 1, 26, z, BASALT);
    }
  }

  // ---- 5. The drowned city ------------------------------------------------
  // Terraces, walls with windows, columns and a broken arch.
  const terraces = [
    { x: 46, z: 28, w: 16, d: 12, y: 26 },
    { x: 66, z: 30, w: 14, d: 16, y: 27 },
    { x: 52, z: 46, w: 22, d: 9, y: 25 },
  ];
  for (const t of terraces) {
    for (let z = t.z; z < t.z + t.d; z++) {
      for (let x = t.x; x < t.x + t.w; x++) {
        for (let y = 14; y <= t.y; y++) world.set(x, y, z, y === t.y ? BONE : LIMESTONE);
        world.set(x, t.y + 1, z, AIR);
        world.set(x, t.y + 2, z, AIR);
      }
    }
  }

  const houseRects = [
    [48, 30, 7, 6, 31], [57, 31, 6, 5, 32], [67, 33, 8, 7, 33],
    [55, 47, 6, 5, 30], [62, 47, 5, 6, 30], [48, 47, 5, 5, 31],
    [71, 44, 6, 5, 31],
  ];
  for (const [x0, z0, w, d, top] of houseRects) {
    for (let y = 23; y <= top; y++) {
      for (let z = z0; z < z0 + d; z++) {
        for (let x = x0; x < x0 + w; x++) {
          const edge = x === x0 || x === x0 + w - 1 || z === z0 || z === z0 + d - 1;
          if (y === top) world.set(x, y, z, BONE);
          else if (edge) {
            const window = (y % 4 === 0) && ((x + z) % 3 === 0);
            const door = y < 27 && (x === x0 + Math.floor(w / 2)) && z === z0 + d - 1;
            world.set(x, y, z, window || door ? AIR : LIMESTONE);
          } else world.set(x, y, z, AIR);
        }
      }
    }
    // collapsed corner
    if (rand() > 0.45) world.set(x0, top, z0, AIR);
  }

  // Colonnade down the central street
  for (let z = 30; z < 56; z += 3) {
    for (const x of [64, 69]) {
      const ground = 26;
      for (let y = ground; y < ground + 4; y++) world.set(x, y, z, BONE);
      world.set(x, ground + 4, z, AIR);
    }
  }

  // The broken arch, spanning the street at the waterfront
  const archX = 72;
  const archZ = 30;
  for (const dx of [-1, 1]) {
    for (let y = 24; y <= 30; y++) {
      for (let dz = -1; dz <= 1; dz++) world.set(archX + dx * 5 + dz * 0, y, archZ + dz, BONE);
    }
  }
  for (let i = -5; i <= 5; i++) {
    const y = 30 + Math.round(Math.cos((i / 5) * 1.4) * 3);
    world.set(archX + i, y, archZ, BONE);
    world.set(archX + i, y + 1, archZ, i === 0 ? BRASS : BONE);
    if (i === 0) bells.push({ x: archX, y: y + 1, z: archZ, name: 'The Arch Bell' });
  }

  // Lighthouse on a rock in the lagoon
  const lh = { x: 88, z: 42, base: 24, top: 42 };
  for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
    const dd = Math.hypot(dx, dz);
    if (dd > 6.4) continue;
    for (let y = 12; y <= lh.base; y++) {
      world.set(lh.x + dx, y, lh.z + dz, y === lh.base ? LIMESTONE : BASALT);
    }
    // a shelf of coral around the rock, under the waterline
    if (dd > 4.4 && dd < 6.3) world.set(lh.x + dx, 19, lh.z + dz, CORAL);
  }
  for (let y = lh.base; y <= lh.top; y++) {
    const r = 3.4 - (y - lh.base) * 0.03;
    const inner = r - 1.1;
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dd = Math.hypot(dx, dz);
        const px = lh.x + dx;
        const pz = lh.z + dz;
        if (dd <= inner) world.set(px, y, pz, AIR);
        else if (dd <= r) {
          const window = (y % 6 === 0) && Math.abs(((Math.atan2(dz, dx) / (Math.PI * 2)) * 6 + 0.5) % 1 - 0.5) < 0.16;
          world.set(px, y, pz, window ? AIR : (Math.round(y / 4) % 2 === 0 ? LIMESTONE : BONE));
        }
      }
    }
    // a climbing wall of bone up the inside, one step per block
    world.set(lh.x + 1, y, lh.z, BONE);
  }
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (Math.hypot(dx, dz) > 4.2) continue;
    world.set(lh.x + dx, lh.top, lh.z + dz, BONE);
  }
  world.set(lh.x, lh.top + 1, lh.z, BRASS);
  world.set(lh.x, lh.top + 2, lh.z, BRASS);
  bells.push({ x: lh.x, y: lh.top + 1, z: lh.z, name: 'The Lamp Bell' });

  // Sunken plaza with a well down to the old reservoir
  const well = { x: 60, z: 36 };
  for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) === 4) {
      for (let y = 26; y < 28; y++) world.set(well.x + dx, y, well.z + dz, BONE);
    }
  }
  for (let y = 12; y <= 26; y++) {
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      if (Math.hypot(dx, dz) < 2.1) world.set(well.x + dx, y, well.z + dz, AIR);
    }
  }
  // a spiral of bone steps so the well can be climbed back out
  for (let y = 12; y <= 26; y++) {
    const a = (y / 4.5) * Math.PI * 2;
    world.set(Math.round(well.x + Math.cos(a) * 1.6), y, Math.round(well.z + Math.sin(a) * 1.6), BONE);
  }
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    world.set(well.x + dx, 11, well.z + dz, BONE);
  }
  world.set(well.x, 12, well.z, BRASS);
  world.set(well.x, 13, well.z, BRASS);
  bells.push({ x: well.x, y: 13, z: well.z, name: 'The Well Bell' });

  // Coral grotto cut into the ring
  const grotto = { x: 27, z: 92 };
  for (let dz = -10; dz <= 10; dz++) for (let dx = -9; dx <= 9; dx++) {
    for (let y = 18; y <= 30; y++) {
      const dd = Math.hypot(dx * 0.85, dz);
      const mouth = dx > 4 && dz > -3 && dz < 3 && y > 21;
      if (dd < 7.5 && !mouth) world.set(grotto.x + dx, y, grotto.z + dz, AIR);
      if (dd > 7 && dd < 8.6 && y < 30) world.set(grotto.x + dx, y, grotto.z + dz, y > 26 ? CORAL : SALTGLASS);
    }
  }
  // shrine inside
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.hypot(dx, dz) < 2.2) world.set(grotto.x + dx, 18, grotto.z + dz, BONE);
  }
  world.set(grotto.x, 19, grotto.z, BRASS);
  world.set(grotto.x, 20, grotto.z, BRASS);
  bells.push({ x: grotto.x, y: 20, z: grotto.z, name: 'The Grotto Bell' });

  // A sea cave beneath the southern reef, with a tunnel back to the lagoon
  const cave = { x: 96, z: 96 };
  for (let i = 0; i < 16; i++) {
    const tx = cave.x - 8 - i;
    const tz = cave.z - Math.round(i * 0.4);
    for (let y = 17; y <= 21; y++) {
      for (let dz = -1; dz <= 1; dz++) {
        world.set(tx, y, tz + dz, AIR);
        world.set(tx, y - 1, tz + dz, BONE);
      }
    }
  }
  for (let dz = -12; dz <= 12; dz++) for (let dx = -12; dx <= 12; dx++) {
    const dd = Math.hypot(dx, dz);
    for (let y = 12; y <= 24; y++) {
      if (dd < 8 + Math.sin(dz * 0.4) * 0.8 && dd > 0.1) {
        world.set(cave.x + dx, y, cave.z + dz, AIR);
      }
      if (dd > 8 && dd < 9.6) world.set(cave.x + dx, y, cave.z + dz, y < 18 ? BASALT : LIMESTONE);
    }
  }
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    if (Math.hypot(dx, dz) < 3.2) world.set(cave.x + dx, 12, cave.z + dz, BONE);
  }
  world.set(cave.x, 13, cave.z, BRASS);
  world.set(cave.x, 14, cave.z, BRASS);
  bells.push({ x: cave.x, y: 14, z: cave.z, name: 'The Deep Bell' });

  // Sixth bell: inside the Bellspire's base vault.
  for (let y = 30; y <= 32; y++) {
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      world.set(CX + dx, y, CZ + dz, AIR);
    }
  }
  world.set(CX, 30, CZ, BONE);
  world.set(CX, 31, CZ, BRASS);
  world.set(CX, 32, CZ, BRASS);
  bells.push({ x: CX, y: 32, z: CZ, name: 'The Spire Bell' });

  // ---- 6. Coral gardens, kelp forests and glowmoss ----------------------
  const surfaceAt = (x, z) => {
    let y = SY - 1;
    while (y > 0 && world.get(x, y, z) === AIR) y--;
    return y;
  };
  for (let i = 0; i < 300; i++) {
    const x = 8 + Math.floor(rand() * (SX - 16));
    const z = 8 + Math.floor(rand() * (SZ - 16));
    const d = dist2(x, z, CX, CZ);
    if (d > 58) continue;
    const y = surfaceAt(x, z);
    if (y < 15 || y > 30) continue;
    const ground = world.get(x, y, z);
    if (ground !== SAND && ground !== LIMESTONE && ground !== MOSS && ground !== BONE) continue;
    const kind = rand();
    if (kind < 0.36) {
      // a coral fan: a mound of three to eight blocks, spreading outward
      const n = 3 + Math.floor(rand() * 6);
      for (let k = 0; k < n; k++) {
        const ox = Math.round((rand() - 0.5) * 3.4);
        const oz = Math.round((rand() - 0.5) * 3.4);
        const oy = Math.floor(rand() * 2.4);
        const px = x + ox;
        const pz = z + oz;
        const py = surfaceAt(px, pz) + 1 + oy;
        if (world.get(px, py, pz) === AIR) world.set(px, py, pz, rand() < 0.22 ? SALTGLASS : CORAL);
      }
    } else if (kind < 0.66) {
      // a kelp grove: three or four tall stalks in a little clearing
      for (let k = 0; k < 4; k++) {
        const px = x + Math.round((rand() - 0.5) * 4);
        const pz = z + Math.round((rand() - 0.5) * 4);
        const base = surfaceAt(px, pz);
        const h = 2 + Math.floor(rand() * 4);
        for (let q = 1; q <= h; q++) if (world.get(px, base + q, pz) === AIR) world.set(px, base + q, pz, KELP);
      }
    } else if (kind < 0.78) {
      world.set(x, y + 1, z, MOSS);
    } else if (kind < 0.86) {
      world.set(x, y + 1, z, SHELL);
    }
  }
  // glowmoss and coral on the reef's crown, so the ring is not a white wall
  for (let i = 0; i < 320; i++) {
    const x = 8 + Math.floor(rand() * (SX - 16));
    const z = 8 + Math.floor(rand() * (SZ - 16));
    const d = dist2(x, z, CX, CZ);
    if (d < 34) continue;
    const y = surfaceAt(x, z);
    const ground = world.get(x, y, z);
    if (y < 28) continue;
    if (ground !== LIMESTONE && ground !== MOSS && ground !== BONE) continue;
    const r = rand();
    if (r < 0.14) world.set(x, y + 1, z, CORAL);
    else if (r < 0.30) world.set(x, y, z, MOSS);
    else if (r < 0.34) world.set(x, y + 1, z, SALTGLASS);
  }

  // ---- 7. Shrines around the bells ---------------------------------------
  for (const b of bells) {
    for (let dy = 0; dy <= 3; dy++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) world.set(b.x + dx, b.y + dy, b.z + dz, AIR);
      }
    }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      world.set(b.x + dx, b.y - 1, b.z + dz, BONE);
    }
    for (const [dx, dz] of [[-2, -2], [-2, 2], [2, -2], [2, 2]]) {
      for (let dy = 0; dy <= 2; dy++) world.set(b.x + dx, b.y + dy, b.z + dz, BONE);
    }
    world.set(b.x, b.y, b.z, BRASS);
    world.set(b.x, b.y + 1, b.z, BRASS);
  }

  // ---- 8. House-keeping ---------------------------------------------------
  world.airstones.length = 0;
  world.recomputeAllSky();

  // Spawn on dry reef, looking across the lagoon at the Bellspire.
  let spawn = { x: 84, y: 34, z: 84 };
  for (const [sx, sz] of [[84, 84], [86, 98], [100, 82], [76, 104], [102, 104], [70, 30], [50, 50]]) {
    let top = SY - 1;
    while (top > 0 && !world.opaqueAt(sx, top, sz)) top--;
    if (top > 26) {
      spawn = { x: sx + 0.5, y: top + 1.2, z: sz + 0.5 };
      break;
    }
  }

  return {
    bells,
    spawn,
    spire: { x: CX, y: spireTop, z: CZ },
    landmarks: [
      { name: 'The Bellspire', x: CX, y: 58, z: CZ },
      { name: 'The Drowned City', x: 62, y: 28, z: 40 },
      { name: 'The Lighthouse', x: lh.x, y: lh.top, z: lh.z },
    ],
  };
}
