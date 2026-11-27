// Projector. WebGL ShaderGradient background + GSAP-choreographed scenes.
// Motion rules: ordinary scene changes travel LEFT (exit left, enter from the right, cut mid-motion);
// the reveal RISES (upward = verdict); the leaderboard ARRIVES (scales down into place).
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { configured, rpc, timed, usePoll, useNow, now, secondsLeft, qrSvg, usePublicBase, applyBrand } from '../lib/api.js';
import { Credits, Live, reduced } from '../ui.jsx';
import { startWalk, stepWalk } from '../lib/walk.js';
import SplitText from '../bits/SplitText.jsx';
import BlurText from '../bits/BlurText.jsx';
import ShinyText from '../bits/ShinyText.jsx';
import CountUp from '../bits/CountUp.jsx';
import StarBorder from '../bits/StarBorder.jsx';
import ClickSpark from '../bits/ClickSpark.jsx';
import { useShowSound } from '../lib/showSound.js';
import './screen.css';

const ShaderBg = lazy(() => import('./ShaderBg.jsx'));
const fmt = (n) => String(Math.round((+n || 0) * 10) / 10);
// final scores: exactly as stored (up to 2 decimals), the same figure the result screen counts up to
const fmtFinal = (n) => String(Math.round((+n || 0) * 100) / 100);
const GOLD = ['#e6c083', '#c9965e', '#f3dfb5', '#ffffff'];

