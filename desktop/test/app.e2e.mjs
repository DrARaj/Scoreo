// End-to-end: launches the real desktop app (Electron), starts an offline event, logs in on the Host window, checks
// the Big Screen, casts a phone vote against the laptop server, stops the event and closes the app.
// npm run e2e   (screenshots in desktop/test/shots)
import { _electron as electron } from '@playwright/test';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const electronExe = createRequire(import.meta.url)('electron'); // this app's Electron (desktop/node_modules)

const desk = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]+$/, ''); // no trailing slash: Electron misreads "folder\"
const shots = join(desk, 'test', 'shots'); mkdirSync(shots, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'pp-e2e-'));
const PORT = 8797;
// PP_EXE: test a packaged build instead (release/win-unpacked/Pitch Poll.exe)
const app = await electron.launch({ executablePath: process.env.PP_EXE || electronExe, args: process.env.PP_EXE ? [] : [desk], cwd: desk, env: { ...process.env, PP_HOME: home, PP_PORT: String(PORT) } });
const wins = () => app.windows();
const find = async (part, ms = 60000) => {
  const end = Date.now() + ms;
  for (;;) {
    for (const w of wins()) if (w.url().includes(part)) return w;
    if (Date.now() > end) throw new Error('no window with ' + part + ': ' + wins().map((w) => w.url()).join(', '));
    await new Promise((r) => setTimeout(r, 300));
  }
};
const errors = [];
try {
  const start = await app.firstWindow();
  start.on('pageerror', (e) => errors.push('start: ' + e.message));
  await start.waitForSelector('#go-fresh');
  await start.screenshot({ path: join(shots, '1-start.png') });
  await start.click('#go-fresh');
  const host = await find('host.html');
  const screen = await find('screen.html');
  for (const [n, w] of [['host', host], ['screen', screen]]) w.on('pageerror', (e) => errors.push(n + ': ' + e.message));
  await host.waitForSelector('#pass', { timeout: 60000 });
  await host.fill('#pass', 'change-me');
  await host.click('text=Log in');
  await host.getByText('Running order').waitFor({ timeout: 15000 });
  await screen.waitForSelector('.s-idle', { timeout: 20000 });
  await start.waitForSelector('#running:not([hidden])');
  await start.getByText('Running on this laptop').waitFor({ timeout: 15000 });
  assert.equal(await start.isVisible('#idle'), false, 'the start cards are hidden while an event runs');
  await start.waitForSelector('#phone:not([hidden]) #phone-qr svg', { timeout: 15000 });
  // the laptop's wifi address, or its internet address once the tunnel is up (which can be within the first seconds)
  assert.match(await start.textContent('#phone-url'), new RegExp('(:' + PORT + '|\\.trycloudflare\\.com)/host\\.html$'), 'phone link: the laptop host page');
  await start.screenshot({ path: join(shots, '2-running.png') });
  await screen.screenshot({ path: join(shots, '3-screen.png') });
  // the server answers phones: open a team for voting through the host API and cast a vote as a phone would
  const rpc = async (fn, args) => (await fetch('http://127.0.0.1:' + PORT + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) })).json();
  await rpc('admin_set_event', { _pass: 'change-me', _title: 'E2E', _subtitle: '', _logo_url: null, _color_primary: null, _color_accent: null, _jury_weight: 75, _criteria: [{ name: 'Idea', max: 10 }] });
  const team = await rpc('admin_save_team', { _pass: 'change-me', _id: null, _name: 'Desk Team', _pitch: '', _position: null });
  await rpc('admin_open_voting', { _pass: 'change-me', _team: team, _seconds: 60 });
  assert.equal(await rpc('cast_vote', { _team: team, _device: crypto.randomUUID(), _score: 7 }), 'ok');
  await screen.waitForSelector('text=Desk Team', { timeout: 20000 });
  // the logo plate is there once its entrance has finished: every logo loaded and fully shown
  await screen.waitForFunction(() => { const imgs = [...document.querySelectorAll('.scr-top .credits img')];
    return imgs.length > 0 && imgs.every((i) => i.complete && i.naturalWidth > 0 && getComputedStyle(i).opacity === '1'); }, null, { timeout: 20000 });
  await screen.waitForTimeout(1500);
  await screen.screenshot({ path: join(shots, '4-screen-voting.png') });
  start.once('dialog', (d) => d.accept());
  await start.click('#stop');
  await start.waitForSelector('#idle:not([hidden])', { timeout: 30000 });
  assert.equal(wins().filter((w) => /host\.html|screen\.html/.test(w.url())).length, 0, 'event windows closed');
  const gone = await fetch('http://127.0.0.1:' + PORT + '/status').then(() => false, () => true);
  assert.ok(gone, 'the laptop server stopped with the event');
  assert.deepEqual(errors, []);
  console.log('DESKTOP E2E PASSED');
} finally {
  await app.close().catch(() => {});
}
