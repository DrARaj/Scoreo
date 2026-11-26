// Public results: standings and every judge's scores. Excel (.xlsx) downloads and the host log are on the host page.
import { useEffect, useRef } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { configured, rpc, usePoll, applyBrand } from '../lib/api.js';
import { Masthead, Footer, Live, reduced } from '../ui.jsx';
import SplitText from '../bits/SplitText.jsx';

const rank = (r) => r.teams.filter((t) => t.revealed).sort((a, b) => b.final - a.final || b.jury_pct - a.jury_pct);

export default function Results() {
  const [r] = usePoll(() => rpc('get_results'), 5000, 0, configured);
  useEffect(() => { if (reduced()) return; const l = new Lenis({ autoRaf: true }); return () => l.destroy(); }, []);
  useEffect(() => applyBrand(r?.event), [r?.event.color_primary, r?.event.color_accent, r?.event.brand_rev]);
  const ref = useRef(null);
  const ranked = r ? rank(r) : [];
  const key = ranked.map((t) => t.id).join();
  useEffect(() => {
    if (!ref.current || reduced()) return;
    const ctx = gsap.context(() => gsap.from('tbody.standings tr', { y: 24, autoAlpha: 0, stagger: 0.06, duration: 0.5, ease: 'power3.out' }), ref);
    return () => ctx.revert();
  }, [key]);

  if (!configured) return <Masthead title="Results" sub="Not set up yet" />;
  if (!r) return <Masthead title="Results" sub="Loading…" />;
  const w = r.event.jury_weight;
  const juryOnly = w === 100; // round 2: jury only, no audience columns
  const rest = r.teams.filter((t) => !t.revealed);

  return (
    <>
      <Masthead title={r.event.title} sub="Results" round={r.event.round_label} wide />
      <main className="wrap wide" ref={ref} style={{ paddingBottom: 40 }}>
        <section className="card">
          <SplitText text="Standings" tag="h1" textAlign="left" delay={50} duration={0.7} />
          <p className="muted">{juryOnly ? 'Final score = jury score. A tie goes to the higher jury score.' : <>Final score = jury % × {w}% + audience average score (0–10, ×10) × {100 - w}%. A tie goes to the higher jury score.</>}</p>
          <div className="scroll-x"><table>
            <thead><tr><th>#</th><th>Team</th>{!juryOnly && <><th className="num">Votes</th><th className="num">Average /10</th><th className="num">Audience /100</th></>}<th className="num">Jury %</th><th className="num">Final</th></tr></thead>
            <tbody className="standings">
              {ranked.map((t, i) => (
                <tr key={t.id}><td>{i + 1}</td><td><strong>{t.name}</strong></td>
                  {!juryOnly && <><td className="num"><Live value={t.votes} /></td><td className="num">{t.avg_score}</td>
                  <td className="num">{t.audience_pct}</td></>}<td className="num">{t.jury_pct}</td><td className="num"><strong>{t.final}</strong></td></tr>
              ))}
              {rest.map((t) => (
                <tr key={t.id} className="muted"><td /><td>{t.name}</td><td colSpan={juryOnly ? 2 : 5} className="num">{t.opened ? (juryOnly ? 'Not revealed' : `${t.votes} votes so far, not revealed`) : 'Not started'}</td></tr>
              ))}
            </tbody>
          </table></div>
          <p className="muted small">Numbers appear for a team once its result is revealed on the big screen. {juryOnly ? '' : 'Until then only the vote count is shown.'}</p>
        </section>

        <section className="card">
          <h2>Every judge's scores</h2>
          {ranked.length ? ranked.map((t) => (
            <details key={t.id}><summary>{t.name}: jury {t.jury_pct}%</summary>
              <div className="scroll-x"><table>
                <thead><tr><th>Judge</th>{(t.jury[0]?.scores ?? r.event.criteria).map((c) => <th key={c.name} className="num">{c.name}</th>)}<th className="num">Total</th></tr></thead>
                <tbody>{t.jury.length ? t.jury.map((j) => (
                  <tr key={j.juror}><td>{j.juror}</td>{j.scores.map((s) => <td key={s.name} className="num">{+s.score}/{+s.max}</td>)}<td className="num"><strong>{+j.total}/{+j.max_total}</strong></td></tr>
                )) : <tr><td className="muted">No jury scores</td></tr>}</tbody>
              </table></div>
            </details>
          )) : <p className="muted">Nothing revealed yet.</p>}
        </section>

      </main>
      <Footer text={r.event.footer_line} />
    </>
  );
}
