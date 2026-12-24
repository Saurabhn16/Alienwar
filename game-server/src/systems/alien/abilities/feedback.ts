import { sendNearby, type AbilityHandler } from "../AbilityHandler";
import { FEEDBACK } from "../AlienBalanceConfig";

/** Electric pulse around the caster. Jams equipment and, at level 3, slows. Deals no damage. */
export const feedbackHandler: AbilityHandler = {
  telegraphRadius: (level) => FEEDBACK.levels[level].radius,
  validate: () => null,
  onActivate({ castId, caster, level, world, counterplay }) {
    const cfg = FEEDBACK.levels[level];
    const now = world.now();
    const origin = caster.position;
    const affected: string[] = [];
    for (const target of world.actors()) {
      if (target === caster || !target.alive) continue;
      const p = target.position;
      if (Math.hypot(p.x - origin.x, p.y - origin.y, p.z - origin.z) > cfg.radius) continue;
      if (!world.hasLineOfSight(origin, p)) continue;
      const jammed = counterplay.jam(target, cfg.jamMs, now);
      const slowed = counterplay.slow(target, cfg.slowPct, cfg.slowMs, now);
      if (jammed || slowed) affected.push(target.avatarId);
    }
    sendNearby(world, origin, "alien:ability:effect", { castId, kind: "PULSE", position: origin, radius: cfg.radius, affected });
  },
};
