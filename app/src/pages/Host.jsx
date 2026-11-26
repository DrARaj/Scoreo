// Host control panel (laptop or phone). Everything here calls password-checked database functions.
import { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import { configured, laptop, rpc, timed, usePoll, useNow, secondsLeft, isOpen, qrSvg, qrFrame, pageUrl, usePublicBase, applyBrand } from '../lib/api.js';
import { Masthead, toast, Live, useEnter, Ring, reduced, CREDITS } from '../ui.jsx';
import { MOMENTS, RECORDED, DEFAULT_PICKS, createDirector } from '../lib/showSound.js';
import * as S from '../lib/sounds.js';
import { downloadRecord } from '../lib/record.js';
import sans800 from '../fonts/AlegreyaSans-800.woff2?url';

const MODES = { idle: 'Screen: welcome + QR', idleJury: 'Screen: welcome', pitch: 'Screen: now pitching', reveal: 'Screen: result', leaderboard: 'Screen: leaderboard', winners: 'Screen: winners' };

export default function Host() {
  const [pass, setPass] = useState(() => sessionStorage.getItem('pp_host') || '');
  const [version, setVersion] = useState(0); // bump to re-fill the setup forms after a save
  const bump = () => setVersion((v) => v + 1);
  const [secs, setSecs] = useState(60); // voting time, used by the running order and the live bar
  const [live, err, refresh] = usePoll(async () => {
    const [data, state] = await Promise.all([rpc('admin_get', { _pass: pass }), timed('get_state', {})]);
    return { data, state };
  }, 1500, 0, configured && !!pass);
  useNow(250);
  useEffect(() => { if (reduced()) return; const l = new Lenis({ autoRaf: true }); return () => l.destroy(); }, []);
  useEffect(() => { if (live) sessionStorage.setItem('pp_host', pass); }, [!!live]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (err && !live) { sessionStorage.removeItem('pp_host'); toast(err.message, true); setPass(''); }
  }, [err]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => applyBrand(live?.state.event), [live?.state.event.color_primary, live?.state.event.color_accent]);

  async function act(fn, args = {}, ok) {
    try { await rpc(fn, { _pass: pass, ...args }); } catch (e) { toast(e.message, true); return false; }
    if (ok) toast(ok);
    await refresh();
    return true;
  }

  if (!configured) return <><Masthead title="Host" sub="Not set up" /><main className="wrap"><div className="card"><h1>Not set up yet</h1><p>Fill in config.js first.</p></div></main></>;
  if (!pass || !live) return <Login onSubmit={setPass} busy={!!pass} />;

  const { data, state } = live;
  const t = state.team, mode = state.event.screen, open = isOpen(t);
  const juryOnly = state.event.jury_weight === 100; // round 2: no audience, so no audience counts or QR prompts
  return (
    <>
      <Masthead title={state.event.title} sub="Host control" wide />
      <LiveBar juryOnly={juryOnly} t={t} mode={mode} open={open} judges={data.jurors.length} act={act} secs={secs}
        allRevealed={data.team_rows.length > 0 && data.team_rows.every((r) => r.revealed)} />
      <main className="wrap wide">
        {pass === 'change-me' && <div className="card" style={{ borderColor: 'var(--danger, #b3261e)' }}><strong>Change the host password before the event.</strong> Pitch Poll can be opened from the internet, so anyone who guesses <code>change-me</code> could control the show. Change it under "New event and archives".</div>}
        <Order juryOnly={juryOnly} data={data} t={t} act={act} secs={secs} setSecs={setSecs} />
        <details className="card"><summary>Teams</summary><Teams key={'t' + version} rows={data.team_rows} act={act} bump={bump} /></details>
        <details className="card"><summary>Jury</summary><Jurors data={data} act={act} bump={bump} /></details>
        <details className="card"><summary>Sound</summary><SoundSettings ev={state.event} act={act} /></details>
        <details className="card"><summary>Event, branding and scoring</summary><EventForm key={'e' + version} ev={data.event} act={act} bump={bump} /></details>
        <details className="card"><summary>Records and host log</summary><Records data={data} pass={pass} /></details>
        <details className="card"><summary>New event and archives</summary><Danger act={act} setPass={setPass} bump={bump} pass={pass} /></details>
        <p className="small"><a href="results.html" target="_blank">Public results page</a> · {juryOnly ? null : <><a href="./" target="_blank">Audience voting page</a> · </>}<a href="screen.html" target="_blank">Big screen</a></p>
      </main>
    </>
  );
}

