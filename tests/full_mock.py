"""Full mock event: 10 teams, 6 judges, 432 audience phones, the real 60-second timer, recorded on video.

   python ~/.claude/skills/webapp-testing/scripts/with_server.py --timeout 90 \
       --server "node local/server.mjs --memory --no-browser --port 8790" --port 8790 -- python tests/full_mock.py

Real browsers through the actual UI: host panel, projector, all 6 judges, 6 audience phones (+1 late joiner).
The other 426 phones make exactly the requests the voting page makes, at its pace (432 full browsers would
exhaust a laptop's memory). Along the way it misuses the system the way a real event might (reloads, double
votes, late votes, +30 s, early close, wrong password, bad jury link) and logs every browser error it sees.
Output: tests/demo-video/full-mock/ (videos, screenshots, report.md).
"""
import json, os, random, re, threading, time, urllib.error, urllib.request, uuid
from playwright.sync_api import sync_playwright, expect

PORT = 8790
BASE = f'http://localhost:{PORT}/'      # pages redirect to the laptop's wifi address, like real use
API = f'http://127.0.0.1:{PORT}'
PASS, SECS = 'change-me', 60
AUDIENCE, REAL_PHONES = 432, 6
OUT = os.path.join(os.path.dirname(__file__), 'demo-video', 'full-mock')
TEAMS = [('VaxTrack', 'SMS reminders that lift child immunisation rates'),
         ('AirSense', 'Low-cost air-quality sensors for schools'),
         ('MamaCare', 'Antenatal check-up nudges for rural mothers'),
         ('TB-Trace', 'Contact tracing for tuberculosis with ASHA workers'),
         ('CleanWell', 'Solar water purification for village wells'),
         ('MindMitra', 'Peer counselling app for college mental health'),
         ('HeatShield', 'Heat-wave early warnings for outdoor workers'),
         ('NutriKid', 'Anganwadi growth tracking with photo AI'),
         ('BloodLink', 'Real-time blood bank stock for district hospitals'),
         ('SafeBirth', 'Low-cost kit for clean home deliveries')]
JUDGES = ['Dr. Mehta', 'Dr. Iyer', 'Dr. Rao', 'Prof. Shah', 'Dr. Kapoor', 'Dr. Menon']
os.makedirs(OUT, exist_ok=True)
random.seed(2026)

T0 = time.time()
def say(m): print(f'[{time.time() - T0:6.1f}s] {m}', flush=True)

checks, issues, ilock = [], [], threading.Lock()
expected_errors = False   # True while the test deliberately triggers an error (wrong password, bad jury link)
def check(name, ok, detail=''):
    checks.append((name, bool(ok), detail)); say(('PASS ' if ok else 'FAIL ') + name + (f' ({detail})' if detail else ''))
def issue(where, what):
    if expected_errors: return
    with ilock:
        issues.append((round(time.time() - T0, 1), where, what))
        with open(f'{OUT}/issues.log', 'a', encoding='utf-8') as f:   # written as it happens: survives a crash
            f.write(f'{issues[-1][0]}s\t{where}\t{what}\n')


