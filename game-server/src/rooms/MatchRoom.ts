import { randomUUID } from "node:crypto";
import { Room, type Client } from "@colyseus/core";
import { StateView } from "@colyseus/schema";
import { ALIENS, ARENA_HALF, hasLineOfSight, moveBy, type AlienLevel, type AlienPowerId, type MoveInput, type Vec3 } from "@last16/shared";
import { AvatarSchema, BarrierSchema, MatchState, PlayerSchema } from "../state/MatchState";
import type { GameWorld } from "../systems/alien/AbilityHandler";
import { Actor } from "../systems/alien/Actor";
import { AlienAbilityService } from "../systems/alien/AlienAbilityService";
import { AlienCoreService, type RollLogEntry } from "../systems/alien/AlienCoreService";
import { AlienEvolutionService } from "../systems/alien/AlienEvolutionService";
import { CombatService } from "../systems/combat/CombatService";
import { FireService } from "../systems/combat/FireService";
import { PhaseService } from "../systems/alien/PhaseService";
import { AlienCounterplayService } from "../systems/alien/AlienCounterplayService";
import { BoulderService } from "../systems/combat/BoulderService";
import { DroneService } from "../systems/combat/DroneService";
import { InfernoService } from "../systems/combat/InfernoService";
import { MeleeService } from "../systems/combat/MeleeService";
import { ShardService } from "../systems/combat/ShardService";
import { TestudonService } from "../systems/combat/TestudonService";
import { VoraxService } from "../systems/combat/VoraxService";
import { moveActor } from "../systems/movement";

const TICK_MS = 1000 / 30;
const ALIEN_MESSAGES_PER_SECOND = 10;
const MAX_PLAYERS = 16;
const SPAWN_RING = 53;

/** Sixteen evenly spaced points near the edge of the map. */
export const SPAWN_POINTS = Array.from({ length: MAX_PLAYERS }, (_, i) => {
  const angle = (i / MAX_PLAYERS) * Math.PI * 2, pos = { x: Math.cos(angle) * SPAWN_RING, y: 0, z: Math.sin(angle) * SPAWN_RING };
  moveBy(pos, 0, 0); // pushes the point out of any obstacle
  return pos;
});

interface PlayerInput extends MoveInput { fire: boolean; aim: Vec3 }
interface Session { actor: Actor; input: PlayerInput; spawnIndex: number; windowStart: number; windowCount: number }

const idle = (yaw = 0): PlayerInput => ({ mx: 0, mz: 0, sprint: false, crouch: false, yaw, fire: false, aim: { x: 0, y: 0, z: -1 } });

function parseInput(raw: any): PlayerInput | null {
  if (!raw || !Number.isFinite(raw.mx) || !Number.isFinite(raw.mz) || !Number.isFinite(raw.yaw)) return null;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const input = { ...idle(raw.yaw % (Math.PI * 2)), mx: clamp(raw.mx), mz: clamp(raw.mz), sprint: raw.sprint === true, crouch: raw.crouch === true, jump: raw.jump === true };
  if (Number.isFinite(raw.pitch)) input.pitch = Math.max(-1.5, Math.min(1.5, raw.pitch));
  if (raw.fire === true) {
    const { x, y, z } = raw.aim ?? {}, length = Math.hypot(x, y, z);
    if (!Number.isFinite(length) || length < 1e-6) return null;
    input.fire = true;
    input.aim = { x: x / length, y: y / length, z: z / length };
  }
  return input;
}

export class MatchRoom extends Room<{ state: MatchState }> {
  /** These are set by the server entry point only. Clients cannot turn debug commands on. */
  static debugCommands = false;
  static reconnectSeconds = 60;
  static logRoll: (entry: RollLogEntry & { matchId: string }) => void = () => {};

  maxClients = MAX_PLAYERS;
  patchRate = 50;
  maxMessagesPerSecond = 120;
  state = new MatchState();

