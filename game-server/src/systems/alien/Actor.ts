import {
  bodySize, CROUCH_EYE_HEIGHT, EYE_HEIGHT, type AlienLevel, type AlienPowerId, type Vec3,
} from "@last16/shared";
import { AlienCoreSchema, type AvatarSchema, type PlayerSchema } from "../../state/MatchState";
import { BLASTER, VITALS } from "../combat/CombatConfig";
import { GLOBAL, TESTUDON_PASSIVE, VELOCYTE_PASSIVE, VORAX_RAGE } from "./AlienBalanceConfig";

/** Server-side view of one participant: joins the roster entry and the avatar, which clients cannot link. */
export class Actor {
  slows: { pct: number; until: number }[] = [];
  /** End times of charges being regained, one entry per spent charge. */
  recharges: number[] = [];
  dash?: { dx: number; dz: number; speed: number; remainingMs: number };
  /** Being thrown by someone else. Movement keys still work, but a dash does not survive it. */
  push?: { dx: number; dz: number; speed: number; remainingMs: number };
  /** On the way through a wall, which does not stop him. */
  phase?: { dx: number; dz: number; speed: number; remainingMs: number };
  /** Rolling in the shell. `hits` holds when each body or barrier can next be hit; `bounced` is set for one tick after meeting a wall. */
  roll?: { dx: number; dz: number; speed: number; damage: number; bounced: boolean; hits: Map<unknown, number> };
  /** In the air on a leap, which ends by crashing down. */
  leap?: { dx: number; dz: number; landed: boolean };
  /** In Vorax's grip: carried about, but still able to shoot. */
  held?: Actor;
  /** Hanging in the air before the slam, then falling. */
  plunge?: { dropsAt: number; falling: boolean };
  /** Vorax's rage, while it lasts. */
  rage?: { damageScale: number };
  windupMoveScale = 1;
  /** Upward speed while jumping. */
  rise = 0;
  /** How long he has been running along walls since he last stood on the ground. */
  wallMs = 0;
  spreadScale = 1;
  spreadUntil = 0;
  nextShotAt = 0;
  lastHitAt = -Infinity;
  lastCombatAt = 0;
  calmShield = 0;

  constructor(readonly playerId: string, readonly avatarId: string, readonly player: PlayerSchema, readonly avatar: AvatarSchema) {
    this.refill();
  }

  get core(): AlienCoreSchema | undefined { return this.player.core; }
  get own() { return this.player.own; }
  get powerId() { return this.player.core?.powerId as AlienPowerId | undefined; }
  get level() { return (this.player.core?.level ?? 1) as AlienLevel; }
  get alive() { return this.player.alive; }
  get position(): Vec3 { return { x: this.avatar.x, y: this.avatar.y, z: this.avatar.z }; }
  get eye(): Vec3 {
    return { x: this.avatar.x, y: this.avatar.y + (this.avatar.crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT), z: this.avatar.z };
  }
  get size() { return bodySize(this.powerId ?? "", this.avatar.crouching, this.avatar.rolling); }
  get height() { return this.size.height; }

  setAlive(alive: boolean) { this.player.alive = this.avatar.alive = alive; }

  refill() {
    this.own.health = VITALS.health;
    this.own.shield = VITALS.shield;
    this.own.ammo = BLASTER.magazine;
    this.own.reloadEndsAt = 0;
  }

  bond(powerId: AlienPowerId): AlienCoreSchema {
    if (this.player.core) throw new Error("player already has a core");
    const core = new AlienCoreSchema();
    core.powerId = powerId;
    this.player.core = core;
    this.avatar.powerId = powerId;
    this.avatar.level = core.level;
    this.recharges = [];
    this.own.shardsReadyAt = this.own.meleeReadyAt = this.own.boulderReadyAt = this.own.eruptionReadyAt = this.own.phaseReadyAt = this.own.droneReadyAt = this.own.leapReadyAt = this.own.grabReadyAt = this.own.slamReadyAt = 0;
    return core;
  }

  /** For debug commands only: the game never takes a core away. */
  unbond() {
    this.player.core = undefined;
    this.avatar.powerId = "";
    this.avatar.level = 0;
  }

  setLevel(level: AlienLevel) {
    if (!this.player.core) return;
    this.player.core.level = this.avatar.level = level;
  }

  slowPct(now: number) {
    return Math.min(GLOBAL.maxSlowPct, this.slows.reduce((max, s) => (now < s.until ? Math.max(max, s.pct) : max), 0));
  }
  speedScale(now: number) { return (1 - this.slowPct(now) / 100) * this.windupMoveScale * (this.powerId === "XLR8" ? VELOCYTE_PASSIVE.speedScale : this.powerId === "CANNONBOLT" ? TESTUDON_PASSIVE.speedScale : this.rage ? VORAX_RAGE.speedScale : 1); }
}
