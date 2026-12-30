import assert from "node:assert/strict";
import { test } from "node:test";
import { VORAX, VORAX_CLAWS as C, VORAX_GRAB as G, VORAX_PASSIVE as P, VORAX_RAGE as R, VORAX_SLAM as S } from "../src/systems/alien/AlienBalanceConfig";
import { createWorld, IDLE, TICK } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;
const near = (a: number, b: number, off = 1e-6) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`);
/** Facing +x, the way everyone in these tests aims. */
const EAST = { ...IDLE, yaw: -Math.PI / 2 };

test("Claws: strike in front, again and again, and the gun is gone", () => {
  const w = createWorld(), a = w.add("a", 2, "VORAX"), b = w.add("b", 4);
  w.combat.fire(a, { x: 1, y: 0, z: 0 });
  assert.equal(total(b), 150);
  w.strike(a);
  w.run(C.windupMs + TICK);
  assert.equal(total(b), 150 - C.damage);
  w.strike(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
  w.run(C.cooldownMs - C.windupMs);
  w.strike(a);
  w.run(C.windupMs + TICK);
  assert.equal(total(b), 150 - 2 * C.damage);
});

test("Slam: a strike in the air comes down on everyone near who stands on the ground", () => {
  const w = createWorld(), a = w.add("a", 10, "VORAX"), b = w.add("b", 13), c = w.add("c", 7), far = w.add("far", 10 + S.radius + 1);
  const up = new Map([[a, { ...IDLE, jump: true }]]);
  w.run(150, up);
  w.strike(a);
  assert.equal(a.avatar.stance, "PLUNGE");
  assert.equal(total(b), 150);
  w.run(S.hangMs - 100, new Map());
  c.avatar.y = 1.2; // in the air as he lands
  c.rise = 3;
  w.run(330);
  assert.equal(a.avatar.y, 0);
  assert.equal(a.avatar.stance, "");
  assert.equal(total(b), 150 - S.damage);
  assert.equal(total(c), 150);
  assert.equal(total(far), 150);
  assert.ok(b.avatar.x > 13);
  assert.equal(w.sent.filter((m) => m.type === "alien:ability:effect" && m.payload.kind === "RUPTURE" && m.to === "a").length, 1);
});

test("Slam: until it is ready again a strike in the air is an ordinary one", () => {
  const w = createWorld(), a = w.add("a", 10, "VORAX"), up = new Map([[a, { ...IDLE, jump: true }]]);
  w.run(150, up);
  w.strike(a);
  w.run(1_000);
  w.run(150, up);
  w.strike(a);
  assert.equal(a.avatar.stance, "");
  assert.ok(w.sent.some((m) => m.type === "combat:swing"));
});

test("Grab: lifts the nearest enemy, carries them, then hurls them the way he faces", () => {
  const w = createWorld(), a = w.add("a", 2, "VORAX"), b = w.add("b", 4), look = new Map([[a, EAST], [b, { ...IDLE, mx: -1 }]]);
  w.grab(a);
  w.run(G.windupMs + TICK, look);
  assert.equal(a.avatar.stance, "HOLD");
  assert.equal(b.held, a);
  w.run(G.holdMs - 200, look);
  near(b.avatar.x, 2 + G.reach, 0.01);
  near(b.avatar.y, G.lift, 0.01);
  assert.equal(total(b), 150);
  w.strike(a);
  assert.equal(w.lastCode(), "BUSY");
  w.run(200 + TICK, look);
  assert.equal(b.held, undefined);
  assert.equal(a.avatar.stance, "");
  assert.equal(total(b), 150 - G.damage);
  w.run(G.flightMs + 700, new Map([[a, EAST]]));
  near(b.avatar.x, 2 + G.reach + G.distance, 0.8);
  assert.equal(b.avatar.y, 0);
  assert.equal(total(b), 150 - G.damage, "no wall in the way");
});

test("Grab: being thrown against a wall hurts again", () => {
  const w = createWorld(), a = w.add("a", 5, "VORAX"), b = w.add("b", 6.5);
  a.avatar.z = b.avatar.z = 4; // the house at 12, 4 begins at x = 9
  w.grab(a);
  w.run(G.windupMs + G.holdMs + G.flightMs + 200, new Map([[a, EAST]]));
  assert.equal(total(b), 150 - G.damage - G.wallDamage);
});

test("Grab: a miss costs little, and out of reach, behind him or rolling in a shell nobody is caught", () => {
  const w = createWorld(), a = w.add("a", 10, "VORAX"), behind = w.add("b", 8.5), far = w.add("c", 10 + G.range + 0.5), ball = w.add("d", 11.5, "CANNONBOLT");
  ball.roll = { dx: 0, dz: 1, speed: 0, damage: 0, bounced: false, hits: new Map() };
  w.grab(a);
  w.run(G.windupMs + TICK);
  for (const t of [behind, far, ball]) assert.equal(t.held, undefined);
  near(a.own.grabReadyAt - w.now(), G.missCooldownMs, TICK + 1);
});

test("Grab: lets go if either of them is eliminated, and the victim can shoot back", () => {
  const w = createWorld(), a = w.add("a", 2, "VORAX"), b = w.add("b", 4), look = new Map([[a, EAST]]);
  w.grab(a);
  w.run(G.windupMs + 200, look);
  const before = total(a);
  w.combat.fire(b, { x: -1, y: -1.2, z: 0 });
  assert.ok(total(a) < before);
  w.combat.damage(a, 1_000);
  assert.equal(b.held, undefined);
  w.run(800);
  assert.equal(b.avatar.y, 0);
  assert.equal(total(b), 150);
  const v = createWorld(), c = v.add("c", 2, "VORAX"), d = v.add("d", 4);
  v.grab(c);
  v.run(G.windupMs + 200, new Map([[c, EAST]]));
  v.combat.damage(d, 1_000);
  assert.equal(c.avatar.stance, "");
  assert.equal(c.avatar.windupEndsAt, 0);
});

test("Rage: faster and harder strikes, less damage taken, and it ends", () => {
  const w = createWorld(), a = w.add("a", 2, "VORAX"), b = w.add("b", 4), one = VORAX.levels[1];
  w.combat.damage(a, 10);
  near(150 - total(a), 10 * P.damageScale);
  w.cast(a);
  w.run(VORAX.windupMs + TICK);
  assert.ok(a.avatar.raging);
  const before = total(a);
  w.combat.damage(a, 10);
  near(before - total(a), 10 * P.damageScale * R.takenScale);
  near(a.speedScale(w.now()), R.speedScale);
  w.strike(a);
  near(a.own.meleeReadyAt - w.now(), C.cooldownMs * R.hasteScale);
  w.run(C.windupMs + TICK);
  near(total(b), 150 - C.damage * one.damageScale);
  w.run(one.durationMs);
  assert.equal(a.avatar.raging, false);
  assert.equal(a.rage, undefined);
});
