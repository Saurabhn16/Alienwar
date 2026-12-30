import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { ALIEN_IDS, ALIENS, ARENA_HALF, OBSTACLES, RARITIES, type BoxType } from "@last16/shared";
import { SPAWN_POINTS } from "../src/rooms/MatchRoom";
import { AlienCoreService, type CoreServiceOptions, type RollLogEntry } from "../src/systems/alien/AlienCoreService";
import { AlienEvolutionService } from "../src/systems/alien/AlienEvolutionService";
import { BOXES, DROP_TABLES, validateDropTable } from "../src/systems/alien/AlienBalanceConfig";
import { cryptoRng, rollCore, type Rng } from "../src/systems/alien/AlienRarityService";
import { createWorld } from "./world";

/** Repeatable random numbers for tests. */
function seeded(seed: string): Rng {
  let n = 0, block = Buffer.alloc(0), at = 0;
  return {
    int(max) {
      for (;;) {
        if (at + 4 > block.length) { block = createHash("sha256").update(`${seed}:${n++}`).digest(); at = 0; }
        const v = block.readUInt32LE(at);
        at += 4;
        if (v < Math.floor(2 ** 32 / max) * max) return v % max;
      }
    },
  };
}
/** Critical values at p = 0.001 by degrees of freedom. */
const CRITICAL = [0, 10.83, 13.82, 16.27, 18.47, 20.52, 22.46, 24.32];

function setup(extra: Partial<CoreServiceOptions> = {}) {
  const w = createWorld(), log: RollLogEntry[] = [];
  w.state.roundStartedAt = w.now();
  const cores = new AlienCoreService({
    world: w.world, state: w.state, evolution: new AlienEvolutionService(w.world), spawnPoints: SPAWN_POINTS,
    onBond: () => {}, logRoll: (e) => void log.push(e), ...extra,
  });
  let n = 0;
  const boxAt = (kind: BoxType, x: number) => {
    const id = cores.spawnBox(kind);
    Object.assign(w.state.boxes.get(id)!, { x, z: 20 });
    return id;
  };
  const open = (actor: any, boxId: string) => cores.open(actor, { requestId: `q${n++}`, boxId });
  const wait = (ms: number) => { w.pass(ms); cores.tick(); };
  return { ...w, cores, log, boxAt, open, wait };
}

for (const table of Object.keys(DROP_TABLES) as BoxType[]) {
  test(`R1/R2 ${table}: 100,000 rolls match the renormalised chances, and powers split evenly`, () => {
    const rng = seeded(table), N = 100_000, counts: Record<string, number> = {};
    for (let i = 0; i < N; i++) { const { powerId } = rollCore(table, ALIEN_IDS, rng); counts[powerId] = (counts[powerId] ?? 0) + 1; }
    const inRarity = (id: keyof typeof ALIENS) => ALIEN_IDS.filter((o) => ALIENS[o].rarity === ALIENS[id].rarity).length;
    const weight = Object.fromEntries(ALIEN_IDS.map((id) => [id, DROP_TABLES[table][ALIENS[id].rarity] / inRarity(id)]));
    const total = Object.values(weight).reduce((a, b) => a + b, 0);
    let chi = 0, cells = 0;
    for (const id of ALIEN_IDS) {
      if (!weight[id]) { assert.equal(counts[id], undefined, `${id} must never drop`); continue; }
      const expected = (N * weight[id]) / total;
      chi += ((counts[id] - expected) ** 2) / expected;
      cells++;
    }
    assert.ok(chi < CRITICAL[cells - 1], `chi-squared ${chi}`);
  });
}

test("R2: a disabled power never rolls", () => {
  const rng = seeded("r2");
  for (let i = 0; i < 5_000; i++) assert.notEqual(rollCore("DORMANT", ["FEEDBACK", "DIAMONDHEAD"], rng).powerId, "XLR8");
  assert.throws(() => rollCore("SIGNAL", ["FEEDBACK"], rng), "no common powers in a Signal box");
});

test("R3: a table that does not total 100 is refused", () => {
  assert.throws(() => validateDropTable("bad", { ...DROP_TABLES.DORMANT, MYTHIC: 2 }));
  assert.throws(() => validateDropTable("bad", { ...DROP_TABLES.DORMANT, MYTHIC: -1, COMMON: 37 }));
  for (const t of Object.values(DROP_TABLES)) assert.equal(RARITIES.reduce((s, r) => s + t[r], 0), 100);
});

