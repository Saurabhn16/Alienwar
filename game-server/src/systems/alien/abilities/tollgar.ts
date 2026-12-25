import { sendNearby, type AbilityHandler } from "../AbilityHandler";
import { TOLLGAR, TOLLGAR_SLAM } from "../AlienBalanceConfig";

/** Ground slam. Throws back enemies standing on the ground; jumping or cover avoids it. Deals no damage. */
export const tollgarHandler: AbilityHandler = {
  telegraphRadius: (level) => TOLLGAR.levels[level].radius,
  windupMoveScale: TOLLGAR_SLAM.windupMoveScale,
  validate: () => null,
  onActivate({ castId, caster, aim, level, world, counterplay }) {
    const cfg = TOLLGAR.levels[level], origin = caster.position;
    const affected: string[] = [];
    for (const target of world.actors()) {
      if (target === caster || !target.alive || target.avatar.y > 0) continue;
      const p = target.position, dx = p.x - origin.x, dz = p.z - origin.z, away = Math.hypot(dx, dz);
      if (away > cfg.radius || !world.hasLineOfSight(origin, p)) continue;
      // Someone standing in the very same spot is thrown the way the caster faces.
      const flat = Math.hypot(aim.x, aim.z);
      const dir = away > 0.01 ? { x: dx / away, z: dz / away } : flat > 0.01 ? { x: aim.x / flat, z: aim.z / flat } : { x: 1, z: 0 };
      counterplay.push(target, dir, cfg.push, TOLLGAR_SLAM.pushMs);
      affected.push(target.avatarId);
    }
    if (cfg.breaksWalls) world.breakBarriers(origin, cfg.radius);
    sendNearby(world, origin, "alien:ability:effect", { castId, kind: "SHOCKWAVE", position: origin, radius: cfg.radius, affected });
  },
};
