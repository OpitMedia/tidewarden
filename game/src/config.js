// Tidewarden — tuning constants. One atoll, one breathing sea.
export const GAME_TITLE = 'TIDEWARDEN';
export const GAME_SUBTITLE = 'The sea breathes. The city remembers.';

export const SX = 128;
export const SY = 72;
export const SZ = 128;
export const CHUNK = 16;
export const CHUNKS_X = SX / CHUNK;
export const CHUNKS_Z = SZ / CHUNK;

// The tide table, in seconds of one full breath.
export const TIDE = {
  period: 100,
  low: 24.0,
  high: 30.4,
  // fractions of the period
  lowUntil: 0.40,
  floodUntil: 0.52,
  highUntil: 0.88,
  // how fast the water climbs, in blocks per second at its steepest
  smooth: 0.5,
};

export const PLAYER = {
  width: 0.62,
  height: 1.72,
  eye: 1.56,
  walk: 5.2,
  sprint: 7.4,
  swim: 3.4,
  jump: 8.6,
  gravity: 24,
  buoyancy: 9,
  reach: 6.2,
  maxOxygen: 100,
  drownRate: 8.5,
  refillRate: 42,
  airBubbleRadius: 3.4,
};

export const WIN_BELLS = 6;

export const PALETTE = {
  zenith: [0.10, 0.30, 0.48],
  horizon: [1.0, 0.76, 0.50],
  sun: [1.0, 0.93, 0.78],
  fog: [0.72, 0.87, 0.88],
  deepWater: [0.03, 0.22, 0.30],
  shallowWater: [0.22, 0.78, 0.72],
  foam: [0.95, 1.0, 0.98],
};

// Mid-morning sun in the south-east: the atoll's seaward faces are lit, and the
// cameras that look north-west across the lagoon see sunlit stone, not shadow.
export const SUN_DIR = normalize([0.46, 0.62, 0.64]);

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}
