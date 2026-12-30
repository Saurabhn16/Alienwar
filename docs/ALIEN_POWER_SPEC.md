# THE LAST 16: Alien Power System Technical Specification

Version 1.0, for the first playable build. Implements "The Core Awakening" design.
Target stack: TypeScript, Node.js, Colyseus 0.18 (`@colyseus/schema` 5), Rapier, React Three Fiber.

Every number here is a starting value for playtesting. All of them live in `AlienBalanceConfig.ts`; no other file may contain a balance constant.

---

## 1. Decisions that resolve gaps in the design

The design document leaves these open or contradicts itself. This spec builds on the following answers.

| # | Problem in the design | Decision |
|---|---|---|
| D1 | 16 players but only 11 boxes, yet everyone is guaranteed a core | At 2:00 in Round 1, every unbonded living player gets a **personal Dormant Core** within 40 m, visible to and usable by them only. It rolls standard odds and stays until taken. |
| D2 | A second core is forbidden, so late boxes are worthless to most players | A bonded player opening an Unstable or Signal box gets **energy** (20 / 30), never a roll. Bonded players cannot open Dormant boxes. An unbonded player may skip their personal core and gamble on a better box. |
| D3 | Boxes in Rounds 2–4, when qualifiers already have cores | Standard boxes spawn in Round 1 only. Later rounds spawn energy fragments and Evolution Cradles. An unbonded qualifier gets a personal core at round start. |
| D4 | Is evolution energy spent or accumulated? | **Accumulated, never spent.** Level 2 at 50 total, Level 3 at 150 total (50 + 100). This removes double-spend bugs. |
| D5 | Can a player reach Level 3 in Round 1? | No. Level cap per round: **1, 2, 3, 3**. Extra energy is banked. |
| D6 | How does an upgrade happen? | A 4 s channel at an Evolution Cradle, one level per channel. Cradles are reusable and spawn from Round 2. |
| D7 | Extraction Shift is both a "random" event and a fixed 10:00 slot | It is always the scheduled event, and is excluded from the random pool. |
| D8 | Each power has one "upgrade" but there are three levels | Level 2 improves the numbers. Level 3 adds the design's named upgrade. |
| D9 | "Objective score" is used for ranking but never defined | Defined in section 9, separately from evolution energy. |
| D10 | Too few survivors to fill the slots | The round advances short-handed. Eliminated players are never revived, except when nobody at all survives (section 9). |
| D11 | A player could cancel or disconnect during the reveal to avoid a bad roll | The roll and bond commit together **before** the reveal starts. The reveal is presentation only. |

## 2. Assumed combat baseline

**Names:** powers use the Ben 10 alien names, by decision of the project owner. This replaces the original-names rule in the design document. IDs use underscores (`BIG_CHILL`, `ALIEN_X`); display text uses the normal name ("Big Chill"). Since the graphics overhaul the four built powers appear on screen under original names (Arcmantle, Hollowmere, Skirr, Basaltor), because their models are original; the IDs are unchanged. Powers built since then (TOLLGAR, KILNBACK) use original names for their IDs too. The names are set in `shared/src/alien.ts`.

No game code existed when this was written. If the real game differs, scale the values in section 5.

| Value | Assumed |
|---|---|
| Health / shield | 100 / 50 |
| Walk / sprint | 4.5 / 6.5 m/s |
| Server tick / patch rate | 30 Hz / 20 Hz |
| Rooms | One Colyseus room runs the whole four-round tournament |

## 3. Rarity and boxes

### 3.1 Drop tables (percent)

| Rarity | Dormant | Unstable | Signal | Powers (equal chance within rarity) |
|---|---:|---:|---:|---|
| Common | 35 | 15 | 0 | FEEDBACK, GHOSTFREAK, TOLLGAR |
| Uncommon | 28 | 25 | 10 | KILNBACK, XLR8, LODESTAR |
| Rare | 20 | 32 | 35 | DIAMONDHEAD, GRAVATTACK |
| Epic | 11 | 18 | 33 | CANNONBOLT, BIG CHILL |
| Legendary | 5 | 8 | 18 | CLOCKWORK |
| Mythic | 1 | 2 | 4 | ALIEN X |
| **Epic or better** | **17** | **28** | **55** | |

