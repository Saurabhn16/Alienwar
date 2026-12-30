import { randomUUID } from "node:crypto";
import { moveBy, rayWall, type RejectCode, type Vec3 } from "@last16/shared";
import type { MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse } from "../alien/AlienAbilityService";
import { VORAX_GRAB as GRAB, VORAX_SLAM as SLAM } from "../alien/AlienBalanceConfig";
import type { AlienCounterplayService } from "../alien/AlienCounterplayService";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";

interface Thrown { by: Actor; x: number; z: number; distance: number; endsAt: number }

/** Vorax's strength: seizing someone and hurling them, and coming down on all four hands out of a jump. */
export class VoraxService {
  private readonly reaching = new Map<Actor, { aim: Vec3; endsAt: number }>();
  /** Who holds whom, and until when. */
  private readonly holds = new Map<Actor, { victim: Actor; endsAt: number }>();
  private readonly thrown = new Map<Actor, Thrown>();
  private readonly requests: RequestMemory;

  /** `loosen` makes someone drop whatever they are doing. */
  constructor(
    private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService,
    private readonly counterplay: Pick<AlienCounterplayService, "push">, private readonly loosen: (victim: Actor) => void,
  ) {
    this.requests = new RequestMemory(world);
  }

  grab(actor: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => this.reachOut(actor, request.aim));
  }

  private busy(actor: Actor, now: number) {
    const { avatar } = actor;
    return avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now || !!actor.held || !!actor.plunge;
  }

  private reachOut(actor: Actor, aim: Vec3): RejectCode | null {
    const now = this.world.now(), flat = Math.hypot(aim.x, aim.z);
    if (!actor.alive) return "NOT_ALIVE";
    if (actor.powerId !== "VORAX") return "NO_CORE";
    if (flat < 0.01) return "INVALID_TARGET";
    if (this.busy(actor, now)) return "BUSY";
    if (actor.own.grabReadyAt > now) return "ON_COOLDOWN";
    actor.avatar.windupEndsAt = now + GRAB.windupMs;
    this.reaching.set(actor, { aim: { x: aim.x / flat, y: 0, z: aim.z / flat }, endsAt: actor.avatar.windupEndsAt });
    sendNearby(this.world, actor.position, "combat:heave", { avatarId: actor.avatarId, position: actor.position });
    return null;
  }

  /** Turns a strike made in the air into the slam. False if it has to be an ordinary strike. */
  plunge(actor: Actor): boolean {
    const now = this.world.now();
    if (!actor.alive || actor.powerId !== "VORAX" || actor.avatar.y < SLAM.minHeight || actor.own.slamReadyAt > now || actor.push || this.busy(actor, now)) return false;
    actor.plunge = { dropsAt: now + SLAM.hangMs, falling: false };
    actor.rise = SLAM.lift;
    actor.avatar.windupEndsAt = now + SLAM.hangMs + 400;
    actor.avatar.stance = "PLUNGE";
    actor.own.slamReadyAt = now + SLAM.cooldownMs;
    return true;
  }

  stop(actor: Actor): void {
    if (this.reaching.delete(actor)) actor.avatar.windupEndsAt = 0;
    this.release(actor);
    this.rise(actor);
    this.thrown.delete(actor);
    for (const [holder, { victim }] of this.holds) if (victim === actor) this.release(holder);
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  private release(holder: Actor): Actor | undefined {
    const hold = this.holds.get(holder);
    if (!hold) return;
    this.holds.delete(holder);
    hold.victim.held = undefined;
    holder.windupMoveScale = 1;
    holder.avatar.windupEndsAt = 0;
    holder.avatar.stance = "";
    return hold.victim;
  }

  private rise(actor: Actor) {
    if (!actor.plunge) return;
    actor.plunge = undefined;
    actor.avatar.windupEndsAt = 0;
    actor.avatar.stance = "";
  }

  tick(): void {
    const now = this.world.now();
    for (const [actor, { aim, endsAt }] of this.reaching) if (now >= endsAt) this.close(actor, aim, now);
    for (const [holder, { victim, endsAt }] of [...this.holds]) {
      // Rolling up, slipping into a wall or changing shape gets out of any grip.
      if (victim.roll || victim.phase || victim.leap) this.release(holder);
      else if (now >= endsAt) this.hurl(holder, now);
      else this.carry(holder, victim);
    }
    for (const [victim, t] of [...this.thrown]) {
      if (now < t.endsAt) continue;
      this.thrown.delete(victim);
      const { x, y, z } = victim.position;
      if (!victim.alive || Math.hypot(x - t.x, z - t.z) > t.distance * 0.6) continue;
      this.hit(t.by, { x, y, z }, [victim.avatarId], true);
      this.combat.damage(victim, GRAB.wallDamage);
    }
    for (const actor of this.world.actors()) {
      const { plunge } = actor;
      if (!plunge) continue;
      if (!plunge.falling && now >= plunge.dropsAt) { plunge.falling = true; actor.rise = -SLAM.fall; }
      if (actor.avatar.y === 0) this.land(actor, now);
    }
  }

  private close(actor: Actor, aim: Vec3, now: number) {
    this.reaching.delete(actor);
    actor.avatar.windupEndsAt = 0;
    this.combat.enterCombat(actor, now);
    const from = actor.position, chest = { ...from, y: from.y + 1.1 };
    let best: Actor | undefined, nearest: number = GRAB.range;
    for (const target of this.world.actors()) {
      const p = target.position, dx = p.x - from.x, dz = p.z - from.z, away = Math.hypot(dx, dz);
      if (target === actor || !target.alive || target.held || target.roll || target.leap || target.avatar.phasing || target.avatar.revealEndsAt > now || away > nearest || Math.abs(p.y - from.y) > 1.5) continue;
      const dir = away > 0.01 ? { x: dx / away, y: 0, z: dz / away } : aim;
      if (dir.x * aim.x + dir.z * aim.z < Math.cos((GRAB.arcDeg * Math.PI) / 360) || !this.world.hasLineOfSight(from, p)) continue;
      if ([...this.state.barriers.values()].some((b) => (rayWall(chest, dir, b) ?? Infinity) < away)) continue;
      best = target;
      nearest = away;
    }
    actor.own.grabReadyAt = now + (best ? GRAB.cooldownMs : GRAB.missCooldownMs);
    if (!best) return;
    this.loosen(best);
    best.dash = best.push = undefined;
    best.rise = 0;
    best.held = actor;
    actor.lastHitAt = now;
    actor.windupMoveScale = GRAB.moveScale;
    actor.avatar.windupEndsAt = now + GRAB.holdMs;
    actor.avatar.stance = "HOLD";
    this.holds.set(actor, { victim: best, endsAt: now + GRAB.holdMs });
    this.hit(actor, best.position, [best.avatarId], false);
    this.carry(actor, best);
  }

  /** Keeps the victim at arm's length in front of him, off the ground, and never inside a wall. */
  private carry(holder: Actor, victim: Actor) {
    const at = holder.position, { yaw } = holder.avatar;
    moveBy(at, -Math.sin(yaw) * GRAB.reach, -Math.cos(yaw) * GRAB.reach);
    victim.avatar.x = at.x;
    victim.avatar.z = at.z;
    victim.avatar.y = Math.min(holder.position.y + GRAB.lift, victim.avatar.y + 0.12);
  }

  private hurl(holder: Actor, now: number) {
    const victim = this.release(holder)!, { yaw } = holder.avatar, from = holder.position;
    this.counterplay.push(victim, { x: -Math.sin(yaw), z: -Math.cos(yaw) }, GRAB.distance, GRAB.flightMs);
    victim.rise = GRAB.toss;
    const { x, z } = victim.position;
    this.thrown.set(victim, { by: holder, x, z, distance: (victim.push!.speed * GRAB.flightMs) / 1000, endsAt: now + GRAB.flightMs });
    this.combat.enterCombat(holder, now);
    holder.lastHitAt = now;
    sendNearby(this.world, from, "combat:throw", { avatarId: holder.avatarId, position: from });
    this.combat.damage(victim, GRAB.damage * (holder.rage?.damageScale ?? 1));
  }

  private land(actor: Actor, now: number) {
    this.rise(actor);
    this.combat.enterCombat(actor, now);
    const from = actor.position, victims: Actor[] = [];
    for (const target of this.world.actors()) {
      const p = target.position, x = p.x - from.x, z = p.z - from.z, away = Math.hypot(x, z);
      if (target === actor || !target.alive || p.y > 0 || away > SLAM.radius || !this.world.hasLineOfSight(from, p)) continue;
      const { yaw } = actor.avatar;
      this.counterplay.push(target, away > 0.01 ? { x: x / away, z: z / away } : { x: -Math.sin(yaw), z: -Math.cos(yaw) }, SLAM.push, SLAM.pushMs);
      victims.push(target);
    }
    sendNearby(this.world, from, "alien:ability:effect", { castId: randomUUID(), kind: "RUPTURE", position: from, radius: SLAM.radius, affected: victims.map((v) => v.avatarId) });
    if (!victims.length) return;
    actor.lastHitAt = now;
    this.hit(actor, victims[0].position, victims.map((v) => v.avatarId), false);
    for (const victim of victims) this.combat.damage(victim, SLAM.damage * (actor.rage?.damageScale ?? 1));
  }

  private hit(actor: Actor, at: Vec3, affected: string[], barrier: boolean) {
    sendNearby(this.world, at, "combat:punch", { avatarId: actor.avatarId, position: { x: at.x, y: at.y + 1, z: at.z }, affected, barrier });
  }
}
