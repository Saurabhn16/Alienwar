import type { AbilityHandler, CastContext } from "../AbilityHandler";
import { XLR8, XLR8_DASH } from "../AlienBalanceConfig";

const flatLength = ({ aim }: CastContext) => Math.hypot(aim.x, aim.z);

/** Quick dash along the ground. Collides with walls, and ruins the player's aim for a moment. */
export const xlr8Handler: AbilityHandler = {
  telegraphRadius: () => 0,
  validate: (ctx) => (flatLength(ctx) < 0.01 ? "INVALID_TARGET" : null),
  durationMs: () => XLR8_DASH.durationMs,
  onActivate(ctx) {
    const { caster, aim, level, world } = ctx, flat = flatLength(ctx);
    caster.dash = {
      dx: aim.x / flat, dz: aim.z / flat,
      speed: XLR8.levels[level].distance / (XLR8_DASH.durationMs / 1000),
      remainingMs: XLR8_DASH.durationMs,
    };
    caster.spreadScale = XLR8_DASH.spreadScale;
    caster.spreadUntil = world.now() + XLR8_DASH.durationMs + XLR8_DASH.spreadAfterMs;
  },
};
