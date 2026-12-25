import assert from "node:assert/strict";
import { test } from "node:test";
import { KILNBACK, KILNBACK_FIRE, TOLLGAR } from "../src/systems/alien/AlienBalanceConfig";
import { createWorld, IDLE, TICK } from "./world";

const LEVELS = [1, 2, 3] as const;
const close = (a: number, b: number, by: number, what?: string) => assert.ok(Math.abs(a - b) <= by, `${what ?? "value"}: ${a} vs ${b}`);
const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;

test("Tollgar: throws everyone in range the exact distance, without damage", () => {
  for (const level of LEVELS) {
    const cfg = TOLLGAR.levels[level], w = createWorld(), a = w.add("a", 10, "TOLLGAR", level);
    const near = w.add("near", 13), far = w.add("far", 10 + cfg.radius + 0.1);
    w.cast(a);
    w.run(TOLLGAR.windupMs - 50);
    assert.equal(near.avatar.x, 13);
    w.run(500);
    close(near.avatar.x, 13 + cfg.push, 1e-6, `level ${level}`);
    assert.equal(far.avatar.x, 10 + cfg.radius + 0.1, "out of range");
    assert.equal(a.avatar.x, 10);
    assert.equal(total(near), 150);
    assert.deepEqual(w.sent.find((m) => m.type === "alien:ability:effect")!.payload.affected, ["avatar-near"]);
  }
});

test("Tollgar: jumping avoids the slam, and another Tollgar is thrown 40% less", () => {
  const w = createWorld(), a = w.add("a", 10, "TOLLGAR"), jumper = w.add("j", 13), heavy = w.add("h", 8, "TOLLGAR");
  w.cast(a);
  w.run(TOLLGAR.windupMs - 200);
  w.run(700, new Map([[jumper, { ...IDLE, jump: true }]]));
  assert.equal(jumper.avatar.x, 13);
  close(heavy.avatar.x, 8 - 4 * 0.6, 1e-6);
});

test("Tollgar: walks at 30% speed while winding up, and normally again after it lands or is cut short", () => {
  const w = createWorld(), a = w.add("a", 2, "TOLLGAR"), walk = new Map([[a, { ...IDLE, mx: 1 }]]);
  w.cast(a);
  w.run(500, walk);
  close(a.avatar.x, 2 + 4.5 * 0.5 * 0.3, 1e-6);
  w.run(600);
  assert.equal(a.speedScale(w.now()), 1);
  const b = w.add("b", 20, "TOLLGAR");
  w.cast(b);
  w.combat.damage(b, 1_000);
  assert.equal(b.windupMoveScale, 1);
});

test("Tollgar: only level 3 shatters walls", () => {
  for (const level of LEVELS) {
    const w = createWorld(), a = w.add("a", 10, "TOLLGAR", level), d = w.add("d", 6, "DIAMONDHEAD");
    w.cast(d);
    w.run(500);
    assert.equal(w.state.barriers.size, 1);
    w.cast(a);
    w.run(TOLLGAR.windupMs + 50);
    assert.equal(w.state.barriers.size, level === 3 ? 0 : 1, `level ${level}`);
  }
});

test("Kilnback: a direct hit does the configured damage once, and the ground burns for the configured time", () => {
  for (const level of LEVELS) {
    const cfg = KILNBACK.levels[level], w = createWorld(), a = w.add("a", 2, "KILNBACK", level), b = w.add("b", 8);
    w.cast(a);
    w.run(KILNBACK.windupMs + 20);
    assert.equal(w.state.fireballs.size, 1);
    assert.equal(total(b), 150);
    while (w.state.fireballs.size) w.run(TICK);
    assert.equal(150 - total(b) - cfg.damage, KILNBACK_FIRE.damagePerTick, "blast, then the first burn");
    const [fire] = w.state.fires.values();
    assert.equal(fire.radius, cfg.fireRadius);
    b.avatar.x = 25;
    w.run(cfg.fireMs - 100);
    assert.equal(w.state.fires.size, 1);
    w.run(200);
    assert.equal(w.state.fires.size, 0);
  }
});

test("Kilnback: flies the configured range at 20 m/s and bursts there", () => {
  const w = createWorld(), a = w.add("a", 2, "KILNBACK"), beside = w.add("b", 14);
  beside.avatar.z = 21.5;
  w.cast(a);
  while (!w.state.fireballs.size) w.run(TICK);
  const from = w.now();
  while (w.state.fireballs.size) w.run(TICK);
  close(w.now() - from, 600, 2 * TICK);
  const [fire] = w.state.fires.values();
  close(fire.x, 14, 1e-6);
  assert.ok(total(beside) <= 120, "splash");
});

test("Kilnback: burning hurts 5 a second, never the caster, less another Kilnback, and jumping clears it", () => {
  const w = createWorld(), a = w.add("a", 13, "KILNBACK"), b = w.add("b", 26), k = w.add("k", 26, "KILNBACK");
  w.cast(a, { x: 0.02, y: -1, z: 0 });
  while (!w.state.fires.size) w.run(TICK);
  assert.equal(total(a), 150);
  b.avatar.x = k.avatar.x = a.avatar.x;
  w.run(990);
  close(150 - total(b), 5, 1e-6);
  close(150 - total(k), 3.5, 1e-6);
  assert.equal(total(a), 150);
  b.avatar.y = 0.5;
  b.rise = 0;
  const before = total(b);
  w.run(TICK);
  assert.equal(total(b), before);
});

test("Kilnback: walls stop both the ball and the splash; barriers take the damage", () => {
  const w = createWorld(), a = w.add("a", 0, "KILNBACK"), behind = w.add("b", 0);
  a.avatar.z = -5;
  behind.avatar.z = -11;
  w.cast(a, { x: 0, y: 0, z: -1 });
  w.run(1_500);
  assert.equal(total(behind), 150, "behind a building wall");
  const v = createWorld(), k = v.add("k", 14, "KILNBACK"), d = v.add("d", 5, "DIAMONDHEAD");
  v.cast(d);
  v.run(450);
  v.cast(k, { x: -1, y: 0, z: 0 });
  v.run(1_200);
  const [wall] = v.state.barriers.values();
  assert.equal(wall.health, 120);
  assert.equal(total(d), 150);
});

test("Kilnback: the blast ends a cloak", () => {
  const w = createWorld(), a = w.add("a", 2, "KILNBACK"), g = w.add("g", 9, "GHOSTFREAK");
  w.cast(g);
  w.run(450);
  assert.equal(g.avatar.opacity, 30);
  w.cast(a);
  w.run(1_100);
  assert.equal(g.avatar.opacity, 100);
});
