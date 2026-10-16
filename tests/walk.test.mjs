// The decoy voting bar: stays in range, roams the whole range, never repeats a run, never sticks to an edge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startWalk, stepWalk, LO, HI } from '../app/src/lib/walk.js';

const run = (n) => { let s = startWalk(); const out = [s.w]; for (let i = 0; i < n; i++) { s = stepWalk(s); out.push(s.w); } return out; };

test('stays within the limits and every step has a sane length', () => {
  let s = startWalk();
  for (let i = 0; i < 20000; i++) {
    s = stepWalk(s);
    assert.ok(s.w >= LO && s.w <= HI, `w=${s.w}`);
    assert.ok(s.ms >= 130 && s.ms <= 310);
  }
});

test('roams low and high within a 60 s vote instead of settling on one level', () => {
  for (let k = 0; k < 50; k++) {
    const ws = run(280); // about 60 s of steps
    assert.ok(Math.min(...ws) < 42 && Math.max(...ws) > 62, `range ${Math.min(...ws)}..${Math.max(...ws)}`);
  }
});

test('never sits against an edge', () => {
  const ws = run(20000);
  const atEdge = ws.filter((w) => w < LO + 2 || w > HI - 2).length / ws.length;
  assert.ok(atEdge < 0.05, `at edge ${(atEdge * 100).toFixed(1)}% of the time`);
});

test('every team starts somewhere different and no two runs match', () => {
  const starts = new Set(Array.from({ length: 30 }, () => Math.round(startWalk().w)));
  assert.ok(starts.size > 10, `only ${starts.size} distinct starts`);
  assert.notDeepEqual(run(50), run(50));
});
