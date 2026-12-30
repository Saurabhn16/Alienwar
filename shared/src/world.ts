export interface Vec3 { x: number; y: number; z: number }
/** What stands on an obstacle's footprint, where its size alone does not say. */
export type ObstacleKind = "car" | "truck" | "dumpster" | "barricade" | "pole" | "painted";
export interface Obstacle { x: number; z: number; w: number; d: number; h: number; kind?: ObstacleKind }
export interface MoveInput { mx: number; mz: number; sprint: boolean; crouch?: boolean; jump?: boolean; yaw: number; /** Radians, positive looks down. */ pitch?: number }

export const ARENA_HALF = 60;
export const PLAYER_RADIUS = 0.4;
export const EYE_HEIGHT = 1.5;
export const CROUCH_EYE_HEIGHT = 0.95;
export const BODY_HEIGHT = 1.9;
export const CROUCH_BODY_HEIGHT = 1.3;
export const INTERACT_RANGE = 2;
export const WALK_SPEED = 4.5;
export const SPRINT_SPEED = 6.5;
export const CROUCH_SPEED = 2.5;
/** A jump rises about 0.9 m and lasts about 0.7 s. It does not carry players over cover. */
export const JUMP_SPEED = 5;
export const GRAVITY = 14;

/** Terraces along the main street, which runs east to west between z -31 and -20. `tools/assets/street.py` draws them. */
export const STREET: readonly Obstacle[] = [
  { x: -25.5, z: -35.5, w: 15, d: 9, h: 12 }, { x: -7.5, z: -35.5, w: 15, d: 9, h: 9 }, { x: 6, z: -35.5, w: 12, d: 9, h: 12 }, { x: 22.5, z: -35.5, w: 15, d: 9, h: 9 },
  { x: -18, z: -17, w: 12, d: 6, h: 9 }, { x: -4.5, z: -17, w: 9, d: 6, h: 12 }, { x: 16.5, z: -17, w: 15, d: 6, h: 9 },
];

/** Boxes centred on x/z and standing on the ground. Those under eye height do not block line of sight. */
export const OBSTACLES: readonly Obstacle[] = [
  { x: 0, z: -10, w: 8, d: 1, h: 3 },
  { x: -12, z: 0, w: 1, d: 10, h: 3 },
  { x: 12, z: 4, w: 6, d: 6, h: 6 },
  { x: -10, z: 16, w: 6, d: 6, h: 9 },
  ...STREET,
  { x: 4, z: 14, w: 4, d: 1, h: 1 },
  { x: -4, z: 4, w: 1, d: 4, h: 1 },
  { x: 5, z: -4, w: 3, d: 1, h: 1 },
  // Outer districts. Buildings are whole numbers of 3 m bays and storeys, the size of the facade kit's pieces.
  { x: 42, z: -22, w: 6, d: 12, h: 12 }, { x: 34, z: 2, w: 2, d: 12, h: 3 }, { x: 44, z: 24, w: 9, d: 9, h: 9 },
  { x: 24, z: 38, w: 12, d: 6, h: 12 }, { x: -2, z: 36, w: 10, d: 2, h: 3 }, { x: -28, z: 34, w: 9, d: 12, h: 9 },
  { x: -45, z: 18, w: 6, d: 9, h: 9 }, { x: -34, z: -4, w: 9, d: 6, h: 6 }, { x: -46, z: -24, w: 9, d: 9, h: 12 },
  { x: 25, z: -8, w: 1, d: 4, h: 1 }, { x: -26, z: 12, w: 4, d: 1, h: 1 }, { x: 14, z: 27, w: 4, d: 1, h: 1 },
  { x: -10, z: -26, w: 4, d: 1, h: 1 }, { x: 17, z: -24.1, w: 7.4, d: 2.7, h: 2.9, kind: "truck" }, { x: -22, z: -24.5, w: 1, d: 4, h: 1 }, { x: 3, z: -28, w: 4, d: 1, h: 1, kind: "painted" }, { x: 50, z: 2, w: 1, d: 5, h: 1 }, { x: 0, z: 52, w: 6, d: 1, h: 1 },
  { x: -52, z: 0, w: 1, d: 5, h: 1 }, { x: 8, z: -51, w: 6, d: 1, h: 1 },
  // Abandoned vehicles: low enough to see and shoot over while standing.
  ...([[-3, -23.6, 0], [24, -26, 1], [-15.5, -27.2, 0], [9.5, -26.6, 0], [-30, -26, 1], [35, 16, 1], [-19, 25, 0], [-37, 7, 0], [-14, -46, 0], [6, 44, 0], [-36, -14, 1], [12, 34, 0], [32, -14, 0], [48, 40, 0], [-52, -44, 1], [30, 52, 0], [-50, -10, 1]] as const)
    .map(([x, z, turned]) => ({ x, z, w: turned ? 2 : 4.6, d: turned ? 4.6 : 2, h: 1.4, kind: "car" as const })),
  // Main street furniture
  { x: -20.5, z: -30.3, w: 2, d: 1.3, h: 1.4, kind: "dumpster" }, { x: -7.2, z: -20.7, w: 2, d: 1.3, h: 1.4, kind: "dumpster" },
  { x: -34, z: -22.8, w: 0.5, d: 3.6, h: 1.2, kind: "barricade" },
  // Outer districts: army trucks, checkpoints, and dumpsters hard against a wall
  { x: -46, z: 40, w: 2.7, d: 7.4, h: 2.9, kind: "truck" }, { x: 40, z: -44, w: 7.4, d: 2.7, h: 2.9, kind: "truck" },
  { x: -37.3, z: -0.3, w: 2, d: 1.3, h: 1.4, kind: "dumpster" }, { x: 28.8, z: 34.3, w: 2, d: 1.3, h: 1.4, kind: "dumpster" }, { x: 40.7, z: 29.2, w: 2, d: 1.3, h: 1.4, kind: "dumpster" },
  { x: 28, z: 23, w: 4, d: 1, h: 1, kind: "painted" }, { x: -40, z: -38, w: 4, d: 1, h: 1, kind: "painted" }, { x: -44, z: 32, w: 4, d: 1, h: 1 }, { x: 46, z: -36, w: 4, d: 1, h: 1, kind: "painted" },
  { x: 34, z: -44, w: 0.5, d: 3.6, h: 1.2, kind: "barricade" }, { x: -18, z: 52, w: 0.5, d: 3.6, h: 1.2, kind: "barricade" },
  ...[-8, 11, 31, 50].map((z) => ({ x: 17, z, w: 0.35, d: 0.35, h: 8.6, kind: "pole" as const })),
  ...[-25.2, 4.5, 25.8].map((x) => ({ x, z: -22.05, w: 0.35, d: 0.35, h: 8.6, kind: "pole" as const })),
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Longest move resolved at once; short enough that even a dash cannot skip through a thin wall. */
const MAX_STEP = 0.3;

/** Moves a circle on the ground plane, sliding along obstacles. Mutates `pos`. */
export function moveBy(pos: Vec3, dx: number, dz: number): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_STEP));
  for (let i = 0; i < steps; i++) {
    pos.x += dx / steps;
    pos.z += dz / steps;
    resolveCollisions(pos);
  }
}

