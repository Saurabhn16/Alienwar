import { moveBy, stepMovement, type MoveInput } from "@last16/shared";
import type { Actor } from "./alien/Actor";
import { GHOSTFREAK_NOISE } from "./alien/AlienBalanceConfig";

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
  avatar.x = pos.x;
  avatar.z = pos.z;
  avatar.yaw = input.yaw;
  avatar.crouching = input.crouch === true;

  let noise = avatar.crouching ? 50 : 100;
  if (avatar.crouching && actor.powerId === "GHOSTFREAK") noise *= GHOSTFREAK_NOISE.crouchScale;
  if (avatar.opacity < 100) noise *= GHOSTFREAK_NOISE.cloakScale;
  avatar.noise = noise;
  return sprinted;
}
