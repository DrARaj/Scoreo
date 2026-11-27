// End-to-end, online event: a second laptop server stands in for the online site (website + database). The app saves
// the settings, runs the health check, starts an online event (asks for and saves the host password), shows the backup
// copying, then the "online site" goes down, the host switches to the laptop, and the event carries on there with
// everything copied. node test/online.e2e.mjs   (PP_EXE=... to test a packaged build)
import { _electron as electron } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const desk = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]+$/, '');
const shots = join(desk, 'test', 'shots'); mkdirSync(shots, { recursive: true });
const ONLINE = 8798, LAPTOP = 8799;
const onlineUrl = 'http://127.0.0.1:' + ONLINE;
const rpc = async (port, fn, args = {}) => {
  const r = await fetch('http://127.0.0.1:' + port + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const b = await r.json(); if (!r.ok) throw new Error(b.message); return b;
};
const until = async (fn, ms = 30000, what = 'condition') => {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 300)); }
};

// the "online site"
const online = spawn(process.execPath, [join(desk, '..', 'local', 'server.mjs'), '--memory', '--port', String(ONLINE), '--no-browser', '--no-tunnel'], { stdio: 'ignore' });
await until(() => fetch(onlineUrl + '/status').then((r) => r.ok), 30000, 'online stand-in');
await rpc(ONLINE, 'admin_set_event', { _pass: 'change-me', _title: 'Online E2E', _subtitle: '', _logo_url: null, _color_primary: null, _color_accent: null, _jury_weight: 75, _criteria: [{ name: 'Idea', max: 10 }] });
const team = await rpc(ONLINE, 'admin_save_team', { _pass: 'change-me', _id: null, _name: 'Cloud Team', _pitch: '', _position: null });
await rpc(ONLINE, 'admin_open_voting', { _pass: 'change-me', _team: team, _seconds: 300 });
await rpc(ONLINE, 'cast_vote', { _team: team, _device: crypto.randomUUID(), _score: 9 });

const home = mkdtempSync(join(tmpdir(), 'pp-online-'));
const exe = process.env.PP_EXE || createRequire(import.meta.url)('electron');
const app = await electron.launch({ executablePath: exe, args: process.env.PP_EXE ? [] : [desk], cwd: desk,
  env: { ...process.env, PP_HOME: home, PP_PORT: String(LAPTOP) } });
const find = (part) => until(() => app.windows().find((w) => w.url().includes(part)), 60000, 'window ' + part);
try {
  const start = await app.firstWindow();
  start.on('dialog', (d) => d.accept());
  await start.waitForSelector('#go-online');

  // Setup: the online site
  await start.click('nav [data-tab=setup]');
  await start.fill('#online [name=siteUrl]', onlineUrl + '/');
  await start.fill('#online [name=supabaseUrl]', onlineUrl);
  await start.fill('#online [name=supabaseKey]', 'local');
  await start.click('#online button');
  await start.getByText('Online settings saved.').waitFor();

  // Health check: everything answers; the password is still change-me; no password saved yet
  await start.click('nav [data-tab=health]');
  await start.click('#run-health');
  await start.waitForSelector('#health li:nth-child(5)', { timeout: 30000 });
  const health = await start.$$eval('#health li', (lis) => lis.map((l) => l.textContent));
  assert.match(health[0], /^✓Website is live/);
  assert.match(health[1], /^✓Database is reachable/);
  assert.match(health[2], /^✓App and online database are the same version/);
  assert.match(health[3], /^✗Host password changed from change-me/);
  assert.match(health[4], /^–Laptop backup can connect/);
  await start.screenshot({ path: join(shots, '5-health.png') });

  // Online event: asked for the host password once; a wrong one is refused
  await start.click('nav [data-tab=event]');
  await start.click('#go-online');
  await start.waitForSelector('#ask[open]');
  await start.fill('#ask-pass', 'wrong-password'); await start.click('#ask button[value=ok]');
  await start.getByText('refused').waitFor({ timeout: 15000 });
  await start.fill('#ask-pass', 'change-me'); await start.click('#ask button[value=ok]');
  const host = await find(':' + ONLINE + '/host.html'), screen = await find(':' + ONLINE + '/screen.html');
  assert.ok(host && screen, 'host and big screen show the online site');
  await start.locator('#status', { hasText: 'Backup: copied' }).waitFor({ timeout: 30000 });
  await start.waitForSelector('#phone:not([hidden]) #phone-qr svg', { timeout: 15000 });
  assert.equal(await start.textContent('#phone-url'), onlineUrl + '/host.html', 'phone link: the online host page');
  await start.screenshot({ path: join(shots, '6-online-running.png') });

  // the online site goes down
  online.kill();
  await start.locator('#status', { hasText: 'The online site is not answering' }).waitFor({ timeout: 30000 });
  await start.screenshot({ path: join(shots, '7-online-down.png') });
  await start.click('#switch');
  await until(() => app.windows().some((w) => w.url().includes(':' + LAPTOP + '/host.html')), 20000, 'host moved to the laptop');
  const copy = await rpc(LAPTOP, 'admin_get', { _pass: 'change-me' });
  const row = copy.team_rows.find((t) => t.name === 'Cloud Team');
  assert.ok(row, 'the team was copied');
  assert.equal(row.votes, 1, 'the vote cast online is on the laptop');
  // the first change here makes the laptop take over (it stops copying)
  await rpc(LAPTOP, 'admin_close_now', { _pass: 'change-me' });
  await start.locator('#status', { hasText: 'This laptop has taken over' }).waitFor({ timeout: 15000 });
  await start.screenshot({ path: join(shots, '8-took-over.png') });

  await start.click('#stop');
  await start.waitForSelector('#idle:not([hidden])', { timeout: 30000 });
  await start.click('nav [data-tab=setup]');
  assert.equal(await start.locator('input[type=password]:visible').count(), 0, 'Setup has no place to save the password');
  assert.ok(!readFileSync(join(home, 'settings.json'), 'utf8').includes('passEnc'), 'the password is never written to disk');
  console.log('ONLINE E2E PASSED');
} finally {
  online.kill();
  await app.close().catch(() => {});
}
