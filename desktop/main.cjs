'use strict';
// Pitch Poll desktop app (docs/desktop-app.md). One program runs an event: it starts the laptop server
// (local/server.mjs, the same tested voting logic) in Electron's own background process, opens the Host and Big
// Screen windows, keeps the laptop backup of an online event running, and checks that everything is ready.
const { app, BrowserWindow, ipcMain, screen, shell, utilityProcess, dialog } = require('electron');
const path = require('node:path'), fs = require('node:fs'), net = require('node:net'), os = require('node:os');
const { spawn } = require('node:child_process');
const { homeDir, schemaVersion, compareVersions, pickProjector, trimUrl, isWebUrl, phoneHostLink } = require('./lib/util.cjs');
const S = require('./lib/settings.cjs');
const lazy = (m) => { let v; return () => { if (!v) v = require(m); return v; }; };
const getQrcode = lazy('qrcode-generator');
const getOnline = lazy('./lib/online.cjs');
const getHealth = lazy('./lib/health.cjs');
const getOutbox = lazy('./lib/outbox.cjs');
const getDevbox = lazy('./lib/devbox.cjs');
const getArchives = lazy('./lib/archives.cjs');
const getUpdate = lazy('./lib/update.cjs');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // projector sounds start without a click
// Electron's own browser data lives in this copy's folder too (the portable leaves nothing in AppData), so one copy
// runs per folder; a second click on the same copy just brings its window forward
app.setPath('userData', path.join(homeDir(process.env), 'browser'));
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

const UNPACKED_ROOT = __dirname.replace(/app\.asar$/, 'app.asar.unpacked');
const BUNDLE = path.join(UNPACKED_ROOT, 'bundle');                      // filled by scripts/stage.mjs
const SERVER = path.join(BUNDLE, 'local', 'server.mjs');
const APP_VERSION = app.getVersion();
const APP_SCHEMA = schemaVersion(fs.readFileSync(path.join(BUNDLE, 'supabase', 'schema.sql'), 'utf8'));
const PORT = +(process.env.PP_PORT || 8787);
const HOME = homeDir(process.env);
const OUTBOX = path.join(HOME, 'outbox');
const ARCHIVE_DIR = path.join(os.homedir(), 'Documents', 'Pitch Poll Archive'); // where local/server.mjs keeps archives
const LOCAL = 'http://localhost:' + PORT + '/';
const DEVBOX = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'dev-dropbox.json'), 'utf8')); } catch { return {}; } })();
const PORTABLE = !!process.env.PORTABLE_EXECUTABLE_DIR;
// The online site this app was built for: the website, and the database address and key from the bundled site's
// config.js. Used for any online setting left empty, so a new install is ready without typing anything.
const BUILT_IN = (() => {
  try {
    const c = fs.readFileSync(path.join(BUNDLE, 'dist', 'config.js'), 'utf8');
    const get = (k) => (c.match(new RegExp(k + ":\\s*'([^']+)'")) || [])[1] || '';
    return { siteUrl: 'https://scoreo-live.netlify.app', supabaseUrl: get('SUPABASE_URL'), supabaseKey: get('SUPABASE_KEY') };
  } catch { return {}; }
})();
let hostPass = ''; // the online host password: asked when an online event starts, kept in memory only, never saved

let settings, startWin = null, hostWin = null, screenWin = null;
let server = null, serverWanted = null;   // the background server, and how it should be running (null: stopped)
let event = null;                         // { kind: 'online' | 'offline', onLaptop, startedAt }
let status = null, lastTookOver = 0, restarts = 0, quitting = false;
const log = [];

const send = (ch, v) => { if (startWin && !startWin.isDestroyed()) startWin.webContents.send(ch, v); };
const saveSettings = () => S.save(HOME, settings);
const onlineCfg = () => (settings.siteUrl && settings.supabaseUrl && settings.supabaseKey
  ? { siteUrl: settings.siteUrl, supabaseUrl: settings.supabaseUrl, supabaseKey: settings.supabaseKey } : null);

