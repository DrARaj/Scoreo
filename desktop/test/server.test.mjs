// The laptop server additions the app relies on: --home, /status, get_version, and a clean stop on request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('../../local/server.mjs', import.meta.url));
const port = 8796;
const base = 'http://127.0.0.1:' + port + '/';
async function until(fn, ms = 30000) {
  const end = Date.now() + ms;
  for (;;) { try { const v = await fn(); if (v) return v; } catch {} if (Date.now() > end) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 300)); }
}

test('server: wrong host passwords are throttled to about one a second, even all at once', async () => {
  const home = mkdtempSync(join(tmpdir(), 'pp-home-'));
  const p = spawn(process.execPath, [SERVER, '--memory', '--home', home, '--port', String(port + 1), '--no-browser', '--no-tunnel'], { stdio: 'pipe' });
  const b = 'http://127.0.0.1:' + (port + 1) + '/';
  const call = (fn, body) => fetch(b + 'rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  try {
    await until(async () => (await fetch(b + 'status')).ok);
    const t = Date.now();
    const rs = await Promise.all([1, 2, 3, 4].map(() => call('admin_get', { _pass: 'guess' })));
    assert.ok(rs.every((r) => r.status >= 400), 'every wrong guess is refused');
    assert.ok(Date.now() - t >= 3000, '4 simultaneous guesses took ' + (Date.now() - t) + ' ms, expected 3 s or more');
    const v = await (await call('get_version', {})).json(); // other calls are not held up
    assert.deepEqual(v, { schema: 2 });
  } finally {
    p.kill();
    await new Promise((r) => p.once('exit', r));
  }
});

test('server: --home holds its files, /status answers, get_version is 2', async () => {
  const home = mkdtempSync(join(tmpdir(), 'pp-home-'));
  const p = spawn(process.execPath, [SERVER, '--fresh', '--home', home, '--port', String(port), '--no-browser', '--no-tunnel', '--archive', join(home, 'archive')], { stdio: 'pipe' });
  let out = ''; p.stdout.on('data', (b) => { out += b; }); p.stderr.on('data', (b) => { out += b; });
  try {
    const s = await until(async () => (await fetch(base + 'status')).json());
    assert.equal(s.app, 'pitch-poll');
    assert.equal(s.mode, 'fresh');
    assert.equal(s.port, port);
    assert.equal(s.mirror, false);
    assert.ok(existsSync(join(home, 'local-data', 'snapshots')), 'working files went to --home');
    const v = await (await fetch(base + 'rest/v1/rpc/get_version', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } })).json();
    assert.deepEqual(v, { schema: 2 });
  } finally {
    p.kill();
    await new Promise((r) => p.once('exit', r));
  }
  assert.ok(!out.includes('Error'), out);
});
