import { Quaternion, Vector3 } from "three";
import { Client, type Room } from "@colyseus/sdk";
import {
  ALIENS, INTERACT_RANGE, type AlienLevel, type AlienPowerId, type AlienRarity, type BoxType,
  type ServerMessages, type ServerMessageType, type Vec3,
} from "@last16/shared";
import type { MatchState } from "../../game-server/src/state/MatchState";
import { playArc, playBlast, playCrumble, playEmber, playHeave, playHit, playLance, playPulse, playPunch, playReveal, playRoar, playShard, playShot, playSlam, playSwing, playThrow, playWindup } from "./sound";

export interface Telegraph { castId: string; avatarId: string; startsAt: number; endsAt: number; radius: number; powerId: AlienPowerId }
export interface Pulse { castId: string; kind: "PULSE" | "SHOCKWAVE" | "CRASH" | "RUPTURE"; x: number; z: number; radius: number; bornAt: number }

export interface Shot { avatarId: string; from: Vec3; to: Vec3; hit: boolean }
export interface Blast { position: Vec3; radius: number }
export interface Shatter { position: Vec3; body: boolean; /** A blade of air rather than a crystal. */ air: boolean }
export interface Reveal { avatarId: string; powerId: AlienPowerId; rarity: AlienRarity; startedAt: number; endsAt: number }
export interface NearbyBox { id: string; kind: BoxType; x: number; z: number; personal: boolean }

/** The rarity shows first, then the alien. */
export const REVEAL_NAME_AFTER_MS = 1000;
export const RARITY_COLORS: Record<AlienRarity, string> = {
  COMMON: "#a9d8ff", UNCOMMON: "#5cf08a", RARE: "#4c8dff", EPIC: "#b46bff", LEGENDARY: "#ffc93c", MYTHIC: "#ff5cd6",
};
export const rarityLabel = (rarity: AlienRarity) => rarity[0] + rarity.slice(1).toLowerCase();

const TOKEN_KEY = "last16:reconnect";
const VIEW_KEY = "last16:view";
const PULSE_MS = 700;

/** Connection plus short-lived visual effects. All rules live on the server. */
export class Game {
  readonly telegraphs = new Map<string, Telegraph>();
  readonly pulses = new Map<string, Pulse>();
  /** Shots reported since the last frame. The scene draws and clears them. */
  readonly shots: Shot[] = [];
  /** Fireballs that went off since the last frame. */
  readonly blasts: Blast[] = [];
  /** Crystal shards that broke since the last frame. */
  readonly shatters: Shatter[] = [];
  /** Fists that landed since the last frame, and when each avatar last swung, in page seconds. */
  readonly punches: { position: Vec3; body: boolean; power?: string; by?: string }[] = [];
  readonly swings = new Map<string, { at: number; count: number }>();
  /** When each avatar last began tearing up a boulder, in page seconds, and boulders that broke since the last frame. */
  readonly heaves = new Map<string, number>();
  readonly crumbles: { position: Vec3; body: boolean }[] = [];
  /** Set by the scene: the direction from the player's eyes to the crosshair. */
  crosshairAim?: () => Vec3;
  /** Page time in seconds of the last shot and last wound, by avatar. For animation only. */
  readonly firedAt = new Map<string, number>();
  readonly hurtAt = new Map<string, number>();
  /** Bodies on screen, so that shots can leave the right barrel. */
  readonly bodies = new Map<string, { eyeHeight: number; fire(): { x: number; y: number; z: number }; palm(left: boolean): { x: number; y: number; z: number } }>();
  /** How many bolts of fire each avatar has thrown: odd ones leave the left hand. */
  readonly throws = new Map<string, number>();
  /** Lightning since the last frame, and where each owner's drone struck last. */
  readonly arcs: { avatarId: string; drone: boolean; points: Vec3[] }[] = [];
  readonly droneAims = new Map<string, Vec3>();
  /** Bolts that went out since the last frame. */
  readonly fizzles: { position: Vec3; body: boolean }[] = [];
  /** Camera kick from recoil, in radians. Settles by itself. */
  kick = 0;
  aimHeld = false;
  /** Keyed by avatar. */
  readonly reveals = new Map<string, Reveal>();
  yaw = 0;
  /** Camera tilt; positive looks down. */
  pitch = 0.12;
  /** Seen through the player's own eyes rather than over the shoulder. Remembered between matches. */
  firstPerson = localStorage.getItem(VIEW_KEY) === "first";
  toggleView() {
    this.firstPerson = !this.firstPerson;
    localStorage.setItem(VIEW_KEY, this.firstPerson ? "first" : "third");
  }
  /** Set by the camera every frame, for the weapon to be held in front of. */
  readonly eyes = { position: new Vector3(), quaternion: new Quaternion(), room: 9 };
  /** True while the picture really is drawn from the eyes; dying, transforming and rolling are always shown from outside. */
  get throughEyes() { return this.firstPerson && !!this.me?.alive && !this.me.rolling && !this.reveals.has(this.avatarId); }