export default function Screen() {
  const [state] = usePoll(() => timed('get_state', {}), 1000, 0, configured);
  const [results] = usePoll(() => rpc('get_results'), 2000, 0, configured);
  useNow(250);
  const ev = state?.event, t = state?.team;
  useEffect(() => applyBrand(ev), [ev?.color_primary, ev?.color_accent, ev?.brand_rev]);
  const rt = t && results?.teams.find((x) => x.id === t.id);
  const url = usePublicBase();                    // internet address when available, so any phone can open it
  const QR = useMemo(() => qrSvg(url), [url]);
  useSecondBoundary(t?.closes_at); // re-render exactly when the countdown changes, so number, tick and lock land together
  const left = t ? secondsLeft(t.closes_at) : 0;
  const juryOnly = ev?.jury_weight === 100; // round 2: no audience voting, so no QR, no audience figures

  // which scene the host wants; null = its data hasn't arrived yet (keep what's on screen)
  let want = state ? { key: 'idle', kind: 'idle' } : null;
  if (state && ev.screen === 'pitch' && t) want = { key: 'pitch' + t.id, kind: 'pitch', id: t.id };
  if (state && ev.screen === 'voting' && t) want = { key: 'voting' + t.id, kind: 'voting', id: t.id };
  if (state && ev.screen === 'reveal') want = rt && rt.revealed ? { key: 'reveal' + t.id, kind: 'reveal', id: t.id } : null;
  if (state && ev.screen === 'leaderboard') want = results ? { key: 'board', kind: 'board' } : null;
  if (state && ev.screen === 'winners') want = results ? { key: 'winners', kind: 'winners' } : null;

  const [shown, setShown] = useState(null);
  const stage = useRef(null);
  const { needsClick, reveal, podium, transition } = useShowSound(state, shown, left);
  useEffect(() => {
    if (!want || want.key === shown?.key) return;
    if (!shown || reduced()) return setShown(want);
    transition(shown.kind, want.kind); // whoosh starts with the slide-out and peaks at the hand-over
    gsap.to(stage.current, { x: -160, autoAlpha: 0, duration: 0.38, ease: 'power4.in', onComplete: () => setShown(want) });
  }, [want?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!shown || !stage.current) return;
    const from = shown.kind === 'reveal' || shown.kind === 'winners' ? { y: 160 } : shown.kind === 'board' ? { scale: 1.14 } : { x: 200 };
    gsap.fromTo(stage.current, { ...from, autoAlpha: 0 },
      { x: 0, y: 0, scale: 1, autoAlpha: 1, duration: reduced() ? 0.01 : 0.62, ease: 'power4.out' });
  }, [shown?.key]);

  // safety net: if this laptop can't run the shader smoothly (no GPU / acceleration off), drop to a static gradient
  const [gpuOk, setGpuOk] = useState(true);
  useEffect(() => {
    let n = 0, raf, t0 = 0;
    const f = (ts) => { if (!t0) t0 = ts; n++; if (ts - t0 < 3000) raf = requestAnimationFrame(f); else if (n / 3 < 30) setGpuOk(false); };
    const start = setTimeout(() => { raf = requestAnimationFrame(f); }, 4000); // let the shader warm up first
    return () => { clearTimeout(start); cancelAnimationFrame(raf); };
  }, []);

  let mood = 'idle';
  if (shown?.kind === 'voting') mood = left > 0 ? (left <= 10 ? 'urgent' : 'voting') : 'idle';
  if (shown?.kind === 'reveal' || shown?.kind === 'winners') mood = 'reveal';
  if (shown?.kind === 'board') mood = 'leaderboard';

  const [isFs, setFs] = useState(false);
  useEffect(() => {
    const k = (e) => { if (e.key === 'f' || e.key === 'F') toggleFs(); };
    const c = () => setFs(!!document.fullscreenElement);
    document.addEventListener('keydown', k); document.addEventListener('fullscreenchange', c);
    return () => { document.removeEventListener('keydown', k); document.removeEventListener('fullscreenchange', c); };
  }, []);

  if (!configured) return <div className="scr"><div className="scr-stage"><h1 className="s-team">Connect config.js</h1></div></div>;
  const team = shown?.id && shown.id === t?.id ? t : null;
  const rteam = shown?.id ? results?.teams.find((x) => x.id === shown.id) : null;
  const order = results && shown?.id ? results.teams.findIndex((x) => x.id === shown.id) + 1 : 0;

  return (
    <div className="scr">
      {!reduced() && gpuOk && <Suspense fallback={null}><ShaderBg mood={mood} /></Suspense>}
      <div className="scr-scrim" />
      {shown?.kind === 'idle' && <img className="s-campus" src="brand/campus.webp" alt="" />}
      {shown?.kind === 'idle' && <div className="s-credits">{ev?.round_label && <p className="s-round"><i />{ev.round_label}<i /></p>}<Credits loop /></div>}
      <div className="scr-top">
        {/* partner credits stay up on every scene: a compact plate here, the full labelled rail on the welcome screen.
            No title beside it: the welcome screen carries the title, every other scene has its own heading. */}
        {/* voting, result, leaderboard and winners: every logo on one plate, the event title beside it */}
        {['voting', 'reveal', 'board', 'winners'].includes(shown?.kind)
          ? <div className="scr-brand"><Credits labels={false} replay={shown.key} />
            <div className="scr-title"><strong>{ev?.title}</strong><span>{ev?.subtitle}</span>{ev?.round_label && <em>{ev.round_label}</em>}</div></div>
          : shown && shown.kind !== 'idle' && <div className="scr-brand"><Credits labels={false} replay={shown.key} /></div>}
        {/* small QR during the pitch; while voting it moves into the scene, large; none on the result or leaderboard.
            Always the same address. */}
        {shown?.kind === 'pitch' && !juryOnly && <div className="mini-qr">Scan to vote<i dangerouslySetInnerHTML={{ __html: QR }} /></div>}
      </div>
      <main className="scr-stage" ref={stage} aria-live="polite">
        {shown?.kind === 'idle' && <Idle ev={ev} url={url} QR={QR} juryOnly={juryOnly} />}
        {shown?.kind === 'pitch' && team && <Pitch t={team} order={order} total={results?.teams.length} />}
        {shown?.kind === 'voting' && team && <Voting t={team} left={left} judges={results?.jurors.length ?? 0} QR={QR} juryOnly={juryOnly} />}
        {shown?.kind === 'reveal' && rteam && <Reveal t={rteam} weight={results.event.jury_weight} juryOnly={juryOnly} sound={reveal} />}
        {shown?.kind === 'board' && results && <Board teams={results.teams} juryOnly={juryOnly} />}
        {shown?.kind === 'winners' && results && <Winners teams={results.teams} sound={podium} />}
      </main>
      {!isFs && <button className="btn" id="fs" onClick={toggleFs}>Full screen (F)</button>}
      {needsClick && <div className="sound-hint">🔊 Click anywhere or press F to turn on sound</div>}
    </div>
  );
}