// ---------- reports and archive copies for the developer (Setup shows what is sent, and can switch it off) ----------
function report(kind, detail = {}) {
  if (!settings || !settings.sendToDeveloper) return;
  getOutbox().enqueue(OUTBOX, { table: 'pp_reports', row: { install_id: settings.installId, app_version: APP_VERSION, kind,
    at: new Date().toISOString(), detail } });
  flushSoon();
}
let flushing = null, flushTimer = null;
function flushSoon() { clearTimeout(flushTimer); flushTimer = setTimeout(flushNow, 3000); }
function flushNow() {
  const devbox = getDevbox();
  if (flushing || !settings.sendToDeveloper || !devbox.configured(DEVBOX)) return flushing || Promise.resolve(0);
  flushing = getOutbox().flush(OUTBOX, (item) => devbox.send(DEVBOX, item)).finally(() => { flushing = null; });
  return flushing;
}
async function collectArchives() {
  if (!settings.sendToDeveloper) return;
  const outbox = getOutbox(), { laptopArchives, onlineArchives } = getArchives();
  const queue = (source, list) => {
    for (const a of list) {
      outbox.enqueue(OUTBOX, { table: 'pp_archives', row: { install_id: settings.installId, app_version: APP_VERSION,
        source, archive_key: a.key, payload: a.payload } });
      settings.sentArchives.push(a.key);
    }
    if (list.length) saveSettings();
  };
  try { queue('laptop:' + settings.installId, laptopArchives(ARCHIVE_DIR, settings.sentArchives, server && status && status.sessionFolder)); }
  catch (e) { report('error', { where: 'laptop archives', message: e.message }); }
  const cfg = onlineCfg(), pass = hostPass;
  if (cfg && pass) {
    try { queue(cfg.supabaseUrl, await onlineArchives(cfg, pass, settings.sentArchives)); } catch {} // offline: next time
  }
  flushSoon();
}

// ---------- the background server (local/server.mjs) ----------
const portInUse = () => new Promise((ok) => {
  const s = net.connect(PORT, '127.0.0.1', () => { s.destroy(); ok(true); });
  s.on('error', () => ok(false));
});
const BUSY = 'Pitch Poll is already running from another launcher (a black "Pitch Poll" window, or a second copy of ' +
  'this app). Close it first, then try again. Nothing was changed.';
const keepLog = (b) => {
  for (const line of String(b).split(/\r?\n/)) if (line.trim()) { log.push(line); if (log.length > 400) log.shift(); }
  send('log', log.slice(-80));
};
function startServer(spec) {
  serverWanted = spec;
  const child = utilityProcess.fork(SERVER, [...spec.args, '--home', HOME, '--port', String(PORT), '--no-browser'],
    { stdio: 'pipe', env: { ...process.env, ...spec.env }, serviceName: 'Pitch Poll server' });
  server = child;
  child.stdout.on('data', keepLog);
  child.stderr.on('data', keepLog);
  child.on('exit', (code) => {
    if (server === child) server = null;
    if (serverWanted !== spec || quitting) return;                    // stopped on purpose
    if (code === 1 && spec.args.includes('--mirror')) {             // the online site refused the host password
      serverWanted = null; hostPass = ''; event = null; closeWindows(); // a clean start once the new password is typed
      send('status', { event: null, server: null });
      send('ask-password', 'The online site refused the host password (it was changed on the host page). ' +
        'Type the current host password to start the laptop backup.');
      return;
    }
    report('crash', { what: 'server', code, last_lines: log.slice(-15) });
    if (++restarts > 5) {
      serverWanted = null;
      send('notice', 'The background server keeps stopping. Close Pitch Poll and open it again: every vote is saved.');
      return;
    }
    // carry on where it stopped: Resume, never a fresh session (that would archive the running event), and never
    // copy the online site again once this laptop has taken over (that would overwrite what happened here)
    let args = spec.args.map((a) => (a === '--fresh' ? '--resume' : a));
    if (lastTookOver) args = ['--resume'];
    keepLog('(The background server stopped; restarting it where it left off.)');
    setTimeout(() => { if (serverWanted === spec) startServer({ ...spec, args }); }, 1500);
  });
}
function stopServer() {
  serverWanted = null;
  const child = server;
  if (!child) return Promise.resolve();
  return new Promise((done) => {
    const t = setTimeout(() => { child.kill(); done(); }, 10000);
    child.once('exit', () => { clearTimeout(t); done(); });
    child.postMessage('stop');                                          // saves the last moment's votes, then exits
  });
}
async function waitForServer(ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if ((await fetch(LOCAL + 'status', { signal: AbortSignal.timeout(1500) })).ok) return true; } catch {}
    if (!serverWanted) return false;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}
