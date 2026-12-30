import type { Vec3 } from "@last16/shared";
import type { MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { ARCMANTLE_ARC as ARC, CRYSTALON_LANCE, DIAMONDHEAD_PASSIVE, FEEDBACK_PASSIVE, INFERNIX_BOLT, TESTUDON_PASSIVE, TESTUDON_ROLL, TOLLGAR_PASSIVE, VORAX_PASSIVE, VORAX_RAGE } from "../alien/AlienBalanceConfig";
import { BLASTER, VITALS } from "./CombatConfig";
import { trace } from "./flight";

export interface CombatHooks {
  onFired(actor: Actor): void;
  onDamaged(actor: Actor): void;
  onEliminated(victim: Actor): void;
  /** Infernix throws fire and Crystalon crystal where others shoot. */
  throwBolt?(thrower: Actor, dir: Vec3): void;
}

/** Blaster, damage, reloading, shields and barriers. */
export class CombatService {
  constructor(
    private readonly world: GameWorld,
    private readonly state: MatchState,
    private readonly hooks: CombatHooks,
    private readonly random: () => number = Math.random,
  ) {}

  /** Call every tick while the trigger is held; the fire rate is enforced here. */
  fire(shooter: Actor, aim: Vec3): void {
    const now = this.world.now(), { own, avatar } = shooter;
    if (!shooter.alive || avatar.revealEndsAt > now || own.reloadEndsAt > 0 || now < shooter.nextShotAt) return;
    if (shooter.powerId === "TOLLGAR" || shooter.powerId === "XLR8" || shooter.powerId === "GHOSTFREAK" || shooter.powerId === "CANNONBOLT" || shooter.powerId === "VORAX") return; // these use their hands
    if (own.ammo === 0) return this.reload(shooter);
    const thrown = shooter.powerId === "KILNBACK" ? INFERNIX_BOLT : shooter.powerId === "DIAMONDHEAD" ? CRYSTALON_LANCE : undefined;
    const arcs = shooter.powerId === "FEEDBACK";
    if ((thrown || arcs) && avatar.windupEndsAt > 0) return;
    // Carries over up to one tick, so the real rate matches the configured one.
    shooter.nextShotAt = Math.max(shooter.nextShotAt, now - 34) + (arcs ? ARC.intervalMs : thrown?.intervalMs ?? BLASTER.shotIntervalMs);
    own.ammo = Math.max(0, own.ammo - (arcs ? ARC.heat : thrown?.heat ?? 1));
    this.enterCombat(shooter, now);
    this.hooks.onFired(shooter);

    if (arcs) return this.arc(shooter, aim, now);
    if (thrown) return this.hooks.throwBolt?.(shooter, this.scatter(aim, thrown.spreadDeg));

    const from = shooter.eye;
    const dir = this.scatter(aim, BLASTER.spreadDeg * (now < shooter.spreadUntil ? shooter.spreadScale : 1));
    const { reach, victim, barrierId } = trace(this.world, this.state, shooter, from, dir, BLASTER.range);
    const to = { x: from.x + dir.x * reach, y: from.y + dir.y * reach, z: from.z + dir.z * reach };
    sendNearby(this.world, from, "combat:shot", { avatarId: shooter.avatarId, from, to, hit: !!victim });
    if (victim) {
      shooter.lastHitAt = now;
      this.damage(victim, BLASTER.damage);
    } else if (barrierId) {
      this.damageBarrier(barrierId, BLASTER.damage);
    }
  }

  /** Lightning. It lands at once, forgives a near miss, and leaps on to one more enemy close to the first. */
  private arc(shooter: Actor, aim: Vec3, now: number) {
    const from = shooter.eye, { reach, victim, barrierId } = trace(this.world, this.state, shooter, from, aim, ARC.range, ARC.pad);
    const points: Vec3[] = [from, { x: from.x + aim.x * reach, y: from.y + aim.y * reach, z: from.z + aim.z * reach }], hits = victim ? [victim] : [];
    if (victim) {
      const at = victim.position, away = (a: Actor) => Math.hypot(a.position.x - at.x, a.position.y - at.y, a.position.z - at.z);
      const next = [...this.world.actors()]
        .filter((a) => a !== shooter && a !== victim && a.alive && a.avatar.opacity === 100 && !a.avatar.phasing && away(a) <= ARC.leap && this.world.hasLineOfSight(at, a.position))
        .sort((a, b) => away(a) - away(b))[0];
      if (next) {
        hits.push(next);
        points.push({ ...next.position, y: next.position.y + next.height * 0.6 });
      }
      shooter.lastHitAt = now;
    }
    sendNearby(this.world, from, "combat:arc", { avatarId: shooter.avatarId, drone: false, points, affected: hits.map((a) => a.avatarId) });
    hits.forEach((a, i) => this.damage(a, ARC.damage * (i ? ARC.leapScale : 1)));
    if (barrierId) this.damageBarrier(barrierId, ARC.damage);
  }

  /** Works on drones too. */
  damageBarrier(id: string, amount: number): void {
    for (const map of [this.state.barriers, this.state.drones]) {
      const thing = map.get(id);
      if (!thing) continue;
      thing.health -= amount;
      if (thing.health <= 0) map.delete(id);
    }
  }

  breakBarriers(centre: Vec3, radius: number): void {
    for (const map of [this.state.barriers, this.state.drones])
      for (const [id, b] of [...map.entries()]) if (Math.hypot(b.x - centre.x, b.z - centre.z) <= radius) map.delete(id);
  }

  reload(actor: Actor): void {
    const now = this.world.now(), { own } = actor;
    if (!actor.alive || own.reloadEndsAt > 0 || own.ammo === BLASTER.magazine) return;
    const quick = actor.powerId === "FEEDBACK" && now - actor.lastHitAt <= FEEDBACK_PASSIVE.windowMs;
    own.reloadEndsAt = now + BLASTER.reloadMs * (quick ? FEEDBACK_PASSIVE.reloadScale : 1);
  }

  /** An attack other than a shot shows where the attacker is, too. */
  giveAway(attacker: Actor): void { this.hooks.onFired(attacker); }

  heal(actor: Actor, amount: number): void {
    if (actor.alive) actor.own.health = Math.min(VITALS.health, actor.own.health + amount);
  }

  damage(victim: Actor, amount: number): void {
    if (!victim.alive || victim.avatar.phasing || !(amount > 0)) return;
    if (victim.powerId === "TOLLGAR") amount *= TOLLGAR_PASSIVE.damageScale;
    if (victim.powerId === "CANNONBOLT") amount *= victim.roll ? TESTUDON_ROLL.damageScale : TESTUDON_PASSIVE.damageScale;
    if (victim.powerId === "VORAX") amount *= VORAX_PASSIVE.damageScale * (victim.rage ? VORAX_RAGE.takenScale : 1);
    const { own } = victim, absorbed = Math.min(own.shield, amount);
    own.shield -= absorbed;
    own.health = Math.max(0, own.health - (amount - absorbed));
    this.enterCombat(victim, this.world.now());
    this.hooks.onDamaged(victim);
    if (own.health === 0) {
      victim.setAlive(false);
      this.hooks.onEliminated(victim);
    }
  }

  tick(dtSec: number): void {
    const now = this.world.now();
    for (const actor of this.world.actors()) {
      const { own } = actor;
      actor.avatar.reloading = actor.alive && own.reloadEndsAt > now;
      if (!actor.alive) continue;
      if (own.reloadEndsAt > 0 && now >= own.reloadEndsAt) {
        own.reloadEndsAt = 0;
        own.ammo = BLASTER.magazine;
      }
      const { calmMs, shieldPerSecond, maxPerCalm } = DIAMONDHEAD_PASSIVE;
      if (actor.powerId === "DIAMONDHEAD" && now - actor.lastCombatAt >= calmMs) {
        const gain = Math.min(shieldPerSecond * dtSec, maxPerCalm - actor.calmShield, VITALS.shield - own.shield);
        if (gain > 0) {
          own.shield += gain;
          actor.calmShield += gain;
        }
      }
    }
    for (const [id, barrier] of [...this.state.barriers.entries()]) if (now >= barrier.endsAt) this.state.barriers.delete(id);
  }

  /** Restarts the calm that some passives wait for. */
  enterCombat(actor: Actor, now: number) {
    actor.lastCombatAt = now;
    actor.calmShield = 0;
  }

  /** Random direction inside a cone around `aim`. */
  private scatter(aim: Vec3, spreadDeg: number): Vec3 {
    const r = Math.tan((spreadDeg * Math.PI) / 180) * Math.sqrt(this.random()), a = this.random() * Math.PI * 2;
    // Two axes perpendicular to the aim.
    const flat = Math.hypot(aim.x, aim.z) || 1;
    const right = { x: -aim.z / flat, y: 0, z: aim.x / flat };
    const up = { x: -right.z * aim.y, y: right.z * aim.x - right.x * aim.z, z: right.x * aim.y };
    const u = Math.cos(a) * r, v = Math.sin(a) * r;
    const d = { x: aim.x + right.x * u + up.x * v, y: aim.y + up.y * v, z: aim.z + right.z * u + up.z * v };
    const len = Math.hypot(d.x, d.y, d.z);
    return { x: d.x / len, y: d.y / len, z: d.z / len };
  }
}
