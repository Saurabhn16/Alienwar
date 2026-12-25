import { GRAVITY, JUMP_SPEED, moveBy, stepMovement, type MoveInput } from "@last16/shared";
import type { Actor } from "./alien/Actor";
import { GHOSTFREAK_NOISE } from "./alien/AlienBalanceConfig";

/** Jumps start only from the ground, and never while crouched or transforming. */
function jump(actor: Actor, input: MoveInput, now: number, dtSec: number) {
  const { avatar } = actor;
  if (avatar.y === 0 && input.jump && !input.crouch && avatar.revealEndsAt <= now) actor.rise = JUMP_SPEED;
  if (avatar.y === 0 && actor.rise === 0) return;
  avatar.y += actor.rise * dtSec - (GRAVITY * dtSec * dtSec) / 2;
  actor.rise -= GRAVITY * dtSec;
  if (avatar.y <= 0) avatar.y = actor.rise = 0;
}

/** Applies one tick of movement. Returns true if the player actually sprinted. */
export function moveActor(actor: Actor, input: MoveInput, now: number, dtMs: number): boolean {
  const { avatar } = actor, pos = actor.position;
  const moving = input.mx !== 0 || input.mz !== 0;
  let sprinted = false;
  if (actor.dash) {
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
  jump(actor, input, now, dtMs / 1000);
  avatar.crouching = input.crouch === true;

  let noise = avatar.crouching ? 50 : 100;
  if (avatar.crouching && actor.powerId === "GHOSTFREAK") noise *= GHOSTFREAK_NOISE.crouchScale;
  if (avatar.opacity < 100) noise *= GHOSTFREAK_NOISE.cloakScale;
  avatar.noise = noise;
  return sprinted;
}
