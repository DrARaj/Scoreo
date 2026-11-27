'use strict';
// node --test test/   (desktop app logic, no Electron needed)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { homeDir, schemaVersion, compareVersions, pickProjector, trimUrl, isWebUrl, phoneHostLink } = require('../lib/util.cjs');
const S = require('../lib/settings.cjs');
const outbox = require('../lib/outbox.cjs');
const devbox = require('../lib/devbox.cjs');
const { runHealth } = require('../lib/health.cjs');
const { laptopArchives, onlineArchives } = require('../lib/archives.cjs');
const update = require('../lib/update.cjs');
const crypto = require('node:crypto');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pp-desk-'));

test('the app\'s own scripts have no syntax errors (a broken start screen shows nothing at all)', () => {
  const { execFileSync } = require('node:child_process');
  for (const f of ['main.cjs', 'preload.cjs', 'ui/start.js', ...fs.readdirSync(path.join(__dirname, '..', 'lib')).map((x) => 'lib/' + x)])
    execFileSync(process.execPath, ['--check', path.join(__dirname, '..', f)]);
});

test('home folder: next to the portable exe, else local app data', () => {
  assert.equal(homeDir({ PORTABLE_EXECUTABLE_DIR: 'E:\\stick', LOCALAPPDATA: 'C:\\L' }), path.join('E:\\stick', 'Pitch Poll data'));
  assert.equal(homeDir({ LOCALAPPDATA: 'C:\\L' }), path.join('C:\\L', 'Pitch Poll'));
  assert.equal(homeDir({ PP_HOME: 'X', LOCALAPPDATA: 'C:\\L' }), 'X');
});

test('schema version is read from the bundled schema; versions compare', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'supabase', 'schema.sql'), 'utf8');
  assert.equal(schemaVersion(sql), 2);
  assert.equal(schemaVersion('nothing'), null);
  assert.equal(compareVersions(2, 2), 'same');
  assert.equal(compareVersions(2, 3), 'online-newer');
  assert.equal(compareVersions(2, 1), 'online-older');
  assert.equal(compareVersions(2, null), 'unknown');
});

test('projector display: the chosen one, else a non-main display, else the main one', () => {
  const ds = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(pickProjector(ds, 1, 3).id, 3);
  assert.equal(pickProjector(ds, 1, 99).id, 2);
  assert.equal(pickProjector([{ id: 1 }], 1, null).id, 1);
});

test('host link for the phone: the website online; the internet address, else the wifi address, on the laptop', () => {
  const site = 'https://s.netlify.app';
  assert.equal(phoneHostLink(null, site, null), null);
  assert.deepEqual(phoneHostLink({ kind: 'online', onLaptop: false }, site, null), { url: site + '/host.html', where: 'online' });
  const srv = { lanIp: '192.168.1.5', port: 8787 };
  assert.deepEqual(phoneHostLink({ kind: 'online', onLaptop: true }, site, { ...srv, publicUrl: 'https://x.trycloudflare.com' }),
    { url: 'https://x.trycloudflare.com/host.html', where: 'internet' }, 'after switching to the laptop');
  assert.deepEqual(phoneHostLink({ kind: 'offline', onLaptop: true }, '', srv), { url: 'http://192.168.1.5:8787/host.html', where: 'wifi' });
  assert.equal(phoneHostLink({ kind: 'offline', onLaptop: true }, '', { starting: true }), null, 'not while starting');
});

test('urls are trimmed and checked', () => {
  assert.equal(trimUrl(' https://a.netlify.app/ '), 'https://a.netlify.app');
  assert.ok(isWebUrl('https://a.supabase.co'));
  assert.ok(!isWebUrl('a.supabase.co'));
});

