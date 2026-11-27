// Installed packages must be the exact versions in package-lock.json. A drifted copy builds a different site:
// on 2026-11-27 three 0.187.0 here (lock: 0.186.1) broke the Big Screen's shader background in the built site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

test('installed dependencies match package-lock.json', () => {
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  const wrong = [];
  for (const [p, info] of Object.entries(lock.packages)) {
    if (!p.startsWith('node_modules/') || !info.version || info.optional || info.dev) continue;
    const f = new URL('../' + p + '/package.json', import.meta.url);
    if (!existsSync(f)) { wrong.push(p + ': missing'); continue; }
    const v = JSON.parse(readFileSync(f, 'utf8')).version;
    if (v !== info.version) wrong.push(p + ': installed ' + v + ', lock ' + info.version);
  }
  assert.deepEqual(wrong, [], 'run npm ci');
});
