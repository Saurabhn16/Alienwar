import { randomUUID } from "node:crypto";
import type { RejectCode, Vec3 } from "@last16/shared";
import type { MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse, type AlienAbilityService } from "../alien/AlienAbilityService";
import { TESTUDON_LEAP as LEAP, TESTUDON_ROLL as ROLL } from "../alien/AlienBalanceConfig";
import type { AlienCounterplayService } from "../alien/AlienCounterplayService";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";

/** Testudon's weight: running people over while he rolls, and the leap that ends by crashing down on them. */
export class TestudonService {
  private readonly starting = new Map<Actor, { dx: number; dz: number; endsAt: number }>();
  private readonly requests: RequestMemory;

  constructor(
    private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService,
    private readonly counterplay: Pick<AlienCounterplayService, "push">, private readonly abilities: Pick<AlienAbilityService, "interrupt">,
  ) {
    this.requests = new RequestMemory(world);
  }

  leap(actor: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => this.begin(actor, request.aim));
  }

  private begin(actor: Actor, aim: Vec3): RejectCode | null {
    const now = this.world.now(), { avatar } = actor, flat = Math.hypot(aim.x, aim.z);
    if (!actor.alive) return "NOT_ALIVE";
    if (actor.powerId !== "CANNONBOLT") return "NO_CORE";
    if (flat < 0.01) return "INVALID_TARGET";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now || actor.roll || actor.leap || avatar.y > 0) return "BUSY";
    if (actor.own.leapReadyAt > now) return "ON_COOLDOWN";
    avatar.windupEndsAt = now + LEAP.windupMs;
    this.starting.set(actor, { dx: aim.x / flat, dz: aim.z / flat, endsAt: avatar.windupEndsAt });
    sendNearby(this.world, actor.position, "combat:heave", { avatarId: actor.avatarId, position: actor.position });
    return null;
  }

  stop(actor: Actor): void {
    if (this.starting.delete(actor)) actor.avatar.windupEndsAt = 0;
    this.uncurl(actor);
  }

  private uncurl(actor: Actor) {
    if (!actor.leap) return;
    actor.leap = undefined;
    actor.avatar.rolling = false;
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  tick(): void {
    const now = this.world.now();
    for (const [actor, { dx, dz, endsAt }] of this.starting) {
      if (now < endsAt) continue;
      this.stop(actor);
      actor.own.leapReadyAt = now + LEAP.cooldownMs;
      actor.leap = { dx, dz, landed: false };
      actor.avatar.rolling = true;
      actor.rise = LEAP.rise;
    }
    for (const actor of this.world.actors()) {
      if (!actor.alive) continue;
      if (actor.leap?.landed) this.crash(actor, now);
      if (actor.roll && actor.avatar.crouching) this.abilities.interrupt(actor, "CROUCHED");
      if (actor.roll) this.runOver(actor, actor.roll, now);
    }
  }

  private crash(actor: Actor, now: number) {
    const from = actor.position, { dx, dz } = actor.leap!, victims: Actor[] = [];
    this.uncurl(actor);
    this.combat.enterCombat(actor, now);
    for (const target of this.world.actors()) {
      const p = target.position, x = p.x - from.x, z = p.z - from.z, away = Math.hypot(x, z);
      if (target === actor || !target.alive || p.y > 0 || away > LEAP.radius || !this.world.hasLineOfSight(from, p)) continue;
      this.counterplay.push(target, away > 0.01 ? { x: x / away, z: z / away } : { x: dx, z: dz }, LEAP.push, LEAP.pushMs);
      victims.push(target);
    }
    const affected = victims.map((v) => v.avatarId);
    sendNearby(this.world, from, "alien:ability:effect", { castId: randomUUID(), kind: "CRASH", position: from, radius: LEAP.radius, affected });
    if (!victims.length) return;
    actor.lastHitAt = now;
    this.hit(actor, victims[0].position, affected, false);
    for (const victim of victims) this.combat.damage(victim, LEAP.damage);
  }

  private runOver(actor: Actor, roll: NonNullable<Actor["roll"]>, now: number) {
    const from = actor.position, fresh = (what: unknown) => (roll.hits.get(what) ?? 0) <= now && !!roll.hits.set(what, now + ROLL.again);
    if (roll.bounced && fresh("wall")) this.hit(actor, { x: from.x - roll.dx, y: from.y, z: from.z - roll.dz }, [], true);
    for (const target of this.world.actors()) {
      const p = target.position, x = p.x - from.x, z = p.z - from.z, away = Math.hypot(x, z);
      if (target === actor || !target.alive || target.avatar.phasing || away > ROLL.reach || Math.abs(p.y - from.y) > 1.5 || !this.world.hasLineOfSight(from, p) || !fresh(target)) continue;
      // Thrown aside as much as ahead, or he would run over them again at once.
      const side = x * roll.dz - z * roll.dx < 0 ? -Math.SQRT1_2 : Math.SQRT1_2;
      this.counterplay.push(target, { x: roll.dx * Math.SQRT1_2 + roll.dz * side, z: roll.dz * Math.SQRT1_2 - roll.dx * side }, ROLL.push, ROLL.pushMs);
      this.combat.enterCombat(actor, now);
      actor.lastHitAt = now;
      this.hit(actor, p, [target.avatarId], false);
      this.combat.damage(target, roll.damage);
    }
    for (const [id, b] of [...this.state.barriers.entries()]) {
      const x = from.x - b.x, z = from.z - b.z, sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
      if (Math.abs(x * sin + z * cos) > 0.9 || Math.abs(x * cos - z * sin) > b.width / 2 + 0.4 || !fresh(id)) continue;
      this.hit(actor, { x: b.x, y: 0, z: b.z }, [], true);
      this.combat.damageBarrier(id, ROLL.barrierDamage);
    }
  }

  private hit(actor: Actor, at: Vec3, affected: string[], barrier: boolean) {
    sendNearby(this.world, at, "combat:punch", { avatarId: actor.avatarId, position: { x: at.x, y: at.y + 0.9, z: at.z }, affected, barrier });
  }
}
