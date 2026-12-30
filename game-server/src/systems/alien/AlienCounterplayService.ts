import type { Actor } from "./Actor";
import { GLOBAL, TESTUDON_PASSIVE, TOLLGAR_PASSIVE, VORAX_PASSIVE } from "./AlienBalanceConfig";

/** Applies disruptive effects. Targets get a short immunity once an effect wears off. */
export class AlienCounterplayService {
  jam(target: Actor, durationMs: number, now: number): boolean {
    const until = target.avatar.jammedUntil;
    if (durationMs <= 0 || (until > 0 && now < until + GLOBAL.effectImmunityMs)) return false;
    target.avatar.jammedUntil = now + durationMs;
    return true;
  }

  /** Throws a target `metres` along a flat unit direction. Walls stop it. */
  push(target: Actor, dir: { x: number; z: number }, metres: number, durationMs: number): void {
    const distance = metres * (target.powerId === "TOLLGAR" ? TOLLGAR_PASSIVE.pushScale : target.powerId === "CANNONBOLT" ? TESTUDON_PASSIVE.pushScale : target.powerId === "VORAX" ? VORAX_PASSIVE.pushScale : 1);
    target.dash = undefined;
    target.push = { dx: dir.x, dz: dir.z, speed: distance / (durationMs / 1000), remainingMs: durationMs };
  }

  /** Slows never add up: only one stronger than the current slow gets through. */
  slow(target: Actor, pct: number, durationMs: number, now: number): boolean {
    if (pct <= 0 || durationMs <= 0) return false;
    const until = target.avatar.slowedUntil;
    if (now < until ? pct <= target.slowPct(now) : until > 0 && now < until + GLOBAL.effectImmunityMs) return false;
    target.slows = target.slows.filter((s) => s.until > now);
    target.slows.push({ pct, until: now + durationMs });
    target.avatar.slowedUntil = Math.max(...target.slows.map((s) => s.until));
    return true;
  }
}
