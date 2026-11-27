// Host control panel (laptop or phone). Everything here calls password-checked database functions.

import Lenis from 'lenis';
import { useEffect, useMemo, useRef, useState } from 'react';
import sans800 from '../fonts/AlegreyaSans-800.woff2?url';
import { applyBrand,configured, 
  currentLogos, isOpen, laptop, logoWeight, pageUrl, qrFrame, qrSvg, rpc, secondsLeft, timed, useLogos, useNow, usePoll, usePublicBase } from '../lib/api.js';
import { downloadRecord } from '../lib/record.js';
import { createDirector, DEFAULT_PICKS, MOMENTS, RECORDED } from '../lib/showSound.js';
import * as S from '../lib/sounds.js';
import { Credits, Footer, Live, Masthead, Ring, reduced, toast, useEnter } from '../ui.jsx';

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
  // biome-ignore lint/correctness/useExhaustiveDependencies: save the password once, when login succeeds; not on every keystroke
  useEffect(() => { if (live) sessionStorage.setItem('pp_host', pass); }, [!!live]); // eslint-disable-line react-hooks/exhaustive-deps
  // biome-ignore lint/correctness/useExhaustiveDependencies: react to a new login error only
  useEffect(() => {
    if (err && !live) { sessionStorage.removeItem('pp_host'); toast(err.message, true); setPass(''); }
  }, [err]); // eslint-disable-line react-hooks/exhaustive-deps
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-apply the colours only when they change, not on every 1.5 s poll
  useEffect(() => applyBrand(live?.state.event), [live?.state.event.color_primary, live?.state.event.color_accent, live?.state.event.brand_rev]);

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
      <Masthead title={state.event.title} sub="Host control" round={state.event.round_label} wide />
      <LiveBar juryOnly={juryOnly} t={t} mode={mode} open={open} judges={data.jurors.length} act={act} secs={secs}
        allRevealed={data.team_rows.length > 0 && data.team_rows.every((r) => r.revealed)} />
      <main className="wrap wide host">
        {pass === 'change-me' && <div className="card" style={{ borderColor: 'var(--danger, #b3261e)' }}><strong>Change the host password before the event.</strong> Pitch Poll can be opened from the internet, so anyone who guesses <code>change-me</code> could control the show. Change it under "New event and archives".</div>}
        <Order juryOnly={juryOnly} data={data} t={t} act={act} secs={secs} setSecs={setSecs} />
        <details className="card"><summary>Teams</summary><Teams key={`t${version}`} rows={data.team_rows} act={act} bump={bump} /></details>
        <details className="card"><summary>Jury</summary><Jurors data={data} act={act} bump={bump} /></details>
        <details className="card"><summary>Sound</summary><SoundSettings ev={state.event} act={act} /></details>
        <details className="card"><summary>Event, branding and scoring</summary><EventForm key={`e${version}`} ev={data.event} act={act} bump={bump} /></details>
        <details className="card"><summary>Logos</summary><LogoCard act={act} /></details>
        <details className="card"><summary>Records and host log</summary><Records data={data} pass={pass} /></details>
        <details className="card"><summary>New event and archives</summary><Danger act={act} setPass={setPass} bump={bump} pass={pass} /></details>
        <p className="small"><a href="results.html" target="_blank" rel="noopener noreferrer">Public results page</a> · {juryOnly ? null : <><a href="./" target="_blank" rel="noopener noreferrer">Audience voting page</a> · </>}<a href="screen.html" target="_blank" rel="noopener noreferrer">Big screen</a></p>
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
        <button type="submit" data-in className="btn gold" style={{ width: '100%' }} disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button>
      </form></main>
    </>
  );
}

const btnLive = { background: 'rgba(255,255,255,.12)', borderColor: 'rgba(255,255,255,.3)' };
const btnOn = { background: '#fff', color: 'var(--brand)' };

