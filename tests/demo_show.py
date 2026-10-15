"""Live demo: 300 audience phones + 6 judges run real rounds; the projector, host and one phone are recorded.

   python ~/.claude/skills/webapp-testing/scripts/with_server.py \
       --server "node local/server.mjs --memory --port 8787" --port 8787 -- python tests/demo_show.py

Real browsers (through the actual UI): projector, host panel, all 6 judges, 2 audience phones.
The other 298 audience phones make exactly the requests the voting page makes, at the same pace
(300 full browsers would exhaust a laptop's memory). Videos + screenshots go to tests/demo-video/.
"""
import json, os, random, threading, time, urllib.request, uuid
from playwright.sync_api import sync_playwright, expect

BASE = 'http://localhost:8787/'      # pages redirect to the laptop's wifi address, like real use
API = 'http://127.0.0.1:8787'
PASS = 'change-me'
AUDIENCE, REAL_PHONES, SECS = 300, 2, 30
OUT = os.path.join(os.path.dirname(__file__), 'demo-video')
TEAMS = [('VaxTrack', 'SMS reminders that lift child immunisation rates'),
         ('AirSense', 'Low-cost air-quality sensors for schools'),
         ('MamaCare', 'Antenatal check-up nudges for rural mothers')]
JUDGES = ['Dr. Mehta', 'Dr. Iyer', 'Dr. Rao', 'Prof. Shah', 'Dr. Kapoor', 'Dr. Menon']
os.makedirs(OUT, exist_ok=True)


def rpc(fn, args):
    req = urllib.request.Request(f'{API}/rest/v1/rpc/{fn}', data=json.dumps(args).encode(),
                                 headers={'Content-Type': 'application/json', 'apikey': 'local-dev'})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)


# ---------- simulated audience phones (same requests + cadence as the real voting page) ----------
quality, running, lock = {}, True, threading.Lock()
stats = {'votes': 0, 'errors': 0, 'lat': []}

def phone_bot():
    device, voted, vote_at = str(uuid.uuid4()), set(), {}
    time.sleep(random.random() * 3)
    while running:
        try:
            t0 = time.time(); s = rpc('get_state', {'_device': device})
            with lock: stats['lat'].append(time.time() - t0)
            t = s['team']
            if t and t['open'] and t['id'] not in voted:
                at = vote_at.setdefault(t['id'], time.time() + 1.5 + random.random() * SECS * 0.7)
                if time.time() >= at:
                    rpc('cast_vote', {'_team': t['id'], '_device': device, '_score': max(0, min(10, round(random.gauss(quality.get(t['id'], .6) * 10, 2))))})
                    voted.add(t['id'])
                    with lock: stats['votes'] += 1
        except Exception:
            with lock: stats['errors'] += 1
        time.sleep(2.5 + random.random() * 1.5)


