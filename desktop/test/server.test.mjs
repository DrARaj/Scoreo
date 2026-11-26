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
