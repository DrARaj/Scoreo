"""Proves the laptop launcher really preserves sessions: autosave, crash + resume, clean start + archive,
accidental 'Start' after a crash, archives never deleted, host-panel CSV downloads.
Runs in a temporary folder, so the real Archive/ and local-data/ are never touched.
   python tests/archive_test.py"""
import csv, json, os, shutil, signal, subprocess, sys, tempfile, time, urllib.request, uuid
from playwright.sync_api import sync_playwright, expect

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.mkdtemp(prefix='pitchpoll-archive-test-')
DATA, ARCH, PORT, P = os.path.join(TMP, 'local-data', 'current'), os.path.join(TMP, 'Archive'), 8801, 'change-me'
API = f'http://127.0.0.1:{PORT}'
checks = []

def ok(cond, msg):
    checks.append((bool(cond), msg)); print(('PASS ' if cond else 'FAIL ') + msg, flush=True)
    if not cond: raise SystemExit(f'\nFAILED: {msg}\n(temp folder kept for inspection: {TMP})')

def rpc(fn, **a):
    req = urllib.request.Request(f'{API}/rest/v1/rpc/{fn}', data=json.dumps(a).encode(), headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=10) as r: return json.load(r)
    except urllib.error.HTTPError as e:  # say which call failed and why, so a failure is never a mystery
        raise RuntimeError(f'{fn} failed: {e.read().decode(errors="replace")[:300]}') from None

