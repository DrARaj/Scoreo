// Sound Lab: audition every candidate sound per moment (generated vs recorded CC0/public domain), pick one each,
// and hear the whole voting minute / reveal with your picks. Nothing here changes the live show.
import { useEffect, useRef, useState } from 'react';
import * as S from '../lib/sounds.js';
import { Masthead, toast } from '../ui.jsx';

const MOMENTS = [
  { id: 'suspense', title: 'Voting music', when: 'Loops while voting is open and speeds up as time runs out (KBC-style).', loop: true, gen: [['suspense', 'Original KBC-style suspense (generated)']] },
  { id: 'tick', title: 'Clock tick', when: 'Every second of the countdown.', gen: [['tick', 'Woodblock tick (generated)']] },
  { id: 'heartbeat', title: 'Last 10 seconds', when: 'A heartbeat joins the ticks in the final 10 seconds.', gen: [['heartbeat', 'Heartbeat (generated)']] },
  { id: 'votingStart', title: 'Voting opens', when: 'The moment the host presses Open voting.', gen: [['votingStart', 'Deep gong (generated)']] },
  { id: 'locked', title: 'Time up, votes locked', when: 'When the countdown hits zero.', gen: [['locked', '"Lock" stinger (generated)']] },
  { id: 'pitch', title: '"Now pitching"', when: 'When a team is put on screen.', gen: [['pitchSting', 'Brass sting (generated)']] },
  { id: 'transition', title: 'Screen change', when: 'A soft whoosh as one screen slides to the next.', gen: [['whoosh', 'Whoosh (generated)']] },
  { id: 'drumroll', title: 'Reveal: drumroll', when: 'While the audience score bar grows.', gen: [['drumroll', 'Snare roll (generated)']] },
  { id: 'judge', title: "Reveal: each judge's score", when: 'As each judge card appears (the generated bell climbs in pitch per judge).', gen: [['judgeChime', 'Rising bell (generated)']] },
  { id: 'riser', title: 'Build-up before the final score', when: 'New idea: tension rises for ~1.5 s just before the final number.', gen: [['riser', 'Riser (generated)']] },
  { id: 'finalHit', title: 'Final score lands', when: 'The big moment, with the gold sparks.', gen: [['finalHit', 'Impact + cymbal + chord (generated)']] },
  { id: 'applause', title: 'Applause', when: 'Right after the final score.', gen: [['applauseSynth', 'Applause (generated, rough)']] },
  { id: 'fanfare', title: 'Leaderboard fanfare', when: 'When the standings appear.', gen: [['fanfare', 'Brass fanfare (generated)']] },
  { id: 'voteDrip', title: 'Votes coming in', when: 'New idea: a soft pluck as votes arrive, rising as the count grows.', gen: [['voteDrip', 'Soft rising pluck (generated)']] },
  { id: 'ambient', title: 'Welcome screen ambience', when: 'Very soft pad behind the QR screen (can be left off).', loop: true, gen: [['ambient', 'Soft pad (generated)']] },
];
const DEFAULTS = { suspense: 'gen:suspense', tick: 'gen:tick', heartbeat: 'gen:heartbeat', votingStart: 'gen:votingStart', locked: 'gen:locked',
  pitch: 'gen:pitchSting', transition: 'gen:whoosh', drumroll: 'gen:drumroll', judge: 'gen:judgeChime', riser: 'gen:riser',
  finalHit: 'gen:finalHit', applause: 'gen:applauseSynth', fanfare: 'gen:fanfare', voteDrip: 'gen:voteDrip', ambient: 'off' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function SoundLab() {
  const [manifest, setManifest] = useState({});
  const [picks, setPicks] = useState(() => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('pp_sound_picks') || '{}') }; } catch { return DEFAULTS; } });
  const [playing, setPlaying] = useState(null);
  const [vol, setVol] = useState(0.8);
  const [busy, setBusy] = useState('');
  const loops = useRef({});
  const counters = useRef({ judge: 0, drip: 0 });
  useEffect(() => { fetch('sound-lab/manifest.json').then((r) => r.json()).then(setManifest).catch(() => setManifest({})); }, []);
  useEffect(() => { try { localStorage.setItem('pp_sound_picks', JSON.stringify(picks)); } catch {} }, [picks]);
  useEffect(() => { S.setVolume(vol); }, [vol]);

  // play one option; loops toggle
  async function play(moment, choice, arg) {
    await S.unlock();
    const m = MOMENTS.find((x) => x.id === moment);
    const key = moment + '|' + choice;
    if (m.loop && loops.current[moment]) { loops.current[moment].stop(); delete loops.current[moment]; setPlaying(null); if (playing === key) return; }
    if (choice === 'off') return null;
    const [kind, id] = [choice.slice(0, 3), choice.slice(4)];
    let ctl;
    if (kind === 'gen') {
      const a = arg ?? (id === 'judgeChime' ? counters.current.judge++ : id === 'voteDrip' ? (counters.current.drip += 25) : undefined);
      ctl = S[id](a);
    } else ctl = await S.playFile('sound-lab/' + id, { loop: m.loop });
    if (m.loop) { loops.current[moment] = ctl; setPlaying(key); }
    return ctl;
  }
  const stopAll = () => { Object.values(loops.current).forEach((c) => c.stop()); loops.current = {}; setPlaying(null); };

  // the whole voting minute, with the current picks
  async function demoVoting(secs = 20) {
    stopAll(); setBusy('voting'); counters.current.drip = 0;
    try {
    await play('votingStart', picks.votingStart);
    await sleep(900);
    const bed = await play('suspense', picks.suspense);
    for (let left = secs; left > 0; left--) {
      bed?.setIntensity?.(1 - left / secs);
      play('tick', picks.tick, left <= 10);
      if (left <= 10) play('heartbeat', picks.heartbeat, 0.6 + (10 - left) * 0.04);
      if (Math.random() < 0.7) setTimeout(() => play('voteDrip', picks.voteDrip), 300 + Math.random() * 500);
      await sleep(1000);
    }
    bed?.stop?.(0.2); delete loops.current.suspense; setPlaying(null);
    await play('locked', picks.locked);
    } catch (e) { toast('A sound failed: ' + e.message, true); } finally { setBusy(''); }
  }
  // the whole reveal, with the current picks
  async function demoReveal() {
    stopAll(); setBusy('reveal'); counters.current.judge = 0;
    try {
    await play('transition', picks.transition); await sleep(900);
    await play('drumroll', picks.drumroll); await sleep(2400);
    for (let i = 0; i < 6; i++) { await play('judge', picks.judge, i); await sleep(450); }
    await sleep(500);
    await play('riser', picks.riser); await sleep(1600);
    await play('finalHit', picks.finalHit); await sleep(250);
    await play('applause', picks.applause); await sleep(4500);
    await play('fanfare', picks.fanfare);
    } catch (e) { toast('A sound failed: ' + e.message, true); } finally { setBusy(''); }
  }

  const summary = JSON.stringify(picks, null, 1);
  return (
    <>
      <Masthead title="Sound Lab" sub="Pick one sound for each moment of the show" wide />
      <main className="wrap wide" style={{ paddingBottom: 60 }}>
        <section className="card">
          <h1>Listen, compare, pick</h1>
          <p>Every moment below has <strong>generated</strong> options (original, made live in the browser, no licence needed)
            and <strong>recorded</strong> options (CC0 or public domain files from Wikimedia Commons and Kenney.nl, with their source).
            Press ▶ to listen, tick the one you like. Your picks are saved in this browser.</p>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn gold" disabled={!!busy} onClick={() => demoVoting(20)}>{busy === 'voting' ? 'Playing…' : '▶ Hear a 20-second vote'}</button>
            <button className="btn gold" disabled={!!busy} onClick={demoReveal}>{busy === 'reveal' ? 'Playing…' : '▶ Hear a reveal'}</button>
            <button className="btn ghost" onClick={stopAll}>■ Stop loops</button>
            <label className="row small" style={{ margin: 0, fontWeight: 400 }}>Volume
              <input type="range" min="0" max="1" step="0.05" value={vol} onChange={(e) => setVol(+e.target.value)} style={{ width: 140 }} /></label>
          </div>
        </section>

        {MOMENTS.map((m) => {
          const options = [...m.gen.map(([id, label]) => ({ key: 'gen:' + id, label, licence: 'Original' })),
            ...(manifest[m.id] || []).map((r) => ({ key: 'rec:' + r.file, label: r.label, licence: r.licence, source: r.source })),
            { key: 'off', label: 'No sound here', licence: '' }];
          return (
            <section className="card" key={m.id}>
              <h2 style={{ marginBottom: 2 }}>{m.title}</h2>
              <p className="muted small">{m.when}</p>
              <div className="sl-grid">
                {options.map((o) => (
                  <label key={o.key} className={`sl-opt ${picks[m.id] === o.key ? 'on' : ''}`}>
                    <input type="radio" name={m.id} checked={picks[m.id] === o.key} onChange={() => setPicks({ ...picks, [m.id]: o.key })} />
                    <span className="sl-name">{o.label}</span>
                    {o.licence && <span className={`pill ${o.licence === 'Original' ? 'live' : ''}`}>{o.licence}</span>}
                    {o.source && <a className="small" href={o.source} target="_blank" rel="noreferrer">source</a>}
                    {o.key !== 'off' && <button type="button" className="btn sm" onClick={(e) => { e.preventDefault(); play(m.id, o.key); }}>
                      {m.loop && playing === m.id + '|' + o.key ? '■' : '▶'}</button>}
                  </label>
                ))}
              </div>
            </section>
          );
        })}

        <section className="card">
          <h2>Your picks</h2>
          <p className="muted small">When you're happy, copy this and send it back (or just tell me "use my picks", they're saved in this browser).</p>
          <textarea readOnly rows={8} value={summary} onFocus={(e) => e.target.select()} />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(summary); toast('Picks copied'); } catch { toast('Select the text above and copy it', true); } }}>Copy picks</button>
            <button className="btn ghost" onClick={() => setPicks(DEFAULTS)}>Reset to suggestions</button>
          </div>
        </section>
      </main>
    </>
  );
}