With 16 standard rolls, about 15% of matches contain at least one Mythic. Duplicate powers are allowed.

**MVP roster:** while only some powers are enabled, drop rarities with no enabled power and renormalise the rest by weight. With FEEDBACK, GHOSTFREAK, TOLLGAR, KILNBACK, XLR8, DIAMONDHEAD and CANNONBOLT, the Dormant weights become 35 / 28 / 20 / 11 out of 94.

### 3.2 Spawns

| Object | Round 1 | Rounds 2–4 |
|---|---|---|
| Dormant | 8 at 0:00 | none |
| Unstable | 2 at 0:00, exposed areas | Meteor event only |
| Signal | 1 at the second event slot | 1 at the second event slot |
| Cradle | none | 3 / 3 / 2 |
| Energy fragments | 8 | 10 / 8 / 6 |

Boxes spawn at least 9 m from player spawns and 18 m from each other, and Unstable and Signal boxes appear within 22 m of the centre. These suit the current 120 m placeholder map; raise them for a larger one. Unstable, Signal and Meteor boxes are marked on everyone's map. Dormant boxes are marked only within 30 m.

**Alien Surge** (Round 1, 0:45 to 2:15, one announced district): a box opened inside uses the next table up. Dormant uses Unstable, Unstable uses Signal, Signal is unchanged.

### 3.3 Opening flow

1. The client sends `alien:box:open`. The server validates it and starts a 1.0 s channel. Moving over 1 m, firing or taking damage cancels it. A box has one channeller at a time.
2. On completion, the server does the following in one synchronous block with no `await`: re-validate, mark the box consumed, roll, create the core, award 20 energy, append the roll log.
3. The server sends `alien:core:awakened`. The client plays a 2.5 s reveal: rarity colour and sound for the first 1.0 s, then power name and transformation.
4. During the reveal the player cannot shoot or use the ability, but can move at walk speed and takes normal damage.

**Announcements:** players within 60 m see the reveal effect. For Legendary and Mythic, the whole lobby also gets a feed message with the rarity only: no name, power or position.

### 3.4 Randomness

- Use `crypto.randomInt`, never `Math.random`. Inject it as an `Rng` interface so tests can be seeded.
- Roll at the moment of opening. No future result exists to leak.
- Log every roll: `rollId, matchId, round, playerId, boxId, tableUsed, rawRarityRoll, rawPowerRoll, rarity, powerId, serverTime`.

## 4. Shared types

```ts
export type AlienRarity = "COMMON" | "UNCOMMON" | "RARE" | "EPIC" | "LEGENDARY" | "MYTHIC";
// Names, rarity and display text live in one shared table, `ALIENS`. The full planned roster:
export type AlienPowerId =
  | "FEEDBACK" | "GHOSTFREAK" | "TOLLGAR" | "KILNBACK" | "XLR8" | "LODESTAR"
  | "DIAMONDHEAD" | "CANNONBOLT" | "GRAVATTACK" | "BIG_CHILL" | "CLOCKWORK" | "ALIEN_X";
export type AlienLevel = 1 | 2 | 3;
export type BoxType = "DORMANT" | "UNSTABLE" | "SIGNAL";

export interface AlienPowerDefinition<P extends object = Record<string, number>> {
  id: AlienPowerId;
  passiveId: string;
  activeId: string;
  windupMs: number;              // the telegraph, always > 0
  counterplayHint: string;
  levels: Record<AlienLevel, P & { cooldownMs: number }>;  // full values, not deltas
}
```

## 5. Ability numbers

"Windup" is the warning opponents see and hear. The cooldown starts when the windup **completes**. Dying cancels a windup. L1 / L2 / L3 are separated by slashes; a single value applies to all levels.

### FEEDBACK (Common, disruption)
- **Passive:** a successful hit makes a reload started within 3 s 10% faster.
- **Active:** electric pulse centred on the player. Needs line of sight. No damage. "Jammed" disables minimap, optics and gadgets; guns still fire.

