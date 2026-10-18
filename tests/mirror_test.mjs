// Laptop backup end to end: server A plays the online site (it answers the same /rest/v1/rpc API as Supabase),
// server B is the backup laptop (--mirror). Copy, keep copying, online goes down, laptop takes over, never overwritten.
//   node tests/mirror_test.mjs
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const A = 8811, B = 8812, P = 'change-me';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const procs = [];
function start(port, extra = [], env = {}) {
  const p = spawn(process.execPath, ['local/server.mjs', '--memory', '--no-browser', '--port', String(port), ...extra],
    { cwd: new URL('..', import.meta.url), env: { ...process.env, ...env } });
  p.log = ''; p.stdout.on('data', (d) => (p.log += d)); p.stderr.on('data', (d) => (p.log += d));
  procs.push(p); return p;
}
async function up(port) { for (let i = 0; i < 100; i++) { try { await rpc(port, 'get_state', {}); return; } catch { await sleep(200); } } throw new Error('server ' + port + ' did not start'); }
async function rpc(port, fn, a) {
  const r = await fetch(`http://127.0.0.1:${port}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) });
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error(b?.message || r.status);
  return b;
}
let n = 0;
const ok = (name) => console.log(`PASS ${++n} ${name}`);
const mirror = ['--mirror', '--mirror-url', `http://127.0.0.1:${A}`, '--mirror-key', 'local'];

try {
  // wrong password: refused at start, never copies
  const online0 = start(8899); await up(8899);
  const bad = start(8813, mirror.map((x) => x.replace(String(A), '8899')), { PP_HOST_PASS: 'nope' });
  const code = await Promise.race([new Promise((r) => bad.on('exit', r)), sleep(20000).then(() => 'still running')]);
  assert.equal(code, 1); assert.match(bad.log, /refused/); online0.kill(); ok('a wrong online password is refused at start');

  // the online event
  const online = start(A); await up(A);
  const team = await rpc(A, 'admin_save_team', { _pass: P, _id: null, _name: 'VaxTrack', _pitch: 'x', _position: 1 });
  const j1 = await rpc(A, 'admin_save_juror', { _pass: P, _id: null, _name: 'Dr. Mehta' });
  await rpc(A, 'admin_save_juror', { _pass: P, _id: null, _name: 'Dr. Iyer' });
  await rpc(A, 'admin_set_custom_sound', { _pass: P, _moment: 'gong', _mime: 'audio/ogg', _b64: Buffer.from('gong!').toString('base64') });
  await rpc(A, 'admin_open_voting', { _pass: P, _team: team, _seconds: 300 });
  const devs = Array.from({ length: 30 }, () => crypto.randomUUID());
  for (const [i, d] of devs.entries()) await rpc(A, 'cast_vote', { _team: team, _device: d, _score: i % 11 });
  const token = (await rpc(A, 'admin_get', { _pass: P })).jurors.find((j) => j.id === j1).token;
  await rpc(A, 'jury_submit', { _token: token, _team: team, _scores: [8, 7, 9, 6] });

  // the backup laptop
  const lap = start(B, mirror, { PP_HOST_PASS: P }); await up(B); await sleep(6500);
  const a = await rpc(A, 'admin_get', { _pass: P }), b = await rpc(B, 'admin_get', { _pass: P });
  assert.deepEqual(b.jurors, a.jurors); assert.deepEqual(b.team_rows, a.team_rows);
  assert.equal(b.team_rows[0].votes, 30); assert.equal(b.team_rows[0].jurors_scored, 1);
  ok('laptop holds the same teams, judges (same card codes), 30 votes and the jury score');
  assert.equal((await rpc(B, 'jury_get', { _token: token })).juror, 'Dr. Mehta'); ok('a printed jury card works on the laptop');
  assert.equal((await rpc(B, 'get_state', { _device: devs[3] })).team.my_vote, 3); ok('a phone\'s online vote is on the laptop');
  assert.deepEqual(await rpc(B, 'get_custom_sound', { _moment: 'gong' }), await rpc(A, 'get_custom_sound', { _moment: 'gong' })); ok('uploaded sounds copied');

  // keeps copying
  for (let i = 0; i < 20; i++) await rpc(A, 'cast_vote', { _team: team, _device: crypto.randomUUID(), _score: 5 });
  await rpc(A, 'admin_extend', { _pass: P, _seconds: 30 });
  await sleep(6500);
  const b2 = await rpc(B, 'admin_get', { _pass: P });
  assert.equal(b2.team_rows[0].votes, 50); assert.equal(b2.team_rows[0].closes_at, (await rpc(A, 'admin_get', { _pass: P })).team_rows[0].closes_at);
  ok('new votes and +30 s reach the laptop within 5 s');

  // a call that fails on the laptop (stale tab, wrong password) must not end the copying
  await rpc(B, 'admin_extend', { _pass: 'nope', _seconds: 30 }).catch(() => {});
  await rpc(A, 'cast_vote', { _team: team, _device: crypto.randomUUID(), _score: 4 }); await sleep(6500);
  assert.doesNotMatch(lap.log, /TAKEN OVER/); assert.equal((await rpc(B, 'admin_get', { _pass: P })).team_rows[0].votes, 51);
  ok('a failed call on the laptop does not take over; copying continues');

  // the online password is changed: the operator is told plainly; copying resumes once it matches again
  await rpc(A, 'admin_change_password', { _pass: P, _new: 'brand-new-pass' }); await sleep(6500);
  assert.match(lap.log, /password was changed/);
  await rpc(A, 'admin_change_password', { _pass: 'brand-new-pass', _new: P });
  await rpc(A, 'cast_vote', { _team: team, _device: crypto.randomUUID(), _score: 4 }); await sleep(6500);
  assert.equal((await rpc(B, 'admin_get', { _pass: P })).team_rows[0].votes, 52);
  ok('an online password change is reported as such, not as "not answering"');

  // online goes down: laptop keeps everything and says so
  online.kill(); await sleep(7000);
  assert.match(lap.log, /not answering/); assert.equal((await rpc(B, 'admin_get', { _pass: P })).team_rows[0].votes, 52);
  ok('online down: laptop keeps all 52 votes and tells the operator what to do');

  // host carries on on the laptop: takeover, phones vote there
  await rpc(B, 'admin_extend', { _pass: P, _seconds: 60 });
  assert.match(lap.log, /TAKEN OVER/);
  assert.equal(await rpc(B, 'cast_vote', { _team: team, _device: crypto.randomUUID(), _score: 9 }), 'ok');
  assert.equal(await rpc(B, 'cast_vote', { _team: team, _device: devs[0], _score: 9 }), 'already');
  ok('host action on the laptop takes over; new votes counted, a copied device id cannot vote twice');
  assert.ok((await rpc(B, 'admin_get', { _pass: P })).log.some((l) => l.action === 'laptop_took_over')); ok('takeover is in the public host log');

  // online comes back with different data: the laptop is never overwritten
  const back = start(A); await up(A); await sleep(7000);
  assert.equal((await rpc(B, 'admin_get', { _pass: P })).team_rows[0].votes, 53); back.kill();
  ok('online coming back never overwrites the laptop after takeover');
  console.log('MIRROR TEST PASSED');
} catch (e) {
  console.log('MIRROR TEST FAILED:', e.message);
  for (const p of procs) console.log('---- log\n' + p.log.slice(-1500));
  process.exitCode = 1;
} finally { for (const p of procs) p.kill(); }
