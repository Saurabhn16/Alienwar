import assert from "node:assert/strict";
import { test } from "node:test";
import { CANNONBOLT, TESTUDON_LEAP as L, TESTUDON_PASSIVE as P, TESTUDON_RAM as R, TESTUDON_ROLL as ROLL } from "../src/systems/alien/AlienBalanceConfig";
import { createWorld, IDLE, TICK } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;
const near = (a: number, b: number, off: number) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`);
const one = CANNONBOLT.levels[1];

test("Roll: goes on by itself at full speed, then uncurls", () => {
  const w = createWorld(), a = w.add("a", 1, "CANNONBOLT");
  w.cast(a);
  w.run(CANNONBOLT.windupMs + TICK);
  assert.ok(a.avatar.rolling);
  const from = a.avatar.x;
  w.run(1_000);
  near(a.avatar.x - from, one.speed * P.speedScale, 0.4);
  w.run(one.durationMs);
  assert.equal(a.avatar.rolling, false);
  assert.equal(a.roll, undefined);
});

test("Roll: turns only so fast, and comes back off a wall", () => {
  const w = createWorld(), a = w.add("a", 5, "CANNONBOLT"), back = new Map([[a, { ...IDLE, mx: -1 }]]);
  w.cast(a);
  w.run(CANNONBOLT.windupMs + TICK);
  w.run(500, back);
  assert.ok(a.roll!.dx > 0.3, "still going the first way");
  w.run(1_200, back);
  assert.ok(a.roll!.dx < 0);
  const v = createWorld(), b = v.add("b", 6, "CANNONBOLT");
  b.avatar.z = 4; // the house at 12, 4 begins at x = 9
  v.cast(b);
  v.run(CANNONBOLT.windupMs + 700);
  assert.ok(b.roll!.dx < 0);
  assert.ok(v.sent.some((m) => m.type === "combat:punch" && m.payload.barrier));
});

test("Roll: runs people over once at a time, throws them aside, and breaks a crystal wall", () => {
  const w = createWorld(), a = w.add("a", 2, "CANNONBOLT"), b = w.add("b", 6);
  b.avatar.z = 20.5;
  w.cast(a);
  w.run(CANNONBOLT.windupMs + 900);
  assert.equal(total(b), 150 - one.damage);
  assert.ok(b.avatar.z > 21.5, "aside");
  const v = createWorld(), c = v.add("c", 2, "CANNONBOLT");
  v.world.addBarrier({ x: 6, z: 20, yaw: Math.PI / 2, width: 3, height: 2.2, health: ROLL.barrierDamage, endsAt: v.now() + 60_000 });
  v.cast(c);
  v.run(CANNONBOLT.windupMs + 900);
  assert.equal(v.state.barriers.size, 0);
});

test("Roll: the shell takes most of the damage, crouching uncurls, and nothing else can be done meanwhile", () => {
  const w = createWorld(), a = w.add("a", 2, "CANNONBOLT");
  w.combat.damage(a, 20);
  near(150 - total(a), 20 * P.damageScale, 1e-6);
  w.cast(a);
  w.run(CANNONBOLT.windupMs + TICK);
  const before = total(a);
  w.combat.damage(a, 20);
  near(before - total(a), 20 * ROLL.damageScale, 1e-6);
  w.strike(a);
  assert.equal(w.lastCode(), "BUSY");
  w.leap(a);
  assert.equal(w.lastCode(), "BUSY");
  w.run(TICK * 2, new Map([[a, { ...IDLE, crouch: true }]]));
  assert.equal(a.avatar.rolling, false);
  w.combat.damage(a, 1_000);
  assert.equal(a.alive, false);
});

test("Leap: crashes down on whoever stands there, but not on someone in the air", () => {
  const w = createWorld(), a = w.add("a", 2, "CANNONBOLT"), b = w.add("b", 11), c = w.add("c", 9), out = w.add("out", 16);
  c.avatar.z = 18;
  w.leap(a);
  w.run(L.windupMs + 500);
  assert.ok(a.avatar.y > 1.5);
  assert.equal(total(b), 150);
  for (let i = 0; i < 20 && a.avatar.y > 0.4; i++) w.run(TICK);
  c.avatar.y = 0.6;
  c.rise = 4;
  w.run(200);
  assert.equal(a.avatar.y, 0);
  near(a.avatar.x, 2 + (L.speed * 2 * L.rise) / 14, 0.6);
  assert.deepEqual([b, c, out].map((t) => 150 - total(t)), [L.damage, 0, 0]);
  assert.ok(b.avatar.x > 11.5);
  w.leap(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
});

test("Ram: hurts and shoves; Testudon himself is hard to shove; the gun is gone", () => {
  const w = createWorld(), a = w.add("a", 5, "CANNONBOLT"), b = w.add("b", 7);
  w.combat.fire(a, { x: 1, y: 0, z: 0 });
  assert.equal(w.sent.filter((m) => m.type === "combat:shot").length, 0);
  w.strike(a);
  w.run(R.windupMs + R.pushMs + 100);
  assert.equal(total(b), 150 - R.damage);
  near(b.avatar.x - 7, R.push, 0.1);
  const v = createWorld(), c = v.add("c", 5, "CANNONBOLT"), d = v.add("d", 7, "CANNONBOLT");
  v.strike(c);
  v.run(R.windupMs + R.pushMs + 100);
  near(d.avatar.x - 7, R.push * P.pushScale, 0.1);
});

test("Eliminated in the middle of a leap or a roll, nothing of it is left", () => {
  for (const begin of ["leap", "cast"] as const) {
    const w = createWorld(), a = w.add("a", 2, "CANNONBOLT");
    w[begin](a);
    w.run(650);
    w.combat.damage(a, 2_000);
    assert.equal(a.leap, undefined);
    assert.equal(a.roll, undefined);
    assert.equal(a.avatar.rolling, false);
  }
});
