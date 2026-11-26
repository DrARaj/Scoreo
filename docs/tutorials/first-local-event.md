# Run your first local event

You'll start Pitch Poll on one laptop, run a complete pitch, scoring, and reveal cycle from the host panel, verify the public results and Excel export, and reset cleanly before a real event.

## What you'll need

- **Node.js** (v20 or later) installed on your laptop
- **A modern browser** (on Windows, Microsoft Edge is used by the projector launcher so sound starts automatically; Chrome or Firefox also work with one click)
- **A local copy of the `pitch-poll` repository**

---

## Step 1: Start the local server and log in as host

**Route A: the desktop app (Windows, no command line).** Open **Pitch Poll**, and on the **Event** tab under **Offline event** click **New session**. The host window and the big screen open by themselves, with sound on. Log in on the host window with `change-me`. Skip to Step 2. (To run against the online site instead, use **Start online event**; see [desktop-app.md](../desktop-app.md).)

**Route B: the command line or the `.bat` launcher.** Start Pitch Poll in `--fresh` mode so it builds the web pages, prepares a clean session, and launches the local server on port `8787`:

- **Windows (one click):** double-click `Start Pitch Poll.bat` in the project folder. It installs dependencies if needed, runs `npm run build`, starts the server, and opens the host panel and fullscreen projector.
- **Command line (Windows, macOS, or Linux):**

```bash
npm install
npm run build
npm start
```

Wait for the startup banner in the terminal:

```text
==============================================================
  PITCH POLL IS RUNNING. Keep this window open during the event.
  (Close it, or press Ctrl+C, to stop. The session is saved.)

  Host control panel : http://<your-ip>:8787/host.html     (password: change-me until you change it)
  Projector screen   : http://<your-ip>:8787/screen.html
  Phones scan the QR on the projector. Any network works (mobile data too) once the
  internet address appears below (about 15 s). Until then, only phones on this wifi.
  This session is saved every 30 s to:
    <your-home>\Documents\Pitch Poll Archive\<timestamp> session
==============================================================
```

> **Note:** On a laptop with Wi-Fi active, opening `http://localhost:8787/host.html` redirects (`302`) to `http://<your-ip>:8787/host.html` so phone QR codes resolve across the local network. On Windows with internet access, a Cloudflare quick tunnel URL (`https://….trycloudflare.com`) also prints after about 15 seconds.

Open the **Host control panel** URL in your browser and log in with the default host password:

```text
change-me
```

You should see the host live bar at the top and a red reminder card warning you to change `change-me` before a live event.

---

## Step 2: Add a team, a judge, and (optionally) enable audience voting

1. Expand **Teams**, enter `Demo Team` (with an optional one-line pitch), and click **Add team**.
2. Expand **Jury**, enter `Judge 1`, and click **Add judge**. Copy or click the judge's personal `jury.html?k=...` link and open it in a second browser tab.
3. Check the scoring default (`jury_weight = 100`):
   - By default **Audience voting** is **Off** (jury-only scoring, `jury_weight = 100`). The projector hides the QR code and audience bars, and `index.html` tells phones `"This round is scored by the jury only"`.
   - **Optional audience rehearsal check:** if you also want to test phone `0–10` voting, expand **Event, branding and scoring**, set **Audience voting** to **On** (the jury share starts at 75%), and click **Save event settings**. Open the audience page (`http://<your-ip>:8787/` or scan the QR on `screen.html`) in another tab.

---

## Step 3: Run one pitch, score it, and reveal the verdict

1. Open `screen.html` in a second window or on a second monitor. If you opened it manually in a regular browser tab instead of the Windows Edge launcher, click anywhere or press **F** to enable fullscreen and sound.
2. In `host.html` under **Running order**:
   - Click **Show on screen** next to `Demo Team`: the projector slides to `"Now pitching"`.
   - Click **Open voting** (60 s default countdown): the projector starts the countdown ring and suspense audio.
3. Score the pitch:
   - In the `jury.html?k=...` tab, move all four criterion sliders (`Innovation`, `Public-health impact`, `Feasibility`, `Scalability`, each out of `10`), then click **Review and submit** → **Submit scores**.
   - *(Only if you lowered `jury_weight` below `100`)* In the audience tab (`index.html`), drag the `0–10` slider, click **Give <N> out of 10**, and click **🔒 Lock my vote**.
4. End voting and reveal:
   - Wait for the countdown to hit `0`, or click **Close voting now** in the host live bar.
   - Click **Reveal result** (the gold button). The projector animates the staged verdict and updates `results.html`.
   - Expand **Records and host log** and click **Download record (Excel)** to download the `.xlsx` workbook for your rehearsal.

### Clean up before the real event

Before going live with real participants, expand **New event and archives** in `host.html`:

1. Set a new host password (8+ characters) using **Change password**.
2. Type `RESET` and click **Start new event**. This permanently archives your rehearsal and wipes all test votes, scores, and log entries while keeping your teams, judges (and their `jury.html?k=...` links), criteria, and branding.

---

## What you built

You ran a complete local Pitch Poll event from startup to Excel export,controlling the projector stage, collecting locked jury (and optional audience) scores, revealing results, and resetting cleanly into an archived rehearsal.

**Next steps:**
- [Event day checklist and live runbook](../event-day.md)
- [How to run a new event, round or year](../howto-run-a-new-event.md): the full routine for a real event
- [Round 2 jury-only checklist](../round-2.md)
- [How to customize sound and branding](../howto-customize-sound-and-branding.md)
- [Operator reference (pages, launchers, flags, and archives)](../reference.md)
