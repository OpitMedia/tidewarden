// The atoll's block kinds. Each is its own material: colour, hardness, glow.
export const AIR = 0;
export const LIMESTONE = 1;
export const BASALT = 2;
export const SAND = 3;
export const CORAL = 4;
export const SALTGLASS = 5;
export const MOSS = 6;
export const AIRSTONE = 7;
export const KELP = 8;
export const BRASS = 9;
export const BONE = 10;
export const SHELL = 11;

export const BLOCKS = [
  { id: AIR, name: 'air', color: [0, 0, 0], solid: false, opaque: false, hardness: 0, glow: 0 },
  { id: LIMESTONE, name: 'Limestone', color: [0.91, 0.88, 0.79], solid: true, opaque: true, hardness: 0.45, glow: 0 },
  { id: BASALT, name: 'Basalt', color: [0.28, 0.33, 0.39], solid: true, opaque: true, hardness: 0.85, glow: 0 },
  { id: SAND, name: 'Shellsand', color: [0.89, 0.80, 0.62], solid: true, opaque: true, hardness: 0.24, glow: 0 },
  { id: CORAL, name: 'Coral', color: [1.0, 0.44, 0.51], solid: true, opaque: true, hardness: 0.32, glow: 0.55 },
  { id: SALTGLASS, name: 'Saltglass', color: [0.46, 0.88, 0.85], solid: true, opaque: true, hardness: 0.8, glow: 0.75 },
  { id: MOSS, name: 'Tidemoss', color: [0.42, 0.66, 0.46], solid: true, opaque: true, hardness: 0.3, glow: 0 },
  { id: AIRSTONE, name: 'Airstone', color: [0.80, 0.97, 1.0], solid: true, opaque: true, hardness: 0.5, glow: 1.0 },
  { id: KELP, name: 'Kelp', color: [0.30, 0.58, 0.38], solid: false, opaque: true, hardness: 0.18, glow: 0.05 },
  { id: BRASS, name: 'Brass', color: [0.95, 0.71, 0.34], solid: true, opaque: true, hardness: 1.1, glow: 0.45 },
  { id: BONE, name: 'Bonewhite', color: [0.97, 0.94, 0.86], solid: true, opaque: true, hardness: 0.6, glow: 0 },
  { id: SHELL, name: 'Shellpink', color: [0.95, 0.76, 0.72], solid: true, opaque: true, hardness: 0.4, glow: 0.08 },
];

export const BLOCK = BLOCKS;
export const isSolid = (id) => id !== AIR && BLOCKS[id].solid;
export const isOpaque = (id) => id !== AIR && BLOCKS[id].opaque;

// The six blocks the player carries.
export const HOTBAR = [LIMESTONE, BASALT, SAND, SALTGLASS, AIRSTONE, CORAL];
export const STACK_START = [24, 18, 16, 6, 4, 10];
