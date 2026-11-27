// Host page on a phone (390 px) and on desktop (1280 px), in a real browser against an in-memory laptop server.
// Phone: the page is no wider than the screen, the sticky bar spans it, and the controls you use on a phone (running
// order buttons, team and logo fields) are fully on screen and big enough to tap. Desktop: every element is exactly
// where it was in tests/host-desktop-baseline.json (the desktop layout must not change). Baseline: UPDATE_BASELINE=1.
// node tests/host-mobile.e2e.mjs
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
const PORT = 8791, base = 'http://127.0.0.1:' + PORT + '/';
const BASELINE = fileURLToPath(new URL('./host-desktop-baseline.json', import.meta.url));
const server = spawn(process.execPath, ['local/server.mjs', '--memory', '--no-tunnel', '--no-browser', '--port', String(PORT)], { cwd: root, stdio: 'ignore' });
const rpc = (fn, body) => fetch(base + 'rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
for (let i = 0; i < 100; i++) { try { if ((await fetch(base + 'status')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 300)); }
for (const [i, n] of ['Ctrl+Alt+Care', 'Origo', 'Sanjeevani', 'Sehsatva', 'Accesstag', 'Silver connect'].entries())
  await rpc('admin_save_team', { _pass: 'change-me', _id: null, _name: n, _pitch: '', _position: i + 1 });
for (const n of ['Mr. Kalp Bhatt', 'Mr. Dhruv Patel', 'Dr. Dhara Thakore'])
  await rpc('admin_save_juror', { _pass: 'change-me', _id: null, _name: n, _designation: 'Incubation Manager', _institution: 'GTU Ventures' });

const browser = await chromium.launch();
async function open(viewport, mobile) {
  const p = await browser.newPage({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
  await p.goto(base + 'host.html');
  await p.fill('#pass', 'change-me'); await p.click('text=Log in');
  await p.getByText('Running order').waitFor();
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await p.waitForTimeout(1200);
  return p;
}
try {
  // ---------- desktop: unchanged ----------
  const d = await open({ width: 1280, height: 900 }, false);
  const boxes = await d.evaluate(() => [...document.querySelectorAll('main section, main details, main table, main tr, main button, main input, main select, main textarea, main h2, main summary')]
    .map((e) => { const b = e.getBoundingClientRect(); const jury = e.closest('details') && e.closest('details').querySelector('summary').textContent.trim() === 'Jury';
      // the Jury table's column widths follow its random card links, so there only the x position is not compared
      return [e.tagName, jury ? '*' : Math.round(b.x), Math.round(b.y + scrollY), Math.round(b.width), Math.round(b.height)].join(' '); }));
  if (process.env.UPDATE_BASELINE || !existsSync(BASELINE)) { writeFileSync(BASELINE, JSON.stringify(boxes, null, 0)); console.log('desktop baseline written: ' + boxes.length + ' elements'); }
  else {
    const was = JSON.parse(readFileSync(BASELINE, 'utf8'));
    // within 2 px: sub-pixel rounding (random jury-link widths) moves a box by 1 px between identical runs
    const same = (a, b) => { const x = a.split(' '), y = (b || '').split(' '); return x[0] === y[0] && x.slice(1).every((v, k) => v === '*' || y[k + 1] === '*' || Math.abs(v - y[k + 1]) <= 2); };
    const moved = was.map((b, i) => (same(b, boxes[i]) ? null : i + ': ' + b + ' -> ' + boxes[i])).filter(Boolean);
    assert.equal(boxes.length, was.length, 'desktop: same number of elements');
    assert.deepEqual(moved.slice(0, 5), [], 'desktop: nothing moved');
  }
  // ---------- phone ----------
  const m = await open({ width: 390, height: 844 }, true);
  const r = await m.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < -0.5 || b.right > W + 0.5); };
    const sticky = document.querySelector('.host-bar'); // the live bar (sticky, above main)
    const section = (title) => [...document.querySelectorAll('h2, summary')].find((h) => h.textContent.trim() === title).closest('section, details');
    const controls = (sec, sel) => [...sec.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0);
    const run = section('Running order'), teams = section('Teams'), logos = section('Logos');
    const desc = (e) => e.tagName + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24) + '"';
    const barLefts = [...new Set([...document.querySelectorAll('.host-bar .host-actions .btn')].map((b) => Math.round(b.getBoundingClientRect().left)))];
    return {
      W, scrollWidth: document.documentElement.scrollWidth, barLefts,
      stickyWidth: sticky ? Math.round(sticky.getBoundingClientRect().width) : null,
      offscreen: [...controls(run, 'button'), ...controls(teams, 'input, button'), ...controls(logos, 'input, select, button')].filter(out).map(desc).slice(0, 8),
      tooSmall: [...controls(run, 'button'), ...controls(teams, 'button'), ...controls(logos, 'button, select')].filter((e) => e.getBoundingClientRect().height < 44).map(desc).slice(0, 8),
      narrowFields: [...controls(teams, 'input:not([type=number])'), ...controls(logos, 'input')].filter((e) => e.getBoundingClientRect().width < 140).map((e) => desc(e) + ' ' + Math.round(e.getBoundingClientRect().width) + 'px').slice(0, 8),
    };
  });
  await m.screenshot({ path: (process.env.TEMP || process.env.TMPDIR || '.') + '/pitch-poll-host-mobile.png', fullPage: true }); // for a look; not kept in the repo
  assert.ok(r.scrollWidth <= r.W, 'phone: the page is ' + r.scrollWidth + ' px wide on a ' + r.W + ' px screen');
  assert.equal(r.stickyWidth, r.W, 'phone: the sticky bar spans the screen');
  assert.ok(r.barLefts.length <= 2, 'phone: live-bar buttons line up in two columns, not ragged: left edges ' + r.barLefts.join(', '));
  assert.deepEqual(r.offscreen, [], 'phone: controls fully on screen');
  assert.deepEqual(r.tooSmall, [], 'phone: controls at least 44 px tall');
  assert.deepEqual(r.narrowFields, [], 'phone: text fields at least 140 px wide');

  // ---------- phone with "reduce motion" (an accessibility setting): the title must still show ----------
  const rm = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, reducedMotion: 'reduce' });
  await rm.goto(base + 'host.html');
  await rm.waitForTimeout(2000);
  const hidden = await rm.evaluate(() => [...document.querySelectorAll('.mast-title > *')].filter((e) => getComputedStyle(e).opacity !== '1').map((e) => e.tagName + ' "' + e.textContent.slice(0, 30) + '"'));
  assert.deepEqual(hidden, [], 'reduced motion: the title is visible');
  // ---------- every form button still submits its form (they must stay type="submit") ----------
  const f = await open({ width: 1280, height: 900 }, false);
  const sends = (fn, click) => Promise.all([f.waitForRequest((q) => q.url().endsWith('/rpc/' + fn), { timeout: 10000 }), click()]);
  await f.fill('#add-team input[name=name]', 'Form Team');
  await sends('admin_save_team', () => f.click('#add-team button:has-text("Add team")'));
  await f.fill('#add-juror input[name=name]', 'Form Judge');
  await sends('admin_save_juror', () => f.click('#add-juror button:has-text("Add judge")'));
  await sends('admin_set_event', () => f.click('button:has-text("Save event settings")'));
  await f.fill('input[placeholder="New host password (8+ characters)"]', 'change-me-2');
  await sends('admin_change_password', () => f.click('button:has-text("Change password")'));
  await f.waitForTimeout(800);
  const after = await rpc('admin_get', { _pass: 'change-me-2' });
  assert.ok(after.team_rows && after.team_rows.some((t) => t.name === 'Form Team'), 'Add team saved the team');
  assert.ok(after.jurors.some((j) => j.name === 'Form Judge'), 'Add judge saved the judge');
  console.log('HOST LAYOUT PASSED');
} finally {
  await browser.close();
  server.kill();
}
