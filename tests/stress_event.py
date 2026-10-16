"""Stress test: 4 teams, 4 judges, 500 audience phones, the real 60-second timer, screenshots of every step.

   python ~/.claude/skills/webapp-testing/scripts/with_server.py --timeout 90 \
       --server "node local/server.mjs --memory --no-browser --port 8791" --port 8791 -- python tests/stress_event.py

Real browsers through the actual UI: host panel, projector, all 4 judges, 4 audience phones (+2 extra).
The other phones make exactly the requests the voting page makes, at its pace (every 1-1.5 s while a vote is open,
every 2.5-4 s otherwise). Also checks the 2026-10-16 changes: decoy voting bar, split logo plates, bigger timers,
+30 s reaching phones, 75/25 weighting, host-only ballots and log, the Excel record.
Output: tests/demo-video/stress-4x4x500/ (screenshots, videos, Excel files, report.md).
"""
import http.client, json, os, random, re, threading, time, uuid, zipfile
from playwright.sync_api import sync_playwright, expect

PORT = 8791
BASE = f'http://localhost:{PORT}/'
API = f'http://127.0.0.1:{PORT}'
PASS, SECS = 'change-me', 60
AUDIENCE, REAL_PHONES = 500, 4
OUT = os.path.join(os.path.dirname(__file__), 'demo-video', 'stress-4x4x500')
TEAMS = [('VaxTrack', 'SMS reminders that lift child immunisation rates'),
         ('AirSense', 'Low-cost air-quality sensors for schools'),
         ('MamaCare', 'Antenatal check-up nudges for rural mothers'),
         ('HeatShield', 'Heat-wave early warnings for outdoor workers')]
JUDGES = ['Dr. Mehta', 'Dr. Iyer', 'Dr. Rao', 'Prof. Shah']
NJ = len(JUDGES)
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))

T0 = time.time()
def say(m): print(f'[{time.time() - T0:6.1f}s] {m}', flush=True)

checks, issues, ilock = [], [], threading.Lock()
expected_errors = False
def check(name, ok, detail=''):
    checks.append((name, bool(ok), detail)); say(('PASS ' if ok else 'FAIL ') + name + (f' ({detail})' if detail else ''))
def issue(where, what):
    if expected_errors: return
    with ilock: issues.append((round(time.time() - T0, 1), where, what))

shots = []
def shot(page, name, caption, full=False):
    page.screenshot(path=f'{OUT}/{name}.png', full_page=full); shots.append((name, caption))


# One kept-alive connection per thread, like a phone's browser. (A new connection per request runs Windows out of
# ports within a minute at 500 phones: every closed connection holds its port for a while.)
conns = threading.local()
def rpc(fn, args, raw=False):
    for attempt in (1, 2):
        c = getattr(conns, 'c', None) or http.client.HTTPConnection('127.0.0.1', PORT, timeout=15)
        conns.c = c
        try:
            c.request('POST', f'/rest/v1/rpc/{fn}', body=json.dumps(args), headers={'Content-Type': 'application/json', 'apikey': 'local'})
            r = c.getresponse(); body = r.read().decode(errors='replace')
            break
        except (http.client.HTTPException, ConnectionError, OSError):
            c.close(); conns.c = None   # the server closed an idle connection: reconnect once
            if attempt == 2: raise
    if r.status >= 400:
        if raw: return {'error': body}
        raise RuntimeError(f'{fn}: HTTP {r.status} {body}')
    return json.loads(body)


# ---------- simulated audience phones: same requests and cadence as the real voting page ----------
quality, running, lock = {}, True, threading.Lock()
ok_votes, late, errors, lat, lat_voting = {}, {}, [], [], []

def phone_bot():
    device, done, plan = str(uuid.uuid4()), set(), {}
    time.sleep(random.random() * 3)
    while running:
        voting = False
        try:
            t0 = time.time(); s = rpc('get_state', {'_device': device}); dt = time.time() - t0
            t = s['team']
            voting = bool(t and t['opened_at'] and not t['revealed'])
            with lock: (lat_voting if voting else lat).append(dt)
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
        time.sleep(1.0 + random.random() * 0.5 if voting else 2.5 + random.random() * 1.5)   # Audience.jsx usePoll


