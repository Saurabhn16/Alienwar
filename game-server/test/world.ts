import type { AlienLevel, AlienPowerId, ServerMessageType, Vec3 } from "@last16/shared";
import { AvatarSchema, BarrierSchema, MatchState, PlayerSchema } from "../src/state/MatchState";
import type { GameWorld } from "../src/systems/alien/AbilityHandler";
import { Actor } from "../src/systems/alien/Actor";
import { AlienAbilityService } from "../src/systems/alien/AlienAbilityService";
import { PhaseService } from "../src/systems/alien/PhaseService";
import { AlienCounterplayService } from "../src/systems/alien/AlienCounterplayService";
import { BoulderService } from "../src/systems/combat/BoulderService";
import { CombatService } from "../src/systems/combat/CombatService";
import { DroneService } from "../src/systems/combat/DroneService";
import { FireService } from "../src/systems/combat/FireService";
import { InfernoService } from "../src/systems/combat/InfernoService";
import { MeleeService } from "../src/systems/combat/MeleeService";
import { ShardService } from "../src/systems/combat/ShardService";
import { TestudonService } from "../src/systems/combat/TestudonService";
import { VoraxService } from "../src/systems/combat/VoraxService";
import { moveActor } from "../src/systems/movement";

export const IDLE = { mx: 0, mz: 0, sprint: false, yaw: 0 };
export const TICK = 1000 / 30;

/** The real systems on a fake clock, wired together the way the room does it. z = 20 is open ground from x = 0 to 28. */
export function createWorld() {
  let now = 1_000_000, requests = 0;
  const state = new MatchState();
  const actors: Actor[] = [];
  const sent: { to: string; type: ServerMessageType; payload: any }[] = [];
  const world: GameWorld = {
    now: () => now,
    actors: () => actors,
    hasLineOfSight: () => true,
    sendTo: (actor, type, payload) => void sent.push({ to: actor.playerId, type, payload }),
    addBarrier: ({ health, ...wall }) =>
      void state.barriers.set(`b${state.barriers.size}`, Object.assign(new BarrierSchema(), wall, { health, maxHealth: health })),
    breakBarriers: (centre, radius) => combat.breakBarriers(centre, radius),
    throwFire: (caster, aim, o) => fire.launch(caster, aim, o),
  };
  const abilities = new AlienAbilityService(world);
  const combat = new CombatService(world, state, {
    onFired: (a) => abilities.interrupt(a, "FIRED"),
    onDamaged: (a) => abilities.interrupt(a, "DAMAGED"),
    onEliminated: (a) => { abilities.stop(a); shards.stop(a); melee.stop(a); phases.stop(a); boulders.stop(a); inferno.stop(a); drones.stop(a); testudon.stop(a); vorax.stop(a); },
    throwBolt: (a, dir) => (a.powerId === "DIAMONDHEAD" ? shards.throwLance(a, dir) : inferno.throwBolt(a, dir)),
  }, () => 0);
  const shards = new ShardService(world, state, combat);
  const phases = new PhaseService(world);
  const melee = new MeleeService(world, state, combat, new AlienCounterplayService());
  const boulders = new BoulderService(world, state, combat, new AlienCounterplayService());
  const fire = new FireService(world, state, combat);
  const inferno = new InfernoService(world, state, combat, fire);
  const drones = new DroneService(world, state, combat);
  const testudon = new TestudonService(world, state, combat, new AlienCounterplayService(), abilities);
  const vorax = new VoraxService(world, state, combat, new AlienCounterplayService(), (a) => { for (const s of [abilities, shards, melee, phases, boulders, inferno, testudon, vorax]) s.stop(a); });
  return {
    state, world, actors, sent, abilities, combat,
    now: () => now,
    pass(ms: number) { now += ms; },
    add(id: string, x: number, power?: AlienPowerId, level: AlienLevel = 1) {
      const actor = new Actor(id, `avatar-${id}`, new PlayerSchema(), new AvatarSchema());
      actor.avatar.x = x;
      actor.avatar.z = 20;
      if (power) actor.bond(power);
      actor.setLevel(level);
      actors.push(actor);
      return actor;
    },
    cast(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { abilities.use(actor, { requestId: `r${requests++}`, aim }); },
    throwShards(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { shards.use(actor, { requestId: `r${requests++}`, aim }); },
    strike(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { if (!vorax.plunge(actor)) melee.use(actor, { requestId: `r${requests++}`, aim }); },
    phase(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { phases.use(actor, { requestId: `r${requests++}`, aim }); },
    hurl(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { boulders.use(actor, { requestId: `r${requests++}`, aim }); },
    launchDrone(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { drones.use(actor, { requestId: `r${requests++}`, aim }); },
    leap(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { testudon.leap(actor, { requestId: `r${requests++}`, aim }); },
    grab(actor: Actor, aim: Vec3 = { x: 1, y: 0, z: 0 }) { vorax.grab(actor, { requestId: `r${requests++}`, aim }); },
    erupt(actor: Actor) { inferno.erupt(actor, { requestId: `r${requests++}`, aim: { x: 1, y: 0, z: 0 } }); },
    /** Runs whole server ticks. */
    run(ms: number, inputs = new Map<Actor, typeof IDLE & { crouch?: boolean; jump?: boolean }>()) {
      for (let left = ms; left > 1e-6; left -= TICK) {
        const dt = Math.min(TICK, left);
        now += dt;
        for (const a of actors) if (a.alive && moveActor(a, inputs.get(a) ?? IDLE, now, dt)) abilities.interrupt(a, "SPRINTED");
        combat.tick(dt / 1000);
        fire.tick(dt);
        shards.tick(dt);
        melee.tick();
        phases.tick();
        boulders.tick(dt);
        inferno.tick(dt);
        drones.tick();
        testudon.tick();
        vorax.tick();
        abilities.tick();
      }
    },
    lastCode: () => sent.filter((m) => m.type === "alien:rejected").at(-1)?.payload.code,
  };
}