  /** What the player is holding right now, from keyboard, mouse or touch. */
  readonly keys = new Set<string>();
  readonly touch = { x: 0, y: 0, sprint: false, crouch: false, jump: false, aim: false };
  trigger = { held: false, tapped: false };
  hitAt = -Infinity;
  notice = "";
  private noticeUntil = 0;
  private clockOffset = 0;

  private constructor(readonly room: Room<any, MatchState>, readonly avatarId: string, readonly debug: boolean) {}

  static async connect(name: string, onClosed: () => void): Promise<Game> {
    // VITE_SERVER_URL is for hosting the page apart from the game server, as on Vercel.
    const url = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? `ws://${location.hostname}:2567` : location.origin.replace(/^http/, "ws"));
    const client = new Client(url);
    const token = sessionStorage.getItem(TOKEN_KEY);
    let room: Room<any, MatchState> | undefined;
    if (token) room = (await client.reconnect(token).catch(() => undefined)) as typeof room;
    room ??= (await client.joinOrCreate("match", { name })) as unknown as Room<any, MatchState>;
    const joined = room;

    // Registered before the first await so that no early message is missed.
    let game: Game | undefined;
    const on = <T extends ServerMessageType>(type: T, handle: (g: Game, payload: ServerMessages[T]) => void) =>
      joined.onMessage(type as any, (payload: any) => game && handle(game, payload));
    on("alien:ability:windup", (g, m) => {
      if (g.telegraphs.has(m.castId)) return;
      g.telegraphs.set(m.castId, { castId: m.castId, avatarId: m.avatarId, startsAt: g.serverNow(), endsAt: m.endsAt, radius: m.radius, powerId: m.powerId });
      playWindup((m.endsAt - g.serverNow()) / 1000, g.volumeAt(m.origin));
    });
    on("alien:ability:cancelled", (g, m) => g.telegraphs.delete(m.castId));
    on("alien:ability:activated", (g, m) => {
      const caster = g.room.state.avatars.get(m.avatarId);
      if (m.powerId === "VORAX" && caster) playRoar(g.volumeAt(caster));
      g.telegraphs.delete(m.castId);
      const at = g.room.state.avatars.get(m.avatarId);
      if (m.powerId === "KILNBACK" && at) playThrow(g.volumeAt(at));
    });
    on("combat:blast", (g, m) => {
      const now = performance.now() / 1000;
      if (g.blasts.length < 16) g.blasts.push(m);
      for (const id of m.affected) g.hurtAt.set(id, now);
      playBlast(g.volumeAt(m.position));
      if (m.avatarId === g.avatarId && m.affected.length) {
        g.hitAt = performance.now();
        playHit();
      }
    });
    on("combat:shard", (g, m) => {
      if (g.shatters.length < 32) g.shatters.push({ position: m.position, body: !!m.victimId, air: g.room.state.avatars.get(m.avatarId)?.powerId === "XLR8" });
      playShard(g.volumeAt(m.position));
      if (!m.victimId) return;
      g.hurtAt.set(m.victimId, performance.now() / 1000);
      if (m.avatarId === g.avatarId) {
        g.hitAt = performance.now();
        playHit();
      }
    });
    on("combat:swing", (g, m) => {
      g.swings.set(m.avatarId, { at: performance.now() / 1000, count: (g.swings.get(m.avatarId)?.count ?? 0) + 1 });
      playSwing(g.volumeAt(m.position));
    });
    on("combat:punch", (g, m) => {
      const now = performance.now() / 1000, body = m.affected.length > 0;
      for (const id of m.affected) g.hurtAt.set(id, now);
      if (!body && !m.barrier) return;
      if (g.punches.length < 16) g.punches.push({ position: m.position, body, power: g.room.state.avatars.get(m.avatarId)?.powerId, by: m.avatarId });
      playPunch(g.volumeAt(m.position));
      if (m.avatarId === g.avatarId && body) {
        g.hitAt = performance.now();
        playHit();
      }
    });
    on("combat:heave", (g, m) => {
      g.heaves.set(m.avatarId, performance.now() / 1000);
      (g.room.state.avatars.get(m.avatarId)?.powerId === "TOLLGAR" ? playHeave : playThrow)(g.volumeAt(m.position));
    });
    on("combat:boulder", (g, m) => {
      if (g.crumbles.length < 16) g.crumbles.push({ position: m.position, body: !!m.victimId });
      playCrumble(g.volumeAt(m.position));
      if (!m.victimId) return;
      g.hurtAt.set(m.victimId, performance.now() / 1000);
      if (m.victimId === g.avatarId) g.say("Hit by a boulder!");
      if (m.avatarId === g.avatarId) {
        g.hitAt = performance.now();
        playHit();
      }
    });
    on("combat:throw", (g, m) => {
      if (g.room.state.avatars.get(m.avatarId)?.powerId === "VORAX") {
        if (m.avatarId === g.avatarId) { g.hitAt = performance.now(); playHit(); }
        return playHeave(g.volumeAt(m.position));
      }
      const crystal = g.room.state.avatars.get(m.avatarId)?.powerId === "DIAMONDHEAD";
      g.firedAt.set(m.avatarId, performance.now() / 1000);
      g.throws.set(m.avatarId, (g.throws.get(m.avatarId) ?? 0) + 1);
      if (m.avatarId === g.avatarId) g.kick = Math.min(0.05, g.kick + (crystal ? 0.02 : 0.008));
      (crystal ? playLance : playEmber)(g.volumeAt(m.position));
    });
    on("combat:arc", (g, m) => {
      const now = performance.now() / 1000, mine = m.avatarId === g.avatarId;
      if (g.arcs.length < 32) g.arcs.push(m);
      if (m.drone) g.droneAims.set(m.avatarId, m.points[1]);
      else {
        g.firedAt.set(m.avatarId, now);
        g.throws.set(m.avatarId, (g.throws.get(m.avatarId) ?? 0) + 1);
        if (mine) g.kick = Math.min(0.05, g.kick + 0.008);
      }
      playArc(g.volumeAt(m.points[0]) * (m.drone ? 0.55 : 1));
      for (const id of m.affected) g.hurtAt.set(id, now);
      if (mine && m.affected.length) {
        g.hitAt = performance.now();
        playHit();
      }
    });
    on("combat:emberHit", (g, m) => {
      if (g.fizzles.length < 32) g.fizzles.push({ position: m.position, body: !!m.victimId });
      if (!m.victimId) return;
      g.hurtAt.set(m.victimId, performance.now() / 1000);
      if (m.avatarId === g.avatarId) {
        g.hitAt = performance.now();
        playHit();
      }
    });
    on("combat:burn", (g, m) => {
      g.hurtAt.set(m.avatarId, performance.now() / 1000);
      if (m.avatarId === g.avatarId) g.say("Burning! Get off the flames");
    });
    on("alien:ability:effect", (g, m) => {
      g.pulses.set(m.castId, { castId: m.castId, kind: m.kind, x: m.position.x, z: m.position.z, radius: m.radius, bornAt: performance.now() });
      setTimeout(() => g.pulses.delete(m.castId), PULSE_MS);
      const slam = m.kind !== "PULSE";
      (slam ? playSlam : playPulse)(g.volumeAt(m.position));
      if (m.affected.includes(g.avatarId)) g.say(slam ? "Knocked back!" : "Jammed! Minimap offline");
    });
    const reveal = (g: Game, avatarId: string, m: { powerId: AlienPowerId; rarity: AlienRarity; revealMs: number }) => {
      const now = performance.now(), at = g.room.state.avatars.get(avatarId);
      g.reveals.set(avatarId, { avatarId, powerId: m.powerId, rarity: m.rarity, startedAt: now, endsAt: now + m.revealMs });
      setTimeout(() => g.reveals.delete(avatarId), m.revealMs);
      playReveal(m.rarity, at ? g.volumeAt(at) : 1);
    };
    on("alien:core:awakened", (g, m) => reveal(g, g.avatarId, m));
    on("alien:core:revealed", (g, m) => reveal(g, m.avatarId, m));
    on("alien:core:surgeFeed", (g, m) => g.say(`A ${rarityLabel(m.rarity)} core has awakened somewhere in the city`));
    on("alien:energy:updated", (g, m) => m.source !== "FIRST_CORE" && g.say(`+${m.delta} evolution energy`));
    on("combat:shot", (g, m) => {
      const mine = m.avatarId === g.avatarId, now = performance.now() / 1000;
      if (g.shots.length < 64) g.shots.push(m); // a hidden tab draws no frames and must not pile these up
      g.firedAt.set(m.avatarId, now);
      if (mine) g.kick = Math.min(0.05, g.kick + 0.011);
      if (m.hit) for (const [id, a] of g.room.state.avatars.entries())
        if (id !== m.avatarId && Math.hypot(a.x - m.to.x, a.z - m.to.z) < 0.9) g.hurtAt.set(id, now);
      playShot(g.volumeAt(m.from));
      if (mine && m.hit) {
        g.hitAt = performance.now();
        playHit();
      }
    });
    on("alien:rejected", (g, m) => g.say(REJECTIONS[m.code] ?? "Can't do that right now"));
    joined.onReconnect(() => sessionStorage.setItem(TOKEN_KEY, joined.reconnectionToken));
    joined.onLeave(() => {
      sessionStorage.removeItem(TOKEN_KEY);
      onClosed();
    });