// Re-render exactly at each whole second before closesAt (plus a few ms), instead of up to 250 ms late.
function useSecondBoundary(closesAt) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!closesAt) return;
    let timer;
    const arm = () => {
      const ms = Date.parse(closesAt) - now();
      if (ms < -1000) return;
      timer = setTimeout(() => { setTick((n) => n + 1); arm(); }, ((ms % 1000) + 1000) % 1000 + 5);
    };
    arm();
    return () => clearTimeout(timer);
  }, [closesAt]);
}

function toggleFs() {
  return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
}

function Idle({ ev, url, QR, juryOnly }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (reduced()) return;
    const ctx = gsap.context(() => {
      gsap.from('.s-qr', { x: 80, autoAlpha: 0, duration: 0.9, delay: 0.3, ease: 'power4.out' });
    }, ref);
    return () => ctx.revert();
  }, []);
  return (
    <div className="s-idle" ref={ref}>
      <div>
        <SplitText text={ev.title} tag="h1" textAlign="left" splitType="words" delay={90} duration={0.9} from={{ opacity: 0, y: 60 }} />
        <p className="s-sub">{ev.subtitle}</p>
        {/* welcome and theme lines: host page, "Event, branding and scoring"; an empty line is not shown */}
        {ev.welcome_line && <p className="s-conclave">{ev.welcome_line}</p>}
        {ev.theme_line && <p className="s-theme">&ldquo;{ev.theme_line}&rdquo;</p>}
        {/* after the winners the event is over: thank people, and no QR (there is nothing left to vote on) */}
        {ev.winners_shown && <p className="s-thanks">Thank you for joining us. Congratulations to every team.</p>}
      </div>
      {!ev.winners_shown && !juryOnly && <div className="s-qr">
        {/* the same gold-rimmed plate as the partner logos, two lights circling its rim; the call to action sits under it between gold rules */}
        <StarBorder as="div" className="qr-plate" color="#e6c083" thickness={3} radius={30} stars={2} glow={1} sparkle
          backgroundColor="linear-gradient(140deg, #f3dfb5, rgba(201,150,94,.55) 45%, #e6c083)">
          <div className="qr" dangerouslySetInnerHTML={{ __html: QR }} />
        </StarBorder>
        <p className="qr-cta"><i />Scan to vote<i /></p>
        <small>{url}</small>
      </div>}
    </div>
  );
}

function Pitch({ t, order, total }) {
  return (
    <div>
      <p className="s-eyebrow">Now pitching</p>
      <SplitText key={t.name} text={t.name} tag="h1" className="s-team" textAlign="left" delay={40} duration={0.8} from={{ opacity: 0, y: 80 }} />
      {t.pitch && <BlurText text={t.pitch} className="s-pitch" animateBy="words" delay={60} />}
      {order > 0 && <p className="s-meta">Team {order} of {total}</p>}
    </div>
  );
}