| Windup | Radius | Jam | Slow | Cooldown |
|---|---|---|---|---|
| 0.8 s | 8 / 9 / 11 m | 2.5 / 3 / 3 s | – / – / 20% for 1.5 s | 35 / 33 / 32 s |

- **Instead of the gun:** lightning. 24 damage every 0.26 s, at once, up to 26 m; twelve before a reload. It forgives a miss of 0.35 m and leaps up to 5 m to one more enemy for half the damage, but never to a cloaked one.
- **Second attack (F):** a drone, up 0.4 s after the key and hanging 2.1 m high to his left. For 8 s it strikes the nearest enemy it can see within 11 m for 7 damage every 0.7 s. 45 health; anyone can shoot or strike it down. It is blind to the cloaked and falls with its owner. Cooldown 20 s.

### CANNONBOLT (Epic, "Testudon", weight)
- **Passive:** takes 15% less damage and half of any push, but moves 7% slower.
- **Instead of the gun:** a ram with the skull. 0.26 s windup, 2.4 m, 40 damage and a 2 m shove, every 0.9 s.
- **Active:** curls up and rolls. He cannot stop, only steer, at most 130° a second. The ball comes back off walls, throws people 4 m aside, breaks crystal walls, and lets 35% of damage through. Crouching uncurls early. Each person can be hit again after 0.9 s.

| Windup | Lasts | Speed | Damage | Cooldown |
|---|---|---|---|---|
| 0.5 s | 3.5 / 4 / 4.5 s | 10.5 / 11 / 12 m/s | 35 / 40 / 45 | 26 / 24 / 22 s |

- **Second attack (F):** a leap of about 8 m. Everyone on the ground within 3.5 m of the landing takes 30 damage and is thrown 2.5 m; jumping avoids it. Cooldown 13 s.

### VORAX (Legendary, "Vorax", close combat)
- **Passive:** takes 15% less damage and 40% less of any push.
- **Instead of the gun (Rapid Strike):** four claws in turn. 0.15 s windup, 2.6 m, 20 damage every 0.39 s.
- **Strike in mid-air (Ground Slam):** he hangs for 0.26 s, then comes down. Everyone on the ground within 4 m takes 28 damage and is pushed 2 m; jumping avoids it. Cooldown 7 s. Until it is ready a strike in the air is an ordinary one.
- **Second attack (F, Grab & Throw):** 0.25 s windup, 2.9 m, 70° in front. Holds the nearest enemy for 0.85 s, walking at half speed, then hurls them about 8 m: 30 damage, and 20 more if a wall stops them. The victim drops what they were doing but can turn and shoot. Curling up, phasing or leaping cannot be grabbed. Cooldown 14 s, or 4 s after a miss.
- **Active (Rage Mode):** he roars, then moves 15% faster, strikes 30% sooner, and lets through 20% less damage. More damage on every attack.

| Windup | Lasts | Damage | Cooldown |
|---|---|---|---|
| 0.6 s | 7 / 8 / 9 s | +25 / 30 / 35% | 42 / 40 / 38 s |

### GHOSTFREAK (Common, stealth)
- **Passive:** crouched footsteps are heard at 50% of normal distance.
- **Active:** model fades to partial opacity and footsteps quieten by 60%. Striking, sprinting or taking damage ends it. Always leaves a visible shimmer.
- **Instead of the gun:** a grasp with 3 m reach, 24 damage every 0.75 s. Half of the damage comes back as health. Out of the cloak it does double.
- **Phase (F):** passes through a wall within 2 m, up to 13 m, if there is open ground behind it. 0.35 s windup, 10 s cooldown. He cannot be hurt inside.
- **Float:** sinks at 1 m/s while jump is held.

| Windup | Duration | Opacity | Cooldown |
|---|---|---|---|
| 0.4 s | 4 / 5 / 6.5 s | 30 / 25 / 25% | 32 / 30 / 28 s |

### TOLLGAR (Common, disruption)
- **Passive:** 40% less knockback.
- **Active:** ground shockwave. Affects grounded enemies only. Caster moves at 30% speed during windup. No damage.

