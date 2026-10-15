// Public results: standings, every judge's scores, CSV downloads, host action log.
import { useEffect, useRef } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { configured, rpc, usePoll, applyBrand } from '../lib/api.js';
import { Masthead, Footer, Live, reduced } from '../ui.jsx';
import SplitText from '../bits/SplitText.jsx';

const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const rank = (r) => r.teams.filter((t) => t.revealed).sort((a, b) => b.final - a.final || b.jury_pct - a.jury_pct);

function csv(name, rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const blob = new Blob([rows.map((row) => row.map(q).join(',')).join('\n')], { type: 'text/csv' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Results() {
  const [r] = usePoll(() => rpc('get_results'), 5000, 0, configured);
  useEffect(() => { if (reduced()) return; const l = new Lenis({ autoRaf: true }); return () => l.destroy(); }, []);
  useEffect(() => applyBrand(r?.event), [r?.event.color_primary, r?.event.color_accent]);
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
  const rest = r.teams.filter((t) => !t.revealed);

  async function dlAudience() {
    const b = await rpc('get_ballots');
    csv('audience-ballots.csv', [['team', 'phone code', 'score /10', 'time'], ...b.audience.map((v) => [v.team, v.device, v.score, v.at])]);
  }
  async function dlJury() {
    const b = await rpc('get_ballots');
    csv('jury-scores.csv', [['team', 'judge', 'scores', 'total', 'max', 'time'],
      ...b.jury.map((j) => [j.team, j.juror, j.scores.map((s) => `${s.name}: ${s.score}/${s.max}`).join('; '), j.total, j.max_total, j.at])]);
  }

  return (
    <>
      <Masthead title={r.event.title} sub="Results and full voting record" wide />
      <main className="wrap wide" ref={ref} style={{ paddingBottom: 40 }}>
        <section className="card">
          <SplitText text="Standings" tag="h1" textAlign="left" delay={50} duration={0.7} />
          <p className="muted">Final score = jury % × {w}% + audience average score (0–10, ×10) × {100 - w}%. A tie goes to the higher jury score.</p>
          <div className="scroll-x"><table>
            <thead><tr><th>#</th><th>Team</th><th className="num">Votes</th><th className="num">Average /10</th><th className="num">Audience /100</th><th className="num">Jury %</th><th className="num">Final</th></tr></thead>
            <tbody className="standings">
              {ranked.map((t, i) => (
                <tr key={t.id}><td>{i + 1}</td><td><strong>{t.name}</strong></td>
                  <td className="num"><Live value={t.votes} /></td><td className="num">{t.avg_score}</td>
                  <td className="num">{t.audience_pct}</td><td className="num">{t.jury_pct}</td><td className="num"><strong>{t.final}</strong></td></tr>
              ))}
              {rest.map((t) => (
                <tr key={t.id} className="muted"><td /><td>{t.name}</td><td colSpan="5" className="num">{t.opened ? `${t.votes} votes so far, not revealed` : 'Not started'}</td></tr>
              ))}
            </tbody>
          </table></div>
          <p className="muted small">Numbers appear for a team once its result is revealed on the big screen. Until then only the vote count is shown.</p>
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

        <section className="card">
          <h2>Download the record</h2>
          <p className="muted small">Every audience ballot (each phone shown as an anonymous code) and every jury score for revealed teams.</p>
          <div className="row">
            <button className="btn" onClick={dlAudience}>Audience ballots (CSV)</button>
            <button className="btn" onClick={dlJury}>Jury scores (CSV)</button>
            <button className="btn ghost" onClick={() => csv('standings.csv', [['rank', 'team', 'audience votes', 'average score /10', 'audience /100', 'jury %', 'final'],
              ...ranked.map((t, i) => [i + 1, t.name, t.votes, t.avg_score, t.audience_pct, t.jury_pct, t.final])])}>Standings (CSV)</button>
          </div>
        </section>

        <section className="card">
          <h2>Host action log</h2>
          <p className="muted small">Every action the host takes, newest first. Votes themselves can never be edited or deleted. The only exception is the rehearsal reset, and it appears here.</p>
          <div className="scroll-x"><table>
            <thead><tr><th>Time</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody id="log">{r.log.length ? r.log.map((l, i) => (
              <tr key={r.log.length - i}><td>{time(l.at)}</td><td>{l.action.replace(/_/g, ' ')}</td><td>{l.detail}</td></tr>
            )) : <tr><td colSpan="3" className="muted">No actions yet.</td></tr>}</tbody>
          </table></div>
        </section>
      </main>
      <Footer />
    </>
  );
}
