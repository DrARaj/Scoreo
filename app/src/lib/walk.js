// The decoy "Average" bar shown while voting is open. It never reads the votes: its only job is to look alive
// without hinting at a score, and to never fall into a pattern people could learn.
//
// How it moves (a mean-reverting random walk, Ornstein-Uhlenbeck style):
// - starts at a random level, different for every team and every showing;
// - drifts towards a hidden target level that is itself re-drawn at random moments, so the bar roams the whole range
//   instead of hugging one edge (a plain random walk drifts to an edge and sticks there, which reads as "this team is high");
// - on top of that, Gaussian jitter every step, and now and then a sharper burst like a cluster of votes landing;
// - every step has a random length; it bounces off the limits instead of sticking to them.
// Randomness comes from the browser's crypto generator, so no two runs share a sequence.

/**
 * Lower (`LO = 18`) and upper (`HI = 86`) percentage bounds for the decoy bar width.
 * @type {number}
 */
export const LO = 18, HI = 86;
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const between = (a, b, r = rand) => a + (b - a) * r();
const gauss = (r = rand) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); // Box-Muller

/**
 * Initializes a decoy bar walk state with a random starting width and hidden target.
 *
 * @param {() => number} [r] - Uniform PRNG in `[0, 1)`; defaults to `crypto.getRandomValues`.
 * @returns {{ w: number, target: number, ms: number }} Initial bar percentage, hidden target, and step delay (`0`).
 */
export function startWalk(r = rand) {
  return { w: between(28, 74, r), target: between(LO + 6, HI - 6, r), ms: 0 };
}

/**
 * Advances the decoy bar by one mean-reverting Ornstein-Uhlenbeck step with Gaussian jitter,
 * occasional bursts, and edge reflection within `[LO, HI]`.
 *
 * @param {{ w: number, target: number }} state - Current bar width percentage and hidden target.
 * @param {() => number} [r] - Uniform PRNG in `[0, 1)`; defaults to `crypto.getRandomValues`.
 * @returns {{ w: number, target: number, ms: number }} Next bar percentage, target, and delay (`130–310` ms).
 */
export function stepWalk({ w, target }, r = rand) {
  // re-draw the hidden target now and then, or once the bar has reached it
  if (r() < 0.14 || Math.abs(target - w) < 2.5) target = between(LO + 6, HI - 6, r);
  let next = w + (target - w) * between(0.12, 0.32, r) + gauss(r) * 3.2;
  if (r() < 0.1) next += Math.sign(target - w || 1) * between(6, 13, r); // a burst
  if (next > HI) next = HI - (next - HI); // bounce, never stick to an edge
  if (next < LO) next = LO + (LO - next);
  return { w: Math.min(HI, Math.max(LO, next)), target, ms: between(130, 310, r) }; // a new step every 0.13-0.31 s
}