// The obvious next step is one big gold button; everything else is small. "Close voting now" sits apart (it cannot be undone).
function nextStep(t, mode, open, allRevealed, act, secs) {
  if (t && !t.opened_at && !t.revealed) return [`Open voting for ${t.name}`, () => act('admin_open_voting', { _team: t.id, _seconds: secs || 60 })];
  if (t?.opened_at && !open && !t.revealed) return ['Reveal result', () => act('admin_reveal')];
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
    <div className="host-bar" style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--brand)', color: '#fff', padding: '12px 0', boxShadow: '0 8px 24px -12px rgba(0,0,0,.5)' }}>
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
          {next && <button type="button" className="btn gold host-next" onClick={next[1]}>{next[0]}</button>}
          {t?.opened_at && !t.revealed && <button type="button" className="btn sm" style={btnLive} onClick={() => act('admin_extend', { _seconds: 30 }, '+30 seconds')}>+30 s</button>}
          {t?.revealed && mode !== 'reveal' && <button type="button" className="btn sm" style={btnLive} onClick={() => act('admin_reveal')}>Show result again</button>}
          <span className="host-gap" />
          {['idle', 'leaderboard', 'winners'].map((m) => (
            <button type="button" key={m} className="btn sm" style={mode === m ? btnOn : btnLive} onClick={() => act('admin_set_screen', { _screen: m })}>{juryOnly && m === 'idle' ? MODES.idleJury : MODES[m]}</button>
          ))}
          {open && <button type="button" className="btn sm host-danger" onClick={() => confirm('Close voting now? Phones stop accepting votes at once.') && act('admin_close_now', {}, 'Voting closed')}>Close voting now</button>}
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
      <div className="scroll-x"><table ref={ref} className="ro">
        <thead><tr><th>Order</th><th>Team</th><th>Status</th>{!juryOnly && <th className="num">Audience</th>}<th className="num">Judges</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} data-in style={r.id === cur ? { background: 'color-mix(in oklab, var(--gold) 16%, transparent)' } : undefined}>
              <td className="ro-move"><div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                <button type="button" className="btn sm ghost" aria-label={`Move ${r.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
                <button type="button" className="btn sm ghost" aria-label={`Move ${r.name} down`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>▼</button>
              </div></td>
              <td className="ro-name"><strong>{i + 1}. {r.name}</strong></td><td className="ro-status">{status(r)}</td>
              {!juryOnly && <td className="num ro-aud"><Live value={r.votes} /></td>}<td className="num ro-judges">{r.jurors_scored}/{data.jurors.length}</td>
              <td className="ro-act"><div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn sm ghost" onClick={() => act('admin_set_screen', { _screen: 'pitch', _team: r.id })}>Show on screen</button>
                <button type="button" className="btn sm" disabled={r.revealed} onClick={() => {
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
      <div className="scroll-x"><table className="tm">
        <thead><tr><th style={{ width: '5rem' }}>Order</th><th>Name</th><th>One-line pitch</th><th /></tr></thead>
        <tbody>{rows.map((r) => <TeamRow key={r.id} r={r} act={act} bump={bump} />)}</tbody>
      </table></div>
      <form id="add-team" className="row" style={{ marginTop: 12 }} onSubmit={async (e) => {
        e.preventDefault();
        if (await act('admin_save_team', { _id: null, _name: n.name, _pitch: n.pitch, _position: null }, 'Team added')) { setN({ name: '', pitch: '' }); bump(); }
      }}>
        <input name="name" placeholder="Team name" required value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} style={{ flex: '1 1 12rem' }} />
        <input name="pitch" placeholder="One-line pitch (optional)" value={n.pitch} onChange={(e) => setN({ ...n, pitch: e.target.value })} style={{ flex: '2 1 16rem' }} />
        <button type="submit" className="btn">Add team</button>
      </form>
    </>
  );
}

function TeamRow({ r, act, bump }) {
  const [v, setV] = useState({ name: r.name, pitch: r.pitch, position: r.position });
  const locked = r.votes > 0 || r.jurors_scored > 0;
  return (
    <tr>
      <td className="tm-ord"><input type="number" aria-label="Order" value={v.position} onChange={(e) => setV({ ...v, position: e.target.value })} /></td>
      <td className="tm-name"><input aria-label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></td>
      <td className="tm-pitch"><input aria-label="Pitch" value={v.pitch} onChange={(e) => setV({ ...v, pitch: e.target.value })} /></td>
      <td className="tm-act"><div className="row">
        <button type="button" className="btn sm" onClick={async () => { if (await act('admin_save_team', { _id: r.id, _name: v.name, _pitch: v.pitch, _position: +v.position }, 'Team saved')) bump(); }}>Save</button>
        <button type="button" className="btn sm ghost" disabled={locked} title={locked ? 'Has votes' : undefined}
          onClick={async () => { if (confirm(`Delete ${r.name}?`) && await act('admin_delete_team', { _id: r.id }, 'Team deleted')) bump(); }}>Delete</button>
      </div></td>
    </tr>
  );
}

function Jurors({ data, act, bump }) {
  const base = usePublicBase(); // internet address when available, so judges on mobile data can open their link
  const juryUrl = (token) => new URL(`jury.html?k=${token}`, base).href;
  async function print() {
    const w = window.open('', '_blank'); // opened first: browsers only allow it straight from the click
    const list = await currentLogos();
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // the logos from the "Logos" card in one line, in their order and proportions, as on the screens
    const logos = `<div class="lr">${list.map((l) =>
      `<img src="${l.src.startsWith('data:') ? l.src : pageUrl(l.src)}" alt="${esc(l.name)}" style="height:${Math.round(44 * logoWeight(l))}px">`).join('')}</div>`;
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
            {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the QR code SVG is drawn here from the card link, no user text */}
            <td style={{ width: 96 }}><div style={{ width: 84, lineHeight: 0, background: '#fff', borderRadius: 6 }} dangerouslySetInnerHTML={{ __html: qrSvg(juryUrl(j.token)) }} /></td>
            <td><strong>{j.name}</strong>
              {(j.designation || j.institution) && <div className="small muted">{[j.designation, j.institution].filter(Boolean).join(' · ')}</div>}
              <div className="small" style={{ wordBreak: 'break-all' }}><a href={juryUrl(j.token)} target="_blank" rel="noopener noreferrer">{juryUrl(j.token)}</a></div></td>
            <td><div className="row">
              <button type="button" className="btn sm ghost" onClick={async () => {
                // clipboard is https-only; on a plain-http wifi address show the link to copy by hand
                if (navigator.clipboard) { await navigator.clipboard.writeText(juryUrl(j.token)).catch(() => {}); toast('Link copied'); }
                else prompt('Copy this jury link:', juryUrl(j.token));
              }}>Copy link</button>
              <button type="button" className="btn sm ghost" onClick={async () => {
                const n = prompt('Judge name (their card and QR keep working):', j.name);
                if (!n?.trim()) return;
                const d = prompt('Designation (leave empty for none):', j.designation ?? ''); if (d === null) return;
                const i = prompt('Institution (shown under the name on the projector):', j.institution ?? ''); if (i === null) return;
                if (await act('admin_save_juror', { _id: j.id, _name: n, _designation: d, _institution: i }, 'Judge updated')) bump();
              }}>Edit</button>
              <button type="button" className="btn sm ghost" onClick={async () => { if (confirm('Remove this judge? Their link stops working.') && await act('admin_delete_juror', { _id: j.id }, 'Judge removed')) bump(); }}>Remove</button>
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
        <button type="submit" className="btn">Add judge</button>
        <button type="button" className="btn ghost" onClick={print} disabled={!data.jurors.length}>Print jury cards</button>
      </form>
    </>
  );
}

function Field({ id, label, hint, children }) { // one-line label, the control, then the explanation under it
  return <div className="field"><label htmlFor={id}>{label}</label>{children}{hint && <p className="hint">{hint}</p>}</div>;
}

function EventForm({ ev, act, bump }) {
  const [f, setF] = useState({ title: ev.title, sub: ev.subtitle, c1: ev.color_primary, c2: ev.color_accent, w: ev.jury_weight,
    aud: ev.jury_weight < 100, round: ev.round_label ?? '', welcome: ev.welcome_line ?? '', theme: ev.theme_line ?? '', footer: ev.footer_line ?? '',
    crit: ev.criteria.map((c) => `${c.name} | ${c.max}`).join('\n') });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // audience voting off = jury weight 100 (the database then refuses phone votes and every page hides them);
  // switching it on starts from 75%, the usual split
  const setAud = (e) => { const on = e.target.value === 'on'; setF({ ...f, aud: on, w: on ? (+f.w < 100 ? f.w : 75) : 100 }); };
  const w = f.aud ? +f.w : 100;
  async function save(e) {
    e.preventDefault();
    const criteria = f.crit.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [name, max] = l.split('|').map((s) => s.trim()); return { name, max: Number(max) };
    });
    if (criteria.some((c) => !c.name || !(c.max > 0))) return toast('Each criteria line needs a name, a | and a number, e.g. "Innovation | 10"', true);
    if (await act('admin_set_event', { _title: f.title, _subtitle: f.sub, _logo_url: ev.logo_url, _color_primary: f.c1, _color_accent: f.c2,
      _jury_weight: w, _criteria: criteria })
      && await act('admin_set_branding', { _round_label: f.round, _welcome_line: f.welcome, _theme_line: f.theme, _footer_line: f.footer },
        'Event settings saved')) bump();
  }
  return (
    <form onSubmit={save} className="ev-form">
      <div className="ev-main">
        <fieldset>
          <legend>Event</legend>
          <div className="ev-grid">
            <Field id="e-title" label="Event title"><input id="e-title" name="title" autoComplete="off" required value={f.title} onChange={set('title')} /></Field>
            <Field id="e-sub" label="Subtitle" hint="Under the title, in gold italics."><input id="e-sub" name="subtitle" autoComplete="off" value={f.sub} onChange={set('sub')} /></Field>
            <Field id="e-round" label="Round / stage" hint="E.g. Round 2, Semi-final, Grand Finale. Leave empty for none.">
              <input id="e-round" name="round" autoComplete="off" maxLength={200} placeholder="Round 2…" value={f.round} onChange={set('round')} /></Field>
          </div>
        </fieldset>
        <fieldset>
          <legend>Big screen and pages</legend>
          <div className="ev-grid">
            <Field id="e-welcome" label="Welcome line" hint="Big screen, under the subtitle. E.g. the host institution.">
              <input id="e-welcome" name="welcome" autoComplete="off" maxLength={200} value={f.welcome} onChange={set('welcome')} /></Field>
            <Field id="e-theme" label="Theme line" hint="Big screen, shown in quotes.">
              <input id="e-theme" name="theme" autoComplete="off" maxLength={200} value={f.theme} onChange={set('theme')} /></Field>
            <Field id="e-footer" label="Footer line" hint="Bottom of the phone, jury and results pages.">
              <input id="e-footer" name="footer" autoComplete="off" maxLength={200} value={f.footer} onChange={set('footer')} /></Field>
          </div>
          <p className="hint">Leave a line empty to hide it everywhere.</p>
        </fieldset>
        <fieldset>
          <legend>Colours</legend>
          <div className="ev-grid">
            <Field id="e-c1" label="Main colour" hint="Header bands and buttons."><input id="e-c1" type="color" value={f.c1} onChange={set('c1')} /></Field>
            <Field id="e-c2" label="Highlight colour" hint="Gold accents."><input id="e-c2" type="color" value={f.c2} onChange={set('c2')} /></Field>
          </div>
        </fieldset>
        <fieldset>
          <legend>Scoring</legend>
          <div className="ev-grid">
            <Field id="e-aud" label="Audience voting" hint={f.aud ? 'Phones score each pitch 0–10.' : 'Phones cannot vote; the big screen shows no QR code.'}>
              <select id="e-aud" value={f.aud ? 'on' : 'off'} onChange={setAud}>
                <option value="on">On: audience scores count</option><option value="off">Off: jury only</option></select></Field>
            {f.aud && <Field id="e-w" label="Jury share of the final score (%)" hint={`The audience gets the other ${100 - (w || 0)}%.`}>
              <input id="e-w" type="number" inputMode="numeric" min="0" max="99" required value={f.w} onChange={set('w')} /></Field>}
          </div>
          <p className="formula">{f.aud
            ? <>Final score = jury score × {w || 0}% + audience score × {100 - (w || 0)}%. Audience score = average phone score (0–10) × 10; a team with no audience votes scores 0 there.</>
            : <>Final score = jury score (each judge's total as a % of the maximum, averaged).</>}</p>
          <Field id="e-crit" label="Jury criteria" hint="One per line as Name | max marks. Changing them after judges have scored is allowed, and recorded in the log.">
            <textarea id="e-crit" rows="5" required spellCheck={false} value={f.crit} onChange={set('crit')} /></Field>
        </fieldset>
        <button type="submit" className="btn">Save event settings</button>
      </div>
      <aside className="ev-preview" aria-label="Live preview">
        <BrandPreview f={f} />
      </aside>
    </form>
  );
}

// Live preview of the unsaved settings: the big screen's welcome page and a phone's header and footer, drawn with the
// real components and the same type scale (screen.css sizes are in vmin; here 1vmin of a 16:9 screen = 0.5625cqw).
function BrandPreview({ f }) {
  const vars = { '--brand': f.c1, '--gold': f.c2 };
  const QR = useMemo(() => qrSvg(pageUrl()), []);
  return (
    <div style={vars}>
      <p className="pv-label">Big screen: welcome page</p>
      <div className="pv-screen">
        <div className="pv-text">
          <h1>{f.title || 'Event title'}</h1>
          {f.sub && <p className="pv-sub">{f.sub}</p>}
          {f.welcome && <p className="pv-welcome">{f.welcome}</p>}
          {f.theme && <p className="pv-theme">&ldquo;{f.theme}&rdquo;</p>}
        </div>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: the QR code SVG is drawn here from the page address, no user text */}
        {f.aud && <div className="pv-qr"><i dangerouslySetInnerHTML={{ __html: QR }} /><span>Scan to vote</span></div>}
        <div className="pv-credits">{f.round && <p className="pv-round"><i />{f.round}<i /></p>}<Credits /></div>
      </div>
      <p className="pv-label">Phone: top and bottom of the page</p>
      <div className="pv-phone">
        <Masthead title={f.title || 'Event title'} sub={f.sub} round={f.round} />
        <div className="pv-gap">…</div>
        <Footer text={f.footer} />
      </div>
    </div>
  );
}

// Logos on every page (projector, phones, jury and results pages, jury cards, Excel record), left to right.
// Neighbouring logos with the same heading form one group; an empty heading = a group with no heading.
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'];
function readLogo(file) { // → { mime, b64, aspect } or throws a message for the host
  return new Promise((resolve, reject) => {
    if (!LOGO_TYPES.includes(file.type)) return reject(new Error('Logos must be PNG, JPG, SVG or WebP images.'));
    if (file.size > 1000000) return reject(new Error('That file is over 1 MB. Save a smaller version (about 600 px tall is plenty).'));
    const r = new FileReader();
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.onload = () => {
      const url = String(r.result), img = new Image();
      img.onload = async () => {
        let aspect = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0;
        if (file.type === 'image/svg+xml') { // an SVG without a size: take its shape from the viewBox
          const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(await file.text());
          if (vb && +vb[2] > 0) aspect = +vb[1] / +vb[2];
        }
        if (!(aspect >= 0.2 && aspect <= 8)) return reject(new Error('This image is too long and thin for the logo row (width must be 0.2 to 8 times its height).'));
        resolve({ mime: file.type, b64: url.split(',')[1], aspect: Math.round(aspect * 1000) / 1000 });
      };
      img.onerror = () => reject(new Error('This file does not open as an image.'));
      img.src = url;
    };
    r.readAsDataURL(file);
  });
}

function LogoCard({ act }) {
  const logos = useLogos();
  const [busy, setBusy] = useState(false);
  async function upload(file, id) {
    if (!file) return;
    setBusy(true);
    try {
      const { mime, b64, aspect } = await readLogo(file);
      const l = logos.find((x) => x.id === id);
      const name = l ? l.name : file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim() || 'Logo';
      await act('admin_save_logo', { _id: id ?? null, _name: name, _group_label: l ? l.group_label : (logos.at(-1)?.group_label ?? ''),
        _size: l ? l.size : 'normal', _aspect: aspect, _mime: mime, _b64: b64 }, l ? 'Image replaced' : 'Logo added: check its name and heading below');
    } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  }
  const move = (i, d) => { const ids = logos.map((l) => l.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; act('admin_order_logos', { _order: ids }); };
  return (
    <>
      <p className="muted small">These logos appear on the big screen, every phone, the jury and results pages, the printed jury cards and the Excel record, left to right.
        Logos next to each other with the same <strong>heading</strong> form one group under that heading (for example "Organised by"); leave the heading empty for no heading.
        <strong> Large</strong> makes a logo about twice the size of the others. PNG, JPG, SVG or WebP, up to 1 MB each, at most 16.</p>
      <div style={{ fontSize: 56, background: '#fff', borderRadius: 14, padding: '10px 12px', overflowX: 'auto' }}>
        {logos.length ? <Credits /> : <p className="muted small" style={{ margin: 0 }}>No logos: the pages show none.</p>}</div>
      <div className="scroll-x"><table className="lg"><thead><tr><th>Order</th><th>Logo</th><th>Name</th><th>Heading</th><th>Size</th><th /></tr></thead>
        <tbody>{logos.map((l, i) => <LogoRow key={`${l.id}:${l.name}:${l.group_label}:${l.size}`} l={l} i={i} n={logos.length}
          move={move} act={act} upload={upload} busy={busy} />)}</tbody></table></div>
      <label className="btn" style={{ marginTop: 12, opacity: busy || logos.length >= 16 ? 0.5 : 1 }}>
        {busy ? 'Uploading…' : 'Upload logo…'}
        <input type="file" accept={LOGO_TYPES.join(',')} hidden disabled={busy || logos.length >= 16}
          onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} /></label>
    </>
  );
}

function LogoRow({ l, i, n, move, act, upload, busy }) {
  const [v, setV] = useState({ name: l.name, group: l.group_label, size: l.size });
  const changed = v.name !== l.name || v.group !== l.group_label || v.size !== l.size;
  return (
    <tr>
      <td className="lg-move"><div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
        <button type="button" className="btn sm ghost" aria-label={`Move ${l.name} left`} disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
        <button type="button" className="btn sm ghost" aria-label={`Move ${l.name} right`} disabled={i === n - 1} onClick={() => move(i, 1)}>▼</button></div></td>
      <td className="lg-img"><img src={l.src} alt="" style={{ height: 36, maxWidth: 120, objectFit: 'contain', background: '#fff', borderRadius: 4 }} /></td>
      <td className="lg-name"><input aria-label="Name" value={v.name} maxLength={120} onChange={(e) => setV({ ...v, name: e.target.value })} /></td>
      <td className="lg-head"><input aria-label="Heading" value={v.group} maxLength={80} placeholder="(no heading)" onChange={(e) => setV({ ...v, group: e.target.value })} /></td>
      <td className="lg-size"><select aria-label="Size" value={v.size} onChange={(e) => setV({ ...v, size: e.target.value })}>
        <option value="normal">Normal</option><option value="large">Large</option></select></td>
      <td className="lg-act"><div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn sm" disabled={!changed} onClick={() => act('admin_save_logo', { _id: l.id, _name: v.name, _group_label: v.group, _size: v.size,
          _aspect: null, _mime: null, _b64: null }, 'Logo saved')}>Save</button>
        <label className="btn sm ghost" style={{ margin: 0, opacity: busy ? 0.5 : 1 }}>Replace image
          <input type="file" accept={LOGO_TYPES.join(',')} hidden disabled={busy} onChange={(e) => { upload(e.target.files[0], l.id); e.target.value = ''; }} /></label>
        <button type="button" className="btn sm ghost" onClick={() => confirm(`Remove the ${l.name} logo from every page?`) && act('admin_delete_logo', { _id: l.id }, 'Logo removed')}>Delete</button>
      </div></td>
    </tr>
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
        `record-${new Date().toLocaleString('sv-SE').slice(0, 16).replace(/[: ]/g, '-')}`);
    } catch (e) { toast(`Could not create the Excel file: ${e.message}`, true); } finally { setBusy(false); }
  }
  return (
    <>
      <p className="muted small">One Excel file with {data.event.jury_weight === 100 ? 'three' : 'four'} sheets: final standings, every judge's scores, {data.event.jury_weight === 100 ? '' : 'every audience ballot (each phone shown as an anonymous code) '}and the host log. Formatted with the event logos, ready to print or share. Covers revealed teams.</p>
      <div className="row">
        <button type="button" className="btn gold" onClick={excel} disabled={busy}>{busy ? 'Preparing…' : 'Download record (Excel)'}</button>
      </div>
      <h3 style={{ marginTop: 22 }}>Host action log</h3>
      <p className="muted small">Every host action, newest first. Votes can never be edited or deleted; the only exception is starting a new event, and it appears here.</p>
      <div className="scroll-x"><table>
        <thead><tr><th>Time</th><th>Action</th><th>Detail</th></tr></thead>
        <tbody>{data.log.length ? data.log.map((l, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the log only grows, newest first, so length - i is a stable id per entry
          <tr key={data.log.length - i}><td>{clock(l.at)}</td><td>{l.action.replace(/_/g, ' ')}</td><td>{l.detail}</td></tr>
        )) : <tr><td colSpan="3" className="muted">No actions yet.</td></tr>}</tbody>
      </table></div>
    </>
  );
}

// Every finished session, kept permanently in the database. Downloads as Excel (.xlsx).
function Archives({ pass, version }) {
  const [list, setList] = useState(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version is the "reload the list now" trigger
  useEffect(() => { rpc('admin_list_archives', { _pass: pass }).then(setList).catch(() => setList([])); }, [pass, version]);
  async function download(a) {
    const s = await rpc('admin_get_archive', { _pass: pass, _id: a.id });
    const day = new Date(a.at).toLocaleString('sv-SE').slice(0, 16).replace(/[: ]/g, '-');
    // archives from before 2026-10-16 hold Invest/Pass votes (invest, pass, invest_pct) instead of 0–10 scores
    const teams = s.standings.map((t) => ({ ...t, name: t.team, votes: t.votes ?? t.invest + t.pass, audience_pct: t.audience_pct ?? t.invest_pct }));
    await downloadRecord({ event: s.event, teams, audience: s.audience, jury: s.jury, log: s.log }, `archive-${a.id}-${day}`)
      .catch((e) => toast(`Could not create the Excel file: ${e.message}`, true));
  }
  if (!list) return <p className="muted small">Loading archives…</p>;
  if (!list.length) return <p className="muted small">No archived sessions yet. One is created automatically every time a new event is started.</p>;
  return (
    <div className="scroll-x"><table>
      <thead><tr><th>#</th><th>Archived</th><th>Why</th><th className="num">Audience votes</th><th className="num">Jury scores</th><th>Download</th></tr></thead>
      <tbody>{list.map((a) => (
        <tr key={a.id}><td>{a.id}</td><td>{new Date(a.at).toLocaleString()}</td><td className="small">{a.label}</td>
          <td className="num">{a.votes}</td><td className="num">{a.scores}</td>
          <td><button type="button" className="btn sm ghost" onClick={() => download(a)}>Excel record</button></td></tr>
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
        <button type="submit" className="btn">Change password</button>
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
        <button type="submit" className="btn danger">Start new event</button>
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
  return (
    <>
      <p className="muted small">Sound plays from the projector laptop only (phones stay silent). On the projector, the first click or key press
        (for example F for full screen) turns sound on. Recorded sounds are CC0, CC BY 4.0 (Kevin MacLeod), or organiser-owned; generated sounds are original.
        To compare all options side by side, open the <a href="soundlab.html" target="_blank" rel="noopener noreferrer">Sound Lab</a>.</p>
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
              <td><select aria-label={`Sound for ${label}`} value={pick} onChange={(e) => setPick(m, e.target.value)} style={{ minWidth: 190 }}>
                <option value="gen">Generated (original)</option>
                {RECORDED[m] && <option value="rec">Recorded: {RECORDED[m].label}</option>}
                {custom.includes(m) && <option value="custom">Your uploaded file</option>}
                <option value="off">Off</option>
              </select></td>
              <td><button type="button" className="btn sm ghost" disabled={pick === 'off'} onClick={() => listen(m)}>▶ Preview</button></td>
              <td><div className="row">
                <label className="btn sm ghost" style={{ margin: 0 }}>Upload…
                  <input type="file" accept="audio/*" hidden onChange={(e) => { upload(m, e.target.files[0]); e.target.value = ''; }} /></label>
                {custom.includes(m) && <button type="button" className="btn sm ghost" onClick={() => act('admin_set_custom_sound', { _moment: m, _mime: null, _b64: null }, 'Custom sound removed')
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
