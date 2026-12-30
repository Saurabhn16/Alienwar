import { Schema, MapSchema, type, view } from "@colyseus/schema";

/** Fields marked @view() reach only clients whose StateView contains this core (its owner). */
export class AlienCoreSchema extends Schema {
  @type("string") powerId = "";
  @type("uint8") level = 1;
  @view() @type("uint16") evolutionEnergy = 0;
  /** When the next charge returns. In the past if nothing is recharging. */
  @view() @type("number") cooldownEndsAt = 0;
  @view() @type("uint8") charges = 1;
}

/** Everything here is visible to its owner only. */
export class PrivateSchema extends Schema {
  @view() @type("number") health = 0;
  @view() @type("number") shield = 0;
  @view() @type("uint8") ammo = 0;
  @view() @type("number") reloadEndsAt = 0;
  /** When crystal shards can be thrown again. */
  @view() @type("number") shardsReadyAt = 0;
  /** When the fists can swing again. */
  @view() @type("number") meleeReadyAt = 0;
  /** When a boulder can be torn up again. */
  @view() @type("number") boulderReadyAt = 0;
  /** When fire can burst from the ground again. */
  @view() @type("number") eruptionReadyAt = 0;
  /** When Hollowmere can pass through a wall again. */
  @view() @type("number") phaseReadyAt = 0;
  /** When Arcmantle can send up another drone. */
  @view() @type("number") droneReadyAt = 0;
  /** When Testudon can leap again. */
  @view() @type("number") leapReadyAt = 0;
  /** When Vorax can seize someone, and slam down, again. */
  @view() @type("number") grabReadyAt = 0;
  @view() @type("number") slamReadyAt = 0;
  /** The guaranteed core. Empty id means there is none. */
  @view() @type("string") personalBoxId = "";
  @view() @type("number") personalBoxX = 0;
  @view() @type("number") personalBoxZ = 0;
}

/** Roster entry. Deliberately has no public link to an avatar, so future decoys cannot be told apart. */
export class PlayerSchema extends Schema {
  @type("string") sessionId = "";
  @type("string") name = "";
  @type("boolean") alive = true;
  @type(AlienCoreSchema) core?: AlienCoreSchema;
  @type(PrivateSchema) own = new PrivateSchema();
}

/** A visible body in the world, keyed by an opaque id. */
export class AvatarSchema extends Schema {
  @type("number") x = 0;
  @type("number") y = 0;
  /** Which way the wall faces that this avatar is running along, or zero. */
  @type("int8") wallX = 0;
  @type("int8") wallZ = 0;
  @type("number") z = 0;
  @type("number") yaw = 0;
  /** Where the body aims, in radians; positive looks down. For display only. */
  @type("float32") pitch = 0;
  @type("boolean") reloading = false;
  @type("boolean") alive = true;
  @type("boolean") crouching = false;
  /** Percent. Below 100 while cloaked, never 0. */
  @type("uint8") opacity = 100;
  /** Inside a wall, or on the way into or out of it. */
  @type("boolean") phasing = false;
  /** Curled up in the shell: rolling, or in the air on a leap. */
  @type("boolean") rolling = false;
  /** Vorax: "HOLD" with someone in his grip, "PLUNGE" on the way down to a slam, or empty. */
  @type("string") stance = "";
  @type("boolean") raging = false;
  /** Footstep loudness in percent. */
  @type("uint8") noise = 100;
  @type("string") powerId = "";
  @type("uint8") level = 0;
  @type("number") windupEndsAt = 0;
  @type("number") channelEndsAt = 0;
  @type("number") revealEndsAt = 0;
  @type("number") jammedUntil = 0;
  @type("number") slowedUntil = 0;
}

export class BoxSchema extends Schema {
  @type("string") kind = "DORMANT";
  @type("number") x = 0;
  @type("number") z = 0;
}

export class BarrierSchema extends Schema {
  @type("number") x = 0;
  @type("number") z = 0;
  @type("number") yaw = 0;
  @type("number") width = 0;
  @type("number") height = 0;
  @type("number") health = 0;
  @type("number") maxHealth = 0;
  @type("number") endsAt = 0;
}

/** Something in flight. Never changes after launch: clients work out where it is from the time. */
class ProjectileSchema extends Schema {
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") z = 0;
  @type("number") dx = 0;
  @type("number") dy = 0;
  @type("number") dz = 0;
  @type("number") firedAt = 0;
}

export class FireballSchema extends ProjectileSchema {}
export class ShardSchema extends ProjectileSchema {
  /** Metres a second; lances fly faster than the fan. */
  @type("number") speed = 0;
}
export class BoulderSchema extends ProjectileSchema {}
export class EmberSchema extends ProjectileSchema {}

/** Arcmantle's drone. It hangs where it was put and can be shot down. */
export class DroneSchema extends Schema {
  @type("string") owner = "";
  @type("number") x = 0;
  @type("number") y = 0;
  @type("number") z = 0;
  @type("number") health = 0;
  @type("number") maxHealth = 0;
  @type("number") endsAt = 0;
}

/** Burning ground. */
export class FireSchema extends Schema {
  @type("number") x = 0;
  @type("number") z = 0;
  @type("number") radius = 0;
  @type("number") endsAt = 0;
}

export class MatchState extends Schema {
  @type("number") roundStartedAt = 0;
  @type({ map: PlayerSchema }) players = new MapSchema<PlayerSchema>();
  @type({ map: AvatarSchema }) avatars = new MapSchema<AvatarSchema>();
  @type({ map: BoxSchema }) boxes = new MapSchema<BoxSchema>();
  @type({ map: BarrierSchema }) barriers = new MapSchema<BarrierSchema>();
  @type({ map: FireballSchema }) fireballs = new MapSchema<FireballSchema>();
  @type({ map: ShardSchema }) shards = new MapSchema<ShardSchema>();
  @type({ map: BoulderSchema }) boulders = new MapSchema<BoulderSchema>();
  @type({ map: EmberSchema }) embers = new MapSchema<EmberSchema>();
  @type({ map: FireSchema }) fires = new MapSchema<FireSchema>();
  @type({ map: DroneSchema }) drones = new MapSchema<DroneSchema>();
}
