// Pitch Poll on this laptop: serves the site (dist/) and the voting database to phones on the same wifi.
//
//   Start Pitch Poll.bat     → node local/server.mjs --fresh    archive the last session, start a clean one
//   Resume Last Session.bat  → node local/server.mjs --resume   carry on after a crash / power cut
//   Start Backup Laptop.bat  → node local/server.mjs --fresh --mirror   copy the online site every 5 s, ready to take over
//   tests                   → node local/server.mjs --memory   nothing written to disk
//
// Every session gets a folder in Documents\Pitch Poll Archive\ that is re-saved every 30 s (CSV + JSON). When the next session
// starts, the folder also receives a full copy of the database. Archives are never deleted by this program.
import { PGlite } from '@electric-sql/pglite';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync, renameSync, openSync, writeSync, fsyncSync, closeSync, copyFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces, homedir } from 'node:os';
import { exec, spawn } from 'node:child_process';
import { connect } from 'node:net';
import { Resolver } from 'node:dns/promises';
import { createHash } from 'node:crypto';
import { gzip, gunzipSync, gzipSync } from 'node:zlib';
import { promisify } from 'node:util';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes('--' + name) ? args[args.indexOf('--' + name) + 1] : def);
const flag = (name) => args.includes('--' + name);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
// writable working files (saved state, the projector's browser profile, cloudflared): the desktop app passes its own
// folder with --home, because the installed program folder is read-only; default: this project folder
const HOME = resolve(opt('home', ROOT));
const port = +opt('port', 8787);
const memory = flag('memory');
const mode = memory ? 'memory' : flag('resume') ? 'resume' : 'fresh';
const stateDir = resolve(opt('data', join(HOME, 'local-data', 'snapshots'))); // crash-safe snapshots of the database
// versions before 2026-10-13 kept live database files here (only checked for the real server, never for tests' --data)
const legacyDir = flag('data') || args.includes('--data') ? join(stateDir, '__no-legacy__') : join(HOME, 'local-data', 'current');
// Archives live outside the program folder, so deleting/replacing pitch-poll never takes them with it.
const archiveDir = resolve(opt('archive', join(homedir(), 'Documents', 'Pitch Poll Archive')));
const sessionFile = join(stateDir, '..', 'session-folder.txt');
const webDir = join(ROOT, 'dist');
const say = (m) => console.log(m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gzipAsync = promisify(gzip);

// The laptop's wifi address: phones must use this ('localhost' on a phone means the phone itself).
const lanIp = (() => {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    list.filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')).map((a) => ({ name, ip: a.address })));
  return (all.find((a) => /wi-?fi|wlan/i.test(a.name)) || all[0] || {}).ip;
})();

// ---------- database ----------
// Why snapshots: a database writing its own files can be left unreadable if the laptop or the program is killed
// mid-write (this happened on 2026-10-13). The database now runs in memory and is saved as whole-database snapshots,
// each written to a temporary file, flushed to disk, then renamed: a snapshot file is always either complete or absent.
// The newest 5 are kept; if one won't load, the one before is used.
async function prepare(db) {
  await db.waitReady;
  await db.exec(`do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
                 do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;`);
  // the schema file is safe to re-run: on an existing database it only adds what a newer version needs
  await db.exec(readFileSync(join(ROOT, 'supabase', 'schema.sql'), 'utf8'));
  return db;
}
const fromFile = (file) => new PGlite({ loadDataDir: new Blob([gunzipSync(readFileSync(file))]) });
const snapshots = () => (existsSync(stateDir) ? readdirSync(stateDir).filter((f) => /^snap-\d+\.tar\.gz$/.test(f)).sort() : []);
let loadedSnapshot = null;
async function loadNewestSnapshot() {
  for (const f of snapshots().reverse()) {
    try { const d = fromFile(join(stateDir, f)); await d.waitReady; await d.query('select 1 from app.event'); loadedSnapshot = f; return d; }
    catch (e) { say(`Saved state ${f} could not be loaded (${String(e.message || e).slice(0, 60)}); using the one before.`); }
  }
  return null;
}
const hasData = async (db) => (await db.query(`select (select count(*) from app.audience_votes) + (select count(*) from app.jury_scores)
  + (select count(*) from app.teams where opened_at is not null) as n`)).rows[0].n > 0;

// ---------- archive files ----------
const stamp = () => new Date().toLocaleString('sv-SE').replace(/:/g, '-'); // 2026-10-29 16-35-07
const csv = (rows) => rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';
function writeExport(folder, snap) {
  mkdirSync(folder, { recursive: true });
  const crit = (snap.event.criteria || []).map((c) => c.name);
  writeFileSync(join(folder, 'snapshot.json'), JSON.stringify(snap, null, 2));
  writeFileSync(join(folder, 'standings.csv'), csv([['rank', 'team', 'revealed', 'audience votes', 'average score /10', 'audience /100', 'jury %', 'judges scored', 'final'],
    ...snap.standings.map((t, i) => [i + 1, t.team, t.revealed ? 'yes' : 'no', t.votes, t.avg_score, t.audience_pct, t.jury_pct, t.jurors_scored, t.final])]));
  writeFileSync(join(folder, 'audience-votes.csv'), csv([['team', 'phone code', 'score /10', 'time'], ...snap.audience.map((v) => [v.team, v.device, v.score, v.at])]));
  writeFileSync(join(folder, 'jury-scores.csv'), csv([['team', 'judge', ...crit, 'total', 'max', 'time'],
    ...snap.jury.map((j) => [j.team, j.juror, ...crit.map((n) => (j.scores.find((s) => s.name === n) || {}).score), j.total, j.max_total, j.at])]));
  writeFileSync(join(folder, 'host-log.csv'), csv([['time', 'action', 'detail'], ...snap.log.map((l) => [l.at, l.action, l.detail])]));
}
async function exportSession(folder) {
  if (!folder || !(await hasData(db))) return false;
  writeExport(folder, (await db.query('select app.snapshot() as s')).rows[0].s);
  return true;
}
const newSessionFolder = () => join(archiveDir, `${stamp()} session`);
const latestArchiveWithDb = () => existsSync(archiveDir)
  ? readdirSync(archiveDir).filter((d) => existsSync(join(archiveDir, d, 'database.tar.gz'))).sort().map((d) => join(archiveDir, d)).pop()
  : undefined;

// ---------- requests (PGlite is one connection: run calls one at a time) ----------
let db;
let queue = Promise.resolve();
function serial(fn) { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; }
const READS = new Set(['get_state', 'get_results', 'admin_get_ballots', 'jury_get', 'admin_get', 'admin_list_archives', 'admin_get_archive', 'get_custom_sound', 'admin_export', 'get_branding', 'get_version']);
let mirroring = false; // copying the online site (see "backup of the online site")
function rpc(fn, a) {
  if (!/^[a-z_]+$/.test(fn)) return Promise.reject(new Error('bad function'));
  const keys = Object.keys(a).filter((k) => /^_[a-z0-9_]+$/.test(k));
  const sql = `select public.${fn}(${keys.map((k, i) => `${k} := $${i + 1}`).join(', ')}) as v`;
  const vals = keys.map((k) => (a[k] !== null && typeof a[k] === 'object' ? JSON.stringify(a[k]) : a[k]));
  return serial(async () => {
    let v;
    await db.exec('set role anon');
    try { v = (await db.query(sql, vals)).rows[0].v; } finally { await db.exec('reset role'); if (!READS.has(fn)) changed(); }
    // a change that worked here ends the copying of the online site; inside the queue, so no copy can land after it
    if (mirroring && !READS.has(fn)) takeOver(fn);
    // votes and jury scores are journalled to disk before the phone is told "recorded" (see "vote journal")
    if (fn === 'cast_vote' && v === 'ok') journal({ k: 'vote', team: a._team, device: a._device, score: a._score });
    if (fn === 'jury_submit' && v === 'ok') {
      const r = (await db.query(`select s.team_id, s.juror_id, s.scores, s.total, s.max_total, s.created_at from app.jury_scores s
        join app.jurors j on j.id = s.juror_id where j.token = $1 and s.team_id = $2`, [a._token, a._team])).rows[0];
      journal({ k: 'jury', ...r });
    }
    return v;
  }).then(async (v) => {
    // a new event: save it straight away and start a fresh journal (outside the queue, which the save itself uses)
    if (fn === 'admin_reset_all') { await saveNow(); clearJournal(); }
    return v;
  });
}

// Host password guessing (the tunnel makes this laptop reachable from the internet): admin calls run one at a time,
// and a wrong password costs 1 s before the next admin call is looked at, so at most about one guess a second however
// many arrive at once. Outside serial(), so votes never wait for it. (Online, app.require_host does the same.)
let hostGate = Promise.resolve();
function hostGated(fn, a) {
  if (!fn.startsWith('admin_')) return rpc(fn, a);
  const p = hostGate.then(() => rpc(fn, a).catch(async (e) => {
    if (/wrong host password/.test(e.message)) await sleep(1000);
    throw e;
  }));
  hostGate = p.catch(() => {});
  return p;
}

// ---------- vote journal ----------
// Snapshots are saved about a second after a change. So that not even that last second of votes can be lost to a
// crash, every accepted vote / jury score is appended here and flushed to disk first. After a restart, entries newer
// than the loaded snapshot are re-applied (idempotently: a vote already present is skipped, never doubled).
const journalFile = join(stateDir, 'journal.jsonl');
let journalFd = null;
function journal(entry) {
  if (memory) return;
  journalFd ??= openSync(journalFile, 'a');
  writeSync(journalFd, JSON.stringify({ ts: Date.now(), at: new Date().toISOString(), ...entry }) + '\n');
  fsyncSync(journalFd);
}
function clearJournal() {
  if (memory) return;
  if (journalFd !== null) { closeSync(journalFd); journalFd = null; }
  writeFileSync(journalFile, '');
}
async function replayJournal(sinceTs) {
  if (memory || !existsSync(journalFile)) return 0;
  let n = 0;
  for (const line of readFileSync(journalFile, 'utf8').split('\n')) {
    let e; try { e = JSON.parse(line); } catch { continue; } // a half-written last line is simply ignored
    if (!e || e.ts < sinceTs) continue; // same millisecond as the snapshot: re-apply (harmless if already there)
    try {
      if (e.k === 'vote') n += (await db.query(`insert into app.audience_votes (team_id, device_id, score, created_at)
        values ($1, $2, $3, $4) on conflict do nothing`, [e.team, e.device, e.score, e.at])).affectedRows || 0;
      if (e.k === 'jury') n += (await db.query(`insert into app.jury_scores (team_id, juror_id, scores, total, max_total, created_at)
        values ($1, $2, $3, $4, $5, $6) on conflict do nothing`, [e.team_id, e.juror_id, JSON.stringify(e.scores), e.total, e.max_total, e.created_at])).affectedRows || 0;
    } catch { /* e.g. its team was created after the snapshot and is gone: skip */ }
  }
  return n;
}
const snapshotTs = (file) => +(/snap-(\d+)/.exec(file || '') || [])[1] || 0;

// ---------- saving ----------
async function saveSnapshot() {
  if (memory) return null;
  let ts;  // the moment the snapshot is taken: every vote journalled before it is inside it
  const tar = await serial(() => { ts = Date.now(); return db.dumpDataDir('none'); }); // ~50 ms; votes wait only this long
  const gz = await gzipAsync(Buffer.from(await tar.arrayBuffer()));  // compressed off the main thread
  mkdirSync(stateDir, { recursive: true });
  const name = `snap-${ts}.tar.gz`, tmp = join(stateDir, name + '.tmp');
  const fd = openSync(tmp, 'w'); writeSync(fd, gz); fsyncSync(fd); closeSync(fd);
  renameSync(tmp, join(stateDir, name));                             // appears complete, or not at all
  for (const old of snapshots().slice(0, -5)) rmSync(join(stateDir, old), { force: true });
  return join(stateDir, name);
}
async function saveNow() { if (memory) return null; await saver; dirty = false; return saveSnapshot(); }
let dirty = false, saver = null;
function changed() { // save about a second after any change, then at most once a second while votes keep coming
  if (memory) return;
  dirty = true;
  saver ||= (async () => {
    while (dirty) { await sleep(1000); dirty = false; try { await saveSnapshot(); } catch (e) { console.error('save failed:', e.message); dirty = true; } }
    saver = null;
  })();
}

// ---------- start-up ----------
// Already running (Start double-clicked twice)? Leave the saved event alone and just open it.
const portBusy = await new Promise((ok) => {
  const s = connect(port, '127.0.0.1', () => { s.destroy(); ok(true); });
  s.on('error', () => ok(false));
});
if (portBusy) {
  say(`\nPitch Poll is already running in another window. Nothing was changed. Opening it…`);
  if (!memory && !flag('no-browser')) exec(`start "" "http://${lanIp || 'localhost'}:${port}/host.html"`);
  await sleep(3000);
  process.exit(0);
}
if (memory) db = await prepare(new PGlite());
else {
  mkdirSync(stateDir, { recursive: true }); // first run on a new laptop
  db = await loadNewestSnapshot();
  if (!db && existsSync(join(legacyDir, 'PG_VERSION'))) {
    try { // older versions kept live database files: bring them over once
      const old = new PGlite(legacyDir); await old.waitReady; await old.query('select 1 from app.event');
      const tar = await old.dumpDataDir('none'); await old.close();
      db = new PGlite({ loadDataDir: tar });
      renameSync(legacyDir, `${legacyDir}-migrated-${stamp()}`);
      say('Moved the saved event to the new crash-safe format.');
    } catch (e) {
      db = null;
      try { renameSync(legacyDir, `${legacyDir}-damaged-${stamp()}`); } catch {}
      say('WARNING: the database saved by an older version was damaged and could not be opened. It was kept in\n' +
          '  local-data (not deleted). Starting with a clean database; past sessions are safe in the Archive folder.');
    }
  }
  db = await prepare(db || new PGlite());
  const back = await replayJournal(snapshotTs(loadedSnapshot)); // votes from the last moments before a crash
  if (back) say(`Recovered ${back} vote(s)/score(s) cast just before the last stop.`);
}
let sessionFolder = memory ? null : (existsSync(sessionFile) ? readFileSync(sessionFile, 'utf8').trim() : null);

if (mode === 'fresh') {
  if (await hasData(db)) {
    const folder = sessionFolder || newSessionFolder();
    await exportSession(folder);
    copyFileSync(await saveSnapshot(), join(folder, 'database.tar.gz')); // full copy: Resume can bring it back
    say(`Previous session saved to:\n  ${folder}`);
  }
  await db.query("select app.new_session('Laptop: Start Pitch Poll')"); // also kept permanently inside the database
  clearJournal();
  sessionFolder = newSessionFolder();
  writeFileSync(sessionFile, sessionFolder);
  say('Started a clean session (teams, judges and settings are kept).');
} else if (mode === 'resume') {
  const last = latestArchiveWithDb();
  let restored = null;
  if (!(await hasData(db)) && last) {
    // "Start" was pressed after a crash: bring back the last saved session
    try { restored = await prepare(fromFile(join(last, 'database.tar.gz'))); }
    catch (e) { // e.g. saved by an older version of the database engine, which this one cannot open
      say(`The saved session in\n  ${last}\ncould not be opened (${String(e.message || e).slice(0, 60)}). Its CSV files there are still readable.`);
    }
  }
  if (restored) {
    await db.close();
    db = restored;
    sessionFolder = last;
    writeFileSync(sessionFile, sessionFolder);
    say(`Restored the last saved session from:\n  ${last}`);
  } else {
    if (!sessionFolder) { sessionFolder = newSessionFolder(); writeFileSync(sessionFile, sessionFolder); }
    say('Resumed the session where it left off.');
  }
}
if (!memory) await saveSnapshot();

// CSV copy of the running session into its archive folder, every 30 s
async function autosave() {
  if (memory) return;
  try { await serial(() => exportSession(sessionFolder)); } catch (e) { console.error('autosave failed:', e.message); }
}
if (!memory) setInterval(autosave, 30000);
let stopping = false;
async function stop() {
  if (stopping) return; stopping = true;
  try { await saver; await saveSnapshot(); await autosave(); } catch (e) { console.error(e.message); }
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, stop);
process.parentPort?.on('message', (e) => { if (e.data === 'stop') stop(); }); // desktop app (desktop/main.cjs): save, then exit

// ---------- internet address (Cloudflare quick tunnel) ----------
// Phones on mobile data or another wifi can't reach the laptop's wifi address, so the laptop also gets a public
// https address through Cloudflare (free, no account). The QR and jury links switch to it once it's up (~15 s).
// The tunnel runs as its own process: if Pitch Poll is closed by mistake or crashes, Resume finds it still running
// and keeps the SAME address, so phones already on the page carry on. A new address only comes after a restart of
// the laptop, or when the tunnel dies or its address stops working (then the QR updates by itself, see tunnelTick).
// Without internet: wifi address only.
const CLOUDFLARED = { version: '2026.9.3', sha256: 'f096265ec2fcbe9bb6e2d64268db167ced3fcbb83d894bdb9e2fcdb26f2ea7e2' };
const cloudflaredExe = join(HOME, 'local', 'bin', 'cloudflared.exe');
const tunnelOn = flag('tunnel') || (!memory && !flag('no-tunnel') && !args.includes('--data')); // tests: off unless --tunnel
const TUNNEL_METRICS = `127.0.0.1:${20241 + (port - 8787)}`; // where the tunnel reports its address (one per port)
let publicUrl = null;
async function tunnelStatus() { // null: no tunnel running for this port
  const o = { signal: AbortSignal.timeout(1500) };
  try {
    const { hostname } = await (await fetch(`http://${TUNNEL_METRICS}/quicktunnel`, o)).json();
    const ready = (await fetch(`http://${TUNNEL_METRICS}/ready`, o)).ok; // 503 when no connection to Cloudflare
    return { url: hostname ? 'https://' + hostname : null, ready };
  } catch { return null; }
}
async function ensureCloudflared() { // first run on a new laptop: fetch the pinned version and check it is genuine
  if (existsSync(cloudflaredExe)) return true;
  try {
    say('Downloading the internet-address helper (cloudflared, about 55 MB, first run only)...');
    const r = await fetch(`https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED.version}/cloudflared-windows-amd64.exe`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (createHash('sha256').update(buf).digest('hex') !== CLOUDFLARED.sha256) throw new Error('download did not match the expected file');
    mkdirSync(dirname(cloudflaredExe), { recursive: true });
    writeFileSync(cloudflaredExe, buf);
    return true;
  } catch (e) { say(`  Could not get cloudflared (${e.message}). Phones must use this laptop's wifi.`); return false; }
}
// Is the address definitely unreachable from outside? Only certain answers count: public DNS says the name does not
// exist, or Cloudflare says no tunnel is behind it (530). Public DNS, not the laptop's: a campus DNS that blocks or
// fails proves nothing about phones on mobile data.
const publicDns = new Resolver({ timeout: 4000, tries: 2 });
publicDns.setServers(['1.1.1.1', '8.8.8.8']);
async function addressGone(url) {
  try { await publicDns.resolve4(new URL(url).hostname); } catch (e) { return e.code === 'ENOTFOUND'; }
  try { return (await fetch(url + '/public-url', { signal: AbortSignal.timeout(8000) })).status === 530; } catch { return false; }
}
let tunnelStarted = 0, tunnelDownSince = 0, lastCheck = 0, busy = false;
async function keepTunnel() {
  if (busy) return; // a check can take longer than the 5 s between calls
  busy = true;
  try { await tunnelTick(); } finally { busy = false; }
}
async function tunnelTick() {
  const was = publicUrl;
  const t = await tunnelStatus();
  // A tunnel can keep naming an address phones can no longer reach (2026-10-15: the QR led phones to "server not
  // found"). Only a connected tunnel goes in the QR. It is replaced (phones get a new address) when disconnected for
  // 30 s, or when its address is checked (every 30 s) and is gone, e.g. a tunnel left running from days before.
  // A tunnel this server just started is first checked after 2 min, once its name has surely reached public DNS.
  tunnelDownSince = !t || t.ready ? 0 : tunnelDownSince || Date.now();
  let gone = tunnelDownSince && Date.now() - tunnelDownSince > 30000;
  if (t?.ready && t.url && Date.now() - lastCheck > 30000 && Date.now() - tunnelStarted > 120000) {
    lastCheck = Date.now();
    gone = await addressGone(t.url);
  }
  publicUrl = t?.ready && !gone ? t.url : null;
  if (gone) {
    // ponytail: kills every cloudflared, incl. another port's test tunnel; fine for one event laptop
    exec('taskkill /F /IM cloudflared.exe');
    tunnelDownSince = 0; tunnelStarted = 0;
  }
  // http2: this campus blocks the tunnel's default (QUIC/UDP) connection. A new tunnel at most once a minute.
  else if (!t && Date.now() - tunnelStarted > 60000 && await ensureCloudflared()) {
    tunnelStarted = Date.now();
    spawn(cloudflaredExe, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--metrics', TUNNEL_METRICS, '--url', `http://127.0.0.1:${port}`],
      { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }
  if (publicUrl && publicUrl !== was) say(`\n  Internet address (phones on ANY network, mobile data too):\n    ${publicUrl}\n  The QR code on the projector now shows this address.`);
  if (!publicUrl && was) say('\n  The internet address stopped working; getting a new one (the QR updates by itself). Phones on this wifi still work.');
}

// ---------- backup of the online site (--mirror, "Start Backup Laptop") ----------
// The event runs on the online site (Netlify + Supabase); this laptop keeps a full copy, fetched every 5 s: teams, judges
// with their card codes, every vote and score, the log and the password. If the online site goes down, the host simply
// carries on here. The first change made on the laptop (a host action, a vote, a jury score) ends the copying, so
// nothing done here is ever overwritten. The online address and key are read from app/public/config.js.
const mirrorCfg = (() => { try { return readFileSync(join(ROOT, 'app', 'public', 'config.js'), 'utf8'); } catch { return ''; } })();
const mirrorUrl = opt('mirror-url', (/SUPABASE_URL:\s*'([^']+)'/.exec(mirrorCfg) || [])[1] || '');
const mirrorKey = opt('mirror-key', (/SUPABASE_KEY:\s*'([^']+)'/.exec(mirrorCfg) || [])[1] || '');
const clock = (t) => (t ? new Date(t).toLocaleTimeString('en-GB') : 'never');
let mirrorPass = '', lastCopy = '', soundsSig = null, copiedAt = 0, downSince = 0, pulling = false, lastWarn = '', tookOverAt = 0;
const warnOnce = (m) => { if (m !== lastWarn) say(m); lastWarn = m; };
async function pullOnline(sounds) {
  const headers = { apikey: mirrorKey, 'Content-Type': 'application/json' };
  if (mirrorKey.startsWith('eyJ')) headers.Authorization = 'Bearer ' + mirrorKey;
  const r = await fetch(`${mirrorUrl}/rest/v1/rpc/admin_export`, { method: 'POST', headers,
    body: JSON.stringify({ _pass: mirrorPass, _sounds: sounds }), signal: AbortSignal.timeout(sounds ? 60000 : 8000) });
  const text = await r.text();
  if (!r.ok) { let m = `error ${r.status}`; try { m = JSON.parse(text).message || m; } catch {} throw new Error(m); }
  return text;
}
async function applyCopy(copy) {
  try {
    const applied = await serial(async () => { if (!mirroring) return false; await db.query('select app.import_state($1)', [copy]); return true; });
    if (applied) changed();
    return applied;
  } catch (e) { // e.g. the online database runs an older supabase/schema.sql than this laptop
    warnOnce(`\n  BACKUP: the copy could not be applied (${e.message}).\n  Re-run supabase/schema.sql in the Supabase SQL Editor so both sides have the same version.`);
    return false;
  }
}
async function mirrorTick() {
  if (!mirroring || pulling) return;
  pulling = true;
  try {
    const plain = await pullOnline(false), s = JSON.parse(plain);
    if (plain !== lastCopy && await applyCopy(s)) lastCopy = plain;
    if (s.sounds_sig !== soundsSig) { // sound files (megabytes) separately, so a slow download never holds up the votes
      try { if (await applyCopy(JSON.parse(await pullOnline(true)))) soundsSig = s.sounds_sig; }
      catch (e) { warnOnce(`\n  BACKUP: uploaded sound files not copied yet (${e.message}); trying again.`); }
    }
    if (!copiedAt) say(`\n  BACKUP: copying the online site every 5 s (${s.teams.length} teams, ${s.jurors.length} judges, ${s.votes.length} votes so far).`);
    else if (downSince) say(`\n  BACKUP: the online site is answering again (${clock(Date.now())}). Copying continues.`);
    copiedAt = Date.now(); downSince = 0;
  } catch (e) {
    if (/password/.test(e.message)) {
      warnOnce(`\n  BACKUP STOPPED COPYING: the online host password was changed. This laptop holds its copy as of ${clock(copiedAt)}.\n` +
               `  Close this window and double-click Start Backup Laptop again, then type the new password.`);
    } else if (!downSince) {
      downSince = Date.now();
      say(`\n  BACKUP: the online site is not answering (${e.message}). This laptop holds its copy as of ${clock(copiedAt)}.\n` +
          `  If the online site stays down: open the host panel on THIS laptop and carry on (password as online). Phones and\n` +
          `  judges then need this laptop's address: the projector screen here shows the QR; repost the link in the Zoom chat.`);
    }
  } finally { pulling = false; }
}
function takeOver(fn) {
  mirroring = false;
  tookOverAt = Date.now();
  const note = `copy of the online site as of ${clock(copiedAt)}; first change here: ${fn}`;
  say(`\n  THE LAPTOP HAS TAKEN OVER (${note}).\n  It no longer copies the online site, so nothing done here is overwritten.`);
  serial(() => db.query(`select app.log('laptop_took_over', $1)`, [note])).catch((e) => console.error('log failed:', e.message));
}
async function startMirror() {
  if (!/^https?:\/\//.test(mirrorUrl) || mirrorUrl.includes('YOUR-PROJECT')) {
    say('\n  BACKUP NOT STARTED: the online address is not filled in (app/public/config.js, see docs/online-setup.md).');
    return;
  }
  mirrorPass = process.env.PP_HOST_PASS || '';
  if (!mirrorPass && !process.stdin.isTTY) {
    say('\n  BACKUP NOT STARTED: no window to type the online host password in (start it with Start Backup Laptop).');
    return;
  }
  const { createInterface } = await import('node:readline/promises');
  for (;;) {
    if (!mirrorPass) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      mirrorPass = (await rl.question('\n  Host password of the online site (to copy it as a backup): ')).trim();
      rl.close();
    }
    try { await pullOnline(false); break; }
    catch (e) {
      if (!/password/.test(e.message)) { say(`  Could not reach the online site yet (${e.message}); will keep trying.`); break; }
      say('  That password was refused by the online site.'); mirrorPass = '';
      if (process.env.PP_HOST_PASS) process.exit(1);
    }
  }
  mirroring = true;
  await mirrorTick(); // the first copy is in place before the laptop answers anyone
  setInterval(mirrorTick, 5000);
}

// pages and scripts go out compressed, and the build's fingerprinted files are cached by the phone (not by Cloudflare:
// quick tunnels answer every request from this laptop, measured 2026-10-18; app/public/heal.js covers its 429s)
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const packed = new Map();
function sendFile(req, res, file) {
  const type = types[extname(file)] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Cache-Control': file.includes(`${join('dist', 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (/text|javascript|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    let z = packed.get(file);
    if (!z || z.mtime !== statSync(file).mtimeMs) packed.set(file, z = { mtime: statSync(file).mtimeMs, body: gzipSync(readFileSync(file)) });
    return res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }).end(z.body);
  }
  res.writeHead(200, headers).end(readFileSync(file));
}

