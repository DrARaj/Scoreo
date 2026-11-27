// Original, generated sound design for the show (Tone.js, MIT). No samples, no licences needed.
// Every one-shot builds its own nodes and disposes them afterwards; loops return { stop, setIntensity }.
import * as Tone from 'tone';

// Tone.js schedules 100 ms ahead by default, which makes every sound land after the visual it belongs to.
// 20 ms keeps the suspense loop glitch-free and is imperceptible.
Tone.getContext().lookAhead = 0.02;

let master, reverb;
function bus() {
  if (master) return master;
  const limiter = new Tone.Limiter(-1).toDestination();
  master = new Tone.Gain(0.9).connect(limiter);
  reverb = new Tone.Reverb({ decay: 3, wet: 1 }).connect(master);
  return master;
}
/**
 * Ramps the master output gain (clamped to `[0, 1]`) over `0.1` seconds.
 * @param {number} v - Target linear volume in `[0, 1]`.
 * @returns {void}
 */
export const setVolume = (v) => { bus().gain.rampTo(Math.max(0, Math.min(1, v)), 0.1); };
/**
 * Unlocks the Web Audio context after a user gesture.
 * @returns {Promise<void>}
 */
export const unlock = () => Tone.start(); // browsers only allow sound after a click…
// …unless the projector window was opened with autoplay allowed: then this succeeds on its own
/**
 * Attempts to resume the Web Audio context without a user gesture (400 ms timeout).
 * @returns {Promise<boolean>} `true` if the audio context reached `'running'`.
 */
export async function tryAutoStart() {
  try { await Promise.race([Tone.getContext().resume(), new Promise((r) => setTimeout(r, 400))]); } catch {}
  return Tone.getContext().state === 'running';
}

// route a node to the master bus, plus a little reverb
function out(node, wet = 0.15, db = 0) {
  const m = bus();
  if (node.volume) node.volume.value = db;
  node.connect(m);
  if (wet) { const g = new Tone.Gain(wet); node.connect(g); g.connect(reverb); }
  return node;
}
const dispose = (seconds, ...nodes) => setTimeout(() => nodes.forEach((n) => n.dispose()), seconds * 1000);

// ---------------------------------------------------------------- one-shots
/**
 * Plays a synthesized woodblock countdown tick.
 * @param {boolean} [accent=false] - Uses higher pitch and +2 dB gain (used in final 10 seconds).
 * @returns {void}
 */
export function tick(accent = false) {
  const s = out(new Tone.MembraneSynth({ pitchDecay: 0.008, octaves: 2, envelope: { attack: 0.001, decay: 0.07, sustain: 0 } }), 0.03, accent ? 2 : -3); // loud enough to cut through the voting music
  s.triggerAttackRelease(accent ? 'C6' : 'G5', '32n');
  dispose(1, s);
}

/**
 * Plays a double-thump heartbeat cue.
 * @param {number} [strength=1] - Velocity scalar (`0..1`) that scales both beats.
 * @returns {void}
 */
export function heartbeat(strength = 1) {
  const s = out(new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 4, envelope: { attack: 0.001, decay: 0.35, sustain: 0 } }), 0, -4);
  const t = Tone.now();
  s.triggerAttackRelease('C1', '8n', t, strength);
  s.triggerAttackRelease('C1', '8n', t + 0.22, strength * 0.6);
  dispose(2, s);
}

/**
 * Plays the deep FM gong + low drum stinger when voting opens.
 * @returns {void}
 */
export function votingStart() { // deep gong
  const g = out(new Tone.FMSynth({ harmonicity: 1.4, modulationIndex: 8, envelope: { attack: 0.005, decay: 4, sustain: 0, release: 2 },
    modulationEnvelope: { attack: 0.01, decay: 2.5, sustain: 0 } }), 0.4, -6);
  const k = out(new Tone.MembraneSynth({ octaves: 3, envelope: { decay: 1.2, sustain: 0 } }), 0.2, -4);
  g.triggerAttackRelease('C2', 4); k.triggerAttackRelease('C1', '4n');
  dispose(7, g, k);
}

/**
 * Plays the "lock" stinger (filtered sawtooth chord + low hit + noise burst) when voting closes.
 * @returns {void}
 */