test("the live random source stays in range", () => {
  for (let i = 0; i < 1_000; i++) { const v = cryptoRng.int(7); assert.ok(Number.isInteger(v) && v >= 0 && v < 7); }
});

test("B1: 16 players opening 16 boxes get 16 separately logged results", () => {
  const t = setup();
  const players = Array.from({ length: 16 }, (_, i) => t.add(`p${i}`, i * 1.5));
  players.forEach((p, i) => t.open(p, t.boxAt("DORMANT", i * 1.5)));
  t.wait(BOXES.channelMs);
  assert.ok(players.every((p) => p.core && p.core.evolutionEnergy === 20));
  assert.equal(t.log.length, 16);
  assert.equal(new Set(t.log.map((e) => e.rollId)).size, 16);
  for (const p of players) assert.equal(t.log.find((e) => e.playerId === p.playerId)!.powerId, p.powerId);
  assert.equal(t.state.boxes.size, 0);
});

test("B2: two players on one box in the same tick produce one core", () => {
  const t = setup(), a = t.add("a", 0), b = t.add("b", 1), box = t.boxAt("DORMANT", 0.5);
  t.open(a, box);
  t.open(b, box);
  assert.equal(t.lastCode(), "BOX_BUSY");
  t.wait(BOXES.channelMs);
  assert.ok(a.core);
  t.open(b, box);
  assert.equal(t.lastCode(), "BOX_CONSUMED");
  assert.equal(b.core, undefined);
  assert.equal(t.log.length, 1);
});

test("B3: a bonded player gets energy from special boxes and never a second core", () => {
  const t = setup(), a = t.add("a", 0, "FEEDBACK");
  const core = a.core;
  t.open(a, t.boxAt("DORMANT", 0));
  assert.equal(t.lastCode(), "ALREADY_BONDED");
  t.open(a, t.boxAt("UNSTABLE", 0));
  t.wait(BOXES.channelMs);
  assert.equal(core!.evolutionEnergy, 20);
  t.open(a, t.boxAt("SIGNAL", 0));
  t.wait(BOXES.channelMs);
  assert.equal(core!.evolutionEnergy, 50);
  assert.equal(a.core, core);
  assert.equal(t.log.length, 0);
});

test("B4: at 2:00 living players without a core get a personal one that nobody else can open", () => {
  const t = setup(), a = t.add("a", 0), b = t.add("b", 1), bonded = t.add("c", 2, "XLR8"), dead = t.add("d", 3);
  dead.setAlive(false);
  t.wait(BOXES.personalCoreAtMs - 1);
  assert.equal(a.own.personalBoxId, "");
  t.wait(1);
  const id = a.own.personalBoxId;
  assert.ok(id && b.own.personalBoxId && id !== b.own.personalBoxId);
  assert.deepEqual([bonded.own.personalBoxId, dead.own.personalBoxId], ["", ""]);
  const away = Math.hypot(a.own.personalBoxX, a.own.personalBoxZ - 20);
  assert.ok(away <= 40 && away >= 8, `${away} m away`);
  assert.equal(t.state.boxes.size, 0, "personal cores are not in the shared list");

  t.wait(5_000);
  assert.equal(a.own.personalBoxId, id, "stays until taken");
  Object.assign(b.avatar, { x: a.own.personalBoxX, z: a.own.personalBoxZ });
  t.open(b, id);
  assert.equal(t.lastCode(), "INVALID_TARGET");
  Object.assign(a.avatar, { x: a.own.personalBoxX, z: a.own.personalBoxZ });
  t.open(a, id);
  t.wait(BOXES.channelMs);
  assert.ok(a.core);
  assert.equal(a.own.personalBoxId, "");
  assert.equal(t.log[0].tableUsed, "DORMANT");
});