def rpc(fn, args, raw=False):
    req = urllib.request.Request(f'{API}/rest/v1/rpc/{fn}', data=json.dumps(args).encode(),
                                 headers={'Content-Type': 'application/json', 'apikey': 'local'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        msg = e.read().decode(errors='replace')
        if raw: return {'error': msg}
        raise RuntimeError(f'{fn}: HTTP {e.code} {msg}')


# ---------- simulated audience phones (same requests + cadence as the real voting page) ----------
quality, running, lock = {}, True, threading.Lock()
ok_votes, late, errors, lat = {}, {}, [], []

def phone_bot():
    device, done, plan = str(uuid.uuid4()), set(), {}
    time.sleep(random.random() * 3)
    while running:
        try:
            t0 = time.time(); s = rpc('get_state', {'_device': device})
            with lock: lat.append(time.time() - t0)
            t = s['team']
            if t and t['open'] and t['id'] not in done:
                # most vote in the first 3/4 of the minute; ~2% leave it to the last second (some miss)
                at = plan.setdefault(t['id'], time.time() + (SECS - 1.2 + random.random() * 2 if random.random() < .02
                                                             else 1.5 + random.random() * SECS * 0.7))
                if time.time() >= at:
                    done.add(t['id'])
                    r = rpc('cast_vote', {'_team': t['id'], '_device': device, '_score': max(0, min(10, round(random.gauss(quality.get(t['id'], .6) * 10, 2))))}, raw=True)
                    with lock:
                        if r == 'ok': ok_votes[t['id']] = ok_votes.get(t['id'], 0) + 1
                        elif isinstance(r, dict) and 'closed' in r['error']: late[t['id']] = late.get(t['id'], 0) + 1
                        else: errors.append(('vote', str(r)[:200]))
        except Exception as e:
            with lock: errors.append(('poll', str(e)[:200]))
        time.sleep(2.5 + random.random() * 1.5)


def watch(page, label):
    """Log every console error, uncaught exception, failed request and HTTP error a page sees."""
    page.on('console', lambda m: m.type == 'error' and issue(label, 'console error: ' + m.text[:300]))
    page.on('pageerror', lambda e: issue(label, 'page crashed: ' + str(e)[:300]))
    page.on('requestfailed', lambda r: issue(label, f'request failed: {r.url[-80:]} {r.failure}'))
    def resp(r):
        if r.status >= 400:
            body = ''
            try: body = r.text()[:160]
            except Exception: pass
            issue(label, f'HTTP {r.status} {r.url.split("/")[-1][:40]} {body}')
    page.on('response', resp)
    return page


def num(text):
    m = re.search(r'-?\d+(?:\.\d+)?', text.replace(',', ''))
    return float(m.group()) if m else None


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'])
    rec = lambda w, h, **kw: dict(viewport={'width': w, 'height': h}, record_video_dir=OUT, record_video_size={'width': w, 'height': h}, **kw)
    mobile = dict(is_mobile=True, has_touch=True, device_scale_factor=2)

    # ---- host: wrong password first, then set up the event through the real UI ----
    host_ctx = b.new_context(**rec(1280, 900)); host = watch(host_ctx.new_page(), 'host'); host.on('dialog', lambda d: d.accept())
    host.goto(BASE + 'host.html'); host.wait_for_load_state('networkidle')
    check('pages redirect localhost to the wifi address (what phones need)', 'localhost' not in host.url, host.url)
    expected_errors = True
    host.fill('#pass', 'wrong-password'); host.click('text=Log in'); time.sleep(2)
    check('wrong host password is refused', host.locator('#pass').is_visible() and not host.get_by_text('Running order').is_visible())
    expected_errors = False
    host.fill('#pass', PASS); host.click('text=Log in')
    expect(host.get_by_text('Running order')).to_be_visible(timeout=10000)
    host.click('summary:has-text("Teams")')
    for name, pitch in TEAMS:
        host.fill('#add-team [name=name]', name); host.fill('#add-team [name=pitch]', pitch); host.click('#add-team button')
        expect(host.locator(f'input[aria-label="Name"][value="{name}"]')).to_have_count(1, timeout=6000)
    host.click('summary:has-text("Jury")')
    for j in JUDGES:
        host.fill('#add-juror [name=name]', j); host.click('text=Add judge')
        expect(host.locator('#jurors')).to_contain_text(j, timeout=6000)
    links = host.locator('#jurors a').evaluate_all('as => as.map(a => a.href)')
    host.click('summary:has-text("Teams")'); host.click('summary:has-text("Jury")')
    data = rpc('admin_get', {'_pass': PASS})
    team_ids = {t['name']: t['id'] for t in data['team_rows']}
    criteria = data['event']['criteria']
    for tid in team_ids.values(): quality[tid] = 0.3 + random.random() * 0.6
    check('10 teams and 6 judges created through the host page', len(team_ids) == 10 and len(links) == 6)

    # ---- projector, judges, phones ----
    proj_ctx = b.new_context(**rec(1600, 900)); proj = watch(proj_ctx.new_page(), 'projector'); proj.goto(BASE + 'screen.html')
    time.sleep(4)
    qr_url = proj.locator('.s-qr small').inner_text().strip()
    check('QR code shows the laptop wifi address, not localhost', qr_url.startswith('http') and 'localhost' not in qr_url and '127.0.0.1' not in qr_url, qr_url)
    proj.screenshot(path=f'{OUT}/00-welcome-qr.png')

    expected_errors = True
    bad = watch(b.new_context(viewport={'width': 390, 'height': 844}, **mobile).new_page(), 'bad-jury-link')
    bad.goto(BASE + 'jury.html?k=not-a-real-token'); time.sleep(3)
    check('a wrong jury link shows "Link not recognised"', bad.get_by_text('Link not recognised').is_visible())
    bad.context.close()
    expected_errors = False

    juries = []
    for k, link in enumerate(links):
        ctx = b.new_context(**(rec(390, 844, **mobile) if k == 0 else dict(viewport={'width': 390, 'height': 844}, **mobile)))
        jp = watch(ctx.new_page(), f'judge {JUDGES[k]}'); jp.on('dialog', lambda d: d.accept()); jp.goto(link); juries.append(jp)
    phones = []
    for i in range(REAL_PHONES):  # phone 1 = iPhone size, phone 2 = small Android; both recorded
        size = (390, 844) if i % 2 == 0 else (360, 780)
        ctx = b.new_context(**(rec(*size, **mobile) if i < 2 else dict(viewport={'width': size[0], 'height': size[1]}, **mobile)))
        ph = watch(ctx.new_page(), f'phone {i + 1}'); ph.goto(qr_url); phones.append(ph)   # exactly what scanning the QR does
    time.sleep(3)
    check('a phone opening the QR address lands on the voting page', 'Waiting' in phones[0].locator('body').inner_text() or phones[0].locator('main').is_visible(), phones[0].url)

    bots = [threading.Thread(target=phone_bot, daemon=True) for _ in range(AUDIENCE - REAL_PHONES)]
    for t in bots: t.start()
    say(f'{AUDIENCE} audience phones connected ({REAL_PHONES} real browsers + {len(bots)} simulated)')
    time.sleep(5)

    real_ok, results = {}, []          # real_ok: team id -> votes confirmed outside the bots
    for n, (name, _) in enumerate(TEAMS, 1):
        tid = team_ids[name]
        row = host.locator('tr', has_text=name).filter(has=host.locator('button:has-text("Show on screen")'))
        say(f'--- team {n}/10 {name}: now pitching'); row.locator('text=Show on screen').click(); time.sleep(6)
        if n == 1: proj.screenshot(path=f'{OUT}/01-now-pitching.png')
        host.locator('label:has-text("Voting time") input').fill(str(SECS))
        row.locator('button:has-text("Open voting")').click(); t_open = time.time()
        say(f'{name}: voting open ({SECS}s)')
        span = 25 if n == 5 else SECS              # team 5: the host closes voting early
        events = [(random.uniform(4, span - 6), 'jury', jp) for jp in juries] + \
                 [(random.uniform(3, span - 8), 'phone', ph) for ph in phones] + [(min(span - 4, SECS * 0.6), 'shot', None)]
        extra = {1: (span - 3, 'reload-phone'), 2: (20, 'double-vote'), 3: (15, 'reload-projector'),
                 4: (30, 'extend'), 5: (25, 'close-now'), 7: (12, 'late-joiner')}
        if n in extra: events.append((extra[n][0], extra[n][1], None))
        for at, kind, pg in sorted(events, key=lambda e: e[0]):
            time.sleep(max(0, t_open + at - time.time()))
            try:
                if kind == 'jury':
                    expect(pg.locator('h1.team-name')).to_have_text(name, timeout=10000)
                    for k, c in enumerate(criteria):
                        pg.locator(f'#c{k}').fill(str(max(0, min(int(c['max']), round(float(c['max']) * (quality[tid] + random.uniform(-.15, .15)))))))
                    pg.get_by_text('Review and submit').click(); pg.get_by_text('Submit scores').click()
                    expect(pg.get_by_text('You scored')).to_be_visible(timeout=8000)
                elif kind == 'phone':
                    sc = max(0, min(10, round(random.gauss(quality[tid] * 10, 2))))
                    expect(pg.locator('#score')).to_be_visible(timeout=10000)
                    pg.locator('#score').fill(str(sc)); pg.get_by_text(f'Give {sc} out of 10').click(); pg.get_by_text('🔒 Lock my vote').click()
                    expect(pg.locator('.stamp')).to_be_visible(timeout=8000)
                    real_ok[tid] = real_ok.get(tid, 0) + 1
                elif kind == 'shot':
                    proj.screenshot(path=f'{OUT}/{n:02d}a-{name}-live-voting.png')
                    shown = num(proj.locator('.counts b').first.inner_text()); s = rpc('get_state', {})['team']['votes']
                    check(f'{name}: projector live count keeps up with the database', shown is not None and abs(shown - s) <= max(25, s * .1),
                          f'screen {shown:.0f} vs database {s}')
                elif kind == 'reload-phone':
                    phones[0].reload(); expect(phones[0].locator('.stamp')).to_be_visible(timeout=10000)
                    check('a phone that reloads after voting still shows its vote (cannot vote again)', True)
                elif kind == 'double-vote':
                    dev = str(uuid.uuid4())
                    r1 = rpc('cast_vote', {'_team': tid, '_device': dev, '_score': 8})
                    r2 = rpc('cast_vote', {'_team': tid, '_device': dev, '_score': 2})
                    real_ok[tid] = real_ok.get(tid, 0) + (r1 == 'ok')
                    check('the same phone voting twice counts once', r1 == 'ok' and r2 == 'already', f'{r1}, {r2}')
                elif kind == 'reload-projector':
                    proj.reload(); expect(proj.locator('.ring-lg b')).to_be_visible(timeout=12000)
                    check('projector reloaded mid-vote comes straight back to the live timer', True, proj.locator('.ring-lg b').inner_text() + ' s left')
                elif kind == 'extend':
                    before = rpc('get_state', {})['team']['closes_at']
                    host.get_by_text('+30 s').click(); time.sleep(2)
                    after = rpc('get_state', {})['team']['closes_at']
                    check('+30 s extends the vote', after != before, f'{before[11:19]} -> {after[11:19]}')
                    span = SECS + 30
                elif kind == 'close-now':
                    host.get_by_text('Close voting now').click(); time.sleep(2)
                    check('"Close voting now" locks voting at once', not rpc('get_state', {})['team']['open'])
                elif kind == 'late-joiner':
                    lj = watch(b.new_context(viewport={'width': 390, 'height': 844}, **mobile).new_page(), 'late-joiner phone'); lj.goto(qr_url)
                    lj.locator('#score').fill('3'); lj.get_by_text('Give 3 out of 10').click(); lj.get_by_text('🔒 Lock my vote').click()
                    expect(lj.locator('.stamp')).to_be_visible(timeout=8000); real_ok[tid] = real_ok.get(tid, 0) + 1
                    check('a phone that scans in the middle of a vote can still vote', True)
            except Exception as e:
                issue(f'{name} / {kind}', 'step failed: ' + str(e).splitlines()[0][:250])
                check(f'{name}: {kind} step', False, str(e).splitlines()[0][:120])
        time.sleep(max(0, t_open + span + 1.5 - time.time()))
        try: expect(proj.locator('.closed-stamp')).to_be_visible(timeout=8000)
        except Exception: check(f'{name}: projector shows "Locked" when time is up', False)
        if n == 6:   # a vote arriving after the timer hit zero must be refused
            r = rpc('cast_vote', {'_team': tid, '_device': str(uuid.uuid4()), '_score': 7}, raw=True)
            check('a vote after time is up is refused', isinstance(r, dict) and 'closed' in r['error'])
        if not all(ph.locator('.stamp').is_visible() or ph.get_by_text('Voting closed').is_visible() for ph in phones):
            check(f'{name}: every phone shows its vote or "Voting closed" after time is up', False)
        host.locator('button:has-text("Reveal result")').click()
        say(f'{name}: revealing')
        try:
            expect(proj.locator('.verdict')).to_be_visible(timeout=15000); time.sleep(9.5)
        except Exception as e:
            issue(f'{name} / reveal', str(e).splitlines()[0][:200])
        proj.screenshot(path=f'{OUT}/{n:02d}b-{name}-reveal.png')
        row_data = next(t for t in rpc('admin_get', {'_pass': PASS})['team_rows'] if t['name'] == name)
        r = next(t for t in rpc('get_results', {})['teams'] if t['name'] == name)
        want = ok_votes.get(tid, 0) + real_ok.get(tid, 0)
        check(f'{name}: every confirmed vote counted, nothing extra', row_data['votes'] == want,
              f'database {row_data["votes"]}, confirmed {want}, refused as late {late.get(tid, 0)}')
        check(f'{name}: all 6 judges counted', row_data['jurors_scored'] == 6, f'{row_data["jurors_scored"]}/6')
        try:
            shown_final = num(proj.locator('.final b').inner_text())
            check(f'{name}: projector final score matches the database', shown_final is not None and abs(shown_final - float(r['final'])) < 0.06,
                  f'screen {shown_final} vs {r["final"]}')
            cards = proj.locator('.judge').count()
            check(f"{name}: projector shows each judge's score", cards == 6, f'{cards} cards')
        except Exception as e:
            issue(f'{name} / reveal check', str(e).splitlines()[0][:200])
        results.append((name, row_data['votes'], late.get(tid, 0), row_data['jurors_scored'], r['audience_pct'], r['jury_pct'], r['final']))
        say(f'{name}: {row_data["votes"]} audience votes, {row_data["jurors_scored"]}/6 judges, final {r["final"]}')
        time.sleep(3)

    # ---- leaderboard, results page, back to welcome ----
    host.get_by_text('Screen: leaderboard').click(); time.sleep(8)
    proj.screenshot(path=f'{OUT}/90-leaderboard.png')
    ranked = sorted(rpc('get_results', {})['teams'], key=lambda t: (-float(t['final']), -float(t['jury_pct'])))
    board = proj.locator('body').inner_text()
    pos = [board.find(t['name']) for t in ranked]
    check('leaderboard lists all 10 teams in the right order', all(x >= 0 for x in pos) and pos == sorted(pos),
          ' > '.join(t['name'] for t in ranked[:3]) + ' ...')
    res = watch(b.new_context(viewport={'width': 1280, 'height': 900}).new_page(), 'results page')
    res.goto(BASE + 'results.html'); time.sleep(4); res.screenshot(path=f'{OUT}/91-results-page.png', full_page=True)
    check('results page lists every team', all(res.get_by_text(nm).first.is_visible() for nm, _ in TEAMS))
    host.get_by_text('Screen: welcome + QR').click(); time.sleep(4)
    proj.screenshot(path=f'{OUT}/92-back-to-welcome.png')

    # ---- start a new event: everything archived, teams/judges kept, votes cleared ----
    running = False
    for t in bots: t.join(timeout=10)
    n_arch = len(rpc('admin_list_archives', {'_pass': PASS}))
    host.click('summary:has-text("New event and archives")')
    host.fill('input[placeholder="Type RESET"]', 'RESET'); host.get_by_role('button', name='Start new event').click(); time.sleep(3)
    after = rpc('admin_get', {'_pass': PASS})
    arch = rpc('admin_list_archives', {'_pass': PASS})
    check('"Start new event" archives the show and clears votes, keeps teams and judges',
          len(arch) == n_arch + 1 and len(after['team_rows']) == 10 and len(after['jurors']) == 6 and all(t['votes'] == 0 for t in after['team_rows']),
          f'archives {n_arch} -> {len(arch)}')
    host.screenshot(path=f'{OUT}/93-host-after-new-event.png', full_page=True)

    named = {'projector': proj, 'host': host, 'phone-iphone': phones[0], 'phone-android': phones[1], 'judge-1': juries[0]}
    for pg in named.values(): pg.context.close()
    for label, pg in named.items(): os.replace(pg.video.path(), f'{OUT}/{label}.webm')
    b.close()

# ---------- report ----------
lat.sort()
p50, p95, p99 = (lat[int(len(lat) * q)] * 1000 for q in (.5, .95, .99))
lines = ['# Full mock event: report', '',
         f'{AUDIENCE} audience phones ({REAL_PHONES} real browsers + 1 late joiner, {AUDIENCE - REAL_PHONES} simulated), '
         f'6 judges in real browsers, 10 teams, {SECS}-second timer. Run took {(time.time() - T0) / 60:.1f} min.', '',
         '| Team | Audience votes | Refused (too late) | Judges | Audience /100 | Jury % | Final |', '|---|---|---|---|---|---|---|']
lines += [f'| {r[0]} | {r[1]} | {r[2]} | {r[3]}/6 | {r[4]} | {r[5]} | {r[6]} |' for r in results]
lines += ['', f'Phone requests: {len(lat)}, p50 {p50:.0f} ms, p95 {p95:.0f} ms, p99 {p99:.0f} ms, errors {len(errors)}', '',
          f'## Checks: {sum(c[1] for c in checks)} passed, {sum(not c[1] for c in checks)} failed', '']
lines += [f'- {"PASS" if ok else "**FAIL**"} {nm}' + (f' ({d})' if d else '') for nm, ok, d in checks]
lines += ['', f'## Browser errors and glitches seen ({len(issues)})', '']
lines += [f'- {t}s, {w}: {x}' for t, w, x in issues] or ['- none']
if errors: lines += ['', '## Simulated phone errors', ''] + [f'- {k}: {v}' for k, v in errors[:30]]
open(f'{OUT}/report.md', 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print('\n'.join(lines))