def watch(page, label):
    page.on('console', lambda m: m.type == 'error' and issue(label, 'console error: ' + m.text[:300]))
    page.on('pageerror', lambda e: issue(label, 'page crashed: ' + str(e)[:300]))
    page.on('requestfailed', lambda r: issue(label, f'request failed: {r.url[-80:]} {r.failure}'))
    def resp(r):
        if r.status >= 400: issue(label, f'HTTP {r.status} {r.url.split("/")[-1][:40]}')
    page.on('response', resp)
    return page

def num(text):
    m = re.search(r'-?\d+(?:\.\d+)?', text.replace(',', ''))
    return float(m.group()) if m else None

def bar_width(page):   # the voting bar fill, as % of its track
    return page.evaluate("() => { const f = document.querySelector('.s-vote .fill'); return f ? f.getBoundingClientRect().width / f.parentElement.getBoundingClientRect().width * 100 : null }")

def plates(page):      # logo files in each top plate, left to right
    return page.evaluate("() => [...document.querySelectorAll('.scr-top .credits')].map(c => [...c.querySelectorAll('img')].map(i => i.getAttribute('src').split('/').pop()))")

def xlsx_sheets(path):  # sheet names and row count per sheet, read straight from the file
    z = zipfile.ZipFile(path)
    names = re.findall(r'<sheet [^>]*name="([^"]+)"', z.read('xl/workbook.xml').decode())
    rows = [len(re.findall(r'<row ', z.read(f'xl/worksheets/sheet{i + 1}.xml').decode())) for i in range(len(names))]
    return dict(zip(names, rows)), sum(1 for n in z.namelist() if n.startswith('xl/media/'))

LEFT, RIGHT = ['phgtbi.png', 'sghi.svg', 'nsphi.png'], ['iiph.png', 'alpha.svg']


