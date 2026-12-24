import { ALIEN_IDS, ALIENS, ARENA_HALF, OBSTACLES, type AlienPowerId } from "@last16/shared";
import { useEffect, useState } from "react";
import { TouchControls, useTouch } from "./TouchControls";
import { RARITY_COLORS, rarityLabel, REVEAL_NAME_AFTER_MS, type Game, type Reveal } from "./game";

/** Dormant boxes show on the map only this close; the others are always marked. */
const DORMANT_MARKER_RANGE = 30;
const BOX_NAMES = { DORMANT: "Dormant Core", UNSTABLE: "Unstable Core", SIGNAL: "Signal Core" } as const;

export function Hud({ game, onPlayAgain }: { game: Game; onPlayAgain: () => void }) {
  const touch = useTouch();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 50);
    return () => clearInterval(id);
  }, []);

  const me = game.me, player = game.player;
  if (!me || !player) return null;
  const now = game.serverNow(), { core, own } = player;
  const alive = [...game.room.state.players.values()].filter((p) => p.alive).length;
  const elapsed = Math.max(0, Math.floor((now - game.room.state.roundStartedAt) / 1000));
  const reveal = game.reveals.get(game.avatarId);
  const box = game.nearbyBox();
  const opening = me.channelEndsAt > now;

  return (
    <div className={touch ? "hud on-touch" : "hud"}>
      {touch && <TouchControls game={game} />}
      <div className="top"><b>{alive}</b> players remaining · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</div>
      <Minimap game={game} jammed={me.jammedUntil > now} />
      {me.alive && !reveal && <div className={`crosshair ${performance.now() - game.hitAt < 120 ? "hit" : ""}`} />}
      {game.currentNotice() && <div className="notice" role="status">{game.currentNotice()}</div>}
      {!me.alive && <div className="dead">ELIMINATED<br /><button onClick={onPlayAgain}>Play again</button></div>}
      {reveal && <RevealCard reveal={reveal} />}

      {opening && <div className="prompt"><div className="bar"><i style={{ width: `${100 - (me.channelEndsAt - now) / 10}%` }} /></div>Opening… hold still</div>}
      {box && !opening && !reveal && (
        <div className="prompt">{!touch && <kbd>E</kbd>} {core ? "Drain for energy" : "Open"}: {box.personal ? "your personal core" : BOX_NAMES[box.kind]}</div>
      )}
      {!box && !core && own.personalBoxId && !reveal && <div className="prompt">Your personal core has landed. Follow the pale beam.</div>}

      <div className="vitals">
        <Meter label="Shield" value={own.shield} max={50} color="#5fb4ff" />
        <Meter label="Health" value={own.health} max={100} color="#6fe08f" />
      </div>
      {me.slowedUntil > now && <div className="slowed">Slowed</div>}
      <div className="loadout">
        <div className="ammo">{own.reloadEndsAt > 0 ? "Reloading" : <><b>{own.ammo}</b> / 24</>}</div>
        <Ability game={game} revealing={!!reveal} />
      </div>
      <div className="help">WASD move · Shift sprint · C crouch · click fire · R reload · Q alien power · E open · Esc frees the mouse</div>
      {game.debug && <Debug game={game} />}
    </div>
  );
}

function Meter({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="meter">
      <span>{label}</span>
      <div className="bar"><i style={{ width: `${(100 * value) / max}%`, background: color }} /></div>
      <b>{Math.ceil(value)}</b>
    </div>
  );
}

function Ability({ game, revealing }: { game: Game; revealing: boolean }) {
  const me = game.me!, core = game.player!.core, now = game.serverNow();
  if (!core || revealing) return <div className="ability"><kbd>Q</kbd><div><strong>No alien yet</strong><span>Find a core to awaken one</span></div></div>;
  const alien = ALIENS[core.powerId as AlienPowerId];
  const wait = Math.ceil(Math.max(0, core.cooldownEndsAt - now) / 1000);
  const status = !me.alive ? "Offline" : me.windupEndsAt > now ? "Charging" : core.charges > 0 ? "Ready" : `${wait}s`;
  return (
    <div className="ability" style={status === "Ready" ? { borderColor: RARITY_COLORS[alien.rarity] } : undefined}>
      <kbd>Q</kbd>
      <div>
        <strong>{alien.name}</strong>
        <span><span style={{ color: RARITY_COLORS[alien.rarity] }}>{rarityLabel(alien.rarity)}</span> · Level {core.level} · {core.evolutionEnergy} energy</span>
      </div>
      <em>{status}{core.charges > 1 && ` ×${core.charges}`}</em>
    </div>
  );
}

