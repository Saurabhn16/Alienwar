import assert from "node:assert/strict";
import { test } from "node:test";
import { BASALTOR_SHARDS as S, CRYSTALON_LANCE as L, DIAMONDHEAD } from "../src/systems/alien/AlienBalanceConfig";
import { BLASTER } from "../src/systems/combat/CombatConfig";
import { createWorld } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;
const ahead = { x: 1, y: 0, z: 0 };

test("Lance: flies, hits hard, keeps its own slow rate and uses up three rounds", () => {
  const w = createWorld(), a = w.add("a", 5, "DIAMONDHEAD"), b = w.add("b", 25);
  w.combat.fire(a, ahead);
  assert.equal(total(b), 150, "still in the air");
  w.run(L.intervalMs - 60);
  w.combat.fire(a, ahead);
  assert.equal(a.own.ammo, BLASTER.magazine - L.heat, "too soon for another");
  w.run(600);
  assert.equal(total(b), 150 - L.damage);
  assert.equal(w.sent.filter((m) => m.type === "combat:throw" && m.to === "b").length, 1);
  assert.equal(w.sent.find((m) => m.type === "combat:shard" && m.to === "b")!.payload.victimId, "avatar-b");
});

test("Lance: outflies the fan, and each keeps its own damage and speed", () => {
  const w = createWorld(), a = w.add("a", 0, "DIAMONDHEAD"), far = w.add("far", 27);
  w.throwShards(a);
  w.run(S.windupMs + 1_200);
  assert.equal(total(far), 150, "beyond the fan's range");
  assert.equal(w.sent.filter((m) => m.type === "combat:heave" && m.to === "far").length, 1, "others can see it coming");
  w.combat.fire(a, ahead);
  w.run(800);
  assert.equal(total(far), 150 - L.damage);
});

test("Lance: none while the wall is being raised, and other walls take its full damage", () => {
  const w = createWorld(), a = w.add("a", 5, "DIAMONDHEAD"), d = w.add("d", 14, "DIAMONDHEAD");
  w.cast(d, { x: -1, y: 0, z: 0 });
  w.combat.fire(d, { x: -1, y: 0, z: 0 });
  assert.equal(w.state.shards.size, 0);
  w.run(DIAMONDHEAD.windupMs + 50);
  const before = [...w.state.barriers.values()][0].health;
  w.combat.fire(a, ahead);
  w.run(600);
  assert.equal([...w.state.barriers.values()][0].health, before - L.damage);
  assert.equal(total(d), 150);
});
