import { rayBody, rayWall, type AlienPowerId, type RejectCode, type Vec3 } from "@last16/shared";
import type { MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse } from "../alien/AlienAbilityService";
import { HOLLOWMERE_GRASP, TESTUDON_RAM, TOLLGAR_FISTS, VELOCYTE_CLAWS, VORAX_CLAWS, VORAX_RAGE, XLR8_DASH } from "../alien/AlienBalanceConfig";
import type { AlienCounterplayService } from "../alien/AlienCounterplayService";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";

interface Swing { aim: Vec3; endsAt: number; ambush: boolean }
/** Aliens that strike instead of shooting. */
interface Strike { windupMs: number; cooldownMs: number; range: number; arcDeg: number; damage: number; push?: number; pushMs?: number }
const STRIKES: Partial<Record<AlienPowerId, Strike>> = { TOLLGAR: TOLLGAR_FISTS, XLR8: VELOCYTE_CLAWS, GHOSTFREAK: HOLLOWMERE_GRASP, CANNONBOLT: TESTUDON_RAM, VORAX: VORAX_CLAWS };

/** Quadron's fists, Velocyte's and Vorax's claws, Hollowmere's grasp and Testudon's skull: a short swing that lands on everyone in front, unless cover or a barrier is in the way. */
export class MeleeService {
  private readonly swings = new Map<Actor, Swing>();
  /** Whom each dash has cut so far. */
  private readonly cuts = new WeakMap<object, Set<Actor>>();
  private readonly requests: RequestMemory;

  constructor(private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService, private readonly counterplay: Pick<AlienCounterplayService, "push">) {
    this.requests = new RequestMemory(world);
  }

  use(actor: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => this.begin(actor, request.aim));
  }

  private begin(actor: Actor, aim: Vec3): RejectCode | null {
    const now = this.world.now(), { avatar } = actor, flat = Math.hypot(aim.x, aim.z);
    if (!actor.alive) return "NOT_ALIVE";
    const strike = actor.powerId && STRIKES[actor.powerId];
    if (!strike) return "NO_CORE";
    if (flat < 0.01) return "INVALID_TARGET";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now || actor.phase || actor.roll || actor.leap || actor.held) return "BUSY";
    if (actor.own.meleeReadyAt > now) return "ON_COOLDOWN";
    const endsAt = now + strike.windupMs;
    this.swings.set(actor, { aim: { x: aim.x / flat, y: 0, z: aim.z / flat }, endsAt, ambush: avatar.opacity < 100 });
    this.combat.giveAway(actor);
    avatar.windupEndsAt = endsAt;
    actor.own.meleeReadyAt = now + strike.cooldownMs * (actor.rage ? VORAX_RAGE.hasteScale : 1);
    sendNearby(this.world, actor.position, "combat:swing", { avatarId: actor.avatarId, position: actor.position });
    return null;
  }

  stop(actor: Actor): void {
    if (this.swings.delete(actor)) actor.avatar.windupEndsAt = 0;
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  tick(): void {
    const now = this.world.now();
    for (const [actor, swing] of this.swings) if (now >= swing.endsAt) this.land(actor, swing, now);
    for (const actor of this.world.actors()) if (actor.dash && actor.alive && actor.powerId === "XLR8") this.slice(actor, actor.dash, now);
  }

  /** Velocyte's dash cuts everyone he passes, once each. */
  private slice(actor: Actor, dash: object, now: number) {
    const done = this.cuts.get(dash) ?? this.cuts.set(dash, new Set()).get(dash)!, from = actor.position;
    for (const target of this.world.actors()) {
      const p = target.position;
      if (target === actor || !target.alive || done.has(target) || Math.hypot(p.x - from.x, p.z - from.z) > XLR8_DASH.cutReach || Math.abs(p.y - from.y) > 1.5 || !this.world.hasLineOfSight(from, p)) continue;
      done.add(target);
      this.combat.enterCombat(actor, now);
      actor.lastHitAt = now;
      sendNearby(this.world, p, "combat:punch", { avatarId: actor.avatarId, position: { x: p.x, y: p.y + 1.1, z: p.z }, affected: [target.avatarId], barrier: false });
      this.combat.damage(target, XLR8_DASH.cutDamage);
    }
  }

  private land(actor: Actor, { aim, ambush }: Swing, now: number) {
    this.stop(actor);
    this.combat.enterCombat(actor, now);
    const ghost = actor.powerId === "GHOSTFREAK", { range, arcDeg, damage: base, push, pushMs = 220 }: Strike = STRIKES[actor.powerId ?? "TOLLGAR"] ?? TOLLGAR_FISTS, damage = ghost && ambush ? base * HOLLOWMERE_GRASP.ambushScale : base * (actor.rage?.damageScale ?? 1), from = actor.position, victims: Actor[] = [];
    const chest = { ...from, y: from.y + 1.1 };
    const blocked = (dir: Vec3, reach: number) => [...this.state.barriers.entries()].find(([, b]) => (rayWall(chest, dir, b) ?? Infinity) < reach)?.[0];
    const barriers = new Set<string>(), within = (dir: Vec3) => dir.x * aim.x + dir.z * aim.z >= Math.cos((arcDeg * Math.PI) / 360);
    const ahead = blocked(aim, range);
    if (ahead) barriers.add(ahead);
    for (const target of this.world.actors()) {
      if (target === actor || !target.alive) continue;
      const p = target.position, dx = p.x - from.x, dz = p.z - from.z, away = Math.hypot(dx, dz);
      if (away > range || Math.abs(p.y - from.y) > 1.5) continue;
      const dir = away > 0.01 ? { x: dx / away, y: 0, z: dz / away } : aim;
      if (!within(dir) && rayBody(chest, aim, p, target.height) === null) continue;
      if (!this.world.hasLineOfSight(from, p)) continue;
      const barrier = blocked(dir, away);
      if (barrier) barriers.add(barrier);
      else victims.push(target);
    }
    for (const [id, d] of this.state.drones.entries()) {
      const dx = d.x - from.x, dz = d.z - from.z, away = Math.hypot(dx, dz) || 1;
      if (d.owner !== actor.avatarId && away <= range && within({ x: dx / away, y: 0, z: dz / away })) barriers.add(id);
    }
    for (const id of barriers) this.combat.damageBarrier(id, damage);
    sendNearby(this.world, from, "combat:punch", {
      avatarId: actor.avatarId, position: { x: from.x + aim.x * 1.3, y: from.y + 1.2, z: from.z + aim.z * 1.3 }, affected: victims.map((v) => v.avatarId), barrier: barriers.size > 0,
    });
    if (victims.length) actor.lastHitAt = now;
    for (const victim of victims) {
      const before = victim.own.health + victim.own.shield;
      if (push) {
        const dx = victim.position.x - from.x, dz = victim.position.z - from.z, away = Math.hypot(dx, dz);
        this.counterplay.push(victim, away > 0.01 ? { x: dx / away, z: dz / away } : aim, push, pushMs);
      }
      this.combat.damage(victim, damage);
      if (ghost) this.combat.heal(actor, (before - victim.own.health - victim.own.shield) * HOLLOWMERE_GRASP.drain);
    }
  }
}