A push lasts 0.3 s and stops at walls. Jumping as it lands avoids it.

| Windup | Radius | Push | Breaks barriers | Cooldown |
|---|---|---|---|---|
| 1.0 s | 6 / 7 / 7.5 m | 4 / 5 / 5 m | no / no / yes | 36 / 34 / 32 s |

### KILNBACK (Uncommon, area control)
- **Passive:** 30% less damage from burning ground.
- **Active:** aimed plasma projectile, 20 m/s, visible trail, blocked by cover and barriers. Leaves burning ground at every level. Overlapping fires do not add up, jumping clears the flames, and the caster is never hurt.

| Windup | Range | Impact damage | Splash | Ground field | Cooldown |
|---|---|---|---|---|---|
| 0.5 s | 12 / 13 / 13 m | 30 / 35 / 35 | 2 m | 2 m, 3 s / 2.5 m, 3 s / 3 m, 4 s; 5 dmg/s | 45 / 43 / 42 s |

### XLR8 (Uncommon, mobility)
- **Passive:** sprint recovers 15% faster.
- **Active:** directional dash with collision. Weapon spread is tripled during the dash and for 0.4 s after.

| Windup | Distance | Dash time | Charges | Cooldown per charge |
|---|---|---|---|---|
| 0.15 s | 6 / 7 / 7 m | 0.35 s | 1 / 1 / 2 | 20 / 18 / 25 s |

### LODESTAR (Uncommon, disruption)
- **Passive:** 15% faster interaction with alien objects. Does not apply to box opening.
- **Active:** push or pull up to N props tagged `kinetic` (max 50 kg) inside a 30° cone. Props deal no damage. Never moves players.

| Windup | Range | Props | Aim disruption | Cooldown |
|---|---|---|---|---|
| 0.5 s | 10 / 12 / 12 m | 2 / 3 / 3 | – / – / +50% spread for 1.5 s, one enemy, line of sight | 32 / 30 / 30 s |

### DIAMONDHEAD (Rare, defence)
- **Passive:** 8 s after last dealing or taking damage, regain 3 shield/s, up to 25 per activation.
- **Active:** fixed flat barrier 1.5 m ahead. Blocks projectiles from **both** sides; players can walk through it.

| Windup | Width × height | Barrier health | Duration | Cooldown |
|---|---|---|---|---|
| 0.4 s | 3 / 3 / 4.5 × 2.2 m | 150 / 200 / 200 | 5 / 5.5 / 6.5 s | 42 / 40 / 38 s |

- **Second active (F):** a flat fan of crystal shards on a cooldown of its own. Each shard flies at 28 m/s and hits separately. Cover and barriers stop them, including the thrower's own wall. It cannot overlap the wall's windup.

| Windup | Shards | Damage each | Fan | Range | Cooldown |
|---|---|---|---|---|---|
| 0.3 s | 3 / 4 / 5 | 9 | 4° apart | 18 m | 12 s |

### GRAVATTACK (Rare, area control)
- **Passive:** 30% less fall damage.
- **Active:** thrown stationary gravity field. Slows everyone inside, including the caster.

| Windup | Throw range | Radius | Slow | Duration | Max enemies | Cooldown |
|---|---|---|---|---|---|---|
| 0.7 s | 15 m | 4 m | 30 / 35 / 35% | 4 / 5 / 6.5 s | 2 / 3 / 5 | 48 / 46 / 44 s |

### BIG CHILL (Epic, mobility)
- **Passive:** every 20 s, highlights ability traces used within 20 m in the last 5 s, for 1.5 s.
- **Active:** phase-step forward. Passes only through geometry tagged `phaseable`, up to 1 m thick. While phased, cannot shoot, interact or capture, and **can still be hit**. If the destination is not clear, stops at the last valid point.

| Windup | Distance | Phase time | Cooldown |
|---|---|---|---|
| 0.3 s, destination marker visible | 5 / 6 / 7.5 m | 0.4 s | 25 / 24 / 23 s |

### CLOCKWORK (Legendary, area control)
- **Passive:** shows the direction, not the position, of active alien energy within 15 m.
- **Active:** placed distortion. Pulls loose props and interrupts sprinting, dashes and channels, then applies a 35% slow while inside. No damage. Players are not pulled.