  private readonly sessions = new Map<string, Session>();
  private readonly world: GameWorld = {
    now: () => Date.now(),
    actors: () => [...this.sessions.values()].map((s) => s.actor),
    hasLineOfSight,
    sendTo: (actor, type, payload) => this.clients.getById(actor.playerId)?.send(type, payload),
    addBarrier: ({ health, ...wall }) => {
      const barrier = Object.assign(new BarrierSchema(), wall, { health, maxHealth: health });
      this.state.barriers.set(randomUUID(), barrier);
    },
    breakBarriers: (centre, radius) => this.combat.breakBarriers(centre, radius),
    throwFire: (caster, aim, fire) => this.fire.launch(caster, aim, fire),
  };
  private readonly abilities = new AlienAbilityService(this.world);
  private readonly evolution = new AlienEvolutionService(this.world);
  private readonly cores = new AlienCoreService({
    world: this.world,
    state: this.state,
    evolution: this.evolution,
    spawnPoints: SPAWN_POINTS,
    onBond: (actor, core) => void this.clients.getById(actor.playerId)?.view?.add(core),
    logRoll: (entry) => MatchRoom.logRoll({ matchId: this.roomId, ...entry }),
  });
  private readonly combat = new CombatService(this.world, this.state, {
    onFired: (actor) => {
      this.cores.cancel(actor);
      this.abilities.interrupt(actor, "FIRED");
    },
    onDamaged: (actor) => {
      this.cores.cancel(actor);
      this.abilities.interrupt(actor, "DAMAGED");
    },
    onEliminated: (actor) => this.stopEverything(actor),
    throwBolt: (actor, dir) => (actor.powerId === "DIAMONDHEAD" ? this.shards.throwLance(actor, dir) : this.inferno.throwBolt(actor, dir)),
  });

  private readonly fire = new FireService(this.world, this.state, this.combat);

  private readonly inferno = new InfernoService(this.world, this.state, this.combat, this.fire);

  private readonly shards = new ShardService(this.world, this.state, this.combat);

  private readonly phases = new PhaseService(this.world);
  private readonly melee = new MeleeService(this.world, this.state, this.combat, new AlienCounterplayService());

  private readonly boulders = new BoulderService(this.world, this.state, this.combat, new AlienCounterplayService());

  private readonly drones = new DroneService(this.world, this.state, this.combat);
  private readonly testudon = new TestudonService(this.world, this.state, this.combat, new AlienCounterplayService(), this.abilities);
  private readonly vorax = new VoraxService(this.world, this.state, this.combat, new AlienCounterplayService(), (victim) => {
    for (const s of [this.abilities, this.shards, this.melee, this.phases, this.boulders, this.inferno, this.testudon, this.vorax]) s.stop(victim);
    this.cores.cancel(victim);
  });

  onCreate() {
    this.state.roundStartedAt = this.world.now();
    this.cores.spawnRoundOneBoxes();

    this.onMessage("self", (client) => ({
      avatarId: this.sessions.get(client.sessionId)?.actor.avatarId,
      debug: MatchRoom.debugCommands,
    }));
    this.onMessage("time", () => Date.now());
    this.onMessage("input", (client, raw) => {
      const session = this.sessions.get(client.sessionId);
      const input = parseInput(raw);
      if (session && input) session.input = input;
    });
    this.onMessage("combat:reload", (client) => {
      const session = this.sessions.get(client.sessionId);
      if (session) this.combat.reload(session.actor);
    });
    const onAlien = (type: string, run: (actor: Actor, raw: unknown) => void) =>
      this.onMessage(type, (client: Client, raw: unknown) => {
        const session = this.sessions.get(client.sessionId);
        if (session && this.allowAlienMessage(session)) run(session.actor, raw);
      });
    onAlien("alien:ability:use", (actor, raw) => this.abilities.use(actor, raw));
    onAlien("alien:shards:throw", (actor, raw) => this.shards.use(actor, raw));
    onAlien("alien:melee:strike", (actor, raw) => { if (!this.vorax.plunge(actor)) this.melee.use(actor, raw); });
    onAlien("alien:grab", (actor, raw) => this.vorax.grab(actor, raw));
    onAlien("alien:boulder:throw", (actor, raw) => this.boulders.use(actor, raw));
    onAlien("alien:phase", (actor, raw) => this.phases.use(actor, raw));
    onAlien("alien:drone", (actor, raw) => this.drones.use(actor, raw));
    onAlien("alien:leap", (actor, raw) => this.testudon.leap(actor, raw));
    onAlien("alien:eruption", (actor, raw) => this.inferno.erupt(actor, raw));
    onAlien("alien:box:open", (actor, raw) => this.cores.open(actor, raw));
    if (MatchRoom.debugCommands) this.registerDebugCommands();
    this.setSimulationInterval((dt) => this.tick(dt), TICK_MS);
  }