    const self = await joined.request<any, { avatarId: string; debug: boolean }>("self");
    const created = new Game(joined, self.avatarId, self.debug);
    await created.syncClock();
    sessionStorage.setItem(TOKEN_KEY, joined.reconnectionToken);
    game = created;
    return created;
  }

  serverNow() { return Date.now() + this.clockOffset; }
  get me() { return this.room.state.avatars?.get(this.avatarId); }
  get aiming() { return (this.aimHeld || this.touch.aim) && !!this.me?.alive; }
  get player() { return this.room.state.players?.get(this.room.sessionId); }

  look(right: number, down: number) {
    this.yaw -= right;
    this.pitch = Math.max(-0.7, Math.min(1.2, this.pitch + down));
  }

  /** Wanted movement on the ground, relative to where the player looks. */
  heading() {
    const k = (code: string) => (this.keys.has(code) ? 1 : 0);
    const forward = k("KeyW") - k("KeyS") + this.touch.y, right = k("KeyD") - k("KeyA") + this.touch.x;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    return { x: -sin * forward + cos * right, z: -cos * forward - sin * right };
  }

  releaseAll() {
    this.keys.clear();
    this.trigger.held = this.aimHeld = false;
    Object.assign(this.touch, { x: 0, y: 0, sprint: false, crouch: false, jump: false, aim: false });
  }

  /** `direction` is the way the player is moving, used by dashes. */
  castAbility(direction?: { x: number; z: number }) {
    const dash = this.player?.core?.powerId === "XLR8" && direction && (direction.x || direction.z);
    const thrown = this.player?.core?.powerId === "KILNBACK" && this.crosshairAim?.();
    const aim = dash ? { ...direction, y: 0 } : thrown ? thrown : { x: -Math.sin(this.yaw), y: 0, z: -Math.cos(this.yaw) };
    this.room.send("alien:ability:use", { requestId: this.requestId(), aim });
  }

  /** The attack on the F key, for aliens that have one. */
  get second(): { label: string; doing: string; readyAt: number } | undefined {
    const power = this.player?.core?.powerId, own = this.player?.own;
    if (!own) return undefined;
    if (power === "DIAMONDHEAD") return { label: "Shards", doing: "Throwing", readyAt: own.shardsReadyAt };
    if (power === "XLR8") return { label: "Blade", doing: "Slashing", readyAt: own.shardsReadyAt };
    if (power === "GHOSTFREAK") return { label: "Phase", doing: "Phasing", readyAt: own.phaseReadyAt };
    if (power === "FEEDBACK") return { label: "Drone", doing: "Launching", readyAt: own.droneReadyAt };
    if (power === "CANNONBOLT") return { label: "Leap", doing: "Leaping", readyAt: own.leapReadyAt };
    if (power === "VORAX") return { label: "Grab", doing: "Grabbing", readyAt: own.grabReadyAt };
    if (power === "KILNBACK") return { label: "Erupt", doing: "Erupting", readyAt: own.eruptionReadyAt };
    if (power === "TOLLGAR") return { label: "Boulder", doing: "Lifting", readyAt: own.boulderReadyAt };
    return undefined;
  }

  /** Page time of the last second attack, to tell its windup from the main power's. */
  threwAt = -Infinity;

  secondAttack() {
    const { second } = this;
    if (!second || !this.crosshairAim) return;
    if (second.readyAt <= this.serverNow() && !this.me?.windupEndsAt) this.threwAt = performance.now();
    const messages: Record<string, string> = { Boulder: "alien:boulder:throw", Erupt: "alien:eruption", Phase: "alien:phase", Drone: "alien:drone", Leap: "alien:leap", Grab: "alien:grab" };
    // Close to a wall the crosshair rests on a point well off to one side, so what goes along the ground goes by the way he faces.
    const aim = second.label === "Phase" || second.label === "Drone" || second.label === "Leap" || second.label === "Grab" ? { x: -Math.sin(this.yaw), y: 0, z: -Math.cos(this.yaw) } : this.crosshairAim();
    this.room.send(messages[second.label] ?? "alien:shards:throw", { requestId: this.requestId(), aim });
  }

  /** What the trigger uses up, for the counter: bullets, or the thrown kind some aliens have. */
  get rounds(): { left: number; most: number; name: string; refill: string } {
    const power = this.reveals.has(this.avatarId) ? undefined : this.player?.core?.powerId, ammo = this.player?.own?.ammo ?? 0;
    if (power === "KILNBACK") return { left: Math.floor(ammo / 2), most: 12, name: "Fire bolts", refill: "Rekindling" };
    if (power === "DIAMONDHEAD") return { left: Math.floor(ammo / 3), most: 8, name: "Crystal lances", refill: "Regrowing" };
    if (power === "FEEDBACK") return { left: Math.floor(ammo / 2), most: 12, name: "Lightning", refill: "Recharging" };
    return { left: ammo, most: 24, name: "Carbine", refill: "Reloading" };
  }

  /** True for an alien that fights with its hands: the trigger swings instead of firing. */
  get fists(): { name: string; count: number; verb: string; intervalMs: number } | undefined {
    const power = this.reveals.has(this.avatarId) ? undefined : this.player?.core?.powerId;
    if (power === "TOLLGAR") return { name: "fists", count: 4, verb: "Punch", intervalMs: 800 };
    if (power === "GHOSTFREAK") return { name: "hands", count: 2, verb: "Grasp", intervalMs: 750 };
    if (power === "CANNONBOLT") return { name: "skull", count: 1, verb: "Ram", intervalMs: 900 };
    if (power === "VORAX") return { name: "claws", count: 4, verb: "Slash", intervalMs: this.me?.raging ? 273 : 390 };
    if (power === "XLR8") return { name: "claws", count: 2, verb: "Claw", intervalMs: 340 };
    return undefined;
  }

  strike() {
    const own = this.player?.own, now = this.serverNow();
    if (!own || !this.me?.alive || own.meleeReadyAt > now || this.me.windupEndsAt > 0 || this.me.rolling || performance.now() - this.struckAt < 90) return;
    this.struckAt = performance.now();
    this.room.send("alien:melee:strike", { requestId: this.requestId(), aim: { x: -Math.sin(this.yaw), y: 0, z: -Math.cos(this.yaw) } });
  }
  private struckAt = -Infinity;

  reload() { this.room.send("combat:reload"); }

  openNearbyBox() {
    const box = this.nearbyBox();
    if (box) this.room.send("alien:box:open", { requestId: this.requestId(), boxId: box.id });
  }

  boxes(): NearbyBox[] {
    const list = [...(this.room.state.boxes?.entries() ?? [])].map(([id, b]) => ({ id, kind: b.kind as BoxType, x: b.x, z: b.z, personal: false }));
    const own = this.player?.own;
    if (own?.personalBoxId) list.push({ id: own.personalBoxId, kind: "DORMANT", x: own.personalBoxX, z: own.personalBoxZ, personal: true });
    return list;
  }

  /** The closest box this player could open right now. */
  nearbyBox(): NearbyBox | undefined {
    const me = this.me;
    if (!me?.alive) return undefined;
    const away = (b: NearbyBox) => Math.hypot(b.x - me.x, b.z - me.z);
    return this.boxes()
      .filter((b) => away(b) <= INTERACT_RANGE && !(this.player?.core && b.kind === "DORMANT"))
      .sort((a, b) => away(a) - away(b))[0];
  }

  /** The alien an avatar should look like: hidden until its name has been revealed. */
  shownPower(avatarId: string): keyof typeof ALIENS | undefined {
    const reveal = this.reveals.get(avatarId);
    if (reveal && performance.now() < reveal.startedAt + REVEAL_NAME_AFTER_MS) return undefined;
    return (this.room.state.avatars.get(avatarId)?.powerId || undefined) as AlienPowerId | undefined;
  }

  // crypto.randomUUID needs HTTPS, which a LAN address does not have.
  private requestId() { return crypto.getRandomValues(new Uint32Array(3)).join("-"); }

  debugSend(command: string, payload: object = {}) { this.room.send(`debug:${command}`, payload); }
  setLevel(level: AlienLevel) { this.debugSend("setLevel", { level }); }

  say(text: string) {
    this.notice = text;
    this.noticeUntil = performance.now() + 2200;
  }
  currentNotice() { return performance.now() < this.noticeUntil ? this.notice : ""; }

  /** Uses the quickest of a few round trips, which has the least error. */
  private async syncClock() {
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const sent = Date.now();
      const server = await this.room.request<any, number>("time");
      const trip = Date.now() - sent;
      if (trip < best) {
        best = trip;
        this.clockOffset = server - (sent + trip / 2);
      }
    }
  }

  volumeAt(p: { x: number; z: number }) {
    const me = this.me;
    return me ? Math.max(0.08, 1 - Math.hypot(me.x - p.x, me.z - p.z) / 45) : 0.5;
  }
}

const REJECTIONS: Record<string, string> = {
  NO_CORE: "No alien core yet",
  ON_COOLDOWN: "Core recharging",
  NOT_ALIVE: "You are eliminated",
  BOX_BUSY: "Someone is already opening this",
  BOX_CONSUMED: "Already opened",
  ALREADY_BONDED: "You already have a core",
  OUT_OF_RANGE: "Get closer",
  BUSY: "Not yet",
  NO_WAY_THROUGH: "Nothing to pass through here",
};
