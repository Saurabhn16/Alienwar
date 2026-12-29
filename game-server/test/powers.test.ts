import assert from "node:assert/strict";
import { test } from "node:test";
import { CRYSTALON_LANCE, GHOSTFREAK, DIAMONDHEAD, XLR8 } from "../src/systems/alien/AlienBalanceConfig";
import { AlienCounterplayService } from "../src/systems/alien/AlienCounterplayService";
import { BLASTER } from "../src/systems/combat/CombatConfig";
import { createWorld, IDLE, TICK } from "./world";

const LEVELS = [1, 2, 3] as const;
const close = (a: number, b: number, by: number, what?: string) => assert.ok(Math.abs(a - b) <= by, `${what ?? "value"}: ${a} vs ${b}`);

test("A4 Ghostfreak: fades after the windup, never fully, for the configured time", () => {
  for (const level of LEVELS) {
    const cfg = GHOSTFREAK.levels[level], w = createWorld(), a = w.add("a", 0, "GHOSTFREAK", level);
    w.cast(a);
    w.run(GHOSTFREAK.windupMs - 50);
    assert.equal(a.avatar.opacity, 100);
    w.run(100);
    assert.equal(a.avatar.opacity, cfg.opacityPct);
    assert.ok(cfg.opacityPct > 0);
    w.run(cfg.durationMs - 150);
    assert.equal(a.avatar.opacity, cfg.opacityPct);
    w.run(150);
    assert.equal(a.avatar.opacity, 100);
    close(a.core!.cooldownEndsAt, 1_000_000 + GHOSTFREAK.windupMs + cfg.cooldownMs, TICK);
  }
});

test("Ghostfreak: firing, sprinting, being hit and dying each end the cloak; walking does not", () => {
  const breakers: Record<string, (w: ReturnType<typeof createWorld>, a: any) => void> = {
    firing: (w, a) => w.combat.fire(a, { x: 1, y: 0, z: 0 }),
    sprinting: (w, a) => w.run(TICK, new Map([[a, { ...IDLE, mx: 1, sprint: true }]])),
    hit: (w, a) => w.combat.damage(a, 1),
    dying: (w, a) => w.combat.damage(a, 1_000),
  };
  for (const [name, act] of Object.entries(breakers)) {
    const w = createWorld(), a = w.add("a", 0, "GHOSTFREAK");
    w.cast(a);
    w.run(500, new Map([[a, { ...IDLE, mx: 1 }]]));
    assert.equal(a.avatar.opacity, 30, "walking keeps the cloak");
    act(w, a);
    assert.equal(a.avatar.opacity, 100, name);
  }
});

test("Ghostfreak passive: crouching is twice as quiet, and the cloak quietens further", () => {
  const w = createWorld(), ghost = w.add("g", 0, "GHOSTFREAK"), other = w.add("o", 5);
  const crouch = new Map([[ghost, { ...IDLE, crouch: true }], [other, { ...IDLE, crouch: true }]]);
  w.run(TICK, crouch);
  assert.deepEqual([ghost.avatar.noise, other.avatar.noise], [25, 50]);
  w.cast(ghost);
  w.run(500, crouch);
  assert.equal(ghost.avatar.noise, 10);
});

test("A4 XLR8: dashes the exact distance, then control returns", () => {
  for (const level of LEVELS) {
    const w = createWorld(), a = w.add("a", 2, "XLR8", level);
    w.cast(a, { x: 1, y: 5, z: 0 });
    w.run(XLR8.windupMs - 50);
    assert.equal(a.avatar.x, 2);
    w.run(600);
    close(a.avatar.x, 2 + XLR8.levels[level].distance, 1e-6, `level ${level}`);
    assert.equal(a.dash, undefined);
  }
});

test("XLR8: walls stop the dash, straight-up aims are refused, and aim suffers until 0.4 s after", () => {
  const w = createWorld(), a = w.add("a", 0, "XLR8");
  a.avatar.z = -8;
  w.cast(a, { x: 0, y: 0, z: -1 });
  w.run(800);
  close(a.avatar.z, -9.1, 1e-6, "stopped by the wall");
  const b = w.add("b", 5, "XLR8");
  w.cast(b, { x: 0, y: 1, z: 0 });
  assert.equal(w.lastCode(), "INVALID_TARGET");
  w.cast(b);
  w.run(200);
  close(b.spreadUntil - w.now(), 750, 2 * TICK);
  assert.equal(b.spreadScale, 3);
});

