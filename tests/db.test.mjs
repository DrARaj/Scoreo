// Runs supabase/schema.sql in an in-memory Postgres (PGlite) and checks the voting rules.
// npm test
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin;`);
await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));

// call a public function as the browser would (role anon)
async function rpc(fn, ...args) {
  const ph = args.map((_, i) => `$${i + 1}`).join(',');
  await db.exec('set role anon');
  try {
    const r = await db.query(`select public.${fn}(${ph}) as v`, args);
    return r.rows[0].v;
  } finally {
    await db.exec('reset role');
  }
}
const rejects = (p, re) => assert.rejects(p, re);
const P = 'change-me';
const dev = () => crypto.randomUUID();

const teamA = await rpc('admin_save_team', P, null, 'HealthBot', 'AI triage', null);
const teamB = await rpc('admin_save_team', P, null, 'CleanWater', 'Filters', null);
const j1 = await rpc('admin_save_juror', P, null, 'Dr. One');
const j2 = await rpc('admin_save_juror', P, null, 'Dr. Two');
const tokens = Object.fromEntries((await rpc('admin_get', P)).jurors.map((j) => [j.id, j.token]));

// Round 2 is jury only: a fresh database starts at weight 100. The audience-vote tests below need a mix, so they set 75.
const setWeight = async (w) => {
  const e = (await rpc('get_results')).event;
  await rpc('admin_set_event', P, e.title, e.subtitle, null, null, null, w, JSON.stringify(e.criteria));
};
assert.equal((await rpc('get_results')).event.jury_weight, 100, 'default is jury only');
await setWeight(75);

test('anon cannot touch tables directly', async () => {
  await db.exec('set role anon');
  try {
    await rejects(db.query('select * from app.audience_votes'), /permission denied/);
    await rejects(db.query('select * from app.event'), /permission denied/);
  } finally { await db.exec('reset role'); }
});

test('only the publishable-key role (anon) may call the API; the signed-in role gets nothing', async () => {
  await db.exec('set role authenticated');
  try { await rejects(db.query('select public.get_state(null)'), /permission denied/); } finally { await db.exec('reset role'); }
});

test('wrong host password is refused', async () => {
  await rejects(rpc('admin_open_voting', 'nope', teamA, 60), /wrong host password/);
  await rejects(rpc('admin_get', ''), /wrong host password/);
});

test('cannot vote before voting opens', async () => {
  await rejects(rpc('cast_vote', teamA, dev(), 5), /voting is closed/);
});

test('one 0–10 score per device, locked', async () => {
  await rpc('admin_open_voting', P, teamA, 60);
  await rejects(rpc('cast_vote', teamA, dev(), 11), /invalid vote/);
  await rejects(rpc('cast_vote', teamA, dev(), -1), /invalid vote/);
  const d = dev();
  assert.equal(await rpc('cast_vote', teamA, d, 8), 'ok');
  assert.equal(await rpc('cast_vote', teamA, d, 2), 'already');
  const s = await rpc('get_state', d);
  assert.equal(s.team.my_vote, 8, 'first vote kept');
  assert.equal(s.team.open, true);
  assert.equal(await rpc('cast_vote', teamA, dev(), 9), 'ok');
  assert.equal(await rpc('cast_vote', teamA, dev(), 4), 'ok');
  const live = (await rpc('get_state', null)).team;
  assert.equal(live.votes, 3);
  assert.equal(live.avg_score, null, 'the real average stays hidden while voting is open');
  assert.equal(live.dist, undefined, 'no score spread either');
});

test('cannot vote for a team that is not current', async () => {
  await rejects(rpc('cast_vote', teamB, dev(), 5), /voting is closed/);
});

test('results hidden before reveal; reveal needs closed voting', async () => {
  const r = await rpc('get_results');
  const a = r.teams.find((t) => t.id === teamA);
  assert.equal(a.votes, 3);
  assert.equal(a.audience_pct, undefined, 'no spoilers');
  await rejects(rpc('admin_reveal', P), /close voting before revealing/);
});

test('jury scores: validated, once per team', async () => {
  const sc = (await rpc('jury_get', tokens[j1])).teams.find((t) => t.id === teamA);
  assert.equal(sc.can_score, true);
  await rejects(rpc('jury_submit', tokens[j1], teamA, JSON.stringify([11, 5, 5, 5])), /must be 0/);
  await rejects(rpc('jury_submit', tokens[j1], teamA, JSON.stringify([5, 5])), /do not match/);
  await rejects(rpc('jury_submit', 'bad-token', teamA, JSON.stringify([5, 5, 5, 5])), /invalid jury link/);
  await rejects(rpc('jury_submit', tokens[j1], teamB, JSON.stringify([5, 5, 5, 5])), /not started/);
  assert.equal(await rpc('jury_submit', tokens[j1], teamA, JSON.stringify([10, 10, 10, 10])), 'ok');
  assert.equal(await rpc('jury_submit', tokens[j1], teamA, JSON.stringify([0, 0, 0, 0])), 'already');
  assert.equal(await rpc('jury_submit', tokens[j2], teamA, JSON.stringify([5, 5, 5, 5])), 'ok');
});

test('votes cannot be edited or deleted, even by the db owner', async () => {
  await rejects(db.query('update app.audience_votes set score = 0'), /votes are final/);
  await rejects(db.query('delete from app.jury_scores'), /votes are final/);
});

test('close, extend, reopen, reveal and the maths', async () => {
  await rpc('admin_close_now', P);
  await rejects(rpc('cast_vote', teamA, dev(), 5), /voting is closed/);
  await rpc('admin_extend', P, 30);                 // reopens for 30 s
  assert.equal(await rpc('cast_vote', teamA, dev(), 9), 'ok'); // 8, 9, 4, 9: average 7.5
  await rpc('admin_close_now', P);
  await rpc('admin_reveal', P);
  const a = (await rpc('get_results')).teams.find((t) => t.id === teamA);
  assert.equal(a.votes, 4);
  assert.equal(+a.avg_score, 7.5);
  assert.equal(+a.audience_pct, 75);
  assert.equal(a.jury_pct, 75);                     // (100% + 50%) / 2
  assert.equal(a.final, 75);                        // 75*.7 + 75*.3
  assert.equal(a.jury.length, 2);
  await rejects(rpc('jury_submit', tokens[j1], teamA, JSON.stringify([1, 1, 1, 1])), /already|revealed/);
  await rejects(rpc('admin_open_voting', P, teamA, 60), /already revealed/);
});

test('judge designation and institution: host sees both, the reveal shows the institution, card stays the same', async () => {
  await rpc('admin_save_juror', P, j1, 'Dr. One', ' Incubation Manager ', 'EDII');
  const me = (await rpc('admin_get', P)).jurors.find((j) => j.id === j1);
  assert.deepEqual([me.designation, me.institution, me.token], ['Incubation Manager', 'EDII', tokens[j1]]);
  const jury = (await rpc('get_results')).teams.find((t) => t.id === teamA).jury;
  assert.equal(jury.find((j) => j.juror === 'Dr. One').institution, 'EDII');
  assert.equal(jury.find((j) => j.juror === 'Dr. Two').institution, null); // optional
  await rpc('admin_save_juror', P, j1, 'Dr. One', '', '');                 // emptied again
  assert.equal((await rpc('admin_get', P)).jurors.find((j) => j.id === j1).designation, null);
});

test('ballot export only includes revealed teams; device ids hashed', async () => {
  const b = await rpc('admin_get_ballots', P);
  await rejects(rpc('admin_get_ballots', 'nope'), /wrong host password/);
  assert.equal((await rpc('get_results')).log, undefined, 'host log is not public');
  assert.equal(b.audience.length, 4);
  assert.equal(b.audience[0].device.length, 10);
  assert.equal(b.jury.length, 2);
});

test('moving to next team closes open voting', async () => {
  await rpc('admin_open_voting', P, teamB, 60);
  await rpc('admin_set_screen', P, 'pitch', teamA);
  const s = await rpc('get_state', null);
  assert.equal(s.team.id, teamA);
  const b = (await rpc('admin_get', P)).team_rows.find((t) => t.id === teamB);
  assert.ok(new Date(b.closes_at) <= new Date(s.now));
});

test('teams/jurors with votes cannot be deleted; every action is logged', async () => {
  await rejects(rpc('admin_delete_team', P, teamA), /cannot be deleted/);
  await rejects(rpc('admin_delete_juror', P, j1), /cannot be removed/);
  const actions = (await rpc('admin_get', P)).log.map((l) => l.action);
  for (const a of ['voting_opened', 'voting_closed_early', 'voting_extended', 'revealed', 'jury_submit'])
    assert.ok(actions.includes(a), a);
});

test('criteria validation', async () => {
  const bad = JSON.stringify([{ name: '', max: 10 }]);
  await rejects(rpc('admin_set_event', P, 'T', 'S', null, null, null, 70, bad), /criterion/);
  await rejects(rpc('admin_set_event', P, 'T', 'S', null, null, null, 120, JSON.stringify([{ name: 'X', max: 10 }])), /0–100/);
});

test('starting a new event archives the old one first, then wipes votes', async () => {
  const before = await rpc('get_results');
  const votesBefore = before.teams.reduce((n, t) => n + t.votes, 0);
  assert.ok(votesBefore > 0, 'there are votes to archive');
  await rejects(rpc('admin_reset_all', P, 'yes'), /RESET/);
  await rpc('admin_reset_all', P, 'RESET');
  const r = await rpc('admin_get', P);
  assert.ok(r.teams.every((t) => t.votes === 0 && !t.revealed), 'votes wiped');
  assert.equal(r.log.length, 1);
  assert.equal(r.log[0].action, 'new_session');
  assert.match(r.log[0].detail, /archive #\d+/);
  // setup survives: teams, judges and their card links
  const after = await rpc('admin_get', P);
  assert.equal(after.team_rows.length, 2);
  assert.deepEqual(after.jurors.map((j) => j.token).sort(), Object.values(tokens).sort());
  // the archive really holds every vote, every judge score and the host log
  const list = await rpc('admin_list_archives', P);
  assert.equal(list.length, 1);
  assert.equal(list[0].votes, votesBefore);
  const snap = await rpc('admin_get_archive', P, list[0].id);
  assert.equal(snap.audience.length, votesBefore);
  assert.equal(snap.jury.length, list[0].scores);
  assert.ok(snap.log.some((l) => l.action === 'revealed'));
  assert.ok(snap.standings.length === 2 && snap.standings[0].final !== undefined);
  assert.equal(JSON.stringify(snap).includes(Object.values(tokens)[0]), false, 'jury card links are not in archives');
  await rejects(rpc('admin_list_archives', 'nope'), /wrong host password/);
  // trigger protection is back on after the reset
  await rpc('admin_open_voting', P, teamB, 60);
  await rpc('cast_vote', teamB, dev(), 7);
  await rejects(db.query('delete from app.audience_votes'), /votes are final/);
});

test('archives are permanent, even for the database owner', async () => {
  await rejects(db.query('delete from app.archive'), /archives are permanent/);
  await rejects(db.query("update app.archive set label = 'x'"), /archives are permanent/);
  await db.exec('set role anon');
  try { await rejects(db.query('select * from app.archive'), /permission denied/); } finally { await db.exec('reset role'); }
});

test('a new session with nothing in it does not create an empty archive', async () => {
  await rpc('admin_reset_all', P, 'RESET');           // archives the one vote cast above
  const n = (await rpc('admin_list_archives', P)).length;
  await rpc('admin_reset_all', P, 'RESET');           // nothing happened since: no new archive
  assert.equal((await rpc('admin_list_archives', P)).length, n);
  assert.match((await rpc('admin_get', P)).log[0].detail, /nothing to archive/);
});

test('sound settings: host sets them, projector reads them, bad values are refused', async () => {
  const s0 = (await rpc('get_state', null)).event.sound;
  assert.equal(s0.enabled, true);
  assert.equal(typeof s0.volume, 'number');
  const next = { enabled: false, volume: 0.4, picks: { suspense: 'gen', applause: 'off' } };
  await rpc('admin_set_sound', P, JSON.stringify(next));
  assert.deepEqual((await rpc('get_state', null)).event.sound, next);
  await rejects(rpc('admin_set_sound', 'nope', JSON.stringify(next)), /wrong host password/);
  await rejects(rpc('admin_set_sound', P, JSON.stringify({ enabled: true, volume: 3, picks: {} })), /volume/);
  await rejects(rpc('admin_set_sound', P, JSON.stringify({ enabled: true, volume: 0.5, picks: { applause: 'loud' } })), /gen, rec, custom or off/);
});

test('custom sounds: upload, read back, replace, remove, and limits', async () => {
  const b64 = Buffer.from('fake-audio-bytes').toString('base64');
  await rpc('admin_set_custom_sound', P, 'fanfare', 'audio/mpeg', b64);
  const got = await rpc('get_custom_sound', 'fanfare');
  assert.equal(got.mime, 'audio/mpeg');
  assert.equal(got.b64, b64);
  assert.deepEqual((await rpc('get_state', null)).event.custom_sounds, ['fanfare']);
  await rejects(rpc('admin_set_custom_sound', P, 'fanfare', 'text/html', b64), /audio/);
  await rejects(rpc('admin_set_custom_sound', P, 'fanfare', 'audio/mpeg', 'x'.repeat(4_200_001)), /too large/);
  await rejects(rpc('admin_set_custom_sound', 'nope', 'fanfare', 'audio/mpeg', b64), /wrong host password/);
  await rpc('admin_set_custom_sound', P, 'fanfare', null, null);
  assert.equal(await rpc('get_custom_sound', 'fanfare'), null);
  assert.deepEqual((await rpc('get_state', null)).event.custom_sounds, []);
});

test('running the schema file again upgrades in place: data, password and archives survive', async () => {
  const before = await rpc('admin_get', P);
  const archives = (await rpc('admin_list_archives', P)).length;
  await db.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  const after = await rpc('admin_get', P);                  // same password still works
  assert.equal(after.team_rows.length, before.team_rows.length);
  assert.deepEqual(after.jurors.map((j) => j.token), before.jurors.map((j) => j.token));
  assert.equal((await rpc('admin_list_archives', P)).length, archives);
  await rpc('admin_open_voting', P, teamA, 60);
  await rpc('cast_vote', teamA, dev(), 7);
  await rejects(db.query('delete from app.audience_votes'), /votes are final/); // protection still on
});

// A database saved by the Invest/Pass version: its session is archived (nothing lost), then votes become 0–10 scores.
test('upgrading an Invest/Pass database archives its votes first', async () => {
  const { execSync } = await import('node:child_process');
  const old = new PGlite();
  await old.exec(`create role anon nologin; create role authenticated nologin;`);
  await old.exec(execSync('git show b18eb3c:supabase/schema.sql', { cwd: new URL('..', import.meta.url) }).toString());
  const t = (await old.query(`select public.admin_save_team('change-me', null, 'Old', '', null) as v`)).rows[0].v;
  await old.query(`select public.admin_open_voting('change-me', $1, 60)`, [t]);
  await old.query(`select public.cast_vote($1, gen_random_uuid(), true)`, [t]);
  await old.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  const arch = (await old.query(`select votes, snapshot -> 'audience' -> 0 ->> 'vote' as v from app.archive`)).rows;
  assert.deepEqual(arch, [{ votes: 1, v: 'Invest' }]);
  await old.query(`select public.admin_open_voting('change-me', $1, 60)`, [t]);
  assert.equal((await old.query(`select jury_weight from app.event`)).rows[0].jury_weight, 100, 'round 2: upgraded to jury only');
  await assert.rejects(old.query(`select public.cast_vote($1, gen_random_uuid(), 6)`, [t]), /jury only/);
  // a weight the host sets afterwards survives the next deploy (the upgrade is one-time)
  await old.query(`update app.event set jury_weight = 75 where id = 1`);
  await old.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  assert.equal((await old.query(`select jury_weight from app.event`)).rows[0].jury_weight, 75);
  assert.equal((await old.query(`select public.cast_vote($1, gen_random_uuid(), 6) as v`, [t])).rows[0].v, 'ok');
  assert.equal((await old.query(`select subtitle from app.event`)).rows[0].subtitle, 'Shark Tank-style Innovation Challenge');
});

test('the winners screen can be shown; unknown screens are refused', async () => {
  assert.equal((await rpc('get_state', null)).event.winners_shown, false, 'event not over yet');
  await rpc('admin_set_screen', P, 'winners', null);
  assert.equal((await rpc('get_state', null)).event.screen, 'winners');
  await rejects(rpc('admin_set_screen', P, 'nonsense', null), /check constraint/);
  await rpc('admin_set_screen', P, 'idle', null);
  assert.equal((await rpc('get_state', null)).event.winners_shown, true, 'back on welcome after the winners: thank-you, no QR');
  await rpc('admin_reset_all', P, 'RESET');
  assert.equal((await rpc('get_state', null)).event.winners_shown, false, 'a new event shows the QR again');
});

// Supabase runs every API call with pg_safeupdate, which refuses any UPDATE or DELETE without a WHERE clause, even
// inside these functions (2026-10-18: every screen button failed online with "UPDATE requires a WHERE clause").
// PGlite has no such check, so this test reads the schema file for it.
test('every UPDATE and DELETE has a WHERE clause (Supabase refuses them otherwise)', () => {
  const src = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  const bad = src.split(';').map((st) => st.replace(/\s+/g, ' ').trim())
    .map((st) => st.slice(Math.max(st.search(/\bupdate [\w.]+ set\b/i), st.search(/\bdelete from [\w.]+/i))))
    .filter((st) => /^(update [\w.]+ set|delete from)\b/i.test(st) && !/\bwhere\b/i.test(st));
  assert.deepEqual(bad, []);
});

// Laptop backup: admin_export on the online database, app.import_state on the laptop's (local/server.mjs --mirror).
test('the laptop backup copy carries the whole event: cards, votes, scores, password, sounds', async () => {
  await rejects(rpc('admin_export', 'nope', false), /wrong host password/);
  await db.exec('set role anon');
  try { await rejects(db.query(`select app.import_state('{}')`), /permission denied/); } finally { await db.exec('reset role'); }

  const d = dev();
  await rpc('admin_open_voting', P, teamB, 60);
  await rpc('cast_vote', teamB, d, 9);
  await rpc('admin_set_custom_sound', P, 'gong', 'audio/ogg', Buffer.from('gong').toString('base64'));
  const src = await rpc('admin_export', P, true);
  assert.equal(src.sounds.length, 1);
  assert.equal((await rpc('admin_export', P, false)).sounds, null, 'sound files only when asked');

  const lap = new PGlite();
  await lap.exec(`create role anon nologin; create role authenticated nologin;`);
  await lap.exec(readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'));
  const call = async (fn, ...a) => (await lap.query(`select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(',')}) as v`, a)).rows[0].v;
  await lap.query('select app.import_state($1)', [src]);
  await lap.query('select app.import_state($1)', [src]); // applied again every few seconds: same result, nothing doubled

  const a = await call('admin_get', P), b = await rpc('admin_get', P);
  assert.deepEqual(a.jurors, b.jurors, 'same judges and card codes: printed jury cards work on the laptop');
  assert.deepEqual(a.team_rows, b.team_rows, 'same teams, timers, votes and judge counts');
  assert.equal((await call('get_state', d)).team.my_vote, 9, 'a vote cast online is there');
  assert.equal((await call('jury_get', b.jurors[0].token)).juror, b.jurors[0].name);
  assert.deepEqual(await call('get_custom_sound', 'gong'), await rpc('get_custom_sound', 'gong'));
  const nt = await call('admin_save_team', P, null, 'Added after takeover', '', null);
  assert.ok(nt > Math.max(...b.team_rows.map((t) => t.id)), 'new ids continue after the copied ones');
  await rejects(lap.query('delete from app.audience_votes'), /votes are final/);
  await rpc('admin_set_custom_sound', P, 'gong', null, null);
});

test('jury only (weight 100): audience votes refused, final equals the jury score', async () => {
  await setWeight(100);
  const t = await rpc('admin_save_team', P, null, 'JuryOnly', '', null);
  await rpc('admin_open_voting', P, t, 60);
  await rejects(rpc('cast_vote', t, dev(), 5), /jury only/);
  assert.equal((await rpc('get_state', null)).team.votes, 0);
  await rpc('jury_submit', tokens[j1], t, JSON.stringify([10, 10, 10, 5]));   // 35/40
  await rpc('jury_submit', tokens[j2], t, JSON.stringify([5, 5, 5, 5]));      // 20/40
  await rpc('admin_close_now', P);
  await rpc('admin_reveal', P);
  const r = (await rpc('get_results')).teams.find((x) => x.id === t);
  assert.equal(r.final, 68.75);                                                // (87.5% + 50%) / 2, no audience share
});

// ---------- reusable branding: text lines and logos, editable on the host page ----------
const IMG = Buffer.from('not really a png, the database only checks type and size').toString('base64');
const schemaSql = () => readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');

test("branding: today's four logos are there from the start, in today's order and groups", async () => {
  const b = await rpc('get_branding');
  assert.deepEqual(b.logos.map((l) => l.src), ['brand/iiph.png', 'brand/phgtbi.png', 'brand/sghi.svg', 'brand/nsphi.png']);
  assert.deepEqual(b.logos.map((l) => l.group_label), ['Organised by', 'Organised by', 'Organised by', '']);
  assert.deepEqual(b.logos.map((l) => l.size), ['normal', 'large', 'normal', 'normal']);
  assert.deepEqual(b.logos.map((l) => +l.aspect), [1.71, 2.45, 1.25, 1.89]);
  assert.equal(b.rev, (await rpc('get_state', null)).event.brand_rev);
});

test('branding: text lines start as today, are saved trimmed, can be emptied; host only; logged', async () => {
  let e = (await rpc('get_state', null)).event;
  assert.deepEqual([e.round_label, e.welcome_line, e.theme_line, e.footer_line], ['Round 2', 'IIPH Gandhinagar',
    'Advancing Health through Innovation, Equity and Resilience', 'ACIES 2026 · Indian Institute of Public Health Gandhinagar']);
  await rejects(rpc('admin_set_branding', 'nope', 'Round 3', '', '', ''), /wrong host password/);
  await rejects(rpc('admin_set_branding', P, 'x'.repeat(201), '', '', ''), /at most 200 characters/);
  await rpc('admin_set_branding', P, '  Round 3 ', '', ' Theme ', 'Footer 2027');
  e = (await rpc('get_state', null)).event;
  assert.deepEqual([e.round_label, e.welcome_line, e.theme_line, e.footer_line], ['Round 3', '', 'Theme', 'Footer 2027']);
  const r = (await rpc('get_results')).event;
  assert.deepEqual([r.round_label, r.welcome_line, r.theme_line, r.footer_line, r.brand_rev], [e.round_label, e.welcome_line, e.theme_line, e.footer_line, e.brand_rev]);
  await rpc('admin_save_juror', P, null, 'Branding judge');
  const tok = (await rpc('admin_get', P)).jurors.find((j) => j.name === 'Branding judge').token;
  const je = (await rpc('jury_get', tok)).event;
  assert.deepEqual([je.round_label, je.footer_line, je.brand_rev], ['Round 3', 'Footer 2027', e.brand_rev]);
  assert.ok((await rpc('admin_get', P)).log.some((l) => l.action === 'branding_changed'));
});

test('logos: upload, edit, replace image, reorder, delete; host only; version rises; limits', async () => {
  const rev0 = (await rpc('get_state', null)).event.brand_rev;
  await rejects(rpc('admin_save_logo', 'nope', null, 'X', '', 'normal', 1, 'image/png', IMG), /wrong host password/);
  await rejects(rpc('admin_save_logo', P, null, 'X', '', 'normal', 1, 'text/html', IMG), /PNG, JPG, SVG or WebP/);
  await rejects(rpc('admin_save_logo', P, null, 'X', '', 'normal', 1, 'image/png', 'A'.repeat(1400004)), /too large/);
  await rejects(rpc('admin_save_logo', P, null, 'X', '', 'normal', 1, 'image/png', 'not base64!'), /not a valid image file/);
  await rejects(rpc('admin_save_logo', P, null, ' ', '', 'normal', 1, 'image/png', IMG), /needs a name/);
  await rejects(rpc('admin_save_logo', P, null, 'X', '', 'huge', 1, 'image/png', IMG), /normal or large/);
  await rejects(rpc('admin_save_logo', P, null, 'X', '', 'normal', 20, 'image/png', IMG), /0\.2 to 8/);
  await rejects(rpc('admin_save_logo', P, null, 'X', '', 'normal', 1, null, null), /choose an image file/);
  assert.equal((await rpc('get_state', null)).event.brand_rev, rev0, 'refused uploads change nothing');

  const id = await rpc('admin_save_logo', P, null, ' Partner ', ' Supported by ', 'normal', 2, 'image/png', IMG);
  let b = await rpc('get_branding');
  assert.deepEqual(b.logos.at(-1), { id, name: 'Partner', group_label: 'Supported by', size: 'normal', aspect: 2, src: 'data:image/png;base64,' + IMG });
  assert.equal(b.rev, rev0 + 1);
  assert.equal((await rpc('get_state', null)).event.brand_rev, rev0 + 1, 'pages see the new version in their next poll');

  await rpc('admin_save_logo', P, id, 'Partner B', '', 'large', null, null, null); // edit only: the image stays
  b = await rpc('get_branding');
  assert.equal(b.logos.at(-1).src, 'data:image/png;base64,' + IMG);
  assert.deepEqual([b.logos.at(-1).name, b.logos.at(-1).group_label, b.logos.at(-1).size], ['Partner B', '', 'large']);
  await rejects(rpc('admin_save_logo', P, 99999, 'Ghost', '', 'normal', null, null, null), /logo not found/);

  const first = b.logos[0].id; // a new image for a built-in logo turns it into an upload
  await rpc('admin_save_logo', P, first, 'IIPH', 'Organised by', 'normal', 1.5, 'image/svg+xml', IMG);
  b = await rpc('get_branding');
  assert.equal(b.logos[0].src, 'data:image/svg+xml;base64,' + IMG);
  assert.equal(+b.logos[0].aspect, 1.5);

  const ids = b.logos.map((l) => l.id);
  await rejects(rpc('admin_order_logos', P, JSON.stringify([ids[0]])), /every logo exactly once/);
  await rejects(rpc('admin_order_logos', P, JSON.stringify([...ids.slice(0, -1), ids[0]])), /every logo exactly once/);
  await rejects(rpc('admin_order_logos', P, JSON.stringify([...ids.slice(0, -1), 99999])), /every logo exactly once/);
  await rejects(rpc('admin_order_logos', 'nope', JSON.stringify(ids)), /wrong host password/);
  await rpc('admin_order_logos', P, JSON.stringify([...ids].reverse()));
  await rejects(rpc('admin_order_logos', P, JSON.stringify(['x'])), /every logo exactly once/);
  await rejects(rpc('admin_order_logos', P, JSON.stringify({ a: 1 })), /every logo exactly once/);
  assert.deepEqual((await rpc('get_branding')).logos.map((l) => l.id), [...ids].reverse());

  await rejects(rpc('admin_delete_logo', 'nope', id), /wrong host password/);
  await rpc('admin_delete_logo', P, id);
  assert.ok(!(await rpc('get_branding')).logos.some((l) => l.id === id));
  await rejects(rpc('admin_delete_logo', P, id), /logo not found/);

  const n = (await rpc('get_branding')).logos.length;
  for (let i = n; i < 16; i++) await rpc('admin_save_logo', P, null, 'L' + i, '', 'normal', 1, 'image/webp', IMG);
  await rejects(rpc('admin_save_logo', P, null, 'L17', '', 'normal', 1, 'image/jpeg', IMG), /at most 16 logos/);
  const actions = (await rpc('admin_get', P)).log.map((l) => l.action);
  for (const a of ['logo_added', 'logo_changed', 'logos_reordered', 'logo_removed']) assert.ok(actions.includes(a), a + ' is logged');
  for (const l of (await rpc('get_branding')).logos.filter((x) => /^L\d+$/.test(x.name))) await rpc('admin_delete_logo', P, l.id);
});

test('archives record which round they were', async () => {
  await rpc('admin_set_branding', P, 'Semi-final', '', '', '');
  const t = await rpc('admin_save_team', P, null, 'Archived round team', '', null);
  await rpc('admin_open_voting', P, t, 60);
  await rpc('admin_reset_all', P, 'RESET');
  const [latest] = await rpc('admin_list_archives', P);
  assert.equal(latest.round, 'Semi-final');
  assert.equal((await rpc('admin_get_archive', P, latest.id)).event.round_label, 'Semi-final');
  assert.equal((await rpc('get_state', null)).event.round_label, 'Semi-final', 'a new event keeps the branding');
});

test('the laptop backup copies logos with the sound files, and refetches them when they change', async () => {
  const id = await rpc('admin_save_logo', P, null, 'Copied', 'Partners', 'normal', 1, 'image/png', IMG);
  const full = await rpc('admin_export', P, true);
  assert.ok(full.logos.some((l) => l.name === 'Copied'));
  assert.equal((await rpc('admin_export', P, false)).logos, null, 'logo files only when asked');

  const lap = new PGlite();
  await lap.exec('create role anon nologin; create role authenticated nologin;');
  await lap.exec(schemaSql());
  const branding = async () => (await lap.query('select public.get_branding() as v')).rows[0].v;
  await lap.query('select app.import_state($1)', [full]);
  await lap.query('select app.import_state($1)', [full]);
  assert.deepEqual(await branding(), await rpc('get_branding'), 'same logos, same order, same version');

  const sig = (await rpc('admin_export', P, false)).sounds_sig;
  await rpc('admin_save_logo', P, id, 'Copied 2', 'Partners', 'normal', null, null, null);
  const light = await rpc('admin_export', P, false);
  assert.notEqual(light.sounds_sig, sig, 'a logo change tells the laptop to fetch the files again');
  const before = await branding();
  await lap.query('select app.import_state($1)', [light]);
  assert.equal((await branding()).rev, before.rev, 'without the files the laptop keeps its own version, so no page caches stale logos');
  await lap.query('select app.import_state($1)', [await rpc('admin_export', P, true)]);
  assert.deepEqual(await branding(), await rpc('get_branding'));
  const nid = (await lap.query("select public.admin_save_logo($1, null, 'After takeover', '', 'normal', 1, 'image/png', $2) as v", [P, IMG])).rows[0].v;
  assert.ok(nid > Math.max(...(await branding()).logos.filter((l) => l.id !== nid).map((l) => l.id)), 'new logo ids continue after the copied ones');
  await rpc('admin_delete_logo', P, id);
});

test('deleting every logo stays deleted when the schema runs again', async () => {
  for (const l of (await rpc('get_branding')).logos) await rpc('admin_delete_logo', P, l.id);
  await rpc('admin_order_logos', P, JSON.stringify([]));
  await db.exec(schemaSql());
  assert.deepEqual((await rpc('get_branding')).logos, []);
});

test('the database reports its version, for the desktop app (raise it with every schema change)', async () => {
  assert.deepEqual(await rpc('get_version'), { schema: 2 });
});

test('audience On/Off: Off refuses phone votes and the final is the jury score alone; On counts the audience at its share; switching back and forth never loses or leaks a vote', async () => {
  await setWeight(75);                                                         // audience On, jury 75%
  const t = await rpc('admin_save_team', P, null, 'Switch team', '', null);
  await rpc('admin_open_voting', P, t, 60);
  assert.equal(await rpc('cast_vote', t, dev(), 8), 'ok');
  assert.equal(await rpc('cast_vote', t, dev(), 6), 'ok');                     // audience average 7 → 70 out of 100
  await rpc('jury_submit', tokens[j1], t, JSON.stringify([8, 8, 8, 8]));       // 32/40 → jury 80%
  await setWeight(100);                                                        // audience Off
  await rejects(rpc('cast_vote', t, dev(), 10), /jury only/, 'Off: the database refuses phone votes');
  await rpc('admin_close_now', P);
  await rpc('admin_reveal', P);
  const team = async () => (await rpc('get_results')).teams.find((x) => x.id === t);
  let r = await team();
  assert.equal(r.votes, 2, 'the two votes cast while On are kept');
  assert.equal(+r.jury_pct, 80);
  assert.equal(+r.audience_pct, 70);
  assert.equal(+r.final, 80, 'Off: final = jury score; the audience counts 0%');
  await setWeight(75); r = await team();
  assert.equal(+r.final, 77.5, 'On at 75%: 80 × 0.75 + 70 × 0.25');
  await setWeight(60); r = await team();
  assert.equal(+r.final, 76, 'On at 60%: 80 × 0.6 + 70 × 0.4');
  await setWeight(0); r = await team();
  assert.equal(+r.final, 70, 'jury share 0%: final = audience score');
  const log = (await rpc('admin_get', P)).log;                                 // every change of the split is logged
  assert.ok(log.some((l) => l.action === 'jury_weight' && /100% → 75%/.test(l.detail)));
});

test('audience On: a team with no audience votes scores 0 for the audience part (rule A, 2026-11-26)', async () => {
  await setWeight(75);
  const t = await rpc('admin_save_team', P, null, 'No votes team', '', null);
  await rpc('admin_open_voting', P, t, 60);
  await rpc('jury_submit', tokens[j1], t, JSON.stringify([10, 10, 10, 10]));   // jury 100%
  await rpc('admin_close_now', P);
  await rpc('admin_reveal', P);
  const r = (await rpc('get_results')).teams.find((x) => x.id === t);
  assert.equal(r.votes, 0);
  assert.equal(+r.audience_pct, 0);
  assert.equal(+r.final, 75, '100 × 0.75 + 0 × 0.25');
  await setWeight(100);
});
