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
export const playShot = (volume: number) => tone("square", 700, 90, 0.07, 0.07 * volume);
export const playHit = () => tone("triangle", 1500, 1900, 0.05, 0.14);
export const playStep = (volume: number) => tone("sine", 120, 55, 0.05, 0.3 * volume);

/** Rarer cores get a longer, higher climb, so they can be told apart by ear. */
const REVEAL_NOTES: Record<AlienRarity, number[]> = {
  COMMON: [220, 277], UNCOMMON: [262, 330, 392], RARE: [294, 370, 440, 587], EPIC: [196, 294, 392, 587, 784],
  LEGENDARY: [262, 392, 523, 659, 784, 1047], MYTHIC: [185, 277, 370, 554, 740, 1109, 1480],
};
export function playReveal(rarity: AlienRarity, volume: number) {
  REVEAL_NOTES[rarity].forEach((hz, i) => tone("triangle", hz, hz * 1.01, 0.5, 0.16 * volume, i * 0.13));
}
