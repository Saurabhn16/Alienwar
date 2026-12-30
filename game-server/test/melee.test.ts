import assert from "node:assert/strict";
import { test } from "node:test";
import { DIAMONDHEAD, TOLLGAR, TOLLGAR_FISTS as F } from "../src/systems/alien/AlienBalanceConfig";
import { createWorld, TICK } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;

test("Fists: land after the windup, on everyone in front and nobody else", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), near = w.add("near", 7), beside = w.add("beside", 6.6), behind = w.add("behind", 3.5), far = w.add("far", 5 + F.range + 0.3);
  beside.avatar.z += 0.6;
  w.strike(a);
  w.run(F.windupMs - 50);
  assert.equal(total(near), 150);
  assert.ok(a.avatar.windupEndsAt > 0, "others can see it coming");
  w.run(100);
  assert.deepEqual([near, beside, behind, far, a].map(total), [150 - F.damage, 150 - F.damage, 150, 150, 150]);
  assert.equal(a.avatar.windupEndsAt, 0);
  assert.equal(w.sent.filter((m) => m.type === "combat:swing" && m.to === "near").length, 1);
  assert.deepEqual(w.sent.find((m) => m.type === "combat:punch" && m.to === "near")!.payload.affected.sort(), ["avatar-beside", "avatar-near"]);
});

test("Fists: cover and barriers protect, and the barrier takes the blow", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), b = w.add("b", 7);
  w.world.hasLineOfSight = () => false;
  w.strike(a);
  w.run(500);
  assert.equal(total(b), 150);
  const v = createWorld(), d = v.add("d", 5, "DIAMONDHEAD"), t = v.add("t", 7, "TOLLGAR");
  v.cast(d);
  v.run(DIAMONDHEAD.windupMs + 50);
  assert.equal(v.state.barriers.size, 1);
  v.strike(t, { x: -1, y: 0, z: 0 });
  v.run(500);
  assert.equal(total(d), 150);
  assert.equal([...v.state.barriers.values()][0].health, 150 - F.damage);
});

test("Fists: have their own rhythm, and never overlap the slam", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), b = w.add("b", 7);
  w.strike(a);
  w.cast(a);
  assert.equal(w.lastCode(), "BUSY", "no slam mid-swing");
  w.run(F.windupMs + 50);
  w.strike(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
  w.run(F.cooldownMs);
  w.sent.length = 0;
  w.cast(a);
  assert.equal(w.lastCode(), undefined);
  w.strike(a);
  assert.equal(w.lastCode(), "BUSY", "no swing mid-slam");
  w.run(TOLLGAR.windupMs + TICK * 2);
  assert.equal(total(b), 150 - F.damage);
});

test("Fists: only a living Tollgar can swing, and dying drops the swing", () => {
  const w = createWorld(), other = w.add("o", 20, "FEEDBACK"), a = w.add("a", 5, "TOLLGAR"), b = w.add("b", 7);
  w.strike(other);
  assert.equal(w.lastCode(), "NO_CORE");
  w.strike(a, { x: 0, y: 1, z: 0 });
  assert.equal(w.lastCode(), "INVALID_TARGET");
  w.strike(a);
  w.combat.damage(a, 1_000);
  w.run(500);
  assert.equal(total(b), 150);
  assert.equal(a.avatar.windupEndsAt, 0);
  w.strike(a);
  assert.equal(w.lastCode(), "NOT_ALIVE");
});

test("Fists: four blows defeat an unhurt opponent, and someone overhead is missed", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), b = w.add("b", 7);
  for (let i = 0; i < 4; i++) { assert.ok(b.alive); w.strike(a); w.run(F.cooldownMs + TICK); }
  assert.ok(!b.alive);
  const v = createWorld(), c = v.add("c", 5, "TOLLGAR"), up = v.add("up", 7);
  v.strike(c);
  v.run(F.windupMs - TICK);
  up.avatar.y = 2;
  up.rise = 1;
  v.run(TICK * 1.5);
  assert.equal(total(up), 150);
});
