// Pitch Poll on this laptop: serves the site (dist/) and the voting database to phones on the same wifi.
//
//   Start Pitch Poll.bat     → node local/server.mjs --fresh    archive the last session, start a clean one
//   Resume Last Session.bat  → node local/server.mjs --resume   carry on after a crash / power cut
//   tests                    → node local/server.mjs --memory   nothing written to disk
//
// Every session gets a folder in Documents\Pitch Poll Archive\ that is re-saved every 30 s (CSV + JSON). When the next session
// starts, the folder also receives a full copy of the database. Archives are never deleted by this program.
import { PGlite } from '@electric-sql/pglite';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, cpSync, rmSync, readdirSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces, homedir } from 'node:os';
import { exec } from 'node:child_process';

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes('--' + name) ? args[args.indexOf('--' + name) + 1] : def);
const flag = (name) => args.includes('--' + name);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = +opt('port', 8787);
const memory = flag('memory');
const mode = memory ? 'memory' : flag('resume') ? 'resume' : 'fresh';
const dataDir = resolve(opt('data', join(ROOT, 'local-data', 'current')));
// Archives live outside the program folder, so deleting/replacing pitch-poll never takes them with it.
const archiveDir = resolve(opt('archive', join(homedir(), 'Documents', 'Pitch Poll Archive')));
const sessionFile = join(dataDir, '..', 'session-folder.txt');
const webDir = join(ROOT, 'dist');
const say = (m) => console.log(m);

// The laptop's wifi address: phones must use this ('localhost' on a phone means the phone itself).
const lanIp = (() => {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    list.filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')).map((a) => ({ name, ip: a.address })));
  return (all.find((a) => /wi-?fi|wlan/i.test(a.name)) || all[0] || {}).ip;
})();

// ---------- database ----------
async function openDb() {
  if (!memory) mkdirSync(dataDir, { recursive: true });
  const db = new PGlite(memory ? undefined : dataDir);
  await db.waitReady;
  if (!(await db.query("select to_regclass('app.event') as t")).rows[0].t) {
    await db.exec(`do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
                   do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;`);
    await db.exec(readFileSync(join(ROOT, 'supabase', 'schema.sql'), 'utf8'));
  }
  return db;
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
  writeFileSync(join(folder, 'standings.csv'), csv([['rank', 'team', 'revealed', 'invest', 'pass', 'audience %', 'jury %', 'judges scored', 'final'],
    ...snap.standings.map((t, i) => [i + 1, t.team, t.revealed ? 'yes' : 'no', t.invest, t.pass, t.invest_pct, t.jury_pct, t.jurors_scored, t.final])]));
  writeFileSync(join(folder, 'audience-votes.csv'), csv([['team', 'phone code', 'vote', 'time'], ...snap.audience.map((v) => [v.team, v.device, v.vote, v.at])]));
  writeFileSync(join(folder, 'jury-scores.csv'), csv([['team', 'judge', ...crit, 'total', 'max', 'time'],
    ...snap.jury.map((j) => [j.team, j.juror, ...crit.map((n) => (j.scores.find((s) => s.name === n) || {}).score), j.total, j.max_total, j.at])]));
  writeFileSync(join(folder, 'host-log.csv'), csv([['time', 'action', 'detail'], ...snap.log.map((l) => [l.at, l.action, l.detail])]));
}
async function exportSession(db, folder) {
  if (!folder || !(await hasData(db))) return false;
  writeExport(folder, (await db.query('select app.snapshot() as s')).rows[0].s);
  return true;
}
const newSessionFolder = () => join(archiveDir, `${stamp()} session`);
const latestArchiveWithDb = () => existsSync(archiveDir)
  ? readdirSync(archiveDir).filter((d) => existsSync(join(archiveDir, d, 'database'))).sort().map((d) => join(archiveDir, d)).pop()
  : undefined;

// ---------- start-up ----------
let db = await openDb();
let sessionFolder = memory ? null : (existsSync(sessionFile) ? readFileSync(sessionFile, 'utf8').trim() : null);