| Windup | Place range | Radius | Duration | Cooldown |
|---|---|---|---|---|
| 1.2 s, ground marker and lobby-audible tone | 18 m | 4 / 4.5 / 6 m | 2.5 / 3 / 3 s | 62 / 60 / 58 s |

### ALIEN X (Mythic, utility)
- **Passive:** pulses every 25 s and shows the count, not positions, of bonded players within 25 m.
- **Active:** spawns decoys that run in a chosen direction. Decoys have 1 HP, deal no damage, never shoot and cast no footstep dust (the tell).

| Windup | Decoys | Duration | Cooldown |
|---|---|---|---|
| 0.6 s | 1 / 1 / 2 | 5 / 6 / 6 s | 60 / 57 / 54 s |

### Global caps, enforced in `AlienAbilityService`
- Slows do not stack. The strongest applies, to a maximum of 40%.
- One ability activation cannot deal more than 35 direct damage to a player. Field damage cannot take a player below 1 HP.
- No ability stuns, fully disables weapons, grants invulnerability or makes a player fully invisible.
- After any slow, push or jam, the target is immune to the same effect type for 3 s.

## 6. Networked state

Public fields reach every client. `@view()` fields reach only clients whose `StateView` contains that core. This pattern was run against `@colyseus/schema` 5.0.53: the owner receives the energy and cooldown, other clients receive `undefined`.

```ts
import { Schema, MapSchema, type, view } from "@colyseus/schema";

export class AlienCoreSchema extends Schema {
  @type("string") powerId = "";
  @type("uint8") level = 1;
  @view() @type("uint16") evolutionEnergy = 0;  // owner only
  @view() @type("number") cooldownEndsAt = 0;   // owner only, server epoch ms
  @view() @type("uint8") charges = 1;           // owner only
}

export class PlayerSchema extends Schema {
  @type("string") sessionId = "";
  @type("boolean") alive = true;
  @type(AlienCoreSchema) core?: AlienCoreSchema;
}

export class MatchState extends Schema {
  @type({ map: PlayerSchema }) players = new MapSchema<PlayerSchema>();
}
```

The public telegraph (`windupEndsAt`) and visible effects live on `AvatarSchema`, described below, so that the roster never reveals which avatar belongs to whom.

On bond: assign `player.core`, then call `client.view.add(player.core)`. Create the view in `onJoin`, and re-add the core on reconnect.

Compiler flags required by the decorators: `experimentalDecorators: true`, `useDefineForClassFields: false`.

**Server-only data, never put in the schema:** roll logs, personal cores belonging to others, unannounced events, and decoy truth. To protect the last one, put visible bodies in a separate `avatars` map keyed by an opaque `avatarId`, with no public link to `players`. Decoys are ordinary entries there. Tell each owner their own `avatarId` privately.

**Known v1 limit:** GHOSTFREAK positions still replicate so opponents can render the shimmer. A modified client could draw the player at full opacity.

## 7. Messages

All payloads are validated at runtime. Clients send **intent only**: never results, damage, targets hit, energy or timestamps the server trusts.

| Direction | Message | Payload |
|---|---|---|
| C→S | `alien:box:open` | `{ requestId, boxId }` |
| C→S | `alien:ability:use` | `{ requestId, aim: {x,y,z}, targetPoint?: {x,y,z}, mode?: "PUSH" \| "PULL" }` |
| C→S | `alien:core:evolve` | `{ requestId, cradleId }` |
| C→S | `alien:fragment:collect` | `{ requestId, fragmentId }` |
| S→C owner | `alien:core:awakened` | `{ powerId, rarity, boxId, revealMs }` |
| S→C within 60 m | `alien:core:revealed` | `{ avatarId, rarity, powerId }` |
| S→C all | `alien:core:surgeFeed` | `{ rarity }` for Legendary and Mythic |
| S→C within 60 m | `alien:ability:windup` | `{ castId, avatarId, powerId, endsAt, origin, radius, targetPoint? }` |
| S→C within 60 m | `alien:ability:cancelled` | `{ castId, avatarId }`, when a windup is stopped |
| S→C within 60 m | `alien:ability:activated` | `{ castId, avatarId, powerId, level }` |
| S→C within 60 m | `alien:ability:effect` | `{ castId, kind, position, radius?, endsAt?, affected: avatarId[] }` |
| S→C owner | `alien:energy:updated` | `{ total, delta, source }` |
| S→C within 60 m | `alien:core:evolved` | `{ avatarId, level }` |
| S→C all | `alien:event:started` | `{ eventId, type, position?, radius?, endsAt }` |
| S→C all | `alien:event:ended` | `{ eventId }` |
| S→C within 60 m | `alien:fragment:dropped` | `{ fragmentId, position, expiresAt }` |
| S→C sender | `alien:rejected` | `{ requestId, code }` |

