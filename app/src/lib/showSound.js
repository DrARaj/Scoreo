// What plays when on the projector. The host chooses, per moment: generated, recorded, custom upload, or off.
import { useEffect, useRef, useState } from 'react';
import * as S from './sounds.js';
import { rpc } from './api.js';

export const MOMENTS = [
  ['suspense', 'Voting music (speeds up as time runs out)'], ['tick', 'Clock tick every second'], ['heartbeat', 'Heartbeat in the last 10 seconds'],
  ['votingStart', 'Voting opens'], ['locked', 'Time up, votes locked'], ['voteDrip', 'Votes coming in'],
  ['pitch', '"Now pitching"'], ['transition', 'Screen change whoosh'],
  ['drumroll', 'Reveal: drumroll'], ['judge', "Reveal: each judge's score"], ['riser', 'Build-up before the final score'],
  ['finalHit', 'Final score lands'], ['applause', 'Applause'], ['fanfare', 'Leaderboard fanfare'], ['ambient', 'Welcome screen ambience'],
];
// recordings: CC0, public domain, CC BY with credit, or made for this show (see public/sounds/CREDITS.md)
export const RECORDED = {
  suspense: { file: 'drama-loop.ogg', label: 'Drama score (loops for the whole vote)', db: -14 }, // ~35% volume, under the ticks
  applause: { file: 'applause.wav', label: 'Real applause' },
  fanfare: { file: 'running-fanfare.ogg', label: 'Running Fanfare (Kevin MacLeod)' },
};
export const DEFAULT_PICKS = { suspense: 'rec', tick: 'gen', heartbeat: 'gen', votingStart: 'off', locked: 'gen', voteDrip: 'gen',
  pitch: 'gen', transition: 'gen', drumroll: 'off', judge: 'gen', riser: 'gen', finalHit: 'gen', applause: 'rec', fanfare: 'rec', ambient: 'off' };
const GEN = { suspense: S.suspense, tick: S.tick, heartbeat: S.heartbeat, votingStart: S.votingStart, locked: S.locked, voteDrip: S.voteDrip,
  pitch: S.pitchSting, transition: S.whoosh, drumroll: S.drumroll, judge: S.judgeChime, riser: S.riser, finalHit: S.finalHit,
  applause: S.applauseSynth, fanfare: S.fanfare, ambient: S.ambient };
const LOOPS = new Set(['suspense', 'ambient']);

export function createDirector() {
  let cfg = { enabled: true, volume: 0.8, picks: {} };
  let customList = '';
  const custom = {}, loops = {}, pending = {};
  const log = (window.__ppSound ||= []); // what played, for tests and troubleshooting
  const pick = (m) => cfg.picks?.[m] || DEFAULT_PICKS[m];

  async function customUrl(m) {
    if (!custom[m]) {
      const r = await rpc('get_custom_sound', { _moment: m });
      if (!r) return null;
      const bytes = Uint8Array.from(atob(r.b64), (c) => c.charCodeAt(0));
      custom[m] = URL.createObjectURL(new Blob([bytes], { type: r.mime }));
    }
    return custom[m];
  }
  async function play(m, arg) {
    const c = pick(m);
    if (!cfg.enabled || c === 'off') return null;
    log.push({ at: Date.now(), m, c });
    try {
      if (c === 'rec' && RECORDED[m]) { const r = RECORDED[m]; return await S.playFile('sounds/' + r.file, { loop: LOOPS.has(m), db: r.db, offset: r.offset, duration: r.duration }); }
      if (c === 'custom') { const url = await customUrl(m); if (url) return await S.playFile(url, { loop: LOOPS.has(m) }); }
      return GEN[m](arg); // generated (also the fallback when a recording or upload is missing)
    } catch (e) { console.warn('sound failed', m, e); return null; }
  }
  return {
    play,
    picked: pick,
    setConfig(sound, customMoments = []) {
      cfg = { ...cfg, ...(sound || {}) };
      S.setVolume(cfg.volume ?? 0.8);
      const list = customMoments.join(',');
      if (list !== customList) { Object.values(custom).forEach((u) => URL.revokeObjectURL(u)); Object.keys(custom).forEach((k) => delete custom[k]); customList = list; }
      if (!cfg.enabled) Object.keys(loops).forEach((m) => this.stopLoop(m));
    },
    hasLoop: (m) => !!loops[m] || !!pending[m],
    startLoop(m, delay = 0) {
      if (loops[m] || pending[m]) return;
      pending[m] = setTimeout(async () => { const ctl = await play(m); delete pending[m]; if (ctl) loops[m] = ctl; }, delay * 1000);
    },
    stopLoop(m, fade) { clearTimeout(pending[m]); delete pending[m]; loops[m]?.stop?.(fade); delete loops[m]; },
    setIntensity(m, x) { loops[m]?.setIntensity?.(x); },
  };
}

