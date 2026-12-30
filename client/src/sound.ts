import type { AlienRarity } from "@last16/shared";

let ctx: AudioContext | undefined;

/** Browsers allow audio only after a click, so call this from the join button. */
export function unlockAudio() { (ctx ??= new AudioContext()).resume(); }

function tone(type: OscillatorType, from: number, to: number, seconds: number, volume: number, delay = 0) {
  if (!ctx || seconds <= 0 || volume < 0.002) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds + 0.08);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + seconds + 0.1);
}

export const playWindup = (seconds: number, volume: number) => tone("sawtooth", 160, 1400, seconds, 0.12 * volume);
export function playPulse(volume: number) {
  tone("square", 900, 60, 0.35, 0.18 * volume);
  tone("sawtooth", 2400, 200, 0.18, 0.1 * volume);
}
/** A bell struck underground. */
export function playSlam(volume: number) {
  burst(0.5, 0.5 * volume, 900, 60);
  tone("sine", 90, 28, 0.45, 0.6 * volume);
  tone("triangle", 233, 229, 0.9, 0.12 * volume);
}
export function playBlast(volume: number) {
  burst(0.55, 0.5 * volume, 3200, 120);
  tone("sine", 130, 34, 0.3, 0.45 * volume);
}
/** Vorax flying into a rage: breath dragged through a throat too big for it. */
export function playRoar(volume: number) {
  burst(1.1, 0.5 * volume, 700, 160, "bandpass");
  tone("sawtooth", 92, 44, 1.05, 0.26 * volume);
  tone("sawtooth", 131, 58, 0.9, 0.14 * volume, 0.05);
  tone("sine", 48, 30, 1.1, 0.4 * volume);
}
export const playSwing = (volume: number) => burst(0.22, 0.2 * volume, 380, 1500, "bandpass");
/** A stone fist landing. */
export function playPunch(volume: number) {
  burst(0.16, 0.5 * volume, 1500, 90);
  tone("sine", 150, 42, 0.16, 0.5 * volume);
}
/** Glass on stone. */
export function playShard(volume: number) {
  tone("triangle", 2600 + Math.random() * 900, 1500, 0.09, 0.1 * volume);
  burst(0.09, 0.16 * volume, 7000, 1800, "highpass");
}
export const playThrow = (volume: number) => burst(0.35, 0.22 * volume, 500, 2600, "bandpass");
/** A burst of filtered noise: shots, impacts and footfalls. */
function burst(seconds: number, volume: number, from: number, to: number, type: BiquadFilterType = "lowpass") {
  if (!ctx || volume < 0.002) return;
  noise ??= (() => {
    const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  })();
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), t = ctx.currentTime;
  src.buffer = noise;
  filter.type = type;
  filter.frequency.setValueAtTime(from, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t, Math.random() * 0.5, seconds);
}
let noise: AudioBuffer | undefined;

export function playShot(volume: number) {
  burst(0.05, 0.42 * volume, 9000, 2500);
  burst(0.26, 0.3 * volume, 2400, 180);
  tone("sine", 170, 45, 0.09, 0.32 * volume);
}
/** A heavy splinter breaking free. */
export function playLance(volume: number) {
  burst(0.07, 0.34 * volume, 6500, 2200, "highpass");
  tone("triangle", 1900, 520, 0.13, 0.2 * volume);
  tone("sine", 140, 50, 0.12, 0.35 * volume);
}
/** A bolt of fire leaving the hand. */
export function playEmber(volume: number) {
  burst(0.22, 0.3 * volume, 700, 3200, "bandpass");
  burst(0.12, 0.25 * volume, 900, 160);
}
/** A short, dry crack of current. */
export function playArc(volume: number) {
  burst(0.06, 0.42 * volume, 9500, 3000, "highpass");
  tone("sawtooth", 1300, 170, 0.09, 0.13 * volume);
  tone("square", 96, 74, 0.14, 0.09 * volume);
}
/** Shell on asphalt, once every half turn. */
export function playRumble(volume: number) {
  burst(0.2, 0.34 * volume, 420, 110);
  tone("sine", 70, 40, 0.16, 0.3 * volume);
}
/** Asphalt tearing, then stone breaking. */
export function playHeave(volume: number) {
  burst(0.5, 0.35 * volume, 300, 1100, "bandpass");
  tone("sine", 60, 95, 0.45, 0.35 * volume);
}
export function playCrumble(volume: number) {
  burst(0.35, 0.5 * volume, 1800, 120);
  tone("sine", 110, 32, 0.28, 0.6 * volume);
}
export function playLand(volume: number) {
  burst(0.16, 0.3 * volume, 700, 90);
  tone("sine", 95, 38, 0.12, 0.4 * volume);
}
export const playHit = () => tone("triangle", 1500, 1900, 0.05, 0.14);
/** `weight` runs from 0, almost floating, to 1, a walking boulder. */
export function playStep(volume: number, weight = 0.3) {
  burst(0.06 + weight * 0.05, 0.2 * volume, 1500 - weight * 900, 260);
  tone("sine", 115 - weight * 50, 45, 0.05 + weight * 0.05, (0.1 + weight * 0.35) * volume);
}

/** Wet cloth moving through air, in place of a footstep. */
export const playDrift = (volume: number) => burst(0.38, 0.11 * volume, 420, 900, "bandpass");

/** Rarer cores get a longer, higher climb, so they can be told apart by ear. */
const REVEAL_NOTES: Record<AlienRarity, number[]> = {
  COMMON: [220, 277], UNCOMMON: [262, 330, 392], RARE: [294, 370, 440, 587], EPIC: [196, 294, 392, 587, 784],
  LEGENDARY: [262, 392, 523, 659, 784, 1047], MYTHIC: [185, 277, 370, 554, 740, 1109, 1480],
};
export function playReveal(rarity: AlienRarity, volume: number) {
  REVEAL_NOTES[rarity].forEach((hz, i) => tone("triangle", hz, hz * 1.01, 0.5, 0.16 * volume, i * 0.13));
}