def say(m): print(time.strftime('%H:%M:%S'), m, flush=True)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'])
    rec = lambda w, h: dict(viewport={'width': w, 'height': h}, record_video_dir=OUT, record_video_size={'width': w, 'height': h})
    phone_ctx = dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)

    # host sets up the event through the real UI
    host_ctx = b.new_context(**rec(1280, 900)); host = host_ctx.new_page(); host.on('dialog', lambda d: d.accept())
    host.goto(BASE + 'host.html'); host.wait_for_load_state('networkidle')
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
    host.click('summary:has-text("Teams")'); host.click('summary:has-text("Jury")')  # fold the setup away
    data = rpc('admin_get', {'_pass': PASS})
    team_ids = {t['name']: t['id'] for t in data['team_rows']}
    criteria = data['event']['criteria']
    for tid in team_ids.values(): quality[tid] = 0.35 + random.random() * 0.55
    say(f'setup done: {len(team_ids)} teams, {len(links)} judges')

    proj_ctx = b.new_context(**rec(1600, 900)); proj = proj_ctx.new_page(); proj.goto(BASE + 'screen.html')
    juries = []
    for link in links:
        jp = b.new_context(**phone_ctx).new_page(); jp.on('dialog', lambda d: d.accept()); jp.goto(link); juries.append(jp)
    phones = [b.new_context(**(rec(390, 844) | {'is_mobile': True, 'has_touch': True}) if i == 0 else phone_ctx).new_page()
              for i in range(REAL_PHONES)]
    for ph in phones: ph.goto(BASE)

    bots = [threading.Thread(target=phone_bot, daemon=True) for _ in range(AUDIENCE - REAL_PHONES)]
    for t in bots: t.start()
    say(f'{AUDIENCE} audience phones connected ({REAL_PHONES} real browsers + {len(bots)} simulated)')
    time.sleep(7)
    proj.screenshot(path=f'{OUT}/0-welcome.png')

    results = []
    for n, (name, _) in enumerate(TEAMS, 1):
        row = host.locator('tr', has_text=name).filter(has=host.locator('button:has-text("Show on screen")'))
        say(f'{name}: now pitching'); row.locator('text=Show on screen').click(); time.sleep(6)
        before = stats['votes']
        host.locator('label:has-text("Voting time") input').fill(str(SECS))
        row.locator('button:has-text("Open voting")').click(); t_open = time.time()
        say(f'{name}: voting open ({SECS}s)')
        # judges and real phones act at random moments inside the window, through the real UI
        events = [(random.uniform(4, SECS - 8), 'jury', jp) for jp in juries] + \
                 [(random.uniform(3, SECS - 10), 'phone', ph) for ph in phones] + [(SECS * 0.6, 'shot', None)]
        for at, kind, pg in sorted(events, key=lambda e: e[0]):
            time.sleep(max(0, t_open + at - time.time()))
            if kind == 'jury':
                expect(pg.locator('h1.team-name')).to_have_text(name, timeout=10000)
                q = quality[team_ids[name]]
                for k, c in enumerate(criteria):
                    pg.locator(f'#c{k}').fill(str(max(0, min(int(c['max']), round(float(c['max']) * (q + random.uniform(-.15, .15)))))))
                pg.get_by_text('Review and submit').click(); pg.get_by_text('Submit scores').click()
                expect(pg.get_by_text('You scored')).to_be_visible(timeout=8000)
            elif kind == 'phone':
                sc = max(0, min(10, round(random.gauss(quality[team_ids[name]] * 10, 2))))
                expect(pg.locator('#score')).to_be_visible(timeout=10000)
                pg.locator('#score').fill(str(sc)); pg.get_by_text(f'Give {sc} out of 10').click(); pg.get_by_text('🔒 Lock my vote').click()
                expect(pg.locator('.stamp')).to_be_visible(timeout=8000)
            else:
                proj.screenshot(path=f'{OUT}/{n}a-{name}-live-voting.png')
        time.sleep(max(0, t_open + SECS + 1.5 - time.time()))
        host.locator('button:has-text("Reveal result")').click()
        say(f'{name}: revealing')
        expect(proj.locator('.verdict')).to_be_visible(timeout=15000); time.sleep(9)
        proj.screenshot(path=f'{OUT}/{n}b-{name}-reveal.png')
        row_data = next(t for t in rpc('admin_get', {'_pass': PASS})['team_rows'] if t['name'] == name)
        r = next(t for t in rpc('get_results', {})['teams'] if t['name'] == name)
        results.append((name, row_data['votes'], row_data['jurors_scored'], r['audience_pct'], r['jury_pct'], r['final']))
        say(f'{name}: {row_data["votes"]} audience votes, {row_data["jurors_scored"]}/6 judges, final {r["final"]}')
        time.sleep(4)

    host.get_by_text('Screen: leaderboard').click(); time.sleep(7)
    proj.screenshot(path=f'{OUT}/9-leaderboard.png')
    running = False
    for t in bots: t.join(timeout=10)
    videos = {'projector': proj, 'host': host, 'audience-phone': phones[0]}
    for ctx in [proj_ctx, host_ctx, phones[0].context]: ctx.close()
    for label, pg in videos.items():
        os.replace(pg.video.path(), f'{OUT}/{label}.webm')
    b.close()

lat = sorted(stats['lat'])
print('\n=== DEMO RESULT ===')
print(f'{"team":<10} {"audience":>8} {"judges":>6} {"aud/100":>8} {"jury%":>6} {"final":>6}')
for row in results: print(f'{row[0]:<10} {row[1]:>8} {row[2]:>6} {row[3]:>8} {row[4]:>6} {row[5]:>6}')
print(f'simulated-phone requests: {len(lat)}, errors: {stats["errors"]}, '
      f'p50 {lat[len(lat)//2]*1000:.0f} ms, p95 {lat[int(len(lat)*.95)]*1000:.0f} ms')
ok = all(r[1] == AUDIENCE and r[2] == len(JUDGES) for r in results) and stats['errors'] == 0
print('ALL 300 VOTES AND 6 JUDGES COUNTED FOR EVERY TEAM' if ok else 'SOMETHING WAS NOT COUNTED - see table above')
print('videos:', OUT)