export function locked() { // KBC-style "lock" stinger: low hit + dark chord stab
  const stab = out(new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'sawtooth' }, envelope: { attack: 0.005, decay: 0.5, sustain: 0.1, release: 0.6 } }), 0.3, -14);
  const f = new Tone.Filter(1800, 'lowpass'); stab.disconnect(); stab.connect(f); out(f, 0.3);
  const k = out(new Tone.MembraneSynth({ octaves: 5, envelope: { decay: 0.8, sustain: 0 } }), 0.1, -2);
  const n = out(new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.001, decay: 0.25, sustain: 0 } }), 0.2, -18);
  stab.triggerAttackRelease(['C3', 'G3', 'C4', 'D#4'], 0.5); k.triggerAttackRelease('C1', '8n'); n.triggerAttackRelease('8n');
  dispose(4, stab, f, k, n);
}

function brass() {
  const b = new Tone.PolySynth(Tone.MonoSynth, { oscillator: { type: 'sawtooth' }, filter: { Q: 1, type: 'lowpass' },
    envelope: { attack: 0.03, decay: 0.3, sustain: 0.6, release: 0.5 },
    filterEnvelope: { attack: 0.03, decay: 0.4, sustain: 0.5, release: 0.5, baseFrequency: 400, octaves: 3 } });
  return out(b, 0.3, -16);
}

/**
 * Plays the two-chord brass sting for the "Now pitching" scene.
 * @returns {void}
 */
export function pitchSting() { // "now pitching" announcement
  const b = brass(), t = Tone.now();
  b.triggerAttackRelease(['G3', 'D4', 'G4'], 0.14, t);
  b.triggerAttackRelease(['C4', 'E4', 'G4', 'C5'], 0.9, t + 0.18);
  dispose(3, b);
}

/**
 * Plays a swept bandpass pink-noise whoosh for screen transitions.
 * @param {number} [duration=0.7] - Sweep duration in seconds.
 * @returns {void}
 */
export function whoosh(duration = 0.7) {
  const noise = new Tone.Noise('pink');
  const filter = new Tone.Filter({ type: 'bandpass', frequency: 250, Q: 1.2 });
  const env = new Tone.AmplitudeEnvelope({ attack: duration * 0.45, decay: duration * 0.5, sustain: 0, release: 0.05 });
  noise.chain(filter, env); out(env, 0.25);
  noise.volume.value = -10;
  noise.start(); env.triggerAttack();
  filter.frequency.exponentialRampTo(5000, duration * 0.8);
  setTimeout(() => noise.stop(), duration * 1000 + 200);
  dispose(duration + 1.5, noise, filter, env);
}

/**
 * Plays an FM bell chime for a judge reveal card or podium placement.
 * @param {number} [i=0] - Zero-based judge/step index used to step up the bell pitch.
 * @throws {ReferenceError} Currently throws `BELLS is not defined` (caught by `showSound.js`).
 * @returns {void}
 */
export function judgeChime(i = 0) {
  const b = out(new Tone.FMSynth({ harmonicity: 3.01, modulationIndex: 14, envelope: { attack: 0.001, decay: 1.6, sustain: 0, release: 1 },
    modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0 } }), 0.35, -14);
  // NOTE: Known defect — BELLS is undefined, causing judgeChime() to throw ReferenceError (caught in showSound.js, unhandled in SoundLab).
  b.triggerAttackRelease(BELLS[i % BELLS.length], 1.6);
  dispose(4, b);
}

/**
 * Plays a rising filtered noise + sawtooth tension build-up before the final score lands.
 * @param {number} [duration=2] - Riser ramp duration in seconds.
 * @returns {void}
 */
export function riser(duration = 2) { // tension build before the final score
  const noise = new Tone.Noise('white'), f = new Tone.Filter({ type: 'bandpass', frequency: 300, Q: 2 });
  const osc = new Tone.Oscillator(110, 'sawtooth'), of = new Tone.Filter(900, 'lowpass');
  const g = new Tone.Gain(0); noise.chain(f, g); osc.chain(of, g); out(g, 0.3);
  noise.volume.value = -16; osc.volume.value = -24;
  noise.start(); osc.start();
  g.gain.rampTo(1, duration); f.frequency.exponentialRampTo(6000, duration); osc.frequency.exponentialRampTo(880, duration);
  setTimeout(() => { noise.stop(); osc.stop(); }, duration * 1000);
  dispose(duration + 1, noise, f, osc, of, g);
}

/**
 * Plays the final score impact (sub-kick + highpass cymbal crash + wide pad chord).
 * @returns {void}
 */