CLOCKWORK windups and ALIEN X effects need special care: send the CLOCKWORK windup to everyone, and never include a decoy flag in an ALIEN X effect.

**Rejection codes:** `NOT_ALIVE`, `WRONG_PHASE`, `ALREADY_BONDED`, `NO_CORE`, `BOX_CONSUMED`, `BOX_BUSY`, `OUT_OF_RANGE`, `NO_LINE_OF_SIGHT`, `ON_COOLDOWN`, `BUSY`, `INVALID_TARGET`, `INSUFFICIENT_ENERGY`, `LEVEL_CAPPED`, `BAD_REQUEST`.

**Request handling:** keep the last 32 `requestId`s per player and replay the stored response to a duplicate. Limit each player to 10 alien messages per second.

## 8. Server logic

### 8.1 Modules (`game-server/src/systems/alien/`)

| Module | Responsibility |
|---|---|
| `AlienBalanceConfig` | Every number in this document. Validated at startup: tables total 100, every power has a windup and three levels. |
| `AlienPowerRegistry` | Definitions and ability handlers by `powerId` |
| `AlienRarityService` | Pure `roll(table, enabledPowers, rng)` |
| `AlienCoreService` | Boxes, bonding, reconnect restoration |
| `AlienAbilityService` | Validation, windup, effects, global caps |
| `AlienCooldownService` | Cooldowns, charges, Energy Storm |
| `AlienEvolutionService` | Energy ledger and level-ups |
| `AlienCounterplayService` | Immunity windows, channel interruption, telegraph delivery |
| `AlienEventService` | Schedule, selection and event effects |
| `AlienDropService` | Fragments |

Each ability implements one interface, so adding a power never changes the service:

```ts
interface AbilityHandler {
  validate(ctx: CastContext): RejectCode | null;
  onActivate(ctx: CastContext): void;
  onTick?(ctx: CastContext, dtMs: number): void;
  onEnd?(ctx: CastContext, reason: "EXPIRED" | "INTERRUPTED" | "OWNER_DIED"): void;
}
```

### 8.2 Ability use

Check in this order: valid payload, match phase, alive, has core, not in reveal/channel/windup, charge available and cooldown finished, then handler validation (range, line of sight, clear destination). Clamp and normalise the aim vector. Compute range from the **server's** position for the player. After the windup, re-check alive and target validity before activating. If the target became invalid, cancel without spending the cooldown.

### 8.3 Cooldowns

Store the absolute server time at which the cooldown ends. Clients display it using a measured clock offset. Disconnecting does not pause it.

**Energy Storm** makes cooldowns recover 1.5× faster for `D` ms. Rewrite the end time once at storm start, and once for each cooldown begun mid-storm, where `D` is then the remaining storm time:

```
remaining = endsAt - now
endsAt = remaining / 1.5 <= D  ?  now + remaining / 1.5  :  endsAt - 0.5 * D
```

(Compared with step-by-step simulation over 2,000 random cases, with no mismatches.)

### 8.4 Evolution energy

| Source | Energy | Idempotency key source ID |
|---|---:|---|
| First core | 20 | `playerId` |
| Elimination | 15 | victim's `playerId` |
| Map objective | 20 | `objectiveId` |
| Extraction | 25 | `round` |
| Fragment | 10 | `fragmentId` |
| Qualify for the next round | 20 | `round` |
| Unstable / Signal box while bonded | 20 / 30 | `boxId` |
| Ancient Signal secured | 40 | `eventId` |

