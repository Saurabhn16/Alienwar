import { rayBody, rayWall, type RejectCode, type Vec3 } from "@last16/shared";
import type { MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse } from "../alien/AlienAbilityService";
import { TOLLGAR_FISTS } from "../alien/AlienBalanceConfig";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";

interface Swing { aim: Vec3; endsAt: number }

/** Tollgar's fists: a short swing that lands on everyone in front, unless cover or a barrier is in the way. */
export class MeleeService {
  private readonly swings = new Map<Actor, Swing>();
  private readonly requests: RequestMemory;

  constructor(private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService) {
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
    if (actor.powerId !== "TOLLGAR") return "NO_CORE";
    if (flat < 0.01) return "INVALID_TARGET";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now) return "BUSY";
    if (actor.own.meleeReadyAt > now) return "ON_COOLDOWN";
    const endsAt = now + TOLLGAR_FISTS.windupMs;
    this.swings.set(actor, { aim: { x: aim.x / flat, y: 0, z: aim.z / flat }, endsAt });
    avatar.windupEndsAt = endsAt;
    actor.own.meleeReadyAt = now + TOLLGAR_FISTS.cooldownMs;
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
    for (const [actor, swing] of this.swings) if (now >= swing.endsAt) this.land(actor, swing.aim, now);
  }

  private land(actor: Actor, aim: Vec3, now: number) {
    this.stop(actor);
    this.combat.enterCombat(actor, now);
    const { range, arcDeg, damage } = TOLLGAR_FISTS, from = actor.position, victims: Actor[] = [];
    const chest = { ...from, y: from.y + 1.1 };
    const blocked = (dir: Vec3, reach: number) => [...this.state.barriers.entries()].find(([, b]) => (rayWall(chest, dir, b) ?? Infinity) < reach)?.[0];
    const barriers = new Set<string>();
    const ahead = blocked(aim, range);
    if (ahead) barriers.add(ahead);
    for (const target of this.world.actors()) {
      if (target === actor || !target.alive) continue;
      const p = target.position, dx = p.x - from.x, dz = p.z - from.z, away = Math.hypot(dx, dz);
      if (away > range || Math.abs(p.y - from.y) > 1.5) continue;
      const dir = away > 0.01 ? { x: dx / away, y: 0, z: dz / away } : aim;
      if (dir.x * aim.x + dir.z * aim.z < Math.cos((arcDeg * Math.PI) / 360) && rayBody(chest, aim, p, target.height) === null) continue;
      if (!this.world.hasLineOfSight(from, p)) continue;
      const barrier = blocked(dir, away);
      if (barrier) barriers.add(barrier);
      else victims.push(target);
    }
    for (const id of barriers) this.combat.damageBarrier(id, damage);
    sendNearby(this.world, from, "combat:punch", {
      avatarId: actor.avatarId, position: { x: from.x + aim.x * 1.3, y: from.y + 1.2, z: from.z + aim.z * 1.3 }, affected: victims.map((v) => v.avatarId), barrier: barriers.size > 0,
    });
    if (victims.length) actor.lastHitAt = now;
    for (const victim of victims) this.combat.damage(victim, damage);
  }
}
