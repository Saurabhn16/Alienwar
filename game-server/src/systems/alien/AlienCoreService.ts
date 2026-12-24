import { randomUUID } from "node:crypto";
import {
  ALIEN_IDS, ARENA_HALF, INTERACT_RANGE, OBSTACLES, type BoxOpenRequest, type BoxType, type RejectCode, type Vec3,
} from "@last16/shared";
import { BoxSchema, type AlienCoreSchema, type MatchState } from "../../state/MatchState";
import type { Actor } from "./Actor";
import { sendNearby, type GameWorld } from "./AbilityHandler";
import { BOXES } from "./AlienBalanceConfig";
import type { AlienEvolutionService } from "./AlienEvolutionService";
import { cryptoRng, rollCore, type RollResult, type Rng } from "./AlienRarityService";
import { isObject, parseRequestId, RequestMemory } from "./RequestMemory";

export interface RollLogEntry extends RollResult { rollId: string; playerId: string; boxId: string; round: number; serverTime: number }

export interface CoreServiceOptions {
  world: GameWorld;
  state: MatchState;
  evolution: AlienEvolutionService;
  spawnPoints: readonly { x: number; z: number }[];
  /** Lets the owner's client see the private part of a new core. */
  onBond(actor: Actor, core: AlienCoreSchema): void;
  logRoll(entry: RollLogEntry): void;
  rng?: Rng;
  roll?: (table: BoxType) => RollResult;
}

interface Channel { boxId: string; startedAt: Vec3; endsAt: number }
interface OpenableBox { kind: BoxType; x: number; z: number }

function parseBoxOpen(raw: unknown): BoxOpenRequest | null {
  if (!isObject(raw)) return null;
  const requestId = parseRequestId(raw);
  return requestId && typeof raw.boxId === "string" ? { requestId, boxId: raw.boxId } : null;
}

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Boxes, opening, bonding and the guaranteed personal core. */
export class AlienCoreService {
  private readonly channels = new Map<Actor, Channel>();
  private readonly consumed = new Set<string>();
  private readonly requests: RequestMemory;
  private readonly rng: Rng;
  private readonly roll: (table: BoxType) => RollResult;
  private signalSpawned = false;

  constructor(private readonly o: CoreServiceOptions) {
    this.requests = new RequestMemory(o.world);
    this.rng = o.rng ?? cryptoRng;
    this.roll = o.roll ?? ((table) => rollCore(table, ALIEN_IDS, this.rng));
  }

  spawnRoundOneBoxes(): void {
    for (let i = 0; i < BOXES.unstableCount; i++) this.spawnBox("UNSTABLE");
    for (let i = 0; i < BOXES.dormantCount; i++) this.spawnBox("DORMANT");
  }

  spawnBox(kind: BoxType): string {
    const reach = kind === "DORMANT" ? ARENA_HALF - 4 : BOXES.centreRadius;
    const box = new BoxSchema();
    box.kind = kind;
    Object.assign(box, this.findSpot({ x: 0, z: 0 }, 0, reach, BOXES.minSpacing));
    const id = randomUUID();
    this.o.state.boxes.set(id, box);
    return id;
  }

  open(actor: Actor, raw: unknown): void {
    const request = parseBoxOpen(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => {
      const problem = this.check(actor, request.boxId) ?? this.checkIdle(actor, request.boxId);
      if (problem) return problem;
      const endsAt = this.o.world.now() + BOXES.channelMs;
      this.channels.set(actor, { boxId: request.boxId, startedAt: actor.position, endsAt });
      actor.avatar.channelEndsAt = endsAt;
      return null;
    });
  }

  tick(): void {
    const now = this.o.world.now(), roundMs = now - this.o.state.roundStartedAt;
    for (const [actor, channel] of this.channels) {
      if (distance(actor.position, channel.startedAt) > BOXES.channelMaxMove) this.cancel(actor);
      else if (now >= channel.endsAt) this.complete(actor, channel);
    }
    if (roundMs >= BOXES.personalCoreAtMs) {
      for (const actor of this.o.world.actors()) {
        if (actor.alive && !actor.core && !actor.own.personalBoxId) this.givePersonalCore(actor);
      }
    }
    if (roundMs >= BOXES.signalAtMs && !this.signalSpawned) {
      this.signalSpawned = true;
      this.spawnBox("SIGNAL");
    }
  }

  /** Stops opening a box; it stays available. */
  cancel(actor: Actor): void {
    if (this.channels.delete(actor)) actor.avatar.channelEndsAt = 0;
  }