test("C3 XLR8 level 3: two charges that recharge on their own timers", () => {
  const w = createWorld(), a = w.add("a", 0, "XLR8", 3);
  w.run(TICK);
  assert.equal(a.core!.charges, 2);
  w.cast(a);
  w.run(200);
  w.cast(a);
  assert.equal(w.lastCode(), "BUSY", "cannot overlap dashes");
  w.run(5_000);
  w.cast(a);
  w.run(600);
  assert.equal(a.core!.charges, 0);
  w.cast(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
  w.run(25_000 - 5_600);
  assert.equal(a.core!.charges, 1, "first charge is back 25 s after its own use");
  w.run(5_300);
  assert.equal(a.core!.charges, 2);
});

test("A4 Diamondhead: wall size, position, strength and lifetime match config", () => {
  for (const level of LEVELS) {
    const cfg = DIAMONDHEAD.levels[level], w = createWorld(), a = w.add("a", 0, "DIAMONDHEAD", level);
    w.cast(a);
    w.run(DIAMONDHEAD.windupMs - 50);
    assert.equal(w.state.barriers.size, 0);
    w.run(100);
    const [wall] = w.state.barriers.values();
    assert.deepEqual([wall.width, wall.height, wall.health], [cfg.width, 2.2, cfg.health]);
    close(wall.x, 1.5, 1e-9);
    w.run(cfg.durationMs - 150);
    assert.equal(w.state.barriers.size, 1);
    w.run(200);
    assert.equal(w.state.barriers.size, 0);
  }
});

test("Diamondhead: the wall stops shots from both sides, can be flanked, and breaks", () => {
  const w = createWorld(), a = w.add("a", 5, "DIAMONDHEAD"), enemy = w.add("e", 12);
  const shoot = (from: any, aim: any) => { w.pass(200); from.own.ammo = 24; w.combat.fire(from, aim); };
  w.cast(a);
  w.run(450);
  const [wall] = w.state.barriers.values();
  shoot(enemy, { x: -1, y: 0, z: 0 });
  shoot(a, { x: 1, y: 0, z: 0 }); // his own lance does not pass either
  w.run(100);
  assert.equal(wall.health, 150 - BLASTER.damage - CRYSTALON_LANCE.damage);
  assert.deepEqual([a.own.shield, enemy.own.shield], [50, 50]);
  enemy.avatar.x = 5;
  enemy.avatar.z = 26;
  shoot(enemy, { x: 0, y: 0, z: -1 });
  assert.equal(a.own.shield, 50 - BLASTER.damage, "flanked");
  enemy.avatar.x = 12;
  enemy.avatar.z = 20;
  for (let i = 0; i < 7; i++) shoot(enemy, { x: -1, y: 0, z: 0 });
  assert.equal(w.state.barriers.size, 0);
});

test("Diamondhead passive: after 8 calm seconds, 3 shield a second up to 25; combat resets it", () => {
  const w = createWorld(), a = w.add("a", 0, "DIAMONDHEAD"), other = w.add("o", 5);
  w.combat.damage(a, 50);
  w.combat.damage(other, 50);
  w.run(7_900);
  assert.equal(a.own.shield, 0);
  w.run(2_100);
  close(a.own.shield, 6, 0.3);
  w.run(20_000);
  close(a.own.shield, 25, 1e-6);
  assert.equal(other.own.shield, 0);
  w.combat.damage(a, 1);
  w.run(30_000);
  close(a.own.shield, 49, 1e-6);
});

test("Feedback passive: a reload soon after a hit is 10% faster", () => {
  const w = createWorld(), a = w.add("a", 0, "FEEDBACK");
  w.add("target", 5);
  w.combat.fire(a, { x: 1, y: 0, z: 0 });
  w.combat.reload(a);
  assert.equal(a.own.reloadEndsAt - w.now(), 1_620);
  w.run(4_000);
  w.combat.fire(a, { x: -1, y: 0, z: 0 });
  w.combat.reload(a);
  assert.equal(a.own.reloadEndsAt - w.now(), 1_800);
});

test("A5: overlapping slows use the strongest only and never pass 40%", () => {
  const w = createWorld(), a = w.add("a", 0), effects = new AlienCounterplayService(), t = w.now();
  assert.ok(effects.slow(a, 20, 5_000, t));
  assert.equal(effects.slow(a, 15, 9_000, t), false, "a weaker slow cannot extend it");
  assert.ok(effects.slow(a, 35, 1_000, t));
  assert.equal(a.slowPct(t), 35);
  assert.ok(effects.slow(a, 90, 500, t));
  assert.equal(a.slowPct(t), 40);
  assert.equal(a.slowPct(t + 700), 35);
  assert.equal(a.slowPct(t + 2_000), 20);
  assert.equal(a.slowPct(t + 5_000), 0);
  assert.equal(effects.slow(a, 35, 1_000, t + 7_999), false, "immune for 3 s afterwards");
  assert.ok(effects.slow(a, 35, 1_000, t + 8_000));
});
