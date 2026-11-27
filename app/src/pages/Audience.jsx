// Audience phone: scan → score 0–10 → "Lock kiya jaaye?" → locked. Light motion only (no WebGL).
import { useEffect, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { configured, deviceId, timed, rpc, usePoll, useNow, secondsLeft, applyBrand } from '../lib/api.js';
import { Masthead, Footer, toast, Live, useEnter, Ring, reduced } from '../ui.jsx';
import SplitText from '../bits/SplitText.jsx';
import BlurText from '../bits/BlurText.jsx';
import ClickSpark from '../bits/ClickSpark.jsx';
import StarBorder from '../bits/StarBorder.jsx';

const SPARKS = ['#c9965e', '#e6c083', '#f3dfb5', '#0a5a85'];

export default function Audience() {
  const device = useMemo(deviceId, []);
  // poll faster while a pitch is being voted on, so added time or an early close shows up within about a second
  const [voting, setVoting] = useState(false);
  const [state, , refresh] = usePoll(() => timed('get_state', { _device: device }), voting ? 1000 : 2500, voting ? 500 : 1500, configured);
  useEffect(() => setVoting(!!(state?.team?.opened_at && !state.team.revealed)), [state]);
  useNow(250);
  const [score, setScore] = useState(null);     // where the slider is
  const [pending, setPending] = useState(null); // the score waiting for "Lock"
  const [sending, setSending] = useState(false);
  const ev = state?.event, t = state?.team;
  useEffect(() => applyBrand(ev), [ev?.color_primary, ev?.color_accent, ev?.brand_rev]);
  useEffect(() => { setScore(null); setPending(null); }, [t?.id]);

  const left = t ? secondsLeft(t.closes_at) : 0;
  let view = 'loading';
  if (!configured) view = 'setup';
  else if (state) {
    if (ev.jury_weight === 100) view = 'jury'; // round 2: scored by the jury only, no voting
    else if (!t || ev.screen === 'idle') view = 'wait';
    else if (t.my_vote !== null) view = 'voted';
    else if (t.opened_at && left > 0) view = pending === null ? 'vote' : 'confirm';
    else view = t.opened_at ? 'closed' : 'pitch';
  }
  const stage = useEnter(view + (t?.id ?? ''));

  async function lock() {
    if (sending || pending === null) return;
    setSending(true);
    try {
      await rpc('cast_vote', { _team: t.id, _device: device, _score: pending });
      navigator.vibrate?.(60);
      await refresh(); // the server keeps the first vote per phone; show what it recorded
    } catch (err) {
      toast(err.message.includes('closed') ? 'Voting just closed. Your vote was not counted.' : 'Could not send your vote. Check your internet and tap Lock again.', true);
      refresh();
    } finally { setSending(false); }
  }

  return (
    <>
      <Masthead title={ev?.title ?? 'Public Health Innovation Challenge'} sub={ev?.subtitle ?? ''} round={ev?.round_label} compact={view === 'vote' || view === 'confirm'} />
      <ClickSpark sparkColor={SPARKS} sparkCount={14} sparkRadius={46} sparkSize={16} shape="star" duration={700} disabled={reduced()}>
        <main className="wrap" aria-live="polite" style={{ minHeight: '60vh' }}>
          <section className="card" ref={stage} key={view}>
            {view === 'setup' && <><h1 data-in>Not set up yet</h1><p data-in>The organiser still needs to connect this page to the database (config.js).</p></>}
            {view === 'loading' && <p data-in className="center"><span className="pulse-dot" />Connecting…</p>}
            {view === 'jury' && <div className="center">
              <p data-in className="eyebrow">Jury round</p>
              <BlurText text="This round is scored by the jury only" className="team-name mid" animateBy="words" delay={120} />
              <p data-in className="muted small">There is no audience voting this time. Thank you for joining us. Watch the big screen for the verdicts.</p>
            </div>}
            {view === 'wait' && <div className="center">
              <p data-in className="eyebrow">Stay with us</p>
              <BlurText text="Waiting for the next pitch" className="team-name" animateBy="words" delay={120} />
              <p data-in className="muted small">Keep this page open. Voting appears here when the host opens it.</p>
            </div>}
            {view === 'pitch' && <>
              <p data-in className="eyebrow">Now pitching</p>
              <SplitText key={t.name} text={t.name} tag="h1" className="team-name" textAlign="left" delay={35} duration={0.7} />
              <p data-in>{t.pitch}</p>
              <p data-in className="muted small">Voting opens here when the pitch ends.</p>
            </>}
            {view === 'vote' && <>
              <div className="row between" data-in>
                <span className="eyebrow" style={{ margin: 0 }}>Your score for</span>
                <Ring left={left} size="md" />
              </div>
              <SplitText key={t.name} text={t.name} tag="h1" className="team-name" textAlign="left" delay={30} duration={0.6} />
              <p data-in className="muted">{t.pitch}</p>
              <div className={score === null ? 'meter untouched' : 'meter'} data-in>
                <output htmlFor="score" className="meter-val">{score ?? '?'}<small>/10</small></output>
                <input id="score" type="range" min="0" max="10" step="1" value={score ?? 5} onChange={(e) => setScore(+e.target.value)}
                  onPointerUp={(e) => setScore(+e.currentTarget.value)} onKeyUp={(e) => setScore(+e.currentTarget.value)}
                  aria-label={`Your score for ${t.name}, 0 to 10`} />
                <div className="meter-ticks" aria-hidden="true">{[...Array(11).keys()].map((n) => <span key={n}>{n}</span>)}</div>
                {score === null && <p className="meter-hint">Tap or drag along the bar to choose your score</p>}
              </div>
              <div className="vote-grid">
                <button data-in className="btn gold vote-btn" disabled={score === null} onClick={() => setPending(score)}>
                  {score === null ? 'Slide to score' : `Give ${score} out of 10`}</button>
              </div>
            </>}
            {view === 'confirm' && <>
              <div className="row between" data-in><span className="eyebrow" style={{ margin: 0 }}>{t.name}</span><Ring left={left} size="md" /></div>
              <p data-in className="lock-q">{pending}/10. Lock it in?</p>
              <p data-in className="lock-hi">Lock kiya jaaye?</p>
              <div className="vote-grid" data-in>
                <StarBorder as="button" onClick={lock} disabled={sending} color="#e6c083" backgroundColor="#03314f" textColor="#ffffff"
                  thickness={3} radius={20} stars={2} glow={0.9} sparkle style={{ width: '100%', minHeight: 84, fontSize: '1.5rem', fontWeight: 800 }}>
                  {sending ? 'Locking…' : '🔒 Lock my vote'}
                </StarBorder>
                <button className="btn ghost" onClick={() => setPending(null)} disabled={sending}>Change</button>
              </div>
              <p data-in className="muted small center">Once locked, your vote can't be changed.</p>
            </>}
            {view === 'voted' && <Voted t={t} />}
            {view === 'closed' && <div className="center">
              <BlurText text="Voting closed" className="team-name" animateBy="words" delay={120} />
              <p data-in className="muted">for <strong>{t.name}</strong>. Watch the big screen for the verdict.</p>
            </div>}
          </section>
        </main>
      </ClickSpark>
      <Footer text={ev?.footer_line} />
    </>
  );
}

function Voted({ t }) {
  const stamp = useRef(null);
  useEffect(() => {
    gsap.fromTo(stamp.current, { scale: 1.8, rotate: -14, autoAlpha: 0 },
      { scale: 1, rotate: -4, autoAlpha: 1, duration: reduced() ? 0.01 : 0.55, ease: 'back.out(1.6)', delay: 0.15 });
  }, []);
  return (
    <div className="center">
      <p data-in className="muted">Your score for <strong>{t.name}</strong></p>
      <p style={{ margin: '18px 0' }}><span className="stamp" ref={stamp}>{t.my_vote}/10</span></p>
      <p data-in className="muted small">Locked. Watch the big screen for the verdict.</p>
      <p data-in className="small"><strong><Live value={t.votes} /></strong> {t.votes === 1 ? 'vote' : 'votes'} so far. The audience average appears on the big screen when voting closes.</p>
    </div>
  );
}