function Login({ onSubmit, busy }) {
  const ref = useEnter('login');
  const [v, setV] = useState('');
  return (
    <>
      <Masthead title="Host login" sub="Public Health Innovation Challenge" />
      <main className="wrap"><form className="card" ref={ref} onSubmit={(e) => { e.preventDefault(); onSubmit(v); }}>
        <h1 data-in>Host login</h1>
        <label data-in htmlFor="pass">Host password</label>
        <input data-in id="pass" type="password" autoComplete="current-password" required value={v} onChange={(e) => setV(e.target.value)} />
        <p />
        <button data-in className="btn gold" style={{ width: '100%' }} disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
      </form></main>
    </>
  );
}

const btnLive = { background: 'rgba(255,255,255,.12)', borderColor: 'rgba(255,255,255,.3)' };
const btnOn = { background: '#fff', color: 'var(--brand)' };

// The obvious next step is one big gold button; everything else is small. "Close voting now" sits apart (it cannot be undone).
function nextStep(t, mode, open, allRevealed, act, secs) {
  if (t && !t.opened_at && !t.revealed) return [`Open voting for ${t.name}`, () => act('admin_open_voting', { _team: t.id, _seconds: secs || 60 })];
  if (t && t.opened_at && !open && !t.revealed) return ['Reveal result', () => act('admin_reveal')];
  if (mode === 'leaderboard' && allRevealed) return ['Announce the winners', () => act('admin_set_screen', { _screen: 'winners' })];
  if (t?.revealed && mode === 'reveal') return ['Show leaderboard', () => act('admin_set_screen', { _screen: 'leaderboard' })];
  return null;
}

function LiveBar({ juryOnly, t, mode, open, judges, act, secs, allRevealed }) {
  const ref = useEnter((t?.id ?? '') + mode, { x: 0, y: -10 });
  const left = t ? secondsLeft(t.closes_at) : 0;
  const label = mode === 'voting' ? (open ? 'Voting is open' : 'Voting closed') : (juryOnly && mode === 'idle' ? MODES.idleJury : MODES[mode]);
  const next = nextStep(t, mode, open, allRevealed, act, secs);
  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--brand)', color: '#fff', padding: '12px 0', boxShadow: '0 8px 24px -12px rgba(0,0,0,.5)' }}>
      <div className="wrap wide" ref={ref}>
        <div className="row between">
          <div data-in>
            <span className="small" style={{ color: 'var(--cream)' }}>{label}</span>
            <h2 style={{ color: '#fff', margin: 0 }}>{t ? t.name : 'No team selected'}</h2>
            {t && <span className="small" style={{ color: 'var(--cream)' }}>{juryOnly ? null : <><Live value={t.votes} /> audience votes · </>}<Live value={t.jury_done} />/{judges} judges scored{t.revealed ? ' · revealed' : ''}</span>}
          </div>
          {open && <div data-in style={{ background: '#fff', borderRadius: 99, padding: 3 }}><Ring left={left} /></div>}
        </div>
        <div className="row host-actions" style={{ marginTop: 10 }} data-in>
          {next && <button className="btn gold host-next" onClick={next[1]}>{next[0]}</button>}
          {t?.opened_at && !t.revealed && <button className="btn sm" style={btnLive} onClick={() => act('admin_extend', { _seconds: 30 }, '+30 seconds')}>+30 s</button>}
          {t?.revealed && mode !== 'reveal' && <button className="btn sm" style={btnLive} onClick={() => act('admin_reveal')}>Show result again</button>}
          <span className="host-gap" />
          {['idle', 'leaderboard', 'winners'].map((m) => (
            <button key={m} className="btn sm" style={mode === m ? btnOn : btnLive} onClick={() => act('admin_set_screen', { _screen: m })}>{juryOnly && m === 'idle' ? MODES.idleJury : MODES[m]}</button>
          ))}
          {open && <button className="btn sm host-danger" onClick={() => confirm('Close voting now? Phones stop accepting votes at once.') && act('admin_close_now', {}, 'Voting closed')}>Close voting now</button>}
        </div>
      </div>
    </div>
  );
}

