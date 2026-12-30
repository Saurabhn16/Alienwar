import assert from "node:assert/strict";
import { test } from "node:test";
import { BASALTOR_SHARDS as S, DIAMONDHEAD } from "../src/systems/alien/AlienBalanceConfig";
import { createWorld, TICK } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;

test("Shards: the configured number fly after the windup, and all hit a target close by", () => {
  for (const level of [1, 2, 3] as const) {
    const w = createWorld(), a = w.add("a", 5, "DIAMONDHEAD", level), b = w.add("b", 8);
    w.throwShards(a);
    w.run(S.windupMs - 50);
    assert.equal(w.state.shards.size, 0);
    assert.ok(a.avatar.windupEndsAt > 0, "others can see it coming");
    w.run(100);
    assert.equal(w.state.shards.size, S.count[level]);
    assert.equal(a.avatar.windupEndsAt, 0);
    w.run(500);
    assert.equal(w.state.shards.size, 0);
    assert.equal(150 - total(b), S.count[level] * S.damage, `level ${level}`);
    assert.equal(total(a), 150);
  }
});

test("Shards: the fan spreads, so only the middle one reaches a distant target, and none passes the range", () => {
  const w = createWorld(), a = w.add("a", 2, "DIAMONDHEAD"), b = w.add("b", 16);
  w.throwShards(a);
  w.run(1_500);
  assert.equal(150 - total(b), S.damage);
  const v = createWorld(), c = v.add("c", 2, "DIAMONDHEAD"), far = v.add("far", 2 + S.range + 0.6);
  v.throwShards(c);
  v.run(1_500);
  assert.equal(total(far), 150);
  assert.equal(v.state.shards.size, 0);
});

test("Shards: building walls and barriers stop them, and barriers take the damage", () => {
  const w = createWorld(), a = w.add("a", 0, "DIAMONDHEAD"), behind = w.add("b", 0);
  a.avatar.z = -7;
  behind.avatar.z = -11.5;
  w.throwShards(a, { x: 0, y: 0, z: -1 });
  w.run(1_000);
  assert.equal(total(behind), 150);
  const v = createWorld(), t = v.add("t", 12, "DIAMONDHEAD"), d = v.add("d", 5, "DIAMONDHEAD");
  v.cast(d);
  v.run(DIAMONDHEAD.windupMs + 50);
  v.throwShards(t, { x: -1, y: 0, z: 0 });
  v.run(1_000);
  assert.equal([...v.state.barriers.values()][0].health, 150 - 3 * S.damage);
  assert.equal(total(d), 150);
});

test("Shards: own cooldown, apart from the wall's, and the two never overlap", () => {
  const w = createWorld(), a = w.add("a", 5, "DIAMONDHEAD");
  w.throwShards(a);
  w.cast(a);
  assert.equal(w.lastCode(), "BUSY", "no wall mid-throw");
  w.run(S.windupMs + 50);
  w.throwShards(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
  w.sent.length = 0;
  w.cast(a);
  assert.equal(w.lastCode(), undefined, "the wall is still ready");
  w.throwShards(a);
  assert.equal(w.lastCode(), "BUSY", "no throw mid-wall");
  w.run(S.cooldownMs + TICK);
  w.sent.length = 0;
  w.throwShards(a);
  assert.equal(w.lastCode(), undefined);
});

test("Shards: only a living Basaltor can throw, and dying drops the throw", () => {
  const w = createWorld(), other = w.add("o", 5, "FEEDBACK"), a = w.add("a", 20, "DIAMONDHEAD");
  w.throwShards(other);
  assert.equal(w.lastCode(), "NO_CORE");
  w.throwShards(a);
  w.combat.damage(a, 1_000);
  w.run(1_000);
  assert.equal(w.state.shards.size, 0);
  assert.equal(a.avatar.windupEndsAt, 0);
  assert.equal(a.own.shardsReadyAt, 0);
  w.throwShards(a);
  assert.equal(w.lastCode(), "NOT_ALIVE");
});

test("Shards: throwing restarts the calm that Basaltor's shield regrowth waits for", () => {
  const w = createWorld(), a = w.add("a", 5, "DIAMONDHEAD");
  w.combat.damage(a, 50);
  w.run(7_000);
  w.throwShards(a);
  w.run(7_900);
  assert.equal(a.own.shield, 0);
  w.run(1_000);
  assert.ok(a.own.shield > 0);
});