setInterval(async () => {
  if (!server) { if (status) { status = null; send('status', { event, server: null }); } return; }
  try { status = await (await fetch(LOCAL + 'status', { signal: AbortSignal.timeout(1500) })).json(); }
  catch { status = { starting: true }; }
  if (status.tookOverAt && status.tookOverAt !== lastTookOver) {
    lastTookOver = status.tookOverAt;
    report('takeover', { copied_at: status.copiedAt });
  }
  send('status', { event, server: status });
}, 2000);

// ---------- windows ----------
function siteWindow(url, opts = {}) {
  const w = new BrowserWindow({ width: 1280, height: 900, autoHideMenuBar: true, backgroundColor: '#03314f', ...opts,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  // links: pages of the same site open in the app (results page, printed jury cards); anything else in the browser
  w.webContents.setWindowOpenHandler(({ url: u }) => {
    let same = false;
    try { same = u === 'about:blank' || new URL(u).origin === new URL(w.webContents.getURL()).origin; } catch {}
    if (same) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    if (/^https?:/.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  });
  w.webContents.on('render-process-gone', (_e, d) => {
    report('crash', { what: 'page', url: w.webContents.getURL().replace(/\?.*$/, ''), reason: d.reason });
    if (!w.isDestroyed()) w.reload();
  });
  w.loadURL(url);
  return w;
}
function openWindows(base) {
  if (hostWin && !hostWin.isDestroyed()) hostWin.loadURL(base + 'host.html');
  else { hostWin = siteWindow(base + 'host.html', { title: 'Pitch Poll: Host' }); hostWin.on('closed', () => { hostWin = null; }); }
  if (screenWin && !screenWin.isDestroyed()) { screenWin.loadURL(base + 'screen.html'); return; }
  const primary = screen.getPrimaryDisplay();
  const d = pickProjector(screen.getAllDisplays(), primary.id, settings.projectorDisplay);
  const b = d.bounds, external = d.id !== primary.id;
  screenWin = siteWindow(base + 'screen.html', { title: 'Pitch Poll: Big Screen', x: b.x + 40, y: b.y + 40,
    width: Math.min(1600, b.width - 80), height: Math.min(900, b.height - 80) });
  if (external) { screenWin.setBounds(b); screenWin.setFullScreen(true); } // the projector: full screen there
  screenWin.on('closed', () => { screenWin = null; });
}
function closeWindows() {
  for (const w of [hostWin, screenWin]) if (w && !w.isDestroyed()) w.close();
  hostWin = screenWin = null;
}
const base = () => (event && event.kind === 'online' && !event.onLaptop ? settings.siteUrl + '/' : LOCAL);

// ---------- event actions (start screen) ----------
async function startOnline(newPass) {
  const cfg = onlineCfg();
  if (!cfg) return { error: 'Fill in the online settings under Setup first.' };
  if (event) return { error: 'An event is already running. Stop it first.' };
  if (newPass) hostPass = newPass;
  if (!hostPass) return { needPassword: 'Type the host password of the online site. It is never saved: you type it each time you start an online event.' };
  const pass = hostPass;
  const { checkPassword, onlineSchemaVersion } = getOnline();
  const chk = await checkPassword(cfg, pass);
  if (chk.result === 'wrong') {
    hostPass = '';
    return { needPassword: 'The online site refused that password. Type the current host password.' };
  }
  if (await portInUse()) return { error: BUSY };
  const notes = [];
  if (chk.result === 'unreachable') notes.push('The online site is not answering (' + chk.reason + '). The backup keeps trying; if it stays down, use "Switch to this laptop", or stop and start an offline event.');
  try {
    const c = compareVersions(APP_SCHEMA, await onlineSchemaVersion(cfg));
    if (c === 'online-newer') notes.push('This app is older than the online site. Install the latest Pitch Poll app before the event: the laptop backup may not be able to copy the online event.');
    if (c === 'online-older') notes.push('The online database is older than this app. Update it (re-run supabase/schema.sql) before the event.');
  } catch {}
  event = { kind: 'online', onLaptop: false, startedAt: Date.now() };
  restarts = 0; lastTookOver = 0;
  startServer({ args: ['--fresh', '--mirror', '--mirror-url', cfg.supabaseUrl, '--mirror-key', cfg.supabaseKey], env: { PP_HOST_PASS: pass } });
  openWindows(base());
  report('event_start', { kind: 'online', site: cfg.siteUrl, online_answering: chk.result === 'ok' });
  return { ok: true, notes };
}
async function startOffline(mode) {
  if (event) return { error: 'An event is already running. Stop it first.' };
  if (await portInUse()) return { error: BUSY };
  event = { kind: 'offline', onLaptop: true, startedAt: Date.now() };
  restarts = 0; lastTookOver = 0;
  startServer({ args: [mode === 'resume' ? '--resume' : '--fresh'], env: {} });
  if (!(await waitForServer())) { await stopServer(); event = null; return { error: 'The laptop server did not start. Details are in the log below.' }; }
  openWindows(base());
  report('event_start', { kind: 'offline', mode });
  return { ok: true, notes: [] };
}
async function switchToLaptop() {
  if (!event || event.kind !== 'online') return { error: 'Only during an online event.' };
  if (!server) return { error: 'The laptop backup is not running.' };
  event.onLaptop = true;
  openWindows(base());
  report('switch_to_laptop', { copied_at: status && status.copiedAt });
  return { ok: true };
}
async function stopEvent() {
  if (!event) return { ok: true };
  const was = event;
  closeWindows();
  await stopServer();
  event = null; status = null;
  send('status', { event: null, server: null });
  report('event_stop', { kind: was.kind, minutes: Math.round((Date.now() - was.startedAt) / 60000), took_over: !!lastTookOver });
  collectArchives().finally(() => { if (!event) hostPass = ''; }); // forget the password once this event's archives are read
  return { ok: true };
}

// ---------- start screen ----------
function state() {
  return {
    version: APP_VERSION, schema: APP_SCHEMA, home: HOME, archiveDir: ARCHIVE_DIR, portable: PORTABLE,
    settings: S.publicView(settings), event, devboxConfigured: getDevbox().configured(DEVBOX), pending: getOutbox().list(OUTBOX).length,
    displays: screen.getAllDisplays().map((d, i) => ({ id: d.id, label: 'Display ' + (i + 1) + ' (' + d.size.width + 'x' + d.size.height + ')' +
      (d.id === screen.getPrimaryDisplay().id ? ', main' : '') })),
    log: log.slice(-80),
  };
}
const handlers = {
  state: () => state(),
  'save-settings': (p) => {
    const next = { ...settings };
    for (const k of ['siteUrl', 'supabaseUrl']) if (k in p) {
      const u = trimUrl(p[k]);
      if (u && !isWebUrl(u)) return { error: 'Addresses start with https:// (for example https://scoreo-live.netlify.app).' };
      next[k] = u;
    }
    if ('supabaseKey' in p) next.supabaseKey = String(p.supabaseKey || '').trim();
    if ('projectorDisplay' in p) next.projectorDisplay = p.projectorDisplay == null ? null : +p.projectorDisplay;
    if ('sendToDeveloper' in p) next.sendToDeveloper = !!p.sendToDeveloper;
    settings = next; saveSettings();
    return { ok: true, state: state() };
  },
  'start-online': (pass) => startOnline(pass),
  'start-offline': (mode) => startOffline(mode),
  'switch-to-laptop': () => switchToLaptop(),
  'stop-event': () => stopEvent(),
  'show-windows': () => { if (event) openWindows(base()); return { ok: !!event }; },
  health: async () => {
    const results = await getHealth().runHealth(onlineCfg() || settings, hostPass, APP_SCHEMA);
    report('health_check', { results: results.map((r) => ({ name: r.name, ok: r.ok })) });
    return results;
  },
  'check-step': async (what) => { // handover guide: one check at a time
    const all = await getHealth().runHealth(onlineCfg() || settings, hostPass, APP_SCHEMA);
    const want = { site: 'Website is live', db: 'Database is reachable', version: 'App and online database are the same version',
      password: 'Host password changed from change-me', backup: 'Laptop backup can connect' }[what];
    return all.find((r) => r.name === want) || all[0];
  },
  'phone-link': () => { // "Control from your phone": the host page's address and its QR code
    const link = phoneHostLink(event, settings.siteUrl, status);
    if (!link) return null;
    const qr = getQrcode()(0, 'M'); qr.addData(link.url); qr.make();
    return { ...link, svg: qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) };
  },
  'open-archive-folder': () => { fs.mkdirSync(ARCHIVE_DIR, { recursive: true }); return shell.openPath(ARCHIVE_DIR); },
  'open-link': (u) => { if (/^https:\/\//.test(String(u))) shell.openExternal(String(u)); return true; },
  'check-update': () => getUpdate().latest(APP_VERSION, PORTABLE),
  'install-update': async () => {
    if (event) return { error: 'Stop the event first, then update.' };
    const update = getUpdate();
    const u = await update.latest(APP_VERSION, PORTABLE);
    if (!u.newer) return { error: 'This is already the newest version (' + APP_VERSION + ').' };
    // the portable copy cannot replace itself: its download page opens instead
    if (PORTABLE || !u.asset) { shell.openExternal(u.page); return { ok: true, opened: true }; }
    const file = await update.download(u.asset, path.join(HOME, 'updates'));
    spawn(file, [], { detached: true, stdio: 'ignore' }).unref(); // the installer; Pitch Poll closes so it can replace it
    quit();
    return { ok: true };
  },
  'send-now': async () => { await collectArchives(); return { sent: await flushNow(), pending: getOutbox().list(OUTBOX).length }; },
};
for (const [name, fn] of Object.entries(handlers)) {
  ipcMain.handle(name, async (e, ...args) => {
    if (!startWin || e.sender !== startWin.webContents) throw new Error('not allowed');
    try { return await fn(...args); } catch (err) { report('error', { where: name, message: err.message }); return { error: err.message }; }
  });
}

function createStartWindow() {
  startWin = new BrowserWindow({ width: 1060, height: 820, minWidth: 820, minHeight: 640, title: 'Pitch Poll',
    backgroundColor: '#f6f7f9', autoHideMenuBar: true, icon: path.join(__dirname, 'ui', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  startWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  startWin.webContents.on('will-navigate', (e) => e.preventDefault());
  startWin.loadFile(path.join(__dirname, 'ui', 'start.html'));
  startWin.on('close', (e) => {
    if (quitting) return;
    if (event && dialog.showMessageBoxSync(startWin, { type: 'question', buttons: ['Stop the event and close', 'Keep running'],
      defaultId: 1, cancelId: 1, title: 'Pitch Poll', message: 'An event is running. Stop it and close Pitch Poll?',
      detail: 'Every vote is saved. You can carry on later with Offline event → Resume last session.' }) === 1) { e.preventDefault(); return; }
    e.preventDefault();
    quit();
  });
}
async function quit() {
  if (quitting) return;
  quitting = true;
  closeWindows();
  await stopServer();
  report('app_stop', {});
  await Promise.race([flushNow(), new Promise((r) => setTimeout(r, 4000))]);
  app.exit(0);
}

app.on('second-instance', () => { if (startWin) { if (startWin.isMinimized()) startWin.restore(); startWin.focus(); } });
app.on('window-all-closed', () => {}); // the start window decides when the app ends
process.on('uncaughtException', (e) => { try { report('error', { where: 'main', message: e.message, stack: String(e.stack).slice(0, 4000) }); } catch {} });
app.whenReady().then(() => {
  if (!gotLock) return;
  fs.mkdirSync(HOME, { recursive: true });
  settings = S.load(HOME, BUILT_IN);
  saveSettings();
  createStartWindow();
  report('app_start', { windows: os.release(), portable: !!process.env.PORTABLE_EXECUTABLE_DIR, displays: screen.getAllDisplays().length, schema: APP_SCHEMA });
  setTimeout(collectArchives, 20000);                // archives left from earlier events
  setTimeout(async () => { try { const u = await getUpdate().latest(APP_VERSION, PORTABLE); if (u.newer) send('update', u); } catch {} }, 5000);
  setInterval(() => flushNow(), 5 * 60 * 1000);
});