export function finalHit() { // big low impact + cymbal wash + bright chord bloom
  const k = out(new Tone.MembraneSynth({ octaves: 6, pitchDecay: 0.1, envelope: { decay: 1.6, sustain: 0 } }), 0.2, 0);
  const hp = new Tone.Filter(3000, 'highpass');
  const crash = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.001, decay: 2.2, sustain: 0 } }).connect(hp);
  out(hp, 0.4); crash.volume.value = -16;
  const pad = out(new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'fatsawtooth', count: 3, spread: 30 },
    envelope: { attack: 0.04, decay: 1.5, sustain: 0.3, release: 2.5 } }), 0.5, -22);
  k.triggerAttackRelease('A0', '2n'); crash.triggerAttackRelease(2.2); pad.triggerAttackRelease(['C3', 'G3', 'C4', 'E4', 'G4'], 1.8);
  dispose(6, k, hp, crash, pad);
}

/**
 * Plays the synthesized brass leaderboard fanfare.
 * @returns {void}
 */
export function fanfare() {
  const b = brass(), t = Tone.now();
  [[0, ['C4']], [0.13, ['E4']], [0.26, ['G4']], [0.42, ['C4', 'E4', 'G4', 'C5']]].forEach(([at, ch]) => b.triggerAttackRelease(ch, at < 0.4 ? 0.12 : 0.5, t + at));
  b.triggerAttackRelease(['F3', 'A3', 'C4', 'F4'], 0.35, t + 1.0);
  b.triggerAttackRelease(['G3', 'B3', 'D4', 'G4'], 0.35, t + 1.4);
  b.triggerAttackRelease(['C4', 'E4', 'G4', 'C5', 'E5'], 1.8, t + 1.8);
  dispose(5, b);
}

const DRIP = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6', 'G6', 'A6'];
/**
 * Plays a soft pentatonic triangle pluck as incoming votes arrive, stepping up one pitch per 25 votes.
 * @param {number} [n=0] - Current vote count for the active team.
 * @returns {void}
 */
export function voteDrip(n = 0) { // a soft pluck per batch of incoming votes, rising with the count
  const s = out(new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.002, decay: 0.25, sustain: 0, release: 0.2 } }), 0.25, -20);
  s.triggerAttackRelease(DRIP[Math.min(DRIP.length - 1, Math.floor(n / 25))], '16n');
  dispose(1.5, s);
}

/**
 * Plays synthesized applause by scheduling ~90 filtered white-noise bursts per second with a tail fade.
 * @param {number} [duration=3.5] - Applause duration in seconds.
 * @returns {void}
 */
export function applauseSynth(duration = 3.5) { // rough generated applause (recorded is more realistic)
  const f = new Tone.Filter(1200, 'bandpass');
  const s = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.03, sustain: 0 } }).connect(f);
  out(f, 0.5); s.volume.value = -12;
  const t = Tone.now();
  // one synth must be scheduled in time order, so sort the random clap times first
  const times = Array.from({ length: Math.floor(duration * 90) }, () => Math.random() * duration).sort((x, y) => x - y);
  for (const at of times) {
    const fade = at > duration * 0.6 ? 1 - (at - duration * 0.6) / (duration * 0.4) : 1;
    s.triggerAttackRelease('64n', t + at, (0.3 + Math.random() * 0.7) * fade);
  }
  dispose(duration + 1.5, s, f);
}

// ---------------------------------------------------------------- loops
/**
 * KBC-style "thinking" music loop: ominous pulsing bass, dark pad, tension tremolo that grows with intensity.
 * Returns `{ setIntensity(x: 0..1), stop(fade?) }`. Call `setIntensity(1)` as voting nears the end.
 */
