import { GRAVITY, JUMP_SPEED, moveBy, stepMovement, wallBeside, type MoveInput } from "@last16/shared";
import type { Actor } from "./alien/Actor";
import { GHOSTFREAK_NOISE, HOLLOWMERE_FLOAT, VELOCYTE_WALL as WALL } from "./alien/AlienBalanceConfig";

/** Jumps start only from the ground, and never while crouched or transforming. */
function jump(actor: Actor, input: MoveInput, now: number, dtSec: number) {
  const { avatar } = actor;
  if (avatar.y === 0 && input.jump && !input.crouch && avatar.revealEndsAt <= now) actor.rise = JUMP_SPEED;
  if (avatar.y === 0 && actor.rise === 0) return;
  avatar.y += actor.rise * dtSec - (GRAVITY * dtSec * dtSec) / 2;
  actor.rise -= GRAVITY * dtSec;
  if (actor.powerId === "GHOSTFREAK" && input.jump) actor.rise = Math.max(actor.rise, -HOLLOWMERE_FLOAT.fallSpeed);
  if (avatar.y <= 0) avatar.y = actor.rise = 0;
}

/**
 * Velocyte's run along a wall, for as long as jump is held. He climbs as he goes and gravity waits.
 * Returns false if there is no wall to run on or he has run out of time, and ordinary movement takes over.
 */
function wallRun(actor: Actor, pos: { x: number; y: number; z: number }, input: MoveInput, now: number, dtMs: number): boolean {
  const { avatar } = actor, was = avatar.wallX !== 0 || avatar.wallZ !== 0;
  if (avatar.y === 0) actor.wallMs = 0;
  const able = actor.powerId === "XLR8" && input.jump && !input.crouch && !actor.dash && !actor.push && avatar.revealEndsAt <= now && actor.wallMs < WALL.maxMs && Math.hypot(input.mx, input.mz) > 0.1;
  const wall = able ? wallBeside(pos, WALL.reach, WALL.minHeight) : null;
  // He has to be heading along the wall or into it, not away.
  if (!wall || input.mx * wall.nx + input.mz * wall.nz > 0.5) {
    if (was) {
      avatar.wallX = avatar.wallZ = 0;
      actor.rise = input.jump ? 0 : WALL.leap; // letting go springs him off; running out of wall or time just drops him
    }
    return false;
  }
  const dt = dtMs / 1000, along = input.mx * -wall.nz + input.mz * wall.nx, push = Math.abs(along) < 0.25 ? 0 : Math.sign(along), step = push * WALL.speed * actor.speedScale(now) * dt;
  moveBy(pos, -wall.nz * step - wall.nx * 0.05, wall.nx * step - wall.nz * 0.05);
  avatar.y = Math.min(Math.max(avatar.y, Math.min(WALL.top, wall.height - 0.3)), avatar.y + WALL.climb * dt);
  avatar.wallX = wall.nx;
  avatar.wallZ = wall.nz;
  actor.rise = 0;
  actor.wallMs += dtMs;
  return true;
}

/** Applies one tick of movement. Returns true if the player actually sprinted. */
export function moveActor(actor: Actor, input: MoveInput, now: number, dtMs: number): boolean {
  const { avatar } = actor, pos = actor.position;
  const moving = input.mx !== 0 || input.mz !== 0;
  let sprinted = false;
  const onWall = wallRun(actor, pos, input, now, dtMs);
  if (onWall) {
    // Already moved
  } else if (actor.phase) {
    const step = Math.min(dtMs, actor.phase.remainingMs), length = (actor.phase.speed * step) / 1000;
    pos.x += actor.phase.dx * length;
    pos.z += actor.phase.dz * length;
    actor.push = undefined;
    actor.phase.remainingMs -= step;
    if (actor.phase.remainingMs <= 1e-6) {
      actor.phase = undefined;
      avatar.phasing = false;
    }
  } else if (actor.dash) {
    const step = Math.min(dtMs, actor.dash.remainingMs), length = (actor.dash.speed * step) / 1000;
    moveBy(pos, actor.dash.dx * length, actor.dash.dz * length);
    actor.dash.remainingMs -= step;
    if (actor.dash.remainingMs <= 0) actor.dash = undefined;
  } else {
    sprinted = moving && input.sprint && !input.crouch && avatar.revealEndsAt <= now;
    stepMovement(pos, { ...input, sprint: sprinted }, actor.speedScale(now), dtMs / 1000);
  }
  if (actor.push) {
    const step = Math.min(dtMs, actor.push.remainingMs), length = (actor.push.speed * step) / 1000;
    moveBy(pos, actor.push.dx * length, actor.push.dz * length);
    actor.push.remainingMs -= step;
    if (actor.push.remainingMs <= 0) actor.push = undefined;
  }
  avatar.x = pos.x;
  avatar.z = pos.z;
  avatar.yaw = input.yaw;
  avatar.pitch = input.pitch ?? 0;
  if (!onWall) jump(actor, input, now, dtMs / 1000);
  avatar.crouching = input.crouch === true;

  let noise = avatar.crouching ? 50 : 100;
  if (avatar.crouching && actor.powerId === "GHOSTFREAK") noise *= GHOSTFREAK_NOISE.crouchScale;
  if (avatar.opacity < 100) noise *= GHOSTFREAK_NOISE.cloakScale;
  avatar.noise = noise;
  return sprinted;
}