// Same-origin only (no CORS headers: the pages and the API share this address; `npm run dev:ui` proxies to it).
// The same policy is in app/public/_headers for the online (Netlify) site.
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; " +
    "worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer', // jury links carry the judge's code: never pass it on to another site
};
const MAX_BODY = 6e6; // the largest real request is a ~4.2 MB custom sound upload
const isLocal = (addr = '') => { const a = addr.replace(/^::ffff:/, ''); return a === '127.0.0.1' || a === '::1' || a === lanIp; };

// a bad request must never stop the event: anything a handler throws becomes a 400 for that request only
const server = createServer((req, res) => handle(req, res).catch((e) => {
  console.error('bad request:', req.method, req.url, '-', e.message);
  if (!res.headersSent) res.writeHead(400);
  res.end();
}));
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  const m = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (m && req.method === 'POST') {
    let body = '';
    for await (const c of req) {
      body += c;
      if (body.length > MAX_BODY) { res.writeHead(413, { Connection: 'close' }).end(); req.destroy(); return; }
    }
    try {
      const v = await hostGated(m[1], body ? JSON.parse(body) : {});
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
    } catch (e) {
      // messages the database raises on purpose (P0001: "voting is closed", "wrong host password"…) go to the page;
      // anything else (bad JSON, type errors, internals) is logged here and the phone gets a generic message
      const mine = e.code === 'P0001';
      if (!mine) console.error('request failed:', m[1], '-', e.message);
      res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: mine ? e.message : 'Request could not be processed' }));
    }
    return;
  }
  // the host password must not cross the wifi in plain http: another device opening the host panel on the wifi
  // address is sent to the encrypted internet address when there is one (the laptop itself and the tunnel are local)
  if (publicUrl && req.method === 'GET' && url.pathname === '/host.html' && !isLocal(req.socket.remoteAddress)) {
    res.writeHead(302, { Location: `${publicUrl}/host.html` });
    return res.end();
  }
  // pages opened as localhost go to the wifi address, so the projector's QR works on phones
  if (lanIp && req.method === 'GET' && /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '') && /(\/|\.html)$/.test(url.pathname)) {
    res.writeHead(302, { Location: `http://${lanIp}:${port}${url.pathname}${url.search}` });
    return res.end();
  }
  if (url.pathname === '/public-url') { // the projector / host ask for the internet address for QR codes and links
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ url: publicUrl }));
  }
  if (url.pathname === '/status' && isLocal(req.socket.remoteAddress)) { // the desktop app's status bar (this laptop only)
    return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({
      app: 'pitch-poll', mode, port, lanIp, publicUrl, sessionFolder, mirror: flag('mirror'), mirroring, copiedAt, downSince, tookOverAt }));
  }
  if (url.pathname === '/config.js') {
    return res.writeHead(200, { 'Content-Type': 'text/javascript' })
      .end(`window.PP_CONFIG={SUPABASE_URL:location.origin,SUPABASE_KEY:'local'};`);
  }
  const file = normalize(join(webDir, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(normalize(webDir) + sep) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  sendFile(req, res, file);
}

const base = `http://${lanIp || 'localhost'}:${port}/`;

// The projector gets its own full-screen Edge window with autoplay allowed, so sound starts without anyone clicking.
// A separate profile makes the setting apply even when Edge is already open for other things.
function openProjector(url) {
  const profile = join(HOME, 'local-data', 'projector-browser');
  exec(`start "" msedge --user-data-dir="${profile}" --autoplay-policy=no-user-gesture-required --no-first-run ` +
       `--no-default-browser-check --start-fullscreen --app="${url}"`);
}
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  say(`\nPitch Poll is already running in another window. Opening it…`);
  if (!memory && !flag('no-browser')) exec(`start "" "${base}host.html"`);
  setTimeout(() => process.exit(0), 3000);
});
if (flag('mirror')) await startMirror();
server.listen(port, '0.0.0.0', () => {
  say(`
==============================================================
  PITCH POLL IS RUNNING. Keep this window open during the event.
  (Close it, or press Ctrl+C, to stop. The session is saved.)

  Host control panel : ${base}host.html     (password: change-me until you change it)
  Projector screen   : ${base}screen.html
  Phones scan the QR on the projector.${tunnelOn ? ' Any network works (mobile data too) once the\n  internet address appears below (about 15 s). Until then, only phones on this wifi.' : ' They must be on the same wifi as this laptop.'}
${memory ? '  (test mode: nothing is saved)' : `  This session is saved every 30 s to:\n    ${sessionFolder}`}
==============================================================`);
  if (!lanIp) say('  WARNING: no wifi/network found. Only this laptop can open the pages.');
  if (!memory && !flag('no-browser')) { exec(`start "" "${base}host.html"`); openProjector(`${base}screen.html`); }
  if (tunnelOn) { keepTunnel(); setInterval(keepTunnel, 5000); }
});