export function suspense() {
  const T = Tone.getTransport();
  const gain = new Tone.Gain(0).connect(bus()); gain.gain.rampTo(1, 0.8);
  const bass = new Tone.MonoSynth({ oscillator: { type: 'sawtooth' }, filter: { Q: 3, type: 'lowpass' },
    envelope: { attack: 0.005, decay: 0.15, sustain: 0.2, release: 0.1 },
    filterEnvelope: { attack: 0.005, decay: 0.15, sustain: 0.1, release: 0.1, baseFrequency: 90, octaves: 2.6 } }).connect(gain);
  bass.volume.value = -10;
  const pad = new Tone.PolySynth(Tone.AMSynth, { envelope: { attack: 1.5, decay: 0.5, sustain: 0.8, release: 2 } });
  const padF = new Tone.AutoFilter({ frequency: 0.08, baseFrequency: 300, octaves: 2.5 }).start();
  pad.chain(padF, gain); pad.volume.value = -24;
  const trem = new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.01, decay: 0.08, sustain: 0.3, release: 0.05 } }).connect(gain);
  trem.volume.value = -60;
  const hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.02, sustain: 0 } });
  const hatF = new Tone.Filter(7000, 'highpass'); hat.chain(hatF, gain); hat.volume.value = -30;
  const notes = ['E1', 'E1', 'E1', 'E1', 'G1', 'E1', 'F1', 'E1'];
  let step = 0;
  const loop = new Tone.Loop((time) => {
    bass.triggerAttackRelease(notes[step % 8], '16n', time);
    hat.triggerAttackRelease('64n', time, step % 2 ? 0.4 : 0.8);
    if (step % 2 === 0) trem.triggerAttackRelease(step % 4 ? 'C5' : 'B4', '16n', time);
    if (step % 32 === 0) pad.triggerAttackRelease(['E3', 'B3', 'G4'], '2m', time);
    step++;
  }, '8n').start(0);
  T.bpm.value = 96;
  if (T.state !== 'started') T.start();
  const ctl = {
    setIntensity(x) { // 0 = calm, 1 = last seconds
      T.bpm.rampTo(96 + 44 * x, 0.5);
      trem.volume.rampTo(x > 0.5 ? -34 + 14 * (x - 0.5) * 2 : -60, 0.5);
      bass.filterEnvelope.baseFrequency = 90 + 160 * x;
    },
    stop(fade = 0.6) {
      gain.gain.rampTo(0, fade);
      setTimeout(() => { loop.dispose(); [bass, pad, padF, trem, hat, hatF, gain].forEach((n) => n.dispose()); }, fade * 1000 + 100);
    },
  };
  return ctl;
}

/**
 * Soft ambient chord loop for the welcome / QR screen.
 * Returns `{ setIntensity() {}, stop(fade?) }`.
 */
export function ambient() {
  const gain = new Tone.Gain(0).connect(bus()); gain.gain.rampTo(1, 3);
  const pad = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'fatsine', count: 3, spread: 20 }, envelope: { attack: 2.5, decay: 1, sustain: 0.7, release: 4 } });
  const g2 = new Tone.Gain(0.5); pad.connect(gain); pad.connect(g2); g2.connect(reverb); pad.volume.value = -26;
  const chords = [['C3', 'E3', 'G3', 'B3', 'D4'], ['A2', 'C3', 'E3', 'G3', 'B3'], ['F2', 'A2', 'C3', 'E3', 'G3'], ['G2', 'B2', 'D3', 'E3', 'A3']];
  let i = 0;
  const play = () => { pad.triggerAttackRelease(chords[i++ % chords.length], 4.5); };
  play(); const timer = setInterval(play, 5000);
  return { setIntensity() {}, stop(fade = 2) { clearInterval(timer); gain.gain.rampTo(0, fade); setTimeout(() => { pad.dispose(); g2.dispose(); gain.dispose(); }, fade * 1000 + 200); } };
}

// ---------------------------------------------------------------- recorded files (CC0 / CC BY 4.0 / organiser-owned)
const buffers = {};
/**
 * Play a recorded audio file through the shared bus.
 * @param {string} url - Path or URL to the audio file.
 * @param {{ loop?: boolean, db?: number, offset?: number, duration?: number, fade?: number }} [opts]
 * @returns {Promise<{ setIntensity(): void, stop(fade?: number): void }>}
 */
export async function playFile(url, { loop = false, db = 0, offset = 0, duration, fade = 1.5 } = {}) {
  buffers[url] ||= new Tone.ToneAudioBuffer(url);
  await Tone.loaded();
  const p = out(new Tone.Player({ url: buffers[url], loop }), 0.1, db);
  let done = false; // stop may be called by the excerpt timer and by the show; only the first counts
  const stop = (f = 0.4) => { if (done) return; done = true; p.volume.rampTo(-60, f); setTimeout(() => p.dispose(), f * 1000 + 100); };
  p.start(undefined, offset);
  if (duration) setTimeout(() => stop(fade), Math.max(0, duration - fade) * 1000); // play an excerpt, fading out
  else if (!loop) dispose(buffers[url].duration - offset + 1, p);
  return { setIntensity() {}, stop };
}
/**
 * Returns the length of an audio file in seconds, loading it first if needed.
 * @param {string} url - Path or URL to the audio file.
 * @returns {Promise<number>} Duration in seconds.
 */
export const fileDuration = async (url) => { buffers[url] ||= new Tone.ToneAudioBuffer(url); await Tone.loaded(); return buffers[url].duration; };
