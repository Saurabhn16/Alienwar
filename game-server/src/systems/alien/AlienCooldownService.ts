import type { Actor } from "./Actor";

/**
 * Each spent charge regains on its own timer. Times are absolute server times,
 * so they keep running through a disconnect.
 */
export class AlienCooldownService {
  isReady(actor: Actor, maxCharges: number, now: number) { return this.available(actor, maxCharges, now) > 0; }

  start(actor: Actor, cooldownMs: number, maxCharges: number, now: number) {
    actor.recharges.push(now + cooldownMs);
    this.sync(actor, maxCharges, now);
  }

  reset(actor: Actor) {
    actor.recharges = [];
    if (actor.core) actor.core.cooldownEndsAt = 0;
  }

  /** Drops finished timers and updates what the owner sees. */
  sync(actor: Actor, maxCharges: number, now: number) {
    const { core } = actor;
    if (!core) return;
    actor.recharges = actor.recharges.filter((end) => end > now);
    core.charges = this.available(actor, maxCharges, now);
    if (actor.recharges.length) core.cooldownEndsAt = Math.min(...actor.recharges);
  }

  private available(actor: Actor, maxCharges: number, now: number) {
    return Math.max(0, maxCharges - actor.recharges.filter((end) => end > now).length);
  }
}
