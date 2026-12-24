import type { AbilityHandler } from "../AbilityHandler";
import { DIAMONDHEAD, DIAMONDHEAD_WALL } from "../AlienBalanceConfig";

/** Flat crystal wall. Stops shots from both sides; players can walk through it. Outlives its caster. */
export const diamondheadHandler: AbilityHandler = {
  telegraphRadius: () => 0,
  validate: ({ aim }) => (Math.hypot(aim.x, aim.z) < 0.01 ? "INVALID_TARGET" : null),
  onActivate({ caster, aim, level, world }) {
    const { width, health, durationMs } = DIAMONDHEAD.levels[level];
    const flat = Math.hypot(aim.x, aim.z), p = caster.position;
    world.addBarrier({
      x: p.x + (aim.x / flat) * DIAMONDHEAD_WALL.ahead,
      z: p.z + (aim.z / flat) * DIAMONDHEAD_WALL.ahead,
      yaw: Math.atan2(-aim.x, -aim.z),
      width, height: DIAMONDHEAD_WALL.height, health, endsAt: world.now() + durationMs,
    });
  },
};