// Drives the projector's sound from what is on screen. Returns what the page needs for the "enable sound" prompt
// and the reveal timeline hooks.
export function useShowSound(state, shown, left) {
  const ref = useRef(null);
  if (!ref.current) ref.current = createDirector();
  const d = ref.current;
  const [unlocked, setUnlocked] = useState(false);
  const ev = state?.event, t = state?.team;
  const enabled = ev?.sound?.enabled !== false;

  useEffect(() => { d.setConfig(ev?.sound, ev?.custom_sounds || []); }, [JSON.stringify(ev?.sound), JSON.stringify(ev?.custom_sounds)]); // eslint-disable-line

  // the projector window opens with autoplay allowed, so sound starts by itself; in an ordinary browser tab
  // the first click or key press turns it on instead
  useEffect(() => { S.tryAutoStart().then((ok) => ok && setUnlocked(true)); }, []);
  useEffect(() => {
    if (unlocked) return;
    const on = () => S.unlock().then(() => setUnlocked(true)).catch(() => {});
    window.addEventListener('pointerdown', on); window.addEventListener('keydown', on);
    return () => { window.removeEventListener('pointerdown', on); window.removeEventListener('keydown', on); };
  }, [unlocked]);

  // scene changes
  const prevKind = useRef(null);
  useEffect(() => {
    if (!unlocked || !shown) return;
    if (shown.kind !== 'idle') d.stopLoop('ambient', 1.5);
    if (shown.kind !== 'voting') d.stopLoop('suspense', 0.6);
    if (shown.kind === 'pitch') setTimeout(() => d.play('pitch'), 150);   // as the team name starts to land
    if (shown.kind === 'board') setTimeout(() => d.play('fanfare'), 300); // with the first leaderboard row
    if (shown.kind === 'idle') d.startLoop('ambient');
    prevKind.current = shown.kind;
  }, [shown?.key, unlocked]); // eslint-disable-line

  // voting: optional opening gong, suspense bed that intensifies, ticks, heartbeat, lock stinger
  const v = useRef({ team: null, last: null, votes: 0, dripAt: 0, lockedFor: null });
  useEffect(() => {
    if (!unlocked || shown?.kind !== 'voting' || !t) return;
    const s = v.current;
    if (s.team !== t.id) Object.assign(s, { team: t.id, last: null, votes: t.votes, lockedFor: null });
    const open = left > 0;
    if (open && !d.hasLoop('suspense')) {
      if (s.last === null) { d.play('votingStart'); d.startLoop('suspense', d.picked('votingStart') === 'off' ? 0 : 1.2); } else d.startLoop('suspense'); // re-opened / extended
      s.lockedFor = null;
    }
    if (open && left !== s.last) {
      d.setIntensity('suspense', 1 - Math.min(left, 60) / 60);
      d.play('tick', left <= 10);
      if (left <= 10) d.play('heartbeat', 0.6 + (10 - left) * 0.04);
    }
    if (!open && s.last !== null && s.lockedFor !== t.closes_at) {
      d.stopLoop('suspense', 0.25); d.play('locked'); s.lockedFor = t.closes_at;
    }
    s.last = left;
  }, [left, unlocked, shown?.key, t?.id, t?.closes_at]); // eslint-disable-line

  // a soft pluck as votes arrive (at most ~2 a second)
  useEffect(() => {
    const s = v.current;
    if (!unlocked || shown?.kind !== 'voting' || !t || left <= 0) { if (t) s.votes = t.votes; return; }
    if (t.votes > s.votes && Date.now() - s.dripAt > 450) { d.play('voteDrip', t.votes); s.dripAt = Date.now(); }
    s.votes = t.votes;
  }, [t?.votes]); // eslint-disable-line

  // called by the projector the moment one screen starts sliding out: the whoosh peaks at the hand-over
  const transition = (from, to) => { if (unlocked && from && from !== to && to !== 'reveal' && to !== 'winners') d.play('transition', 0.85); };

  // reveal timeline hooks (called by the Reveal scene at each step)
  const drum = useRef(null);
  const reveal = {
    async onPhase(n, judges = 0) {
      if (!unlocked) return;
      if (n === 1) drum.current = await d.play('drumroll', 2.2);                    // exactly as long as the bars grow
      if (n === 2) { drum.current?.stop?.(0.4); drum.current = null; for (let i = 0; i < judges; i++) setTimeout(() => d.play('judge', i), i * 350); }
      if (n === 3) d.play('riser', judges || 2.1);                                     // peaks as the final score lands
    },
    onFinal() { if (!unlocked) return; d.play('finalHit'); setTimeout(() => d.play('applause'), 150); },
  };
  // winners podium (called by the Winners scene): a chime for third and second, a drumroll, then the winner
  const podium = {
    async onStep(step) {
      if (!unlocked) return;
      if (step === 'third') d.play('judge', 0);
      if (step === 'second') d.play('judge', 2);
      if (step === 'roll') drum.current = await d.play('drumroll', 3);
      if (step === 'first') {
        drum.current?.stop?.(0.3); drum.current = null;
        d.play('finalHit'); setTimeout(() => d.play('applause'), 150); setTimeout(() => d.play('fanfare'), 900);
      }
    },
  };
  return { needsClick: enabled && !unlocked, reveal, podium, transition };
}
