"""Projector sound: plays the right sounds at the right moments, and host sound settings work.
   python ~/.claude/skills/webapp-testing/scripts/with_server.py --server "node local/server.mjs --memory --port 8806" \
       --port 8806 -- python tests/sound_test.py"""
import base64, json, os, time, urllib.request, uuid
from playwright.sync_api import sync_playwright, expect

BASE, API, P = 'http://localhost:8806/', 'http://127.0.0.1:8806', 'change-me'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def rpc(fn, **a):
    r = urllib.request.Request(f'{API}/rest/v1/rpc/{fn}', data=json.dumps(a).encode(), headers={'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(r, timeout=10))
checks, errors = [], []
def ok(c, m): checks.append(c); print(('PASS ' if c else 'FAIL ') + m, flush=True)

team = rpc('admin_save_team', _pass=P, _id=None, _name='SoundCheck', _pitch='', _position=None)
for j in ['J1', 'J2', 'J3', 'J4', 'J5', 'J6']: rpc('admin_save_juror', _pass=P, _id=None, _name=j)
tokens = [j['token'] for j in rpc('admin_get', _pass=P)['jurors']]

with sync_playwright() as p:
    # fallback: an ordinary browser tab still needs one click, and says so
    plain = p.chromium.launch(); tab = plain.new_page(); tab.goto(BASE + 'screen.html'); time.sleep(2)
    ok(tab.locator('.sound-hint').is_visible(), 'in an ordinary browser tab the projector asks for one click')
    tab.mouse.click(300, 300); time.sleep(1)
    ok(tab.locator('.sound-hint').count() == 0, '...and one click turns sound on'); plain.close()

    # the real projector window: Microsoft Edge with autoplay allowed, exactly as the launcher opens it. No clicks.
    b = p.chromium.launch(channel='msedge', args=['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=d3d11'])
    scr = b.new_page(viewport={'width': 1400, 'height': 800})
    scr.on('pageerror', lambda e: errors.append('screen: ' + str(e)))
    # record, frame by frame, when the countdown number changes and when the "Locked" stamp appears
    scr.add_init_script('''window.__ppVis = []; (function f() {
      const b = document.querySelector('.ring-lg b'), v = b && b.textContent;
      if (v !== window.__n) { window.__n = v; if (v) __ppVis.push({ at: Date.now(), k: 'num', v }); }
      const st = !!document.querySelector('.closed-stamp');
      if (st !== window.__s) { window.__s = st; if (st) __ppVis.push({ at: Date.now(), k: 'stamp' }); }
      requestAnimationFrame(f); })();''')
    scr.goto(BASE + 'screen.html'); scr.wait_for_load_state('networkidle'); time.sleep(1.5)
    ok(scr.locator('.sound-hint').count() == 0, 'projector window (Edge, autoplay allowed): sound is on without any click')
    log = lambda: scr.evaluate('window.__ppSound || []')
    names = lambda: [e['m'] for e in log()]

    rpc('admin_set_screen', _pass=P, _screen='pitch', _team=team); time.sleep(2.5)
    ok('pitch' in names() and 'transition' in names(), '"Now pitching" plays the sting and the screen-change whoosh')

    rpc('admin_open_voting', _pass=P, _team=team, _seconds=14); time.sleep(3)
    for i in range(30): rpc('cast_vote', _team=team, _device=str(uuid.uuid4()), _score=i % 11)
    for k in tokens: rpc('jury_submit', _token=k, _team=team, _scores=[7, 6, 8, 7])
    time.sleep(14)
    n = names()
    ok('suspense' in n, 'voting music starts as voting opens')
    ok(n.count('tick') >= 10, f'a tick every second of the countdown ({n.count("tick")} ticks)')
    ok(n.count('heartbeat') >= 8, f'heartbeat in the last 10 seconds ({n.count("heartbeat")} beats)')
    ok('voteDrip' in n, 'incoming votes play the soft pluck')
    ok('locked' in n, 'time up plays the "lock" stinger')
    vis = scr.evaluate('window.__ppVis')
    ticks = [e['at'] for e in log() if e['m'] == 'tick']
    nums = [e['at'] for e in vis if e['k'] == 'num']
    gaps = [b - a for a, b in zip(ticks, ticks[1:])]
    ok(all(900 <= g <= 1100 for g in gaps[1:]), f'ticks are evenly one second apart (gaps {min(gaps[1:])}–{max(gaps[1:])} ms)')
    lag = [min(abs(t - n) for n in nums) for t in ticks[1:]]
    ok(max(lag) <= 60, f'each tick plays with its number change on screen (worst gap {max(lag)} ms)')
    lock_at = next(e['at'] for e in log() if e['m'] == 'locked'); stamp_at = next(e['at'] for e in vis if e['k'] == 'stamp')
    ok(abs(lock_at - stamp_at) <= 80, f'the "lock" stinger plays as the Locked stamp appears ({abs(lock_at - stamp_at)} ms apart)')
    rec = {e['m']: e['c'] for e in log()}
    ok(rec.get('suspense') == 'rec' and 'votingStart' not in rec, 'voting music is the looping drama score; no opening gong (default picks)')

    before = len(log())
    rpc('admin_reveal', _pass=P); time.sleep(13)
    r = names()[before:]
    ok(r[:1] == ['riser'] and 'drumroll' not in r and r.count('riser') == 2, f'reveal opens with the build-up, no drumroll ({r[:3]})')
    first = [e for e in log()[before:]]; bar = next(e['at'] for e in first if e['m'] == 'judge') - next(e['at'] for e in first if e['m'] == 'riser')
    ok(1900 <= bar <= 2500, f'the first build-up lasts while the audience score counts up ({bar} ms, built for 2200)')
    ok(r.count('judge') == 6, f'one chime per judge (6 judges -> {r.count("judge")} chimes)')
    ok('riser' in r and 'finalHit' in r and 'applause' in r, 'build-up, final hit and applause play')
    ok(r.index('riser') < r.index('finalHit') < r.index('applause'), 'in the right order: build-up -> final hit -> applause')
    ev = {e['m']: e['at'] for e in log()[before:]}
    rise = ev['finalHit'] - ev['riser']
    ok(1900 <= rise <= 2350, f'the build-up lasts until the final score lands ({rise} ms, built for 2100)')

    # host panel: switch a sound off, upload a custom fanfare, preview
    host = b.new_page(viewport={'width': 1300, 'height': 900})
    host.on('pageerror', lambda e: errors.append('host: ' + str(e)))
    host.on('dialog', lambda d: d.accept())
    host.goto(BASE + 'host.html'); host.fill('#pass', P); host.click('text=Log in')
    expect(host.get_by_text('Running order')).to_be_visible(timeout=8000)
    host.click('summary:has-text("Sound")')
    host.get_by_label('Sound for Applause').select_option('off'); time.sleep(1.5)
    ok(rpc('get_state')['event']['sound']['picks'].get('applause') == 'off', 'host can turn a single moment off')
    row = host.locator('tr', has_text='Leaderboard fanfare')
    row.locator('input[type=file]').set_input_files(os.path.join(ROOT, 'app', 'public', 'sounds', 'applause.wav')); time.sleep(2)
    st = rpc('get_state')['event']
    ok('fanfare' in st['custom_sounds'] and st['sound']['picks'].get('fanfare') == 'custom', 'uploading a file makes that moment use it')
    row.get_by_text('▶ Preview').click(); time.sleep(1)
    host.locator('tr', has_text='Voting music').get_by_text('▶ Preview').click(); time.sleep(1)

    before = len(log())
    rpc('admin_set_screen', _pass=P, _screen='leaderboard'); time.sleep(4)
    after = log()[before:]
    ok(any(e['m'] == 'fanfare' and e['c'] == 'custom' for e in after), 'projector plays the uploaded file for the fanfare')
    rpc('admin_set_sound', _pass=P, _sound={'enabled': False, 'volume': 0.8, 'picks': {}}); time.sleep(2.5)
    before = len(log())
    rpc('admin_set_screen', _pass=P, _screen='pitch', _team=team); time.sleep(2.5)
    ok(len(log()) == before, 'with sound switched off in the host panel, the projector stays silent')
    b.close()

ok(not errors, 'no page errors' + ('' if not errors else ': ' + '; '.join(errors[:3])))
print(f'\n{sum(checks)}/{len(checks)} SOUND CHECKS PASSED' if all(checks) else '\nSOME SOUND CHECKS FAILED')