if (mode === 'fresh') {
  if (await hasData(db)) {
    const folder = sessionFolder || newSessionFolder();
    await exportSession(db, folder);
    await db.close();
    cpSync(dataDir, join(folder, 'database'), { recursive: true }); // full copy: Resume can bring it back
    db = await openDb();
    say(`Previous session saved to:\n  ${folder}`);
  }
  await db.query("select app.new_session('Laptop: Start Pitch Poll')"); // also kept permanently inside the database
  sessionFolder = newSessionFolder();
  writeFileSync(sessionFile, sessionFolder);
  say('Started a clean session (teams, judges and settings are kept).');
} else if (mode === 'resume') {
  const last = latestArchiveWithDb();
  if (!(await hasData(db)) && last) {
    // "Start" was pressed after a crash: bring back the last saved session
    await db.close();
    rmSync(dataDir, { recursive: true, force: true });
    cpSync(join(last, 'database'), dataDir, { recursive: true });
    db = await openDb();
    sessionFolder = last;
    writeFileSync(sessionFile, sessionFolder);
    say(`Restored the last saved session from:\n  ${last}`);
  } else {
    if (!sessionFolder) { sessionFolder = newSessionFolder(); writeFileSync(sessionFile, sessionFolder); }
    say('Resumed the session where it left off.');
  }
}

// ---------- requests (PGlite is one connection: run calls one at a time) ----------
let queue = Promise.resolve();
function serial(fn) { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; }
function rpc(fn, a) {
  if (!/^[a-z_]+$/.test(fn)) return Promise.reject(new Error('bad function'));
  const keys = Object.keys(a).filter((k) => /^_[a-z_]+$/.test(k));
  const sql = `select public.${fn}(${keys.map((k, i) => `${k} := $${i + 1}`).join(', ')}) as v`;
  const vals = keys.map((k) => (a[k] !== null && typeof a[k] === 'object' ? JSON.stringify(a[k]) : a[k]));
  return serial(async () => {
    await db.exec('set role anon');
    try { return (await db.query(sql, vals)).rows[0].v; } finally { await db.exec('reset role'); }
  });
}

// autosave the running session into its archive folder
async function autosave() {
  if (memory) return;
  try { if (await serial(() => exportSession(db, sessionFolder))) lastSave = new Date(); }
  catch (e) { console.error('autosave failed:', e.message); }
}
let lastSave = null;
if (!memory) setInterval(autosave, 30000);
let stopping = false;
async function stop() {
  if (stopping) return; stopping = true;
  await autosave();
  await serial(() => db.close()).catch(() => {});
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, stop);

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') return res.end();
  const m = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/);
  if (m && req.method === 'POST') {
    let body = '';
    for await (const c of req) body += c;
    try {
      const v = await rpc(m[1], body ? JSON.parse(body) : {});
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: e.message }));
    }
    return;
  }
  // pages opened as localhost go to the wifi address, so the projector's QR works on phones
  if (lanIp && req.method === 'GET' && /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '') && /(\/|\.html)$/.test(url.pathname)) {
    res.writeHead(302, { Location: `http://${lanIp}:${port}${url.pathname}${url.search}` });
    return res.end();
  }
  if (url.pathname === '/config.js') {
    return res.writeHead(200, { 'Content-Type': 'text/javascript' })
      .end(`window.PP_CONFIG={SUPABASE_URL:location.origin,SUPABASE_KEY:'local'};`);
  }
  const file = normalize(join(webDir, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(normalize(webDir)) || !existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
});

const base = `http://${lanIp || 'localhost'}:${port}/`;
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  say(`\nPitch Poll is already running in another window. Opening it…`);
  if (!memory && !flag('no-browser')) exec(`start "" "${base}host.html"`);
  setTimeout(() => process.exit(0), 3000);
});
server.listen(port, '0.0.0.0', () => {
  say(`
==============================================================
  PITCH POLL IS RUNNING. Keep this window open during the event.
  (Close it, or press Ctrl+C, to stop. The session is saved.)

  Host control panel : ${base}host.html     (password: change-me until you change it)
  Projector screen   : ${base}screen.html
  Phones scan the QR on the projector. They must be on the same wifi as this laptop.
${memory ? '  (test mode: nothing is saved)' : `  This session is saved every 30 s to:\n    ${sessionFolder}`}
==============================================================`);
  if (!lanIp) say('  WARNING: no wifi/network found. Only this laptop can open the pages.');
  if (!memory && !flag('no-browser')) { exec(`start "" "${base}host.html"`); exec(`start "" "${base}screen.html"`); }
});