export function stepMovement(pos: Vec3, input: MoveInput, speedScale: number, dtSec: number): void {
  const speed = input.crouch ? CROUCH_SPEED : input.sprint ? SPRINT_SPEED : WALK_SPEED;
  const step = (speed * speedScale * dtSec) / Math.max(1, Math.hypot(input.mx, input.mz));
  moveBy(pos, input.mx * step, input.mz * step);
}

function resolveCollisions(pos: Vec3): void {
  for (const o of OBSTACLES) {
    const minX = o.x - o.w / 2, maxX = o.x + o.w / 2, minZ = o.z - o.d / 2, maxZ = o.z + o.d / 2;
    const dx = pos.x - clamp(pos.x, minX, maxX), dz = pos.z - clamp(pos.z, minZ, maxZ);
    const dist = Math.hypot(dx, dz);
    if (dist >= PLAYER_RADIUS) continue;
    if (dist > 0) {
      pos.x += (dx / dist) * (PLAYER_RADIUS - dist);
      pos.z += (dz / dist) * (PLAYER_RADIUS - dist);
    } else {
      // Centre is inside the box: leave through the nearest face.
      const exits = [
        { d: pos.x - minX, go: () => (pos.x = minX - PLAYER_RADIUS) },
        { d: maxX - pos.x, go: () => (pos.x = maxX + PLAYER_RADIUS) },
        { d: pos.z - minZ, go: () => (pos.z = minZ - PLAYER_RADIUS) },
        { d: maxZ - pos.z, go: () => (pos.z = maxZ + PLAYER_RADIUS) },
      ];
      exits.reduce((a, b) => (b.d < a.d ? b : a)).go();
    }
  }
  const limit = ARENA_HALF - PLAYER_RADIUS;
  pos.x = clamp(pos.x, -limit, limit);
  pos.z = clamp(pos.z, -limit, limit);
}

/** The wall a body is up against, if one stands within `reach` of it: which way it faces, and how tall it is. */
export function wallBeside(pos: Vec3, reach: number, atLeast: number): { nx: number; nz: number; height: number } | null {
  for (const o of OBSTACLES) {
    if (o.h < atLeast) continue;
    const dx = pos.x - o.x, dz = pos.z - o.z, gapX = Math.abs(dx) - o.w / 2, gapZ = Math.abs(dz) - o.d / 2, near = PLAYER_RADIUS + reach;
    if (gapX > -0.05 && gapX < near && gapZ < 0) return { nx: Math.sign(dx), nz: 0, height: o.h };
    if (gapZ > -0.05 && gapZ < near && gapX < 0) return { nx: 0, nz: Math.sign(dz), height: o.h };
  }
  return null;
}