function Voting({ t, left, judges, QR, juryOnly }) {
  const avg = Math.round(t.avg_score * 10) / 10;
  const closed = left <= 0;
  const real = closed && t.avg_score != null; // the server sends the real average only after voting closes
  // added time can push `left` past 60: the ring then refills to full and drains from there
  const peak = useRef(60);
  if (left > peak.current) peak.current = left;
  // while voting is open the bar is a decoy (lib/walk.js) so nobody can read the real average and be swayed by it.
  // Each step finishes before the next one starts, so it moves smoothly instead of jerking back mid-slide.
  const [walk, setWalk] = useState(startWalk);
  useEffect(() => {
    if (closed || reduced() || juryOnly) return;
    let id, s = startWalk(); // fresh random start for every team, every time voting opens
    const step = () => { s = stepWalk(s); setWalk(s); id = setTimeout(step, s.ms); };
    step();
    return () => clearTimeout(id);
  }, [closed, juryOnly]);
  const stampRef = useRef(null);
  const numRef = useRef(null);
  useLayoutEffect(() => {
    if (closed && stampRef.current) gsap.fromTo(stampRef.current, { scale: 1.8, autoAlpha: 0, rotate: -14 }, { scale: 1, rotate: -5, autoAlpha: 1, duration: 0.5, ease: 'back.out(1.6)' });
  }, [closed]);
  useLayoutEffect(() => {
    if (!closed && numRef.current && !reduced()) gsap.fromTo(numRef.current, { yPercent: -30, autoAlpha: 0.2 }, { yPercent: 0, autoAlpha: 1, duration: 0.3, ease: 'power3.out' });
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="s-vote">
      <div>
        <p className="s-eyebrow">{closed ? (juryOnly ? 'Scoring closed' : 'Voting closed') : juryOnly ? 'Jury scoring in progress' : 'Score this pitch from 0 to 10'}</p>
        <SplitText key={t.name} text={t.name} tag="h1" className="s-team" textAlign="left" delay={30} duration={0.6} />
        {!juryOnly && <div className="bars">
          <div className="bar score"><span>Average</span><div className="trk">{/* while voting is open the bar drifts at random so nobody can read the real average and be swayed by it */}
            {real ? <div className="fill" style={{ width: avg * 10 + '%' }} />
              : <div className="fill" style={{ width: walk.w + '%', transition: `width ${walk.ms}ms ease-in-out` }} />}</div>
            <div className="val">{real ? <Live value={avg} /> : '?'}<small>out of 10</small></div></div>
        </div>}
        <div className="counts" style={juryOnly ? { marginTop: '5vmin' } : undefined}>
          {!juryOnly && <div><b><Live value={t.votes} /></b><span>audience votes</span></div>}
          <div><b><Live value={t.jury_done} />/{judges}</b><span>judges scored</span></div>
        </div>
      </div>
      {closed
        ? <div className="vote-side"><span className="closed-stamp" ref={stampRef}>Locked</span></div>
        : <div className="vote-side">
            <div className="ring-lg" role="timer" aria-label={`${left} seconds left`}>
              <svg viewBox="0 0 100 100"><circle className="trk" cx="50" cy="50" r="44" />
                <circle className="arc" cx="50" cy="50" r="44" pathLength="100" strokeDasharray="100"
                  strokeDashoffset={100 - Math.min(100, (left / peak.current) * 100)} style={left <= 10 ? { stroke: '#ff7a5c' } : undefined} /></svg>
              <b ref={numRef}>{left}</b>
            </div>
            {/* big enough to scan from the back of the hall while voting is open */}
            {!juryOnly && <figure className="vote-qr"><i dangerouslySetInnerHTML={{ __html: QR }} /><figcaption>Scan to vote</figcaption></figure>}
          </div>}
    </div>
  );
}

const VERDICT_IN = 0.9;  // the three verdict figures rise in over 0.9 s (0.6 s each, 0.15 s apart)
const LAND_AFTER = 1.2;  // then the final score lands, with the gold sparks and the final hit

// KBC-style staged verdict: title, pause, bars, judges one by one, pause, final score + gold burst.
function Reveal({ t, weight, juryOnly, sound }) {
  const [phase, setPhase] = useState(0);
  const ref = useRef(null);
  const spark = useRef(null);
  useLayoutEffect(() => {
    const r = reduced();
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.from('.s-eyebrow, .s-team', { y: 50, autoAlpha: 0, stagger: 0.12, duration: r ? 0.01 : 0.6, ease: 'power4.out' })
        .to({}, { duration: r ? 0 : 0.6 }) // stillness before the numbers
        .addLabel('build') // one long build-up runs from here until the final score lands
        .call(() => { setPhase(1); sound?.onPhase(1, 0, r ? 0 : tl.labels.land - tl.labels.build); })
        .to('.bar .fill', { width: (i, el) => el.dataset.w + '%', duration: r ? 0.01 : 2.2, ease: 'power3.out' })
        .call(() => { setPhase(2); sound?.onPhase(2, t.jury.length); })
        .from('.judge', { y: 40, autoAlpha: 0, stagger: r ? 0 : 0.35, duration: r ? 0.01 : 0.5, ease: 'back.out(1.5)' })
        .to({}, { duration: r ? 0 : 0.7 }) // the dramatic comma
        .call(() => setPhase(3))
        .from('.verdict > div', { y: 60, autoAlpha: 0, stagger: 0.15, duration: r ? 0.01 : 0.6, ease: 'power4.out' })
        .addLabel('land', '+=' + LAND_AFTER) // the final score lands: the build-up peaks here
        .call(() => {
          sound?.onFinal();
          const f = ref.current?.querySelector('.final b'), box = ref.current?.getBoundingClientRect();
          if (!f || !box || r) return;
          const b = f.getBoundingClientRect();
          for (let i = 0; i < 3; i++) setTimeout(() => spark.current?.spark(b.left - box.left + b.width / 2, b.top - box.top + b.height / 2), i * 180);
        }, null, 'land');
    }, ref);
    return () => ctx.revert();
  }, []);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <ClickSpark ref={spark} sparkColor={GOLD} sparkCount={22} sparkRadius={140} sparkSize={30} shape="star" duration={1100} glow={0.8}>
        <p className="s-eyebrow">The verdict</p>
        <h1 className="s-team">{t.name}</h1>
        {!juryOnly && <div className="bars">
          <div className="bar score"><span>Audience</span><div className="trk"><div className="fill" data-w={t.audience_pct} style={{ transition: 'none' }} /></div>
            <div className="val">{t.votes
              ? <><CountUp to={t.audience_pct} duration={2.2} startWhen={phase >= 1} /><small>out of 100, from {t.votes} {t.votes === 1 ? 'vote' : 'votes'}</small></>
              : <small>No audience votes</small>}</div></div>
        </div>}
        <div className="judges" style={juryOnly ? { marginTop: '4vmin' } : undefined}>
          {t.jury.length ? t.jury.map((j) => (
            <div className="judge" key={j.juror}><span>{j.juror}</span>{j.institution && <small>{j.institution}</small>}<b><CountUp to={+j.total} duration={1} startWhen={phase >= 2} />/{+j.max_total}</b></div>
          )) : <p className="s-meta">No jury scores were submitted.</p>}
        </div>
        <div className="verdict" style={juryOnly ? { gridTemplateColumns: '1fr' } : undefined}>
          {!juryOnly && <div><span>Jury ({weight}%)</span><b><CountUp to={t.jury_pct} duration={1.2} startWhen={phase >= 3} /></b></div>}
          {!juryOnly && <div><span>Audience ({100 - weight}%)</span><b><CountUp to={t.audience_pct} duration={1.2} startWhen={phase >= 3} /></b></div>}
          <div className="final"><span>Final score</span>
            <b><ShinyText color="#e6c083" shineColor="#ffffff" speed={2.4}><CountUp to={t.final} duration={reduced() ? 0.01 : VERDICT_IN + LAND_AFTER} startWhen={phase >= 3} /></ShinyText></b></div>
        </div>
      </ClickSpark>
    </div>
  );
}