function status(t) {
  if (t.revealed) return <span className="pill done">Revealed</span>;
  if (isOpen(t)) return <span className="pill live">Voting</span>;
  if (t.opened_at) return <span className="pill">Closed, not revealed</span>;
  return <span className="pill">Not started</span>;
}

function Order({ juryOnly, data, t, act, secs, setSecs }) {
  const ref = useEnter(data.team_rows.length);
  const cur = t?.id;
  const rows = data.team_rows;
  // swap with the neighbour and number everyone 1..n; usually only the two swapped rows are saved
  async function move(i, by) {
    const ids = rows.map((r) => r.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    const changed = ids.map((id, k) => [rows.find((r) => r.id === id), k + 1]).filter(([r, p]) => r.position !== p);
    for (const [k, [r, p]] of changed.entries())
      if (!await act('admin_save_team', { _id: r.id, _name: r.name, _pitch: r.pitch, _position: p }, k === changed.length - 1 ? 'Order saved' : undefined)) return;
  }
  return (
    <section className="card">
      <div className="row between"><h2>Running order</h2>
        <label className="row small" style={{ margin: 0, fontWeight: 400 }}>Voting time
          <input type="number" min="5" max="900" value={secs} onChange={(e) => setSecs(+e.target.value)} style={{ width: '6rem' }} /> s</label></div>
      <div className="scroll-x"><table ref={ref}>
        <thead><tr><th>Order</th><th>Team</th><th>Status</th>{!juryOnly && <th className="num">Audience</th>}<th className="num">Judges</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} data-in style={r.id === cur ? { background: 'color-mix(in oklab, var(--gold) 16%, transparent)' } : undefined}>
              <td><div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                <button className="btn sm ghost" aria-label={`Move ${r.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                <button className="btn sm ghost" aria-label={`Move ${r.name} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>▼</button>
              </div></td>
              <td><strong>{i + 1}. {r.name}</strong></td><td>{status(r)}</td>
              {!juryOnly && <td className="num"><Live value={r.votes} /></td>}<td className="num">{r.jurors_scored}/{data.jurors.length}</td>
              <td><div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn sm ghost" onClick={() => act('admin_set_screen', { _screen: 'pitch', _team: r.id })}>Show on screen</button>
                <button className="btn sm" disabled={r.revealed} onClick={() => {
                  if (r.opened_at && !confirm(`Re-open voting for ${r.name}? This is recorded in the public log.`)) return;
                  act('admin_open_voting', { _team: r.id, _seconds: secs || 60 });
                }}>{r.opened_at ? 'Re-open voting' : 'Open voting'}</button>
              </div></td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan="6"className="muted">Add teams below to get started.</td></tr>}
        </tbody>
      </table></div>
      <p className="muted small">For each team: Show on screen, let them pitch, Open voting, then Reveal. Moving to another team closes any open voting.</p>
    </section>
  );
}

