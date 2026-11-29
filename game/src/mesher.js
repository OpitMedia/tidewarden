// Chunk meshing: one interleaved buffer per 16x16 column of the atoll.
// Attributes: position(3), colour(3), normal(1), ao(1), glow(1), sky(1).
import { CHUNK, CHUNKS_X, CHUNKS_Z, SY } from './config.js';
import { AIR, BLOCKS, isOpaque } from './blocks.js';
import { hash3 } from './rng.js';

export const FLOATS_PER_VERTEX = 10;

const FACES = [
  { n: [1, 0, 0], a: 1, b: 2, sign: 1, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], a: 1, b: 2, sign: -1, corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 1, 0], a: 0, b: 2, sign: 1, corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], a: 0, b: 2, sign: -1, corners: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] },
  { n: [0, 0, 1], a: 0, b: 1, sign: 1, corners: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, -1], a: 0, b: 1, sign: -1, corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

function vertexAO(side1, side2, corner) {
  if (side1 && side2) return 0.35;
  return 1 - (side1 + side2 + corner) * 0.19;
}

export function meshChunk(world, cx, cz, out) {
  out.length = 0;
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;

  for (let z = z0; z < z0 + CHUNK; z++) {
    for (let x = x0; x < x0 + CHUNK; x++) {
      for (let y = 0; y < SY; y++) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        const baseColor = block.color;
        const jitter = 0.94 + hash3(x, y, z, 7) * 0.12;
        const sky = world.skylight(x, y, z);

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = x + face.n[0];
          const ny = y + face.n[1];
          const nz = z + face.n[2];
          if (isOpaque(world.get(nx, ny, nz))) continue;

          // ambient occlusion from the three neighbours around each corner
          const ao = [0, 0, 0, 0];
          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            const sa = corner[face.a] ? 1 : -1;
            const sb = corner[face.b] ? 1 : -1;
            const oa = [0, 0, 0];
            const ob = [0, 0, 0];
            oa[face.a] = sa;
            ob[face.b] = sb;
            const s1 = world.opaqueAt(nx + oa[0], ny + oa[1], nz + oa[2]) ? 1 : 0;
            const s2 = world.opaqueAt(nx + ob[0], ny + ob[1], nz + ob[2]) ? 1 : 0;
            const s3 = world.opaqueAt(nx + oa[0] + ob[0], ny + oa[1] + ob[1], nz + oa[2] + ob[2]) ? 1 : 0;
            ao[c] = vertexAO(s1, s2, s3);
          }

          // six vertices per face: two triangles, never a bow-tie
          for (const c of [0, 1, 2, 0, 2, 3]) {
            const p = face.corners[c];
            out.push(
              x + p[0], y + p[1], z + p[2],
              baseColor[0] * jitter, baseColor[1] * jitter, baseColor[2] * jitter,
              f, ao[c], block.glow, sky,
            );
          }
        }
      }
    }
  }
  return out;
}

export function meshAll(world) {
  const chunks = [];
  for (let cz = 0; cz < CHUNKS_Z; cz++) {
    for (let cx = 0; cx < CHUNKS_X; cx++) {
      const arr = [];
      meshChunk(world, cx, cz, arr);
      chunks.push({ cx, cz, data: new Float32Array(arr), count: arr.length / FLOATS_PER_VERTEX });
    }
  }
  return chunks;
}