  remove(actor: Actor): void {
    this.cancel(actor);
    this.requests.forget(actor);
  }

  private find(actor: Actor, boxId: string): OpenableBox | undefined {
    const { personalBoxId, personalBoxX, personalBoxZ } = actor.own;
    if (boxId && boxId === personalBoxId) return { kind: "DORMANT", x: personalBoxX, z: personalBoxZ };
    return this.o.state.boxes.get(boxId) as OpenableBox | undefined;
  }

  /** Conditions that must hold both when opening starts and when it completes. */
  private check(actor: Actor, boxId: string): RejectCode | null {
    if (!actor.alive) return "NOT_ALIVE";
    if (this.consumed.has(boxId)) return "BOX_CONSUMED";
    // Someone else's personal core is indistinguishable from an id that never existed.
    const box = this.find(actor, boxId);
    if (!box) return "INVALID_TARGET";
    if (actor.core && box.kind === "DORMANT") return "ALREADY_BONDED";
    return distance(actor.position, box) > INTERACT_RANGE ? "OUT_OF_RANGE" : null;
  }

  private checkIdle(actor: Actor, boxId: string): RejectCode | null {
    const { windupEndsAt, revealEndsAt } = actor.avatar;
    if (this.channels.has(actor) || windupEndsAt > 0 || revealEndsAt > this.o.world.now()) return "BUSY";
    return [...this.channels.values()].some((c) => c.boxId === boxId) ? "BOX_BUSY" : null;
  }

  /** Must stay synchronous: the box, roll and bond change together or not at all. */
  private complete(actor: Actor, { boxId }: Channel): void {
    this.cancel(actor);
    if (this.check(actor, boxId)) return;
    const { kind } = this.find(actor, boxId)!;
    this.consumed.add(boxId);
    this.o.state.boxes.delete(boxId);

    if (actor.core) {
      this.o.evolution.award(actor, kind === "SIGNAL" ? "SIGNAL_BOX" : "UNSTABLE_BOX", boxId);
      return;
    }
    const { world } = this.o, now = world.now();
    const result = this.roll(kind);
    const { powerId, rarity } = result;
    this.o.logRoll({ rollId: randomUUID(), round: 1, playerId: actor.playerId, boxId, serverTime: now, ...result });
    actor.own.personalBoxId = "";
    actor.avatar.revealEndsAt = now + BOXES.revealMs;
    this.o.onBond(actor, actor.bond(powerId));

    const revealMs = BOXES.revealMs;
    world.sendTo(actor, "alien:core:awakened", { powerId, rarity, boxId, revealMs });
    sendNearby(world, actor.position, "alien:core:revealed", { avatarId: actor.avatarId, powerId, rarity, revealMs }, actor);
    if (rarity === "LEGENDARY" || rarity === "MYTHIC") {
      for (const other of world.actors()) world.sendTo(other, "alien:core:surgeFeed", { rarity });
    }
    this.o.evolution.award(actor, "FIRST_CORE", "first");
  }

  private givePersonalCore(actor: Actor): void {
    const spot = this.findSpot(actor.position, BOXES.personalCoreMinDistance, BOXES.personalCoreMaxDistance, 0);
    actor.own.personalBoxX = spot.x;
    actor.own.personalBoxZ = spot.z;
    actor.own.personalBoxId = randomUUID();
  }

  /** Random open ground in a ring around `centre`. Relaxes the spacing rules if the map is crowded. */
  private findSpot(centre: { x: number; z: number }, min: number, max: number, spacing: number) {
    const limit = ARENA_HALF - 2, unit = () => this.rng.int(1_000_000) / 1_000_000;
    for (let tries = 0; ; tries++) {
      const strictness = Math.max(0, 1 - tries / 2_000);
      const angle = unit() * Math.PI * 2;
      const radius = Math.sqrt(min * min + unit() * (max * max - min * min));
      const spot = { x: centre.x + Math.cos(angle) * radius, z: centre.z + Math.sin(angle) * radius };
      if (Math.abs(spot.x) > limit || Math.abs(spot.z) > limit) continue;
      if (OBSTACLES.some((b) => Math.abs(spot.x - b.x) < b.w / 2 + 1.2 && Math.abs(spot.z - b.z) < b.d / 2 + 1.2)) continue;
      if (spacing > 0) {
        if ([...this.o.state.boxes.values()].some((b) => distance(b, spot) < spacing * strictness)) continue;
        if (this.o.spawnPoints.some((p) => distance(p, spot) < BOXES.minFromSpawns * strictness)) continue;
      }
      return spot;
    }
  }
}
