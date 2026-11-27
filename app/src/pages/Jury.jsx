// Jury phone: personal link (?k=token). Pick a team, set each criterion, submit once.
import { useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import Lenis from 'lenis';
import { configured, rpc, usePoll, loadBranding } from '../lib/api.js';
import { Masthead, Footer, toast, Live, useEnter, reduced } from '../ui.jsx';
import SplitText from '../bits/SplitText.jsx';
import StarBorder from '../bits/StarBorder.jsx';
import ClickSpark from '../bits/ClickSpark.jsx';

const token = new URLSearchParams(location.search).get('k') || '';

export default function Jury() {
  const [data, err, refresh] = usePoll(() => rpc('jury_get', { _token: token }), 4000, 0, configured);
  const [selected, setSelected] = useState(null);
  const [scores, setScores] = useState([]);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false); // 18: the summary step before the final submit
  const lastCurrent = useRef();
  useEffect(() => { if (reduced()) return; const l = new Lenis({ autoRaf: true }); return () => l.destroy(); }, []);
  useEffect(() => { loadBranding(data?.event?.brand_rev); }, [data?.event?.brand_rev]);

  // follow the stage: when the host moves on, or this judge has finished their team and another one is
  // open for scoring, jump to it (the stage's team first). Otherwise stay where the judge is.
  useEffect(() => {
    if (!data) return;
    const cur = data.teams.find((x) => x.id === selected);
    const next = data.teams.find((x) => x.id === data.current_team && x.can_score && !x.submitted)
              || data.teams.find((x) => x.can_score && !x.submitted);
    if (next && (!cur || cur.submitted || data.current_team !== lastCurrent.current)) setSelected(next.id);
    lastCurrent.current = data.current_team;
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = data?.teams.find((x) => x.id === selected);
  useEffect(() => { if (data) setScores(data.criteria.map(() => null)); setReview(false); }, [selected, data?.criteria?.length]); // eslint-disable-line
  const mode = !t ? 'none' : t.submitted ? 'done' : t.can_score ? 'form' : 'none';
  const stage = useEnter(mode + selected);

  if (!configured) return <><Masthead title="Jury scoring" sub="" /><main className="wrap"><div className="card"><h1>Not set up yet</h1></div></main></>;
  if (err && !data) return <><Masthead title="Jury scoring" sub="" /><main className="wrap"><div className="card"><h1>Link not recognised</h1><p>Use the personal QR card or link the organiser gave you.</p></div></main></>;
  if (!data) return <Masthead title="Jury scoring" sub="Connecting…" />;

  const max = data.criteria.reduce((s, c) => s + +c.max, 0);
  const sum = scores.reduce((s, v) => s + (v ?? 0), 0);
  const scorable = data.teams.filter((x) => x.can_score || x.submitted);

  function bump(i) {
    const o = document.getElementById('o' + i);
    if (o && !reduced()) gsap.fromTo(o, { scale: 1.35, color: '#c9965e' }, { scale: 1, color: '#03314f', duration: .35, ease: 'power3.out' });
  }
  const missing = scores.findIndex((v) => v === null);
  const setScore = (i, v) => { if (scores[i] !== v) { setScores((s) => s.map((x, j) => (j === i ? v : x))); bump(i); } };
  async function submit(e) {
    e.preventDefault();
    if (missing >= 0) return toast(`Set a score for ${data.criteria[missing].name} (move the slider, even to 0).`, true);
    if (!review) return setReview(true);
    setBusy(true);
    try {
      const r = await rpc('jury_submit', { _token: token, _team: t.id, _scores: scores });
      toast(r === 'already' ? 'You had already scored this team. Your first scores stand.' : 'Scores submitted');
      await refresh();
    } catch (er) { toast(er.message, true); } finally { setBusy(false); setReview(false); }
  }

  return (
    <>
      <Masthead title="Jury scoring" sub={data.juror} round={data.event?.round_label} />
      <main className="wrap">
        <div className="chips" role="group" aria-label="Choose a team to score">
          {scorable.map((x) => <button key={x.id} className={`chip ${x.submitted ? 'done' : ''}`} aria-pressed={x.id === selected} onClick={() => setSelected(x.id)}>{x.name}</button>)}
        </div>
        <ClickSpark sparkColor={['#c9965e', '#e6c083', '#0a5a85']} sparkCount={10} sparkRadius={36} disabled={reduced()}>
          <section className="card" ref={stage} key={mode + selected}>
            {mode === 'none' && <p data-in className="center"><span className="pulse-dot" />Nothing to score right now. A team appears here as soon as its voting opens, and stays open for you until the host reveals the result.</p>}
            {mode === 'done' && <div className="center">
              <p data-in className="muted">You scored <strong>{t.name}</strong></p>
              <p data-in className="team-name"><Live value={+t.total} /> / {+t.max_total}</p>
              <p data-in className="muted small">Locked. The next team appears here when its voting opens.</p>
            </div>}
            {mode === 'form' && review && <form onSubmit={submit} className="center">
              <p data-in className="eyebrow">Check before you submit</p>
              <p data-in className="muted">{t.name}</p>
              <p data-in className="team-name"><span className="num-big">{sum} / {max}</span></p>
              <table data-in className="review"><tbody>{data.criteria.map((c, i) => (
                <tr key={c.name}><td>{c.name}</td><td className="num">{scores[i]} / {+c.max}</td></tr>))}</tbody></table>
              <StarBorder as="button" type="submit" disabled={busy} color="#e6c083" backgroundColor="#03314f" textColor="#ffffff"
                thickness={2} radius={14} glow={0.7} style={{ width: '100%', minHeight: 60, fontSize: '1.15rem', fontWeight: 800, marginTop: 14 }}>
                {busy ? 'Submitting…' : 'Submit scores'}
              </StarBorder>
              <button type="button" className="btn ghost" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={() => setReview(false)}>Back to the sliders</button>
              <p className="muted small" style={{ marginTop: 10 }}>Scores cannot be changed once submitted.</p>
            </form>}
            {mode === 'form' && !review && <form onSubmit={submit}>
              <p data-in className="eyebrow">Scoring</p>
              <SplitText key={t.name} text={t.name} tag="h1" className="team-name" textAlign="left" delay={30} duration={0.6} />
              <p data-in className="muted">{t.pitch}</p>
              {data.criteria.map((c, i) => (
                <div className={scores[i] === null ? 'crit untouched' : 'crit'} key={c.name} data-in>
                  <label className="crit-head" htmlFor={'c' + i}><span>{c.name}</span>
                    <span><output id={'o' + i}>{scores[i] ?? '–'}</output><span className="muted small"> / {+c.max}</span></span></label>
                  <input type="range" id={'c' + i} min="0" max={+c.max} step="1" value={scores[i] ?? 0}
                    onChange={(e) => setScore(i, +e.target.value)} onPointerUp={(e) => setScore(i, +e.currentTarget.value)} onKeyUp={(e) => setScore(i, +e.currentTarget.value)} />
                </div>
              ))}
              <div className="total" data-in><span>Total</span><span><Live value={sum} duration={0.4} /> / {max}</span></div>
              <StarBorder as="button" type="submit" disabled={busy || missing >= 0} color="#e6c083" backgroundColor="#03314f" textColor="#ffffff"
                thickness={2} radius={14} glow={0.7} style={{ width: '100%', minHeight: 60, fontSize: '1.15rem', fontWeight: 800 }}>
                {missing >= 0 ? `Score every criterion (${scores.filter((v) => v !== null).length}/${scores.length})` : 'Review and submit'}
              </StarBorder>
              <p className="muted small" style={{ marginTop: 10 }}>Scores are final once submitted and appear on the big screen at the reveal.</p>
            </form>}
          </section>
        </ClickSpark>
      </main>
      <Footer text={data.event?.footer_line} />
    </>
  );
}