with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--autoplay-policy=no-user-gesture-required'])
    rec = lambda w, h, **kw: dict(viewport={'width': w, 'height': h}, record_video_dir=OUT, record_video_size={'width': w, 'height': h}, **kw)
    mobile = dict(is_mobile=True, has_touch=True, device_scale_factor=2)

    # ---- host: set up the event through the real UI ----
    host_ctx = b.new_context(**rec(1280, 900), accept_downloads=True); host = watch(host_ctx.new_page(), 'host'); host.on('dialog', lambda d: d.accept())
    host.goto(BASE + 'host.html'); host.wait_for_load_state('networkidle')
    expected_errors = True
    host.fill('#pass', 'wrong-password'); host.click('text=Log in'); time.sleep(2)
    check('wrong host password is refused', not host.get_by_text('Running order').is_visible())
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
    check(f'{len(TEAMS)} teams and {NJ} judges created through the host page', len(team_ids) == len(TEAMS) and len(links) == NJ)
    check('default weighting is jury 75% / audience 25%', data['event']['jury_weight'] == 75, f"{data['event']['jury_weight']}%")
    shot(host, '01-host-setup', 'Host panel after adding 4 teams and 4 judges', full=True)

    # ---- projector, judges, phones ----
    proj_ctx = b.new_context(**rec(1600, 900)); proj = watch(proj_ctx.new_page(), 'projector'); proj.goto(BASE + 'screen.html')
    time.sleep(4)
    qr_url = proj.locator('.s-qr small').inner_text().strip()
    shot(proj, '02-projector-welcome', 'Projector welcome screen with the QR code')

    juries = []
    for k, link in enumerate(links):
        ctx = b.new_context(**(rec(390, 844, **mobile) if k == 0 else dict(viewport={'width': 390, 'height': 844}, **mobile)))
        jp = watch(ctx.new_page(), f'judge {JUDGES[k]}'); jp.on('dialog', lambda d: d.accept()); jp.goto(link); juries.append(jp)
    phones = []
    for i in range(REAL_PHONES):
        size = (390, 844) if i % 2 == 0 else (360, 780)
        ctx = b.new_context(**(rec(*size, **mobile) if i < 2 else dict(viewport={'width': size[0], 'height': size[1]}, **mobile)))
        ph = watch(ctx.new_page(), f'phone {i + 1}'); ph.goto(qr_url); phones.append(ph)
    time.sleep(3)
    shot(phones[0], '03-phone-waiting', 'Audience phone after scanning, waiting for the first pitch')
    shot(juries[0], '04-judge-waiting', "Judge's phone before the first pitch")

    bots = [threading.Thread(target=phone_bot, daemon=True) for _ in range(AUDIENCE - REAL_PHONES)]
    for t in bots: t.start()
    say(f'{AUDIENCE} audience phones connected ({REAL_PHONES} real browsers + {len(bots)} simulated)')
    time.sleep(5)

    real_ok, results, first_bar = {}, [], {}
    for n, (name, _) in enumerate(TEAMS, 1):
        tid = team_ids[name]
        row = host.locator('tr', has_text=name).filter(has=host.locator('button:has-text("Show on screen")'))
        say(f'--- team {n}/{len(TEAMS)} {name}: now pitching'); row.locator('text=Show on screen').click(); time.sleep(6)
        if n == 1:
            shot(proj, '05-projector-now-pitching', 'Projector: now pitching')
            shot(phones[0], '06-phone-now-pitching', 'Phone: now pitching')
        host.locator('label:has-text("Voting time") input').fill(str(SECS))
        row.locator('button:has-text("Open voting")').click(); t_open = time.time()
        say(f'{name}: voting open ({SECS}s)')
        span = 25 if n == 3 else SECS             # team 3: the host closes voting early
        events = [(random.uniform(8, span - 6), 'jury', jp) for jp in juries] + \
                 [(random.uniform(6, span - 8), 'phone', ph) for ph in phones] + \
                 [(3, 'bar-start', None), (5, 'decoy', None), (min(span - 4, SECS * 0.6), 'shot', None)]
        extra = {1: [(3, 'phone-vote-shot'), (span - 3, 'reload-phone'), (20, 'double-vote')],
                 2: [(15, 'reload-projector'), (30, 'extend')],
                 3: [(25, 'close-now')],
                 4: [(12, 'late-joiner')]}
        events += [(at, kind, None) for at, kind in extra.get(n, [])]
        for at, kind, pg in sorted(events, key=lambda e: e[0]):
            time.sleep(max(0, t_open + at - time.time()))
            try:
                if kind == 'jury':
                    expect(pg.locator('h1.team-name')).to_have_text(name, timeout=10000)
                    for k, c in enumerate(criteria):
                        pg.locator(f'#c{k}').fill(str(max(0, min(int(c['max']), round(float(c['max']) * (quality[tid] + random.uniform(-.15, .15)))))))
                    pg.get_by_text('Review and submit').click()
                    if n == 1 and pg is juries[0]: shot(pg, '09-judge-review', 'Judge reviewing scores before submitting')
                    pg.get_by_text('Submit scores').click()
                    expect(pg.get_by_text('You scored')).to_be_visible(timeout=8000)
                elif kind == 'phone':
                    sc = max(0, min(10, round(random.gauss(quality[tid] * 10, 2))))
                    expect(pg.locator('#score')).to_be_visible(timeout=10000)
                    # the slider rests at 5 until touched: setting 5 on it changes nothing, so move it off 5 first
                    if sc == 5: pg.locator('#score').fill('6')
                    pg.locator('#score').fill(str(sc)); pg.get_by_text(f'Give {sc} out of 10').click()
                    if n == 1 and pg is phones[0]: shot(pg, '10-phone-confirm', 'Phone: "Lock it in?" with the large countdown')
                    pg.get_by_text('🔒 Lock my vote').click()
                    expect(pg.locator('.stamp')).to_be_visible(timeout=8000)
                    real_ok[tid] = real_ok.get(tid, 0) + 1
                    if n == 1 and pg is phones[0]:
                        shot(pg, '11-phone-voted', 'Phone after voting: no results link any more')
                        check('phone shows no "Results and full vote record" link after voting', pg.get_by_text('Results and full vote record').count() == 0)
                elif kind == 'phone-vote-shot':
                    expect(phones[0].locator('#score')).to_be_visible(timeout=10000)
                    size = phones[0].locator('.ring-md').bounding_box()
                    check('phone countdown ring is the large size (108 px)', size and abs(size['width'] - 108) < 2, f"{size and round(size['width'])} px")
                    shot(phones[0], '08-phone-voting', 'Phone: score slider with the large countdown ring')
                elif kind == 'bar-start':
                    first_bar[name] = bar_width(proj)
                elif kind == 'decoy':
                    ws = []
                    for _ in range(12): ws.append(bar_width(proj)); time.sleep(0.5)
                    val = proj.locator('.s-vote .bar .val').inner_text()
                    check(f'{name}: average bar moves while voting is open (decoy)', len({round(w) for w in ws if w is not None}) >= 4,
                          'widths ' + ' '.join(f'{w:.0f}' for w in ws if w is not None))
                    check(f'{name}: projector hides the real average while voting ("?")', val.strip().startswith('?'), val.replace('\n', ' '))
                    pl = plates(proj)
                    check(f'{name}: voting screen has the split logo plates', pl == [LEFT, RIGHT], str(pl))
                    if n == 1: shot(proj, '07-projector-voting-start', 'Projector: voting open, decoy bar, split logos, timer and QR')
                elif kind == 'shot':
                    shot(proj, f'{11 + n * 10:02d}-projector-{name}-live-voting', f'Projector: {name} live voting at {round(time.time() - t_open)} s')
                    shown = num(proj.locator('.counts b').first.inner_text()); s = rpc('get_state', {})['team']['votes']
                    check(f'{name}: projector live vote count keeps up with the database', shown is not None and abs(shown - s) <= max(25, s * .1),
                          f'screen {shown:.0f} vs database {s}')
                elif kind == 'reload-phone':
                    phones[0].reload(); expect(phones[0].locator('.stamp')).to_be_visible(timeout=10000)
                    check('a phone that reloads after voting still shows its vote', True)
                elif kind == 'double-vote':
                    dev = str(uuid.uuid4())
                    r1 = rpc('cast_vote', {'_team': tid, '_device': dev, '_score': 8}); r2 = rpc('cast_vote', {'_team': tid, '_device': dev, '_score': 2})
                    real_ok[tid] = real_ok.get(tid, 0) + (r1 == 'ok')
                    check('the same phone voting twice counts once', r1 == 'ok' and r2 == 'already', f'{r1}, {r2}')
                elif kind == 'reload-projector':
                    proj.reload(); expect(proj.locator('.ring-lg b')).to_be_visible(timeout=12000)
                    check('projector reloaded mid-vote comes straight back to the live timer', True, proj.locator('.ring-lg b').inner_text() + ' s left')
                elif kind == 'extend':
                    # a phone that has not voted yet, so it still shows the countdown
                    lj = watch(b.new_context(viewport={'width': 390, 'height': 844}, **mobile).new_page(), 'phone watching +30 s'); lj.goto(qr_url)
                    expect(lj.locator('.ring-md b')).to_be_visible(timeout=10000)
                    before = num(lj.locator('.ring-md b').inner_text())
                    host.get_by_text('+30 s').click(); t_ext = time.time()
                    while num(lj.locator('.ring-md b').inner_text()) <= before and time.time() - t_ext < 6: time.sleep(0.1)
                    delay = time.time() - t_ext
                    after = num(lj.locator('.ring-md b').inner_text())
                    check('+30 s reaches a phone within ~2.5 s', after > before and delay < 2.6, f'{before:.0f} s -> {after:.0f} s in {delay:.1f} s')
                    time.sleep(2.5)   # the projector polls once a second, then the ring animates
                    # the ring shows time left out of max(60, the most time seen); after +30 s it jumps back up to that share
                    arc, left = proj.evaluate("() => [+document.querySelector('.ring-lg .arc').getAttribute('stroke-dashoffset'), +document.querySelector('.ring-lg b').textContent]")
                    want = 100 - left / max(SECS, after) * 100
                    check('projector ring jumps back up after +30 s', abs(arc - want) < 4 and arc < 30, f'{left:.0f} s left, ring {100 - arc:.0f}% full (expected {100 - want:.0f}%)')
                    shot(proj, '30-projector-after-extend', 'Projector right after +30 s: ring refilled')
                    shot(lj, '31-phone-after-extend', 'Phone right after +30 s: countdown jumped up')
                    lj.context.close()
                    span = SECS + 30
                elif kind == 'close-now':
                    host.get_by_text('Close voting now').click(); time.sleep(2)
                    check('"Close voting now" locks voting at once', not rpc('get_state', {})['team']['open'])
                elif kind == 'late-joiner':
                    lj = watch(b.new_context(viewport={'width': 390, 'height': 844}, **mobile).new_page(), 'late-joiner phone'); lj.goto(qr_url)
                    lj.locator('#score').fill('3'); lj.get_by_text('Give 3 out of 10').click(); lj.get_by_text('🔒 Lock my vote').click()
                    expect(lj.locator('.stamp')).to_be_visible(timeout=8000); real_ok[tid] = real_ok.get(tid, 0) + 1
                    check('a phone that scans in the middle of a vote can still vote', True)
                    lj.context.close()
            except Exception as e:
                issue(f'{name} / {kind}', 'step failed: ' + str(e).splitlines()[0][:250])
                check(f'{name}: {kind} step', False, str(e).splitlines()[0][:120])
        time.sleep(max(0, t_open + span + 1.5 - time.time()))
        try: expect(proj.locator('.closed-stamp')).to_be_visible(timeout=8000)
        except Exception: check(f'{name}: projector shows "Locked" when time is up', False)
        time.sleep(1.5)
        avg_db = float(rpc('get_state', {})['team']['avg_score'])
        bw = bar_width(proj)
        check(f'{name}: once closed the bar shows the real average', bw is not None and abs(bw - avg_db * 10) < 2.5, f'bar {bw:.1f}% vs average {avg_db:.2f}/10')
        if n == 1: shot(proj, '12-projector-locked', 'Projector: voting closed, bar settles on the real average')
        if n == 4:
            r = rpc('cast_vote', {'_team': tid, '_device': str(uuid.uuid4()), '_score': 7}, raw=True)
            check('a vote after time is up is refused', isinstance(r, dict) and 'closed' in r['error'])
        host.locator('button:has-text("Reveal result")').click()
        say(f'{name}: revealing')
        try:
            expect(proj.locator('.verdict')).to_be_visible(timeout=15000); time.sleep(9.5)
        except Exception as e:
            issue(f'{name} / reveal', str(e).splitlines()[0][:200])
        shot(proj, f'{12 + n * 10:02d}-projector-{name}-reveal', f'Projector: {name} result')
        row_data = next(t for t in rpc('admin_get', {'_pass': PASS})['team_rows'] if t['name'] == name)
        r = next(t for t in rpc('get_results', {})['teams'] if t['name'] == name)
        want = ok_votes.get(tid, 0) + real_ok.get(tid, 0)
        check(f'{name}: every confirmed vote counted, nothing extra', row_data['votes'] == want,
              f'database {row_data["votes"]}, confirmed {want}, refused as late {late.get(tid, 0)}')
        check(f'{name}: all {NJ} judges counted', row_data['jurors_scored'] == NJ, f'{row_data["jurors_scored"]}/{NJ}')
        expect_final = round(float(r['jury_pct']) * .75 + float(r['audience_pct']) * .25, 2)
        check(f'{name}: final = jury x 75% + audience x 25%', abs(float(r['final']) - expect_final) < 0.06,
              f"{r['jury_pct']} x .75 + {r['audience_pct']} x .25 = {expect_final}, database {r['final']}")
        try:
            shown_final = num(proj.locator('.final b').inner_text())
            check(f'{name}: projector final score matches the database', shown_final is not None and abs(shown_final - float(r['final'])) < 0.06,
                  f'screen {shown_final} vs {r["final"]}')
            check(f"{name}: projector shows each judge's score", proj.locator('.judge').count() == NJ, f"{proj.locator('.judge').count()} cards")
            vt = proj.locator('.verdict').inner_text()
            check(f'{name}: result screen labels say Jury (75%) / Audience (25%)', 'Jury (75%)' in vt and 'Audience (25%)' in vt)
            check(f'{name}: result screen has the split logo plates', plates(proj) == [LEFT, RIGHT])
        except Exception as e:
            issue(f'{name} / reveal check', str(e).splitlines()[0][:200])
        results.append((name, row_data['votes'], late.get(tid, 0), row_data['jurors_scored'], r['audience_pct'], r['jury_pct'], r['final']))
        say(f'{name}: {row_data["votes"]} audience votes, {row_data["jurors_scored"]}/{NJ} judges, final {r["final"]}')
        time.sleep(3)

    starts = [round(first_bar.get(nm) or -1) for nm, _ in TEAMS]
    check('decoy bar starts at a different level for each team', len(set(starts)) >= 3, ' / '.join(f'{s}%' for s in starts))

    # ---- leaderboard, winners ----
    host.get_by_text('Screen: leaderboard').click(); time.sleep(8)
    shot(proj, '60-projector-leaderboard', 'Projector: leaderboard with split logos')
    ranked = sorted(rpc('get_results', {})['teams'], key=lambda t: (-float(t['final']), -float(t['jury_pct'])))
    board = proj.locator('.s-board').inner_text()
    pos = [board.find(t['name']) for t in ranked]
    check(f'leaderboard lists all {len(TEAMS)} teams in the right order', all(x >= 0 for x in pos) and pos == sorted(pos), ' > '.join(t['name'] for t in ranked))
    check('leaderboard has the split logo plates', plates(proj) == [LEFT, RIGHT])
    host.get_by_text('Announce the winners').click(); time.sleep(12)
    shot(proj, '61-projector-winners', 'Projector: winners podium')
    check('winners podium shows the top team in the middle', ranked[0]['name'] in proj.locator('.pod.first').inner_text())
    check('winners screen has the split logo plates', plates(proj) == [LEFT, RIGHT])
    top = str(round(float(ranked[0]['final']), 2)).rstrip('0').rstrip('.')
    check('podium and leaderboard show the same final score as the result screen', top in proj.locator('.pod.first').inner_text() and top in board, top)

    # ---- public results page: standings and judges only ----
    res = watch(b.new_context(viewport={'width': 1280, 'height': 900}).new_page(), 'results page')
    res.goto(BASE + 'results.html'); time.sleep(4); shot(res, '62-results-page', 'Public results page: standings and judges only', full=True)
    check('results page lists every team', all(res.get_by_text(nm).first.is_visible() for nm, _ in TEAMS))
    check('results page has no host log and no downloads', res.get_by_text('Host action log').count() == 0 and res.get_by_text('CSV').count() == 0)
    check('public results data carries no host log', 'log' not in rpc('get_results', {}))
    expected_errors = True
    check('ballots need the host password', 'wrong host password' in str(rpc('admin_get_ballots', {'_pass': 'nope'}, raw=True)))
    expected_errors = False

    # ---- host records: the Excel workbook ----
    host.click('summary:has-text("Records and host log")'); time.sleep(1)
    shot(host, '63-host-records', 'Host: Records and host log (Excel download + log)', full=True)
    with host.expect_download(timeout=30000) as d: host.get_by_text('Download record (Excel)').click()
    d.value.save_as(f'{OUT}/record-this-event.xlsx')
    sheets, media = xlsx_sheets(f'{OUT}/record-this-event.xlsx')
    total_votes = sum(r[1] for r in results)
    check('Excel record has the 4 sheets', list(sheets) == ['Standings', 'Jury scores', 'Audience ballots', 'Host log'], str(list(sheets)))
    check('Excel audience sheet holds every vote', sheets.get('Audience ballots', 0) - 6 == total_votes, f"{sheets.get('Audience ballots', 0) - 6} rows vs {total_votes} votes")
    check('Excel jury sheet holds every judge score', sheets.get('Jury scores', 0) - 6 == len(TEAMS) * NJ, f"{sheets.get('Jury scores', 0) - 6} rows")
    check('Excel record carries the logo strip', media >= 1, f'{media} image file(s)')
    host.get_by_text('Screen: welcome + QR').click(); time.sleep(4)
    shot(proj, '64-projector-back-to-welcome', 'Projector back on the welcome screen')

    # ---- start a new event: archived, then the archive's Excel record ----
    running = False
    for t in bots: t.join(timeout=10)
    n_arch = len(rpc('admin_list_archives', {'_pass': PASS}))
    host.click('summary:has-text("New event and archives")')
    host.fill('input[placeholder="Type RESET"]', 'RESET'); host.get_by_role('button', name='Start new event').click(); time.sleep(3)
    after = rpc('admin_get', {'_pass': PASS}); arch = rpc('admin_list_archives', {'_pass': PASS})
    check('"Start new event" archives the show, clears votes, keeps teams and judges',
          len(arch) == n_arch + 1 and len(after['team_rows']) == len(TEAMS) and len(after['jurors']) == NJ and all(t['votes'] == 0 for t in after['team_rows']))
    with host.expect_download(timeout=30000) as d: host.get_by_text('Excel record').first.click()
    d.value.save_as(f'{OUT}/record-archive.xlsx')
    a_sheets, _ = xlsx_sheets(f'{OUT}/record-archive.xlsx')
    check('archive Excel record holds every vote', a_sheets.get('Audience ballots', 0) - 6 == total_votes)
    shot(host, '65-host-after-new-event', 'Host after "Start new event", with the archive listed', full=True)

    named = {'projector': proj, 'host': host, 'phone-iphone': phones[0], 'phone-android': phones[1], 'judge-1': juries[0]}
    for pg in named.values(): pg.context.close()
    for label, pg in named.items(): os.replace(pg.video.path(), f'{OUT}/{label}.webm')
    b.close()