  onJoin(client: Client, options?: { name?: unknown }) {
    const name = typeof options?.name === "string" ? options.name.trim().slice(0, 20) : "";
    this.addActor(client.sessionId, name || `Player ${this.sessions.size + 1}`);
    this.showPrivateState(client);
  }

  onDrop(client: Client) {
    // The body stays in the world and can still be hit.
    const session = this.sessions.get(client.sessionId);
    if (session) {
      session.input = idle(session.input.yaw);
      this.cores.cancel(session.actor);
    }
    // Rejects when time runs out or the room closes; onLeave does the cleanup in both cases.
    this.allowReconnection(client, MatchRoom.reconnectSeconds).catch(() => {});
  }

  onReconnect(client: Client) { this.showPrivateState(client); }

  onLeave(client: Client) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    this.abilities.remove(session.actor);
    this.shards.remove(session.actor);
    this.melee.remove(session.actor);
    this.phases.remove(session.actor);
    this.boulders.remove(session.actor);
    this.inferno.remove(session.actor);
    this.drones.remove(session.actor);
    this.testudon.remove(session.actor);
    this.vorax.remove(session.actor);
    this.cores.remove(session.actor);
    this.sessions.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
    this.state.avatars.delete(session.actor.avatarId);
  }

  private showPrivateState(client: Client) {
    client.view ??= new StateView();
    const actor = this.sessions.get(client.sessionId)?.actor;
    if (!actor) return;
    client.view.add(actor.own);
    if (actor.core) client.view.add(actor.core);
  }

  private tick(elapsedMs: number) {
    const now = this.world.now(), dtMs = Math.min(elapsedMs, 100);
    for (const { actor, input } of this.sessions.values()) {
      if (actor.alive && moveActor(actor, input, now, dtMs)) this.abilities.interrupt(actor, "SPRINTED");
    }
    for (const { actor, input } of this.sessions.values()) if (input.fire) this.combat.fire(actor, input.aim);
    this.combat.tick(dtMs / 1000);
    this.fire.tick(dtMs);
    this.shards.tick(dtMs);
    this.melee.tick();
    this.phases.tick();
    this.boulders.tick(dtMs);
    this.inferno.tick(dtMs);
    this.drones.tick();
    this.testudon.tick();
    this.vorax.tick();
    this.abilities.tick();
    this.cores.tick();
  }

  private stopEverything(actor: Actor) {
    if (!actor.alive) actor.avatar.y = actor.rise = 0; // bodies rest on the ground
    this.abilities.stop(actor);
    this.shards.stop(actor);
    this.melee.stop(actor);
    this.phases.stop(actor);
    this.boulders.stop(actor);
    this.inferno.stop(actor);
    this.drones.stop(actor);
    this.testudon.stop(actor);
    this.vorax.stop(actor);
    this.cores.cancel(actor);
  }

  private addActor(playerId: string, name: string): Actor {
    const player = new PlayerSchema();
    player.sessionId = playerId;
    player.name = name;
    const avatar = new AvatarSchema();
    const taken = new Set([...this.sessions.values()].map((s) => s.spawnIndex));
    // Stepping by 5 spreads the first few players around the map.
    const order = SPAWN_POINTS.map((_, i) => (i * 5) % MAX_PLAYERS);
    const spawnIndex = order.find((i) => !taken.has(i)) ?? 0;
    avatar.x = SPAWN_POINTS[spawnIndex].x;
    avatar.z = SPAWN_POINTS[spawnIndex].z;
    const actor = new Actor(playerId, randomUUID(), player, avatar);
    this.sessions.set(playerId, { actor, input: idle(), spawnIndex, windowStart: 0, windowCount: 0 });
    this.state.players.set(playerId, player);
    this.state.avatars.set(actor.avatarId, avatar);
    return actor;
  }

  private allowAlienMessage(session: Session): boolean {
    const now = this.world.now();
    if (now - session.windowStart >= 1000) {
      session.windowStart = now;
      session.windowCount = 0;
    }
    return ++session.windowCount <= ALIEN_MESSAGES_PER_SECOND;
  }

  private registerDebugCommands() {
    const on = (type: string, run: (actor: Actor, message: any, client: Client) => void) =>
      this.onMessage(`debug:${type}`, (client: Client, message: any) => {
        const actor = this.sessions.get(client.sessionId)?.actor;
        if (actor) run(actor, message, client);
      });
    const place = (actor: Actor, x: number, z: number) => {
      const limit = (v: number) => Math.max(-ARENA_HALF, Math.min(ARENA_HALF, v));
      const pos = { x: limit(x), y: 0, z: limit(z) };
      moveBy(pos, 0, 0);
      actor.avatar.x = pos.x;
      actor.avatar.z = pos.z;
      actor.avatar.y = actor.rise = 0;
    };

    /** Swaps to the given alien, or removes the core if none is given. */
    on("grantCore", (actor, message, client) => {
      const powerId = message?.powerId;
      if (powerId !== undefined && !(typeof powerId === "string" && Object.hasOwn(ALIENS, powerId))) return;
      this.stopEverything(actor);
      actor.unbond();
      if (powerId) client.view!.add(actor.bond(powerId as AlienPowerId));
    });
    on("setLevel", (actor, message) => {
      if ([1, 2, 3].includes(message?.level)) actor.setLevel(message.level as AlienLevel);
    });
    on("resetCooldown", (actor) => {
      this.abilities.cooldowns.reset(actor);
      actor.own.shardsReadyAt = actor.own.meleeReadyAt = actor.own.boulderReadyAt = actor.own.eruptionReadyAt = actor.own.phaseReadyAt = actor.own.droneReadyAt = actor.own.leapReadyAt = actor.own.grabReadyAt = actor.own.slamReadyAt = 0;
    });
    on("kill", (actor) => this.combat.damage(actor, 1_000));
    on("respawn", (actor) => {
      actor.refill();
      actor.setAlive(true);
    });
    on("teleport", (actor, message) => {
      if (Number.isFinite(message?.x) && Number.isFinite(message?.z)) place(actor, message.x, message.z);
    });
    on("spawnDummy", (actor) => {
      if (this.sessions.size >= this.maxClients) return;
      const dummy = this.addActor(`dummy-${randomUUID()}`, "Training dummy");
      const { x, z } = actor.position, { yaw } = actor.avatar;
      place(dummy, x - Math.sin(yaw) * 6, z - Math.cos(yaw) * 6);
    });
    on("spawnSignal", () => this.cores.spawnBox("SIGNAL"));
    on("skipTime", (_, message) => {
      if (message?.ms > 0 && message.ms <= 600_000) this.state.roundStartedAt -= message.ms;
    });
  }
}
