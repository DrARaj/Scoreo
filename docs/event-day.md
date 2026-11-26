# How to run the event

Pick one setup. Online with a backup laptop is recommended for 500 people in mixed mode (and keeps jury links stable in Round 2).

> **Jury-only vs. mixed mode:** On `2nd-round` (`jury_weight = 100`, default), there is **no audience QR** and only judges score via their personal links ([round-2.md](round-2.md)). If the host sets `jury_weight < 100`, audience phones vote 0–10 via QR as in Round 1.
> **Windows requirement for local / backup laptops:** The `.bat` launchers, Edge kiosk projector (`msedge`), and `cloudflared` tunnel target Windows.

| Setup | Phones / judges load from | Needs |
|---|---|---|
| **Online + backup laptop** (recommended) | Netlify (no limits) | Venue internet; [online setup](online-setup.md) done |
| Laptop only | The laptop, through its internet address or the venue wifi | Windows laptop on wifi or hotspot; in mixed mode, best if people scan the QR over a few minutes |

## Before the day

- [ ] Online: load test passed ([online setup, step 4](online-setup.md#4-prove-it-holds-500-phones)). On `2nd-round`, temporarily lower `jury_weight < 100` to run `tests/load.mjs`, then restore `100` before the show.
- [ ] Rehearsal with 5–10 real phones (Android and iPhone, if running mixed mode) and 2 judges on the venue wifi.
- [ ] After the rehearsal, open **New event and archives**, type `RESET`, and press **Start new event** (archives the rehearsal, clears its votes and scores).
- [ ] Change the host password if you shared it during the rehearsal (**New event and archives**).
- [ ] Open the Supabase project the day before (free projects pause after a week idle).
- [ ] Print a paper backup score sheet for the jury.
- [ ] On every laptop you'll use: turn off "PC boost" / memory-cleanup tools (they can close programs), and use
      Chrome or Edge with hardware acceleration on (`Open Projector Screen.bat` uses Edge for autoplay sound; `ShaderBg` falls back to a static gradient below 30 fps).

## Online + backup laptop

1. **Backup laptop:** double-click **`Start Backup Laptop.bat`** in the repo root folder, enter the host password (or set `PP_HOST_PASS`), and keep the terminal window open. It reads `app/public/config.js` (`phic2026-round2` on `2nd-round`, `phic2026-vote` on `master`) and copies the online event every 5 s.
2. **Projector laptop** (any laptop): open `/screen.html` on your Netlify site (for Round 1: `https://phic2026-vote.netlify.app/screen.html`; for Round 2: the separate Round 2 Netlify site), press **F** for full screen
   (that key press also turns the sound on).
3. **Host** (laptop or phone): open `/host.html` on the same Netlify site.
4. Run the show (below).

### If the online site goes down

The backup's terminal window says so and shows how fresh its copy is (at most about 5 s old).

1. On the **backup laptop**, open the host panel (same password) and the projector screen (double-click **`Open Projector Screen.bat`** in the repo root folder). Only the first **successful write action** on the laptop (a host action, a jury score, or a vote) ends mirroring and logs `laptop_took_over` — read-only viewing or a wrong password does not trigger takeover. Once triggered, the laptop never copies the online site again.
2. Update judges (and audience, if mixed mode) with the laptop's address:
   - **Jury-only mode (`jury_weight = 100`):** the projector shows **no QR**. Copy each judge's laptop link from **Host → Jury → Copy link** (same `?k=<token>` path on the laptop's URL; already-submitted jury scores are preserved in Postgres and cannot be submitted twice).
   - **Mixed mode (`jury_weight < 100`):** the projector screen shows the new QR, and judges get their laptop links from **Host → Jury → Copy link**. Repost the voting link in the Zoom chat.
3. If voting was open, press **+30 s** or open voting again for that team.

In mixed mode, a phone that had already voted online for the team in progress can vote once more for that team on the laptop
(the browser treats it as a new origin's `localStorage`). Earlier teams are not affected.

## Laptop only

1. Double-click **`Start Pitch Poll.bat`** in the repo root folder (or use desktop shortcuts if created). It archives the previous session, starts a clean one, and opens
   the host panel and the projector screen (sound on). Keep the terminal window open.
2. After about 15 s the window prints an internet address (`https://….trycloudflare.com`).
   - In **mixed mode (`jury_weight < 100`)**, the QR switches to that address so phones on mobile data can vote too (until then, only phones on the same wifi can). Show the QR early (welcome screen, first pitch) so people scan over a few minutes, not all at once.
   - In **jury-only mode (`jury_weight = 100`)**, there is no QR — wait for the `trycloudflare.com` URL (if judges are on mobile data) and send each judge their link from **Host → Jury → Copy link**.
3. Don't run `npm run build` while the event is live.

A clean start keeps teams, judges (so printed jury cards keep working), criteria, branding and the password; it
clears votes, jury scores and the host log. If the venue wifi blocks phones from reaching each other, run the laptop
on a phone hotspot.

After a crash, power cut or closed window: double-click **`Resume Last Session.bat`** in the repo root folder. It carries on exactly where it
stopped (every confirmed vote and score is kept). It reuses the same `trycloudflare.com` address if the background `cloudflared.exe` process is still alive; after a laptop reboot or tunnel replacement, the URL changes and must be re-shared.

## Running the show

For each team, in the host panel:

**Show on screen** → (pitch) → **Open voting** → (60 s) → **Reveal result**

- Even in **jury-only mode (`jury_weight = 100`)**, you must press **Open voting** per team before judges can submit scores (the projector shows `"Jury scoring in progress"`).
- **+30 s** if people need more time; **Close voting now** to end early.
- After the last team: **Show leaderboard**, then **Announce the winners**.
- Afterwards: **Records and host log → Download record (Excel)** (and **New event and archives → Archives → Excel record**) downloads a formatted `.xlsx` workbook with **3 sheets** in jury-only mode (`Standings`, `Jury scores`, `Host log`) or **4 sheets** when `jury_weight < 100` (adding `Audience ballots` and audience columns in `Standings`).

## Zoom

- **Jury-only (`jury_weight = 100`):** do not post a voting link in Zoom chat (audience voting is disabled); optionally share `results.html` once teams are revealed. Share the projector window with **Share sound** ticked.
- **Mixed mode (`jury_weight < 100`):** **post the voting link in the Zoom chat** (the same link as the QR, also printed under it on the welcome screen — scanning a QR off a Zoom window is unreliable). Avoid relaying through YouTube or Facebook Live (stream lag eats into a 60 s vote), and decide whether remote Zoom viewers may vote (the system can't tell a phone in the hall from one at home).
- Run Zoom on a different device from the projector laptop if you can.

## See also

- [online-setup.md](online-setup.md) — Online deployment and load testing
- [round-2.md](round-2.md) — Round 2 jury-only setup and team order
- [reference.md](reference.md) — Launchers, CLI flags, archives, and tests
- [tutorials/first-local-event.md](tutorials/first-local-event.md) — Step-by-step local rehearsal walkthrough
- [ADR-005](decisions/ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md) — Active-passive mirror & atomic takeover design