// highest final first; a tie goes to the higher jury score
function Board({ teams, juryOnly }) {
  const ranked = teams.filter((x) => x.revealed).sort((a, b) => b.final - a.final || b.jury_pct - a.jury_pct);
  const leftCount = teams.length - ranked.length;
  const ref = useRef(null);
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from('.board li:not(.head)', { y: 50, autoAlpha: 0, stagger: { each: 0.09, from: 'end' }, duration: reduced() ? 0.01 : 0.6, ease: 'power4.out', delay: 0.3 });
    }, ref);
    return () => ctx.revert();
  }, [ranked.map((x) => x.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = juryOnly ? { gridTemplateColumns: '9vmin 1fr 14vmin 18vmin' } : undefined;
  return (
    <div ref={ref} className="s-board" style={{ '--rows': Math.max(ranked.length, 6), '--rest': Math.max(ranked.length, 6) - 1 }}>
      <div className="board-title">
        <h1>Leaderboard</h1>
        <p>{leftCount ? `Standings so far, ${leftCount} ${leftCount === 1 ? 'team' : 'teams'} still to pitch` : 'Final standings'}</p>
      </div>
      {!ranked.length && <p className="s-empty">Each team appears here once its result is revealed.</p>}
      <ol className={'board' + (!leftCount && ranked.length ? ' final' : '')}>
        <li className="head" style={cols}><span>Rank</span><span>Team</span><span className="n">Jury</span>{!juryOnly && <span className="n">Audience</span>}<span className="n">Final score</span></li>
        {ranked.map((x, i) => (
          <li key={x.id} className={i === 0 ? 'first' : ''} style={cols}>
            <span className="rank">{i + 1}</span><span className="name">{x.name}</span>
            <span className="n">{fmt(x.jury_pct)}</span>{!juryOnly && <span className="n">{fmt(x.audience_pct)}</span>}
            <span className="n fin">{fmtFinal(x.final)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// The podium: third place, a pause, the runner-up, a build-up, then the winner with the gold sparks and the fanfare.
// Same order as the leaderboard (highest final first; a tie goes to the higher jury score). Fewer than three revealed: shows what there is.
const PLACES = ['Winner', 'Runner-up', 'Third place'];
const PLACE_CLS = ['first', 'second', 'third'];
function Winners({ teams, sound }) {
  const top = teams.filter((x) => x.revealed).sort((a, b) => b.final - a.final || b.jury_pct - a.jury_pct).slice(0, 3);
  const ref = useRef(null);
  const spark = useRef(null);
  useLayoutEffect(() => {
    if (!top.length) return;
    const r = reduced();
    const ctx = gsap.context(() => {
      const rise = { y: 0, autoAlpha: 1, duration: r ? 0.01 : 0.9, ease: 'expo.out' };
      gsap.set('.pod', { y: 70, autoAlpha: 0 });
      const tl = gsap.timeline({ delay: r ? 0 : 0.8 });
      if (top[2]) tl.call(() => sound?.onStep('third')).to('.pod.third', rise).to({}, { duration: r ? 0 : 1.8 });
      if (top[1]) tl.call(() => sound?.onStep('second')).to('.pod.second', rise).to({}, { duration: r ? 0 : 1.6 });
      tl.call(() => sound?.onStep('roll')).to({}, { duration: r ? 0 : 3 })
        .call(() => {
          sound?.onStep('first');
          const f = ref.current?.querySelector('.pod.first .pod-name'), box = ref.current?.getBoundingClientRect();
          if (!f || !box || r) return;
          const b = f.getBoundingClientRect();
          for (let i = 0; i < 4; i++) setTimeout(() => spark.current?.spark(b.left - box.left + b.width / 2, b.top - box.top + b.height / 2), 300 + i * 200);
        })
        .to('.pod.first', { y: 0, autoAlpha: 1, duration: r ? 0.01 : 1.1, ease: 'back.out(1.4)' });
    }, ref);
    return () => ctx.revert();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="s-winners" style={{ position: 'relative' }}>
      <ClickSpark ref={spark} sparkColor={GOLD} sparkCount={26} sparkRadius={170} sparkSize={34} shape="star" duration={1300} glow={0.8}>
        <div className="board-title"><h1>Winners</h1></div>
        {!top.length && <p className="s-empty">The winners appear here once results are revealed.</p>}
        <div className="podium">
          {/* drawn runner-up, winner, third: the winner stands in the middle, highest */}
          {[1, 0, 2].filter((i) => top[i]).map((i) => (
            <div key={top[i].id} className={'pod ' + PLACE_CLS[i]}>
              <p className="pod-place">{PLACES[i]}</p>
              <p className="pod-name">{top[i].name}</p>
              <div className="pod-block"><b>{fmtFinal(top[i].final)}</b><span>final score</span></div>
            </div>
          ))}
        </div>
      </ClickSpark>
    </div>
  );
}
