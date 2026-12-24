import type { Actor } from "./Actor";
import { GLOBAL } from "./AlienBalanceConfig";

/** Applies disruptive effects. Targets get a short immunity once an effect wears off. */
export class AlienCounterplayService {
  jam(target: Actor, durationMs: number, now: number): boolean {
    const until = target.avatar.jammedUntil;
    if (durationMs <= 0 || (until > 0 && now < until + GLOBAL.effectImmunityMs)) return false;
    target.avatar.jammedUntil = now + durationMs;
    return true;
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
