export interface Vec3 { x: number; y: number; z: number }
export interface Obstacle { x: number; z: number; w: number; d: number; h: number }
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

/** Boxes centred on x/z and standing on the ground. Those under eye height do not block line of sight. */
export const OBSTACLES: readonly Obstacle[] = [
  { x: 0, z: -10, w: 8, d: 1, h: 3 },
  { x: -12, z: 0, w: 1, d: 10, h: 3 },
  { x: 12, z: 4, w: 6, d: 6, h: 6 },
  { x: -10, z: 16, w: 7, d: 5, h: 8 },
  { x: 16, z: -16, w: 7, d: 7, h: 9 },
  { x: -18, z: -17, w: 8, d: 6, h: 7 },
  { x: 4, z: 14, w: 4, d: 1, h: 1 },
  { x: -4, z: 4, w: 1, d: 4, h: 1 },
  { x: 5, z: -4, w: 3, d: 1, h: 1 },
  // Outer districts
  { x: 0, z: -34, w: 12, d: 8, h: 10 }, { x: -26, z: -40, w: 9, d: 9, h: 12 }, { x: 27, z: -39, w: 10, d: 7, h: 8 },
  { x: 42, z: -22, w: 7, d: 12, h: 11 }, { x: 34, z: 2, w: 2, d: 12, h: 3 }, { x: 44, z: 24, w: 9, d: 9, h: 9 },
  { x: 24, z: 38, w: 12, d: 7, h: 12 }, { x: -2, z: 36, w: 10, d: 2, h: 3 }, { x: -28, z: 34, w: 9, d: 11, h: 10 },
  { x: -45, z: 18, w: 7, d: 10, h: 8 }, { x: -34, z: -4, w: 8, d: 6, h: 6 }, { x: -46, z: -24, w: 8, d: 8, h: 11 },
  { x: 25, z: -8, w: 1, d: 4, h: 1 }, { x: -26, z: 12, w: 4, d: 1, h: 1 }, { x: 14, z: 27, w: 4, d: 1, h: 1 },
  { x: -10, z: -26, w: 4, d: 1, h: 1 }, { x: 50, z: 2, w: 1, d: 5, h: 1 }, { x: 0, z: 52, w: 6, d: 1, h: 1 },
  { x: -52, z: 0, w: 1, d: 5, h: 1 }, { x: 8, z: -51, w: 6, d: 1, h: 1 },
  // Abandoned vehicles: low enough to see and shoot over while standing.
  ...([[-5, -19, 0], [24, -26, 1], [35, 16, 1], [-19, 25, 0], [-37, 7, 0], [-14, -46, 0], [6, 44, 0], [-36, -14, 1], [12, 34, 0], [32, -14, 0]] as const)
    .map(([x, z, turned]) => ({ x, z, w: turned ? 2 : 4.6, d: turned ? 4.6 : 2, h: 1.4 })),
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

/** Hit on an upright cylinder; `y` is how far its feet are off the ground. */
export function rayBody(from: Vec3, dir: Vec3, body: { x: number; y?: number; z: number }, height: number): number | null {
  const radius = PLAYER_RADIUS + 0.05;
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