- All energy goes through `award(playerId, source, sourceId)`. The ledger key is `matchId:round:source:sourceId:playerId`; a repeated key is a no-op.
- Energy earned before bonding is kept and applied on bonding.
- **Catch-up:** a qualifier below the median energy of all qualifiers earns 1.5× from map objectives next round, until they reach that median.

Pacing check against the 50 / 150 thresholds, as total energy after each round:

| Player | R1 | R2 | R3 |
|---|---:|---:|---:|
| Qualifies without extracting or completing objectives | 40 | 60 | 80 |
| One objective and an extraction each round | 85 | 150 | 215 |
| Two eliminations plus the above | 115 | 210 | 285 |

An active player reaches Level 2 in Round 2 and Level 3 in Round 3. A passive player stays at Level 2.

### 8.5 Fragments

An eliminated bonded player drops one fragment at their position. It lasts 45 s, needs 1.5 m proximity, and gives 10 energy to the first valid collector. It never carries the victim's power.

### 8.6 Persistence and reconnect

- Change memory first and synchronously, then write to storage. Never `await` between validating and changing state.
- Persist on bond, level-up and round end: core, energy, ledger keys, qualification results.
- Reconnect window: 60 s. The body stays in the world and can be eliminated. On return, restore the core, energy, charges and cooldown, and re-add the core to the view.
- A disconnect mid-reveal keeps the core already rolled. A disconnect mid-channel cancels the channel.

## 9. Tournament

| Round | Players → slots | Length | Level cap |
|---|---|---|---|
| 1 | 16 → 8 | 12 min | 1 |
| 2 | 8 → 4 | 10 min | 2 |
| 3 | 4 → 2 | 8 min | 3 |
| 4 | 2 → 1 | 6 min | 3 |

**Objective score,** reset each round: map objective 100, Ancient Signal 150, energy fragment 10. Eliminations give none.

**Qualification,** when time expires, or as soon as extracted plus living players ≤ slots:

1. Rank extracted players by objective score, then earlier extraction, then eliminations.
2. Fill empty slots with living, unextracted players by objective score, then eliminations. Their survival time is always equal, so it cannot separate them.
3. Break any remaining tie with a `crypto.randomInt` draw, logged and shown in the results.
4. If nobody extracted or survived, rank eliminated players by survival time, then objective score.
5. If only one player qualifies, they are the champion.

The results screen shows each player the rule that qualified or eliminated them.

## 10. World events

Times are for a 12-minute round. Scale them in proportion for shorter rounds.

| Time | Slot | Pool |
|---|---|---|
| 3:00 | First | Meteor, Energy Storm, City Blackout |
| 5:00 | Second, plus the Signal box | Same pool, no repeat |
| 7:30 | High risk | Core Breach, Ancient Signal |
| 10:00 | Fixed | Extraction Shift |

| Event | Effect |
|---|---|
| Alien Meteor | 10 s warning circle, then an Unstable box. The impact deals no damage. |
| Energy Storm | 45 s of 1.5× cooldown recovery for everyone. |
| City Blackout | One district loses its lights for 60 s. |
| Core Breach | 25 m zone for 60 s with 5 fragments. Inside, 15% slow and shields drain 3/s. Health is untouched. |
| Ancient Signal | One structure with an 8 s channel. First to finish gets 40 energy. Expires after 90 s. |
| Extraction Shift | Announces the new location 20 s before the old one closes. Active extraction channels are allowed to finish. |

The server picks events, assigns each an `eventId`, and logs the type, position, start, end and rewards. Clients learn of an event only when it is announced.

## 11. Client