test("B6: moving over 1 m, dying or being interrupted cancels and leaves the box", () => {
  for (const [name, act] of Object.entries({
    moving: (t: any, a: any) => { a.avatar.x += 1.1; },
    cancel: (t: any, a: any) => t.cores.cancel(a), // the room calls this on firing, damage and disconnects
    dying: (t: any, a: any) => a.setAlive(false),
  })) {
    const t = setup(), a = t.add("a", 0), box = t.boxAt("DORMANT", 0);
    t.open(a, box);
    t.wait(500);
    act(t, a);
    t.wait(500);
    t.wait(1_000);
    assert.equal(a.core, undefined, name);
    assert.equal(a.avatar.channelEndsAt, 0, name);
    assert.ok(t.state.boxes.has(box), name);
  }
  const t = setup(), a = t.add("a", 0);
  t.open(a, t.boxAt("DORMANT", 0));
  a.avatar.x += 0.9;
  t.wait(BOXES.channelMs);
  assert.ok(a.core, "a small step is fine");
});

test("bad requests, distance and business are refused", () => {
  const t = setup(), a = t.add("a", 0), box = t.boxAt("DORMANT", 0), far = t.boxAt("DORMANT", 5);
  for (const raw of [null, {}, { requestId: "x" }, { requestId: "x", boxId: 5 }]) {
    t.cores.open(a, raw);
    assert.equal(t.lastCode(), "BAD_REQUEST");
  }
  for (const id of ["", "nope", "__proto__"]) { t.open(a, id); assert.equal(t.lastCode(), "INVALID_TARGET"); }
  t.open(a, far);
  assert.equal(t.lastCode(), "OUT_OF_RANGE");
  t.open(a, box);
  t.open(a, far);
  assert.equal(t.lastCode(), "OUT_OF_RANGE");
  t.open(a, box);
  assert.equal(t.lastCode(), "BUSY");
  a.setAlive(false);
  t.open(a, box);
  assert.equal(t.lastCode(), "NOT_ALIVE");
});

test("reveals reach neighbours; Legendary and Mythic also announce rarity alone to the lobby", () => {
  const t = setup({ roll: () => ({ tableUsed: "DORMANT", rawRarityRoll: 0, rawPowerRoll: 0, rarity: "LEGENDARY", powerId: "XLR8" }) });
  const a = t.add("a", 0);
  t.add("near", 5);
  t.add("far", 0).avatar.z = -45;
  t.open(a, t.boxAt("DORMANT", 0));
  t.wait(BOXES.channelMs);
  const types = (to: string) => t.sent.filter((m) => m.to === to).map((m) => m.type);
  assert.deepEqual(types("near"), ["alien:core:revealed", "alien:core:surgeFeed"]);
  assert.deepEqual(types("far"), ["alien:core:surgeFeed"]);
  assert.deepEqual(t.sent.find((m) => m.to === "far")!.payload, { rarity: "LEGENDARY" });
  t.abilities.use(a, { requestId: "z", aim: { x: 1, y: 0, z: 0 } });
  assert.equal(t.lastCode(), "BUSY", "no abilities during the reveal");
});

test("box layout: 8 + 2 on open ground, spaced out, away from spawns; Signal arrives once at 5:00", () => {
  for (let i = 0; i < 40; i++) {
    const t = setup({ rng: seeded(`layout${i}`) });
    t.cores.spawnRoundOneBoxes();
    const boxes = [...t.state.boxes.values()];
    assert.equal(boxes.filter((b) => b.kind === "DORMANT").length, 8);
    assert.equal(boxes.filter((b) => b.kind === "UNSTABLE").length, 2);
    boxes.forEach((b, j) => {
      assert.ok(Math.max(Math.abs(b.x), Math.abs(b.z)) < ARENA_HALF);
      assert.ok(!OBSTACLES.some((o) => Math.abs(b.x - o.x) < o.w / 2 + 1 && Math.abs(b.z - o.z) < o.d / 2 + 1));
      for (const o of boxes.slice(j + 1)) assert.ok(Math.hypot(b.x - o.x, b.z - o.z) > BOXES.minSpacing * 0.8);
      for (const p of SPAWN_POINTS) assert.ok(Math.hypot(b.x - p.x, b.z - p.z) > BOXES.minFromSpawns * 0.8);
    });
    t.wait(BOXES.signalAtMs);
    t.wait(10_000);
    assert.equal([...t.state.boxes.values()].filter((b) => b.kind === "SIGNAL").length, 1);
  }
});