function RevealCard({ reveal }: { reveal: Reveal }) {
  const alien = ALIENS[reveal.powerId], color = RARITY_COLORS[reveal.rarity];
  const named = performance.now() - reveal.startedAt >= REVEAL_NAME_AFTER_MS;
  return (
    <div className="reveal" role="status" style={{ color }}>
      <div>{rarityLabel(reveal.rarity)} core</div>
      {named && <><strong>{alien.name}</strong><p>{alien.summary}</p></>}
    </div>
  );
}

function Debug({ game }: { game: Game }) {
  const me = game.me!, core = game.player!.core;
  const go = (spot?: { x: number; z: number }, gap = 0) => spot && game.debugSend("teleport", { x: spot.x + gap, z: spot.z });
  const nearest = <T extends { x: number; z: number }>(list: T[]) =>
    [...list].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
  const others = [...game.room.state.avatars.entries()].filter(([id, a]) => id !== game.avatarId && a.alive).map(([, a]) => a);
  return (
    <details className="debug" open={!matchMedia("(pointer: coarse)").matches}>
      <summary>Debug</summary>
      <div className="row">{ALIEN_IDS.map((id) => (
        <button key={id} aria-pressed={core?.powerId === id} onClick={() => game.debugSend("grantCore", { powerId: id })}>{ALIENS[id].name}</button>
      ))}</div>
      <div className="row">
        {([1, 2, 3] as const).map((l) => <button key={l} disabled={!core} aria-pressed={core?.level === l} onClick={() => game.setLevel(l)}>Level {l}</button>)}
        <button disabled={!core} onClick={() => game.debugSend("grantCore")}>Remove alien</button>
      </div>
      <button disabled={!core} onClick={() => game.debugSend("resetCooldown")}>Reset cooldown</button>
      <button onClick={() => go(nearest(game.boxes().filter((b) => !core || b.kind !== "DORMANT")))}>Go to nearest box</button>
      <button disabled={!others.length} onClick={() => go(nearest(others), 4)}>Go to nearest player</button>
      <button onClick={() => game.debugSend("spawnDummy")}>Spawn dummy</button>
      <button onClick={() => game.debugSend("spawnSignal")}>Spawn Signal box</button>
      <button onClick={() => game.debugSend("skipTime", { ms: 60_000 })}>Skip 1 minute</button>
      <button onClick={() => game.debugSend(me.alive ? "kill" : "respawn")}>{me.alive ? "Eliminate me" : "Respawn"}</button>
    </details>
  );
}

function Minimap({ game, jammed }: { game: Game; jammed: boolean }) {
  const size = ARENA_HALF * 2, me = game.me!;
  if (jammed) return <div className="map jammed" role="img" aria-label="Minimap jammed"><span>NO SIGNAL</span></div>;
  const boxes = game.boxes().filter((b) => b.kind !== "DORMANT" || b.personal || Math.hypot(b.x - me.x, b.z - me.z) <= DORMANT_MARKER_RANGE);
  return (
    <svg className="map" viewBox={`${-ARENA_HALF} ${-ARENA_HALF} ${size} ${size}`} aria-label="Minimap">
      {OBSTACLES.map((o, i) => <rect key={i} x={o.x - o.w / 2} y={o.z - o.d / 2} width={o.w} height={o.d} fill="#56658a" />)}
      {boxes.map((b) => (
        <rect key={b.id} x={-1.8} y={-1.8} width={3.6} height={3.6} transform={`translate(${b.x} ${b.z}) rotate(45)`}
          fill={b.kind === "UNSTABLE" ? "#ff9a3c" : b.kind === "SIGNAL" ? "#ffe45c" : "#a9d8ff"} stroke={b.personal ? "#fff" : "none"} />
      ))}
      {[...game.room.state.avatars.entries()].filter(([id, a]) => a.alive && (id === game.avatarId || a.opacity === 100)).map(([id, a]) =>
        id === game.avatarId
          ? <path key={id} d="M0,-4 L2.8,3.2 L-2.8,3.2 Z" fill="#7dffb0" transform={`translate(${a.x} ${a.z}) rotate(${(-game.yaw * 180) / Math.PI})`} />
          : <circle key={id} cx={a.x} cy={a.z} r={2} fill="#ff7b7b" />,
      )}
    </svg>
  );
}