- **HUD:** ability icon with cooldown beside the weapon; core rarity, level and energy bar; map markers for announced boxes, events and extraction. A core screen shows passive, active, progress and the counterplay hint.
- **Transformation:** Stage 0 human, Stage 1 (Levels 1–2) emissive chest core and accents, Stage 2 (Level 3) extra armour mesh and a brighter core. Use material swaps, one attachment mesh and one particle burst. Keep the human silhouette.
- **Reveal colours:** Common white-blue, Uncommon green, Rare blue, Epic violet, Legendary gold, Mythic space distortion. Always pair colour with a distinct sound and a text label for colour-blind players.
- **Prediction:** predict only the XLR8 dash and correct from the server. Everything else waits for confirmation; the windup hides the delay.
- **Rendering:** pool particles and share materials per power.

## 12. Acceptance tests

| ID | Test |
|---|---|
| R1 | 100,000 seeded rolls per table pass a chi-squared test at p > 0.001 |
| R2 | Disabled powers never roll and remaining weights renormalise |
| R3 | Startup fails if a table does not total 100 |
| B1 | 16 players opening 16 cores get 16 independent logged results |
| B2 | Two players opening one box on the same tick: exactly one core is created |
| B3 | A bonded player cannot gain a second core from any box type |
| B4 | Any unbonded living player at 2:00 receives a personal core that nobody else can see or open |
| B5 | Disconnecting mid-reveal and returning gives the same core |
| B6 | Moving, firing or taking damage cancels the channel and leaves the box available |
| A1 | Each of the 14 rejection codes is triggered by at least one test |
| A2 | Dying during a windup prevents the effect |
| A3 | Forged aim, NaN, infinite or far-away target points are rejected or clamped |
| A4 | Every power: windup is sent before the effect, and values match config at each level |
| A5 | Two overlapping slows apply only the strongest, and never exceed 40% |
| A6 | BIG CHILL never ends inside geometry |
| A7 | No network payload distinguishes an ALIEN X decoy from a player |
| C1 | Cooldown end time is unchanged by a reconnect |
| C2 | Energy Storm matches a step-by-step simulation for casts before and during the storm |
| C3 | XLR8 Level 3 charges recover independently |
| E1 | The same award delivered twice, or concurrently, adds energy once |
| E2 | Level cannot exceed the round cap or 3 |
| E3 | Two simultaneous evolve requests raise one level only |
| E4 | One fragment gives energy to one collector |
| E5 | Catch-up stops at the median |
| T1 | Qualification is correct for fewer, equal and more extractions than slots, ties, and zero survivors |
| T2 | Core, level and energy survive all three round transitions |
| P1 | A decoded opponent state contains no energy, cooldown or charges |
| V1 | Counterplay playtest: each power is beaten by its listed counter in a scripted 1v1 |

## 13. Build order

Finish and test each milestone in real multiplayer before starting the next.

**Status:** Milestones 1, 2 and 3 are complete, with these exceptions:

- XLR8's sprint-recovery passive needs a stamina system, which does not exist yet.
- The dash and movement are not predicted on the client.
- V1 counterplay playtests are part of Milestone 8.

Built early because Milestones 2 and 3 depend on it: a basic blaster (18 damage, 150 ms between shots, 24 rounds, 1.8 s reload), health, shields, crouching and footstep noise. Numbers are in `CombatConfig.ts`. The energy ledger exists for boxes only. Movement uses simple shared box collision; add Rapier when a power needs real physics (LODESTAR, CLOCKWORK).

| # | Deliver | Done when |
|---|---|---|
| 1 | FEEDBACK with server-side cast, cooldown and effect; core granted by debug command | A2, A3, A4 (FEEDBACK), C1, P1 |
| 2 | Boxes, rolls, reveal, personal cores | R1–R3, B1–B6 |
| 3 | GHOSTFREAK, XLR8, DIAMONDHEAD, global caps | A4 for all four, A5 |
| 4 | Energy ledger, cradles, levels, fragments | E1–E4, C3 |
| 5 | GRAVATTACK, BIG CHILL, LODESTAR, CLOCKWORK, ALIEN X | A1, A4, A6, A7 |
| 6 | World events and Alien Surge | C2 and event logs |
| 7 | Four-round tournament and persistence | E5, T1, T2 |
| 8 | Visual polish, balance, performance | V1 and 16 clients at a stable server tick |

Out of scope for v1: paid cores, power stealing, second cores, rerolls, permanent account progression.