# ---------- report ----------
def pct(xs, q): xs = sorted(xs); return xs[min(len(xs) - 1, int(len(xs) * q))] * 1000 if xs else 0
lines = ['# Stress test: 4 teams, 4 judges, 500 audience', '',
         f'{AUDIENCE} audience phones ({REAL_PHONES} real browsers + 2 extra, {AUDIENCE - REAL_PHONES} simulated at the real page\'s pace), '
         f'{NJ} judges in real browsers, {len(TEAMS)} teams, {SECS}-second timer. Run took {(time.time() - T0) / 60:.1f} min.', '',
         '| Team | Audience votes | Refused (too late) | Judges | Audience /100 | Jury /100 | Final |', '|---|---|---|---|---|---|---|']
lines += [f'| {r[0]} | {r[1]} | {r[2]} | {r[3]}/{NJ} | {r[4]} | {r[5]} | {r[6]} |' for r in results]
lines += ['', f'Phone requests while voting: {len(lat_voting)}, p50 {pct(lat_voting, .5):.0f} ms, p95 {pct(lat_voting, .95):.0f} ms, p99 {pct(lat_voting, .99):.0f} ms',
          f'Phone requests otherwise: {len(lat)}, p50 {pct(lat, .5):.0f} ms, p95 {pct(lat, .95):.0f} ms. Simulated phone errors: {len(errors)}', '',
          f'## Checks: {sum(c[1] for c in checks)} passed, {sum(not c[1] for c in checks)} failed', '']
lines += [f'- {"PASS" if ok else "**FAIL**"} {nm}' + (f' ({d})' if d else '') for nm, ok, d in checks]
lines += ['', '## Screenshots', ''] + [f'- `{n}.png`: {c}' for n, c in shots]
lines += ['', f'## Browser errors and glitches seen ({len(issues)})', ''] + ([f'- {t}s, {w}: {x}' for t, w, x in issues] or ['- none'])
if errors: lines += ['', '## Simulated phone errors', ''] + [f'- {k}: {v}' for k, v in errors[:30]]
open(f'{OUT}/report.md', 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print('\n'.join(lines))
