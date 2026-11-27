// End-to-end: the "Send now" button really delivers reports to the developer's drop box (no fake, no mock).
// Launches the real app with an empty home, lets it queue its start-up report, clicks Setup → Send now, and checks
// that the app says everything was sent and that the outbox folder is empty (items are removed only once the drop
// box has accepted them: lib/outbox.cjs). Sends real rows to the drop box, from a throwaway test install.
import { _electron as electron } from '@playwright/test';
import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const desk = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]+$/, '');
const home = mkdtempSync(join(tmpdir(), 'pp-send-'));
const outboxFiles = () => (existsSync(join(home, 'outbox')) ? readdirSync(join(home, 'outbox')).filter((f) => f.endsWith('.json')) : []);
const exe = process.env.PP_EXE || createRequire(import.meta.url)('electron');
const app = await electron.launch({ executablePath: exe, args: process.env.PP_EXE ? [] : [desk], cwd: desk,
  env: { ...process.env, PP_HOME: home, PP_PORT: '8798' } });
try {
  const start = await app.firstWindow();
  await start.waitForSelector('#go-fresh');
  for (let i = 0; i < 50 && !outboxFiles().length; i++) await start.waitForTimeout(100); // the start-up report
  assert.ok(outboxFiles().length >= 1, 'the app queued its start-up report');
  await start.click('nav [data-tab=setup]');
  await start.click('#send-now');
  const msg = await start.locator('#notes .status').last().textContent({ timeout: 60000 });
  const m = /^(\d+) sent, (\d+) waiting\.$/.exec(msg.trim());
  assert.ok(m, 'the app reports the result: ' + msg);
  assert.ok(+m[1] >= 1, 'at least one item was sent: ' + msg);
  assert.equal(+m[2], 0, 'nothing is left waiting: ' + msg);
  assert.deepEqual(outboxFiles(), [], 'the outbox is empty: every item was accepted by the drop box');
  console.log('SEND E2E PASSED: ' + msg.trim());
} finally {
  await app.close().catch(() => {});
}
