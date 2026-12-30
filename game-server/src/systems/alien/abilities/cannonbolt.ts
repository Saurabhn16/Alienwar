import type { AbilityHandler, CastContext } from "../AbilityHandler";
import { CANNONBOLT, TESTUDON_ROLL } from "../AlienBalanceConfig";

const flatLength = ({ aim }: CastContext) => Math.hypot(aim.x, aim.z);

/** Curls up and rolls. Movement steers the ball and `TestudonService` runs people over; crouching uncurls early. */
export const cannonboltHandler: AbilityHandler = {
  telegraphRadius: () => 0,
  windupMoveScale: TESTUDON_ROLL.windupMoveScale,
  validate: (ctx) => (flatLength(ctx) < 0.01 ? "INVALID_TARGET" : ctx.caster.avatar.crouching ? "BUSY" : null),
  durationMs: (level) => CANNONBOLT.levels[level].durationMs,
  endsOn: ["CROUCHED"],
  onActivate(ctx) {
    const { caster, aim, level } = ctx, flat = flatLength(ctx), { speed, damage } = CANNONBOLT.levels[level];
    caster.roll = { dx: aim.x / flat, dz: aim.z / flat, speed, damage, bounced: false, hits: new Map() };
    caster.avatar.rolling = true;
  },
  onEnd({ caster }) {
    caster.roll = undefined;
    caster.avatar.rolling = false;
  },
};