function Teams({ rows, act, bump }) {
  const [n, setN] = useState({ name: '', pitch: '' });
  return (
    <>
      <div className="scroll-x"><table>
        <thead><tr><th style={{ width: '5rem' }}>Order</th><th>Name</th><th>One-line pitch</th><th /></tr></thead>
        <tbody>{rows.map((r) => <TeamRow key={r.id} r={r} act={act} bump={bump} />)}</tbody>
      </table></div>
      <form id="add-team" className="row" style={{ marginTop: 12 }} onSubmit={async (e) => {
        e.preventDefault();
        if (await act('admin_save_team', { _id: null, _name: n.name, _pitch: n.pitch, _position: null }, 'Team added')) { setN({ name: '', pitch: '' }); bump(); }
      }}>
        <input name="name" placeholder="Team name" required value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} style={{ flex: '1 1 12rem' }} />
        <input name="pitch" placeholder="One-line pitch (optional)" value={n.pitch} onChange={(e) => setN({ ...n, pitch: e.target.value })} style={{ flex: '2 1 16rem' }} />
        <button className="btn">Add team</button>
      </form>
    </>
  );
}

function TeamRow({ r, act, bump }) {
  const [v, setV] = useState({ name: r.name, pitch: r.pitch, position: r.position });
  const locked = r.votes > 0 || r.jurors_scored > 0;
  return (
    <tr>
      <td><input type="number" aria-label="Order" value={v.position} onChange={(e) => setV({ ...v, position: e.target.value })} /></td>
      <td><input aria-label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></td>
      <td><input aria-label="Pitch" value={v.pitch} onChange={(e) => setV({ ...v, pitch: e.target.value })} /></td>
      <td><div className="row">
        <button className="btn sm" onClick={async () => { if (await act('admin_save_team', { _id: r.id, _name: v.name, _pitch: v.pitch, _position: +v.position }, 'Team saved')) bump(); }}>Save</button>
        <button className="btn sm ghost" disabled={locked} title={locked ? 'Has votes' : undefined}
          onClick={async () => { if (confirm(`Delete ${r.name}?`) && await act('admin_delete_team', { _id: r.id }, 'Team deleted')) bump(); }}>Delete</button>
      </div></td>
    </tr>
  );
}