const isOpen = (x: number, z: number) => Math.abs(x) <= ARENA_HALF - PLAYER_RADIUS && Math.abs(z) <= ARENA_HALF - PLAYER_RADIUS
  && !OBSTACLES.some((o) => Math.hypot(Math.max(0, Math.abs(x - o.x) - o.w / 2), Math.max(0, Math.abs(z - o.z) - o.d / 2)) < PLAYER_RADIUS);

/** How far a body must travel to come out behind what stands within `reach` of it, or null if that is more than `most` or there is nothing to pass. */
export function throughWall(pos: Vec3, dx: number, dz: number, reach: number, most: number): number | null {
  let met = false;
  for (let d = 0.1; d <= most; d += 0.1) {
    const open = isOpen(pos.x + dx * d, pos.z + dz * d);
    if (open && met) return d;
    if (!open) met = true;
    else if (d > reach) return null;
  }
  return null;
}

/** Distance along `dir` at which a ray enters an obstacle, or null. 0 means it starts inside. */
function rayObstacle(from: Vec3, dir: Vec3, o: Obstacle): number | null {
  let t0 = 0, t1 = Infinity;
  const axes = [
    [from.x, dir.x, o.x - o.w / 2, o.x + o.w / 2],
    [from.y, dir.y, 0, o.h],
    [from.z, dir.z, o.z - o.d / 2, o.z + o.d / 2],
  ];
  for (const [f, d, min, max] of axes) {
    if (d === 0) {
      if (f < min || f > max) return null;
      continue;
    }
    const p = (min - f) / d, q = (max - f) / d;
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
    if (t0 > t1) return null;
  }
  return t0;
}

/** Nearest wall or ground hit. `dir` must be a unit vector. */
export function rayWorld(from: Vec3, dir: Vec3, max: number): number {
  let best = dir.y < 0 ? Math.min(max, from.y / -dir.y) : max;
  for (const o of OBSTACLES) best = Math.min(best, rayObstacle(from, dir, o) ?? Infinity);
  return best;
}

/** What can be hit on a body. Quadron, Testudon and Vorax are taller and broader than everyone else. */
export function bodySize(powerId: string, crouching: boolean, rolling = false): { height: number; radius: number } {
  if (powerId === "CANNONBOLT") return { height: rolling ? 1.76 : crouching ? CROUCH_BODY_HEIGHT + 0.2 : BODY_HEIGHT + 0.1, radius: PLAYER_RADIUS + (rolling ? 0.45 : 0.25) };
  const big = powerId === "TOLLGAR" || powerId === "VORAX";
  return { height: (crouching ? CROUCH_BODY_HEIGHT : BODY_HEIGHT) * (big ? 1.13 : 1), radius: PLAYER_RADIUS + (big ? 0.22 : 0.05) };
}

/** Hit on an upright cylinder; `y` is how far its feet are off the ground. */
export function rayBody(from: Vec3, dir: Vec3, body: { x: number; y?: number; z: number }, height: number, radius = PLAYER_RADIUS + 0.05): number | null {
  const fx = from.x - body.x, fz = from.z - body.z;
  const a = dir.x * dir.x + dir.z * dir.z, b = fx * dir.x + fz * dir.z, c = fx * fx + fz * fz - radius * radius;
  const disc = b * b - a * c;
  if (a < 1e-9 || disc < 0) return null;
  const t = Math.max(0, (-b - Math.sqrt(disc)) / a);
  if ((-b + Math.sqrt(disc)) / a < 0) return null;
  const y = from.y + dir.y * t - (body.y ?? 0);
  return y >= 0 && y <= height ? t : null;
}

export interface Wall { x: number; z: number; yaw: number; width: number; height: number }

/** Hit on a flat upright wall, from either side. */
export function rayWall(from: Vec3, dir: Vec3, w: Wall): number | null {
  const nx = -Math.sin(w.yaw), nz = -Math.cos(w.yaw);
  const facing = dir.x * nx + dir.z * nz;
  if (Math.abs(facing) < 1e-9) return null;
  const t = ((w.x - from.x) * nx + (w.z - from.z) * nz) / facing;
  if (t < 0) return null;
  const y = from.y + dir.y * t;
  const side = (from.x + dir.x * t - w.x) * -nz + (from.z + dir.z * t - w.z) * nx;
  return y >= 0 && y <= w.height && Math.abs(side) <= w.width / 2 ? t : null;
}

/** Eye-to-eye visibility between two standing positions. */
export function hasLineOfSight(a: Vec3, b: Vec3): boolean {
  const from = { x: a.x, y: a.y + EYE_HEIGHT, z: a.z };
  const dir = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  return !OBSTACLES.some((o) => (rayObstacle(from, dir, o) ?? Infinity) <= 1);
}