def start(mode):
    p = subprocess.Popen(['node', 'local/server.mjs', '--' + mode, '--no-browser', '--port', str(PORT), '--data', DATA, '--archive', ARCH],
                         cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
    for _ in range(100):
        try: rpc('get_state'); return p
        except Exception: time.sleep(0.2)
    raise SystemExit('server did not start:\n' + p.stdout.read())

def crash(p): p.kill(); p.wait()                                   # like pulling the plug: no chance to save
def close_window(p): p.send_signal(signal.CTRL_BREAK_EVENT); p.wait(timeout=20)   # like closing the window
def total_votes(): return sum(t['votes'] for t in rpc('get_results')['teams'])
def csv_rows(path): return list(csv.DictReader(open(path, encoding='utf-8')))
def current_session(): return os.path.basename(open(os.path.join(TMP, 'local-data', 'session-folder.txt')).read().strip())
def sessions(): return sorted(d for d in os.listdir(ARCH)) if os.path.isdir(ARCH) else []

def vote_round(team, n):
    rpc('admin_open_voting', _pass=P, _team=team, _seconds=120)
    for i in range(n): rpc('cast_vote', _team=team, _device=str(uuid.uuid4()), _invest=i % 3 != 0)

s = None
try:
    # 1. first ever start: set up the event and vote
    s = start('fresh')
    a = rpc('admin_save_team', _pass=P, _id=None, _name='VaxTrack', _pitch='', _position=None)
    b = rpc('admin_save_team', _pass=P, _id=None, _name='AirSense', _pitch='', _position=None)
    for j in ['Dr. Rao', 'Dr. Iyer']: rpc('admin_save_juror', _pass=P, _id=None, _name=j)
    tokens = sorted(j['token'] for j in rpc('admin_get', _pass=P)['jurors'])
    vote_round(a, 25)
    rpc('jury_submit', _token=tokens[0], _team=a, _scores=[8, 7, 9, 6])
    session1 = current_session()
    print('waiting 33 s for the 30-second autosave...', flush=True); time.sleep(33)
    rows = csv_rows(os.path.join(ARCH, session1, 'audience-votes.csv'))
    ok(len(rows) == 25, f'autosave wrote all 25 votes to Archive/{session1}/audience-votes.csv while running')

    # 2. crash mid-event, then Resume
    crash(s)
    s = start('resume')
    ok(total_votes() == 25, 'after a hard crash, "Resume Last Session" brought back all 25 votes')
    vote_round(b, 5)
    ok(total_votes() == 30, 'voting continues after resume (30 votes now)')

    # 3. close the window properly: final save
    close_window(s)
    ok(len(csv_rows(os.path.join(ARCH, session1, 'audience-votes.csv'))) == 30, 'closing the window saved the final 30 votes')

    # 4. Start (fresh) archives the old session and starts clean, keeping setup
    s = start('fresh')
    ok(total_votes() == 0, '"Start Pitch Poll" begins with zero votes')
    d = rpc('admin_get', _pass=P)
    ok([t['name'] for t in d['team_rows']] == ['VaxTrack', 'AirSense'], 'teams are kept')
    ok(sorted(j['token'] for j in d['jurors']) == tokens, 'judges and their printed card links are kept')
    ok(os.path.isfile(os.path.join(ARCH, session1, 'database.tar.gz')), 'the old session folder has a full copy of its database')
    ok(len(csv_rows(os.path.join(ARCH, session1, 'audience-votes.csv'))) == 30, 'the old session CSV still has all 30 votes')
    ok(len(csv_rows(os.path.join(ARCH, session1, 'jury-scores.csv'))) == 1, 'the old session CSV has the jury score')
    ok(any(r['action'] == 'voting_opened' for r in csv_rows(os.path.join(ARCH, session1, 'host-log.csv'))), 'the old host log is archived')
    arch = rpc('admin_list_archives', _pass=P)
    ok(arch and arch[0]['votes'] == 30, 'the session is also archived permanently inside the database (30 votes)')

    # 5. new session gets votes, laptop crashes, someone presses Start by mistake, then Resume
    vote_round(a, 7)
    session2 = current_session()
    crash(s)
    s = start('fresh')                      # the mistake
    ok(total_votes() == 0, 'pressing "Start" after a crash begins clean (the 7 votes are safe in the archive)')
    close_window(s)
    s = start('resume')
    ok(total_votes() == 7, '"Resume Last Session" restored the 7 votes lost by the mistaken Start')

    # 5b. the case that damaged a real database on 2026-10-13: killed in the middle of a burst of votes
    close_window(s); s = start('fresh')
    rpc('admin_open_voting', _pass=P, _team=b, _seconds=120)
    import threading
    stop_burst = threading.Event(); acked = []; lock = threading.Lock()
    def burst():
        while not stop_burst.is_set():
            try:
                if rpc('cast_vote', _team=b, _device=str(uuid.uuid4()), _invest=True) == 'ok':
                    with lock: acked.append(1)   # the server told this phone "your vote is recorded"
            except Exception: pass
    workers = [threading.Thread(target=burst, daemon=True) for _ in range(8)]
    for w in workers: w.start()
    time.sleep(4); seen = total_votes(); time.sleep(0.7)
    crash(s); stop_burst.set()
    s = start('resume')
    after = total_votes()
    ok(after >= len(acked), f'killed mid-burst: reopens cleanly and keeps every vote a phone was told was recorded ({after} kept, {len(acked)} confirmed)')
    rpc('cast_vote', _team=b, _device=str(uuid.uuid4()), _invest=False)
    ok(total_votes() == after + 1, 'and voting carries on normally after the crash')

    # 6. nothing was ever deleted
    ok(session1 in sessions() and session2 in sessions(), f'all session folders still exist: {sessions()}')

    # 7. host panel download through the browser
    with sync_playwright() as pw:
        br = pw.chromium.launch(headless=True)
        pg = br.new_context(accept_downloads=True).new_page()
        pg.goto(f'http://127.0.0.1:{PORT}/host.html'); pg.wait_for_load_state('networkidle')
        pg.fill('#pass', P); pg.click('text=Log in')
        pg.click('summary:has-text("New event and archives")')
        last_row = pg.locator('tr', has=pg.locator('button:has-text("Standings")')).last   # oldest archive = session 1
        expect(last_row).to_be_visible(timeout=8000)
        files = {}
        for label in ['Standings', 'Audience votes', 'Jury scores', 'Host log']:
            with pg.expect_download() as dl:
                last_row.locator(f'button:has-text("{label}")').click()
            files[dl.value.suggested_filename] = dl.value.path()
        names = sorted(files)
        ok(len(names) == 4 and all(n.endswith('.csv') for n in names), f'host panel downloads: {names}')
        aud = next(f for n, f in files.items() if 'audience-votes' in n)
        ok(len(csv_rows(aud)) == 30, 'downloaded audience-votes.csv has all 30 votes')
        br.close()
    close_window(s)
finally:
    try: s.kill()
    except Exception: pass

print(f'\nALL {len(checks)} CHECKS PASSED. Archives are preserved.')
shutil.rmtree(TMP, ignore_errors=True)