function Jurors({ data, act, bump }) {
  const base = usePublicBase(); // internet address when available, so judges on mobile data can open their link
  const juryUrl = (token) => new URL('jury.html?k=' + token, base).href;
  function print() {
    const w = window.open('', '_blank');
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // the event credits (the CREDITS list) in one line, in their usual order and proportions, as on the screens
    const logos = `<div class="lr">${CREDITS.map((g) => g.logos.map(([src, alt, aspect, weight]) => {
      const img = `<img src="${pageUrl(src)}" alt="${esc(alt)}" style="height:${Math.round(44 * weight / Math.sqrt(aspect))}px">`;
      // NOTE: g.name is a legacy optional lockup caption; CREDITS in ui.jsx currently omits it.
      return g.name ? `<span class="lk">${img}<span>${esc(g.name)}</span></span>` : img;
    }).join('')).join('')}</div>`;
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Jury cards</title>
      <style>@font-face{font-family:'Alegreya Sans';font-weight:800;src:url(${new URL(sans800, location.href).href}) format('woff2')}
      body{font-family:Georgia,serif;margin:0;color:#03314f}.c{width:48%;display:inline-block;box-sizing:border-box;border:2px solid #c9965e;border-radius:14px;padding:16px;margin:1%;page-break-inside:avoid;text-align:center;vertical-align:top}
      .c p{font-size:11px;word-break:break-all;color:#444;font-family:sans-serif}
      .lr{display:flex;justify-content:center;align-items:center;gap:10px;margin-bottom:6px}
      .lk{display:flex;flex-direction:column;align-items:center}.lk span{font:800 7.5px/1 'Alegreya Sans',sans-serif;letter-spacing:.12em;color:#03314f;margin-top:2px;white-space:nowrap}
      .qf{width:76%;margin:10px auto 0;font:12.5px Georgia,serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .qf>div>div:last-child{letter-spacing:.04em!important}</style>
      ${data.jurors.map((j) => `<div class="c">${logos}<p><b>${esc(data.event.title)}</b><br>Personal jury card. Do not share.</p>
        <div class="qf">${qrFrame(qrSvg(juryUrl(j.token)), esc(j.name))}</div></div>`).join('')}`);
    w.document.close();
    setTimeout(() => w.print(), 600); // from here, not an inline script: the security policy blocks inline scripts
  }
  return (
    <>
      <p className="muted small">Each judge gets a personal link. Print the cards and hand one to each judge. Anyone holding a card can score as that judge, so keep cards private.{' '}
        {laptop
          ? 'Laptop mode: the internet address changes when the laptop restarts, so cards printed now only work until then. Use the online site to print cards in advance.'
          : 'Each card works for the whole event, so print them in advance. No names yet? Add "Judge 1", "Judge 2"… now and use Rename later: the card stays the same.'}</p>
      <div className="scroll-x"><table><tbody id="jurors">
        {data.jurors.map((j) => (
          <tr key={j.id}>
            <td style={{ width: 96 }}><div style={{ width: 84, lineHeight: 0, background: '#fff', borderRadius: 6 }} dangerouslySetInnerHTML={{ __html: qrSvg(juryUrl(j.token)) }} /></td>
            <td><strong>{j.name}</strong>
              {(j.designation || j.institution) && <div className="small muted">{[j.designation, j.institution].filter(Boolean).join(' · ')}</div>}
              <div className="small" style={{ wordBreak: 'break-all' }}><a href={juryUrl(j.token)} target="_blank">{juryUrl(j.token)}</a></div></td>
            <td><div className="row">
              <button className="btn sm ghost" onClick={async () => {
                // clipboard is https-only; on a plain-http wifi address show the link to copy by hand
                if (navigator.clipboard) { await navigator.clipboard.writeText(juryUrl(j.token)).catch(() => {}); toast('Link copied'); }
                else prompt('Copy this jury link:', juryUrl(j.token));
              }}>Copy link</button>
              <button className="btn sm ghost" onClick={async () => {
                const n = prompt('Judge name (their card and QR keep working):', j.name);
                if (!n || !n.trim()) return;
                const d = prompt('Designation (leave empty for none):', j.designation ?? ''); if (d === null) return;
                const i = prompt('Institution (shown under the name on the projector):', j.institution ?? ''); if (i === null) return;
                if (await act('admin_save_juror', { _id: j.id, _name: n, _designation: d, _institution: i }, 'Judge updated')) bump();
              }}>Edit</button>
              <button className="btn sm ghost" onClick={async () => { if (confirm('Remove this judge? Their link stops working.') && await act('admin_delete_juror', { _id: j.id }, 'Judge removed')) bump(); }}>Remove</button>
            </div></td>
          </tr>
        ))}
        {!data.jurors.length && <tr><td className="muted">No judges yet.</td></tr>}
      </tbody></table></div>
      <form id="add-juror" className="row" style={{ marginTop: 12 }} onSubmit={async (e) => {
        e.preventDefault(); const form = e.currentTarget, f = new FormData(form);
        if (await act('admin_save_juror', { _id: null, _name: f.get('name'), _designation: f.get('designation'), _institution: f.get('institution') }, 'Judge added')) { form.reset(); bump(); }
      }}>
        <input name="name" placeholder="Judge name" required style={{ flex: '1 1 12rem' }} />
        <input name="designation" placeholder="Designation (optional)" style={{ flex: '1 1 12rem' }} />
        <input name="institution" placeholder="Institution (optional)" style={{ flex: '1 1 12rem' }} />
        <button className="btn">Add judge</button>
        <button type="button" className="btn ghost" onClick={print} disabled={!data.jurors.length}>Print jury cards</button>
      </form>
    </>
  );
}

function EventForm({ ev, act, bump }) {
  const [f, setF] = useState({ title: ev.title, sub: ev.subtitle, c1: ev.color_primary, c2: ev.color_accent, w: ev.jury_weight,
    crit: ev.criteria.map((c) => `${c.name} | ${c.max}`).join('\n') });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    const criteria = f.crit.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [name, max] = l.split('|').map((s) => s.trim()); return { name, max: Number(max) };
    });
    if (criteria.some((c) => !c.name || !(c.max > 0))) return toast('Each criteria line needs a name, a | and a number, e.g. "Innovation | 10"', true);
    if (await act('admin_set_event', { _title: f.title, _subtitle: f.sub, _logo_url: ev.logo_url, _color_primary: f.c1, _color_accent: f.c2,
      _jury_weight: +f.w, _criteria: criteria }, 'Event settings saved')) bump();
  }
  return (
    <form onSubmit={save}>
      <div className="grid2">
        <div><label htmlFor="e-title">Event title</label><input id="e-title" required value={f.title} onChange={set('title')} /></div>
        <div><label htmlFor="e-sub">Subtitle</label><input id="e-sub" value={f.sub} onChange={set('sub')} /></div>
        <div className="row">
          <div style={{ flex: 1 }}><label htmlFor="e-c1">Main colour</label><input id="e-c1" type="color" value={f.c1} onChange={set('c1')} /></div>
          <div style={{ flex: 1 }}><label htmlFor="e-c2">Gold / highlight</label><input id="e-c2" type="color" value={f.c2} onChange={set('c2')} /></div>
        </div>
        <div><label htmlFor="e-w">Jury weight in final score (%)</label><input id="e-w" type="number" min="0" max="100" required value={f.w} onChange={set('w')} /></div>
      </div>
      <p className="muted small">Final = jury score × {+f.w || 0}% + audience average score (0–10, ×10) × {100 - (+f.w || 0)}%</p>
      <label htmlFor="e-crit">Jury criteria, one per line as <em>Name | max marks</em></label>
      <textarea id="e-crit" rows="6" required value={f.crit} onChange={set('crit')} />
      <p className="muted small">Changing criteria after judges have scored is allowed but recorded in the public log.</p>
      <button className="btn">Save event settings</button>
    </form>
  );
}

// This session's record: one Excel (.xlsx) workbook (3 sheets when jury_weight === 100, or 4 sheets with audience ballots) and the host action log.
// Host only (needs the password).
const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function Records({ data, pass }) {
  const [busy, setBusy] = useState(false);
  async function excel() {
    setBusy(true);
    try {
      const b = await rpc('admin_get_ballots', { _pass: pass });
      await downloadRecord({ event: data.event, teams: data.teams, audience: b.audience, jury: b.jury, log: data.log },
        'record-' + new Date().toLocaleString('sv-SE').slice(0, 16).replace(/[: ]/g, '-'));
    } catch (e) { toast('Could not create the Excel file: ' + e.message, true); } finally { setBusy(false); }
  }
  return (
    <>
      <p className="muted small">One Excel file with {data.event.jury_weight === 100 ? 'three' : 'four'} sheets: final standings, every judge's scores, {data.event.jury_weight === 100 ? '' : 'every audience ballot (each phone shown as an anonymous code) '}and the host log. Formatted with the event logos, ready to print or share. Covers revealed teams.</p>
      <div className="row">
        <button className="btn gold" onClick={excel} disabled={busy}>{busy ? 'Preparing…' : 'Download record (Excel)'}</button>
      </div>
      <h3 style={{ marginTop: 22 }}>Host action log</h3>
      <p className="muted small">Every host action, newest first. Votes can never be edited or deleted; the only exception is starting a new event, and it appears here.</p>
      <div className="scroll-x"><table>
        <thead><tr><th>Time</th><th>Action</th><th>Detail</th></tr></thead>
        <tbody>{data.log.length ? data.log.map((l, i) => (
          <tr key={data.log.length - i}><td>{clock(l.at)}</td><td>{l.action.replace(/_/g, ' ')}</td><td>{l.detail}</td></tr>
        )) : <tr><td colSpan="3" className="muted">No actions yet.</td></tr>}</tbody>
      </table></div>
    </>
  );
}

// Every finished session, kept permanently in the database. Downloads as Excel (.xlsx).
function Archives({ pass, version }) {
  const [list, setList] = useState(null);
  useEffect(() => { rpc('admin_list_archives', { _pass: pass }).then(setList).catch(() => setList([])); }, [pass, version]);
  async function download(a) {
    const s = await rpc('admin_get_archive', { _pass: pass, _id: a.id });
    const day = new Date(a.at).toLocaleString('sv-SE').slice(0, 16).replace(/[: ]/g, '-');
    // archives from before 2026-10-16 hold Invest/Pass votes (invest, pass, invest_pct) instead of 0–10 scores
    const teams = s.standings.map((t) => ({ ...t, name: t.team, votes: t.votes ?? t.invest + t.pass, audience_pct: t.audience_pct ?? t.invest_pct }));
    await downloadRecord({ event: s.event, teams, audience: s.audience, jury: s.jury, log: s.log }, `archive-${a.id}-${day}`)
      .catch((e) => toast('Could not create the Excel file: ' + e.message, true));
  }
  if (!list) return <p className="muted small">Loading archives…</p>;
  if (!list.length) return <p className="muted small">No archived sessions yet. One is created automatically every time a new event is started.</p>;
  return (
    <div className="scroll-x"><table>
      <thead><tr><th>#</th><th>Archived</th><th>Why</th><th className="num">Audience votes</th><th className="num">Jury scores</th><th>Download</th></tr></thead>
      <tbody>{list.map((a) => (
        <tr key={a.id}><td>{a.id}</td><td>{new Date(a.at).toLocaleString()}</td><td className="small">{a.label}</td>
          <td className="num">{a.votes}</td><td className="num">{a.scores}</td>
          <td><button className="btn sm ghost" onClick={() => download(a)}>Excel record</button></td></tr>
      ))}</tbody>
    </table></div>
  );
}

function Danger({ act, setPass, bump, pass }) {
  const [np, setNp] = useState('');
  const [conf, setConf] = useState('');
  const [archVersion, setArchVersion] = useState(0);
  return (
    <>
      <form className="row" onSubmit={async (e) => {
        e.preventDefault();
        if (await act('admin_change_password', { _new: np }, 'Password changed')) { sessionStorage.setItem('pp_host', np); setPass(np); setNp(''); }
      }}>
        <input type="password" placeholder="New host password (8+ characters)" minLength={8} required value={np} onChange={(e) => setNp(e.target.value)} style={{ flex: '1 1 14rem' }} />
        <button className="btn">Change password</button>
      </form>
      <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '20px 0' }} />
      <p><strong>Start new event.</strong> Saves the current session to the archive below (every vote, every jury score, the host log),
        then clears votes, scores and the log so the next event starts clean. Teams, judges (and their printed cards) and settings stay.</p>
      <form className="row" onSubmit={async (e) => {
        e.preventDefault();
        if (!confirm('Archive this session and start a clean event?')) return;
        if (await act('admin_reset_all', { _confirm: conf }, 'Session archived. New event started.')) { setConf(''); bump(); setArchVersion((v) => v + 1); }
      }}>
        <input placeholder="Type RESET" required value={conf} onChange={(e) => setConf(e.target.value)} style={{ flex: '1 1 10rem' }} />
        <button className="btn danger">Start new event</button>
      </form>
      <h3 style={{ marginTop: 22 }}>Archives</h3>
      <p className="muted small">Kept permanently. Nobody, including the host, can edit or delete them.</p>
      <Archives pass={pass} version={archVersion} />
    </>
  );
}

// Projector sound: on/off, volume, and per moment generated / recorded / custom upload / off. Preview plays on this device.
function SoundSettings({ ev, act }) {
  const sound = { enabled: true, volume: 0.8, picks: {}, ...(ev.sound || {}) };
  const custom = ev.custom_sounds || [];
  const [vol, setVol] = useState(sound.volume);
  const preview = useRef(null);
  if (!preview.current) preview.current = createDirector();
  preview.current.setConfig({ ...sound, enabled: true, volume: vol }, custom);
  useEffect(() => setVol(sound.volume), [sound.volume]);
  const save = (patch, ok) => act('admin_set_sound', { _sound: { ...sound, ...patch } }, ok);
  const setPick = (m, c) => save({ picks: { ...sound.picks, [m]: c } }, 'Sound updated');
  async function listen(m) {
    await S.unlock();
    const loop = m === 'suspense' || m === 'ambient';
    if (loop) { preview.current.startLoop(m); setTimeout(() => preview.current.stopLoop(m, 1), 6000); return; }
    const arg = m === 'judge' ? 3 : m === 'voteDrip' ? 120 : m === 'tick' ? true : undefined;
    await preview.current.play(m, arg);
  }
  function upload(m, file) {
    if (!file) return;
    if (!file.type.startsWith('audio/')) return toast('Choose an audio file (mp3, ogg, wav, m4a).', true);
    if (file.size > 3 * 1024 * 1024) return toast('That file is over 3 MB. Use a shorter or more compressed version.', true);
    const r = new FileReader();
    r.onload = async () => {
      if (await act('admin_set_custom_sound', { _moment: m, _mime: file.type, _b64: String(r.result).split(',')[1] }, 'Custom sound uploaded'))
        setPick(m, 'custom');
    };
    r.readAsDataURL(file);
  }
  // NOTE: UI copy below says "CC0 or public domain", but app/public/sounds/CREDITS.md lists running-fanfare.ogg as CC BY 4.0 (Kevin MacLeod) and drama-loop.ogg as own work.
  return (
    <>
      <p className="muted small">Sound plays from the projector laptop only (phones stay silent). On the projector, the first click or key press
        (for example F for full screen) turns sound on. Recorded sounds are CC0, CC BY 4.0 (Kevin MacLeod), or organiser-owned; generated sounds are original.
        To compare all options side by side, open the <a href="soundlab.html" target="_blank">Sound Lab</a>.</p>
      <div className="row" style={{ gap: 18, margin: '8px 0 14px' }}>
        <label className="row" style={{ margin: 0 }}>
          <input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={sound.enabled} onChange={(e) => save({ enabled: e.target.checked }, e.target.checked ? 'Sound on' : 'Sound off')} />
          Projector sound on</label>
        <label className="row" style={{ margin: 0, fontWeight: 400 }}>Volume
          <input type="range" min="0" max="1" step="0.05" value={vol} style={{ width: 160 }}
            onChange={(e) => setVol(+e.target.value)} onPointerUp={() => save({ volume: vol })} onKeyUp={() => save({ volume: vol })} />
          {Math.round(vol * 100)}%</label>
      </div>
      <div className="scroll-x"><table>
        <thead><tr><th>Moment</th><th>Sound</th><th /><th>Your own file (optional)</th></tr></thead>
        <tbody>{MOMENTS.map(([m, label]) => {
          const pick = sound.picks?.[m] || DEFAULT_PICKS[m];
          return (
            <tr key={m}>
              <td>{label}</td>
              <td><select aria-label={'Sound for ' + label} value={pick} onChange={(e) => setPick(m, e.target.value)} style={{ minWidth: 190 }}>
                <option value="gen">Generated (original)</option>
                {RECORDED[m] && <option value="rec">Recorded: {RECORDED[m].label}</option>}
                {custom.includes(m) && <option value="custom">Your uploaded file</option>}
                <option value="off">Off</option>
              </select></td>
              <td><button className="btn sm ghost" disabled={pick === 'off'} onClick={() => listen(m)}>▶ Preview</button></td>
              <td><div className="row">
                <label className="btn sm ghost" style={{ margin: 0 }}>Upload…
                  <input type="file" accept="audio/*" hidden onChange={(e) => { upload(m, e.target.files[0]); e.target.value = ''; }} /></label>
                {custom.includes(m) && <button className="btn sm ghost" onClick={() => act('admin_set_custom_sound', { _moment: m, _mime: null, _b64: null }, 'Custom sound removed')
                  .then((ok) => ok && pick === 'custom' && setPick(m, 'gen'))}>Remove</button>}
              </div></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <p className="muted small">Uploads are for files the organisers have the right to play (max 3 MB each). They are kept in the database and
        played instead of the built-in sound for that moment.</p>
    </>
  );
}
