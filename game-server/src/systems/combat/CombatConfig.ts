/** Baseline combat numbers, shared by every player whatever their alien. */
export const VITALS = { health: 100, shield: 50 } as const;

export const BLASTER = {
  damage: 18,
  shotIntervalMs: 150,
  range: 80,
  magazine: 24,
  reloadMs: 1_800,
  spreadDeg: 0.8,
} as const;