test('settings: built-in site fills empty fields, own values kept, an old saved password is dropped', () => {
  const dir = tmp(), builtIn = { siteUrl: 'https://site', supabaseUrl: 'https://db.supabase.co', supabaseKey: 'sb_publishable_x' };
  let s = S.load(dir, builtIn);
  assert.match(s.installId, /^[0-9a-f-]{36}$/);
  assert.equal(s.sendToDeveloper, true);
  assert.deepEqual([s.siteUrl, s.supabaseUrl, s.supabaseKey], [builtIn.siteUrl, builtIn.supabaseUrl, builtIn.supabaseKey], 'a new install is filled in');
  S.save(dir, { ...s, siteUrl: 'https://other', supabaseUrl: '', passEnc: 'enc:old', passOk: false }); // as saved by 1.0.0/1.0.1
  const back = S.load(dir, builtIn);
  assert.equal(back.installId, s.installId, 'install id is kept');
  assert.equal(back.siteUrl, 'https://other', 'a value the user typed is kept');
  assert.equal(back.supabaseUrl, builtIn.supabaseUrl, 'an empty value gets the built-in one');
  assert.ok(!('passEnc' in back) && !('passOk' in back), 'the old saved password is gone');
  S.save(dir, back);
  assert.ok(!fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').includes('enc:old'), 'and is removed from disk');
});

test('update: version order, the right file for each copy, and a checksum that must match', async () => {
  assert.equal(update.newer('1.0.10', '1.0.9'), true);
  assert.equal(update.newer('1.0.2', '1.0.2'), false);
  assert.equal(update.newer('1.0.1', '1.0.2'), false);
  const body = Buffer.from('installer bytes'), sha = crypto.createHash('sha256').update(body).digest('hex');
  const release = { tag_name: 'v1.0.3', html_url: 'https://page', assets: [
    { name: 'PitchPoll-portable-1.0.3.exe', browser_download_url: 'https://dl/p', digest: 'sha256:' + sha },
    { name: 'PitchPoll-Setup-1.0.3.exe', browser_download_url: 'https://dl/s', digest: 'sha256:' + sha }] };
  const fake = async (url) => (url.includes('api.github.com')
    ? { ok: true, json: async () => release } : { ok: true, arrayBuffer: async () => body });
  const u = await update.latest('1.0.2', false, fake);
  assert.deepEqual([u.version, u.newer, u.asset.name], ['1.0.3', true, 'PitchPoll-Setup-1.0.3.exe']);
  assert.equal((await update.latest('1.0.2', true, fake)).asset.name, 'PitchPoll-portable-1.0.3.exe', 'portable copy gets the portable file');
  assert.equal((await update.latest('1.0.3', false, fake)).newer, false);
  const dir = tmp();
  const f = await update.download(u.asset, dir, fake);
  assert.equal(fs.readFileSync(f, 'utf8'), 'installer bytes');
  await assert.rejects(update.download({ ...u.asset, sha256: '0'.repeat(64) }, tmp(), fake), /does not match/, 'a changed file is refused');
  const noDigest = { ...release, assets: release.assets.map((a) => ({ ...a, digest: undefined })) };
  assert.equal((await update.latest('1.0.2', false, async () => ({ ok: true, json: async () => noDigest }))).asset, null, 'no checksum, no install');
});

test('outbox: an item the drop box refuses for good is set aside, and the ones after it are still sent', async () => {
  const dir = tmp();
  outbox.enqueue(dir, { table: 'pp_reports', row: { kind: 'too-big' } });
  await new Promise((r) => setTimeout(r, 5));
  outbox.enqueue(dir, { table: 'pp_reports', row: { kind: 'app_start' } });
  const got = [];
  const sent = await outbox.flush(dir, async (item) => (item.row.kind === 'too-big' ? 'rejected' : (got.push(item.row.kind), true)));
  assert.equal(sent, 1);
  assert.deepEqual(got, ['app_start'], 'the good item after the refused one was delivered');
  assert.deepEqual(outbox.list(dir), [], 'nothing left waiting');
  assert.equal(fs.readdirSync(path.join(dir, 'rejected')).length, 1, 'the refused item is kept aside, not lost');
});

test('devbox: a permanent refusal (4xx) is "rejected"; a busy or failing server is tried again later', async () => {
  const box = { url: 'https://d.supabase.co', key: 'sb_publishable_x' };
  const answer = (status) => async () => ({ ok: status < 300, status });
  assert.equal(await devbox.send(box, { table: 'pp_reports', row: {} }, answer(201)), true);
  assert.equal(await devbox.send(box, { table: 'pp_archives', row: {} }, answer(409)), true, 'already there');
  assert.equal(await devbox.send(box, { table: 'pp_reports', row: {} }, answer(400)), 'rejected');
  assert.equal(await devbox.send(box, { table: 'pp_reports', row: {} }, answer(413)), 'rejected');
  for (const s of [408, 429, 500, 503]) assert.equal(await devbox.send(box, { table: 'pp_reports', row: {} }, answer(s)), false, s + ': later');
});

test('outbox: kept until delivered, stops at the first failure, capped', async () => {
  const dir = tmp();
  outbox.enqueue(dir, { n: 1 }); outbox.enqueue(dir, { n: 2 }); outbox.enqueue(dir, { n: 3 });
  let calls = [];
  assert.equal(await outbox.flush(dir, async (i) => { calls.push(i.n); return i.n !== 2; }), 1);
  assert.deepEqual(calls, [1, 2], 'stops at the failure, keeps order');
  assert.equal(outbox.list(dir).length, 2);
  assert.equal(await outbox.flush(dir, async () => true), 2);
  assert.equal(outbox.list(dir).length, 0);
  for (let i = 0; i < 1005; i++) outbox.enqueue(dir, { i });
  assert.equal(outbox.list(dir).length, 1000, 'at most 1000 waiting');
});

test('drop box: only configured with an https address and a key; 409 counts as delivered', async () => {
  assert.equal(devbox.configured({ url: '', key: '' }), false);
  assert.equal(devbox.configured({ url: 'https://d.supabase.co', key: 'k' }), true);
  const seen = [];
  const fake = (status) => async (url, o) => { seen.push({ url, o }); return { ok: status < 300, status }; };
  const item = { table: 'pp_reports', row: { kind: 'app_start' } };
  assert.equal(await devbox.send({ url: 'https://d.supabase.co', key: 'sb_publishable_x' }, item, fake(201)), true);
  assert.equal(seen[0].url, 'https://d.supabase.co/rest/v1/pp_reports');
  assert.equal(seen[0].o.headers.Prefer, 'return=minimal', 'the app never asks to read rows back');
  assert.equal(seen[0].o.headers.Authorization, undefined, 'publishable keys are not sent as a bearer token');
  assert.equal(await devbox.send({ url: 'https://d.supabase.co', key: 'k' }, item, fake(409)), true);
  assert.equal(await devbox.send({ url: 'https://d.supabase.co', key: 'k' }, item, fake(500)), false);
});

// a fake online site + database answering the calls the health check makes
function fakeOnline({ version = 2, hostPass = 'right', site = 200, db = true } = {}) {
  return async (url, o = {}) => {
    const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (!url.includes('/rest/v1/rpc/')) return { ok: site < 300, status: site };
    if (!db) throw new Error('fetch failed');
    const fn = url.split('/').pop(), a = o.body ? JSON.parse(o.body) : {};
    if (fn === 'get_state') return json(200, {});
    if (fn === 'get_version') return version == null ? json(404, { code: 'PGRST202', message: 'Could not find the function' }) : json(200, { schema: version });
    if (fn === 'admin_get') return a._pass === hostPass ? json(200, {}) : json(400, { message: 'wrong host password' });
    if (fn === 'admin_list_archives') return json(200, [{ id: 1, at: 't1' }, { id: 2, at: 't2' }]);
    if (fn === 'admin_get_archive') return json(200, { id: a._id, standings: [] });
    return json(404, {});
  };
}
const cfg = { siteUrl: 'https://s.netlify.app', supabaseUrl: 'https://d.supabase.co', supabaseKey: 'k' };
const byName = (list) => Object.fromEntries(list.map((r) => [r.name, r]));

test('health check: all good', async () => {
  const r = byName(await runHealth(cfg, 'right', 2, fakeOnline()));
  for (const k of ['Website is live', 'Database is reachable', 'App and online database are the same version', 'Host password changed from change-me', 'Laptop backup can connect'])
    assert.equal(r[k].ok, true, k);
});

test('health check: finds every problem it is meant to', async () => {
  let r = byName(await runHealth(cfg, 'old', 2, fakeOnline({ version: 3, hostPass: 'change-me', site: 404 })));
  assert.equal(r['Website is live'].ok, false);
  assert.match(r['App and online database are the same version'].detail, /install the latest app/);
  assert.equal(r['Host password changed from change-me'].ok, false);
  assert.equal(r['Laptop backup can connect'].ok, false);
  r = byName(await runHealth(cfg, '', 2, fakeOnline({ version: null })));
  assert.match(r['App and online database are the same version'].detail, /online database 1, this app 2/, 'an old database without get_version counts as 1');
  assert.equal(r['Laptop backup can connect'].ok, null, 'no password saved: not checked');
  r = byName(await runHealth(cfg, 'right', 2, fakeOnline({ db: false })));
  assert.equal(r['Database is reachable'].ok, false);
  r = await runHealth({ siteUrl: '', supabaseUrl: '', supabaseKey: '' }, '', 2, fakeOnline());
  assert.equal(r[0].ok, false);
});

test('archive copies: laptop sessions once (again after a resume), never the running one; online archives once', async () => {
  const dir = tmp();
  for (const d of ['2026-11-01 10-00-00 session', '2026-11-02 10-00-00 session', 'no snapshot']) fs.mkdirSync(path.join(dir, d));
  fs.writeFileSync(path.join(dir, '2026-11-01 10-00-00 session', 'snapshot.json'), JSON.stringify({ a: 1 }));
  fs.writeFileSync(path.join(dir, '2026-11-02 10-00-00 session', 'snapshot.json'), JSON.stringify({ b: 2 }));
  let got = laptopArchives(dir, [], path.join(dir, '2026-11-02 10-00-00 session'));
  assert.deepEqual(got.map((a) => a.payload), [{ a: 1 }], 'the running session waits');
  const sent = got.map((a) => a.key);
  assert.equal(laptopArchives(dir, sent, path.join(dir, '2026-11-02 10-00-00 session')).length, 0);
  assert.equal(laptopArchives(dir, sent, null).length, 1, 'after the event it goes too');
  const f = path.join(dir, '2026-11-01 10-00-00 session', 'snapshot.json');
  fs.utimesSync(f, new Date(), new Date(Date.now() + 60000));
  assert.equal(laptopArchives(dir, sent, '-').length, 2, 'a resumed (changed) session is sent again');
  const on = await onlineArchives(cfg, 'right', ['online/1/t1'], fakeOnline());
  assert.deepEqual(on.map((a) => a.key), ['online/2/t2']);
  assert.equal(on[0].payload.id, 2);
});
