"""End-to-end run of one event round in real browsers against the local dev server.
   npm run build && npm run dev   (in another terminal)   then   python tests/e2e.py [base_url] [screenshot_dir]"""
import sys, os
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8787/'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else 'tests/shots'
os.makedirs(SHOTS, exist_ok=True)
errors = []

def watch(page, name):
    page.on('pageerror', lambda e: errors.append(f'{name}: {e}'))
    page.on('console', lambda m: m.type == 'error' and errors.append(f'{name}: {m.text}'))
    page.on('dialog', lambda d: d.accept())
    return page

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=d3d11', '--enable-gpu'])  # real GPU, like the projector laptop
    phone = dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)

    host = watch(b.new_context(viewport={'width': 1280, 'height': 900}).new_page(), 'host')
    host.goto(BASE + 'host.html')
    host.fill('#pass', 'change-me'); host.click('text=Log in')
    expect(host.get_by_text('Running order')).to_be_visible(timeout=8000)
    # a new database is jury only (Round 2); this run needs the audience, so switch it on in the host page (starts at 75%)
    host.click('summary:has-text("Event, branding and scoring")')
    host.select_option('#e-aud', 'on')
    expect(host.locator('#e-w')).to_have_value('75')
    host.click('text=Save event settings')
    expect(host.get_by_text('Event settings saved')).to_be_visible(timeout=5000)
    host.click('summary:has-text("Teams")')
    for name, pitch in [('HealthBot', 'AI triage for rural clinics'), ('CleanWater', 'Low-cost household filters'), ('MamaCare', 'SMS reminders for antenatal visits')]:
        host.fill('#add-team [name=name]', name); host.fill('#add-team [name=pitch]', pitch); host.click('#add-team button')
        expect(host.locator(f'input[aria-label="Name"][value="{name}"]')).to_have_count(1, timeout=5000)
    host.click('summary:has-text("Jury")')
    for j in ['Dr. Rao', 'Dr. Iyer']:
        host.fill('#add-juror [name=name]', j); host.click('text=Add judge')
        expect(host.locator('#jurors')).to_contain_text(j, timeout=5000)
    jury_links = host.locator('#jurors a').evaluate_all('as => as.map(a => a.href)')
    assert len(jury_links) == 2, jury_links
    order_row = lambda name: host.locator('tr', has_text=name).filter(has=host.locator('button:has-text("Show on screen")'))

    screen = watch(b.new_context(viewport={'width': 1600, 'height': 900}).new_page(), 'screen')
    screen.goto(BASE + 'screen.html')
    expect(screen.locator('.s-qr .qr svg')).to_be_visible(timeout=8000)
    screen.wait_for_timeout(2500)
    screen.screenshot(path=f'{SHOTS}/1-screen-idle.png')

    aud1 = watch(b.new_context(**phone).new_page(), 'aud1')
    aud2 = watch(b.new_context(**phone).new_page(), 'aud2')
    aud1.goto(BASE); aud2.goto(BASE)
    expect(aud1.locator('main .card')).to_contain_text('Waiting', timeout=8000)
    aud1.wait_for_timeout(1500)
    aud1.screenshot(path=f'{SHOTS}/2-phone-wait.png')

    # pitch
    order_row('HealthBot').locator('text=Show on screen').click()
    expect(screen.locator('.s-team')).to_have_text('HealthBot', timeout=6000)
    expect(aud1.locator('main .card')).to_contain_text('Now pitching', timeout=6000)
    screen.wait_for_timeout(1800)
    screen.screenshot(path=f'{SHOTS}/3-screen-pitch.png')

    # voting
    host.locator('label:has-text("Voting time") input').fill('90')
    order_row('HealthBot').locator('button:has-text("Open voting")').click()
    expect(aud1.locator('#score')).to_be_visible(timeout=6000)
    aud1.locator('#score').fill('8')
    aud1.wait_for_timeout(900)
    aud1.screenshot(path=f'{SHOTS}/4-phone-vote.png')
    aud1.get_by_text('Give 8 out of 10').click()
    expect(aud1.get_by_text('Lock kiya jaaye?')).to_be_visible()
    aud1.wait_for_timeout(700)
    aud1.screenshot(path=f'{SHOTS}/5-phone-confirm.png')
    aud1.get_by_text('🔒 Lock my vote').click()
    expect(aud1.locator('.stamp')).to_have_text('8/10', timeout=6000)
    expect(aud2.locator('#score')).to_be_visible(timeout=6000)
    aud2.locator('#score').fill('2'); aud2.get_by_text('Give 2 out of 10').click(); aud2.get_by_text('🔒 Lock my vote').click()
    expect(aud2.locator('.stamp')).to_have_text('2/10', timeout=6000)

    # same phone reloads: still locked (device id persisted)
    aud1.reload()
    expect(aud1.locator('.stamp')).to_have_text('8/10', timeout=6000)
    aud1.wait_for_timeout(1500)
    aud1.screenshot(path=f'{SHOTS}/6-phone-locked.png')

    # jury
    for i, link in enumerate(jury_links):
        jp = watch(b.new_context(**phone).new_page(), f'jury{i}')
        jp.goto(link)
        expect(jp.locator('h1.team-name')).to_have_text('HealthBot', timeout=8000)
        for k in range(4):
            jp.locator(f'#c{k}').fill(str(8 - i * 3))
        if i == 0: jp.screenshot(path=f'{SHOTS}/7-jury-form.png', full_page=True)
        jp.get_by_text('Review and submit').click(); jp.get_by_text('Submit scores').click()
        expect(jp.get_by_text('You scored')).to_be_visible(timeout=6000)

    expect(screen.locator('.counts > div').nth(0).locator('b')).to_have_text('2', timeout=6000)
    expect(screen.locator('.counts > div').nth(1).locator('b')).to_have_text('2/2', timeout=6000)
    screen.wait_for_timeout(1200)
    screen.screenshot(path=f'{SHOTS}/8-screen-voting.png')
    host.screenshot(path=f'{SHOTS}/9-host-live.png')

    # reveal
    if host.get_by_text('Close voting now').count(): host.get_by_text('Close voting now').click()
    expect(host.locator('button:has-text("Reveal result")')).to_be_enabled(timeout=5000)
    host.locator('button:has-text("Reveal result")').click()
    # scores 8 and 2 -> average 5 -> 50; jury (32/40=80%, 20/40=50%) -> 65%; final 65*.75 + 50*.25 = 61.25
    expect(screen.locator('.final b')).to_have_text('61.25', timeout=20000)
    screen.wait_for_timeout(1500)
    screen.screenshot(path=f'{SHOTS}/10-screen-reveal.png')

    host.get_by_text('Screen: leaderboard').click()
    expect(screen.locator('.board')).to_contain_text('HealthBot', timeout=6000)
    screen.wait_for_timeout(1500)
    screen.screenshot(path=f'{SHOTS}/11-screen-leaderboard.png')

    host.get_by_text('Screen: winners').click()
    expect(screen.locator('.pod.first')).to_contain_text('HealthBot', timeout=8000)
    expect(screen.locator('.pod.first')).to_be_visible(timeout=15000)  # the winner rises last, after the build-up
    screen.wait_for_timeout(1500)
    screen.screenshot(path=f'{SHOTS}/11b-screen-winners.png')

    res = watch(b.new_context(viewport={'width': 1280, 'height': 1000}).new_page(), 'results')
    res.goto(BASE + 'results.html')
    expect(res.locator('tbody.standings')).to_contain_text('61.25', timeout=8000)
    expect(res.get_by_text('Host action log')).to_have_count(0)   # the log and downloads are host-only now
    host.click('summary:has-text("Records and host log")')
    expect(host.locator('details:has(summary:has-text("Records and host log")) tbody')).to_contain_text('revealed', timeout=5000)
    res.wait_for_timeout(1200)
    res.screenshot(path=f'{SHOTS}/12-results.png', full_page=True)

    # a new phone after the reveal sees "closed", not a vote button
    aud3 = watch(b.new_context(**phone).new_page(), 'aud3')
    aud3.goto(BASE)
    expect(aud3.locator('main .card')).to_contain_text('Voting closed', timeout=8000)
    b.close()

real = [e for e in errors if 'favicon' not in e]
print('console errors:', real or 'none')
print('E2E PASSED' if not real else 'E2E PASSED WITH CONSOLE ERRORS')
