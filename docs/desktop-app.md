# Pitch Poll desktop app

One program for the event laptop: it runs the host panel, the big screen and the laptop backup together. No Node.js,
no command line, no black window. The website and the online database are the same as before; the app is a better
way to run them on the day. Windows only.

## Install

| File | Use |
|---|---|
| `Pitch Poll Setup <version>.exe` | Installs Pitch Poll with a desktop and Start-menu icon. |
| `PitchPoll-portable-<version>.exe` | Runs without installing (a folder or a pen drive). Keeps its files in a `Pitch Poll data` folder next to it. |

The app is not code-signed, so Windows shows **"Windows protected your PC"** the first time: click **More info → Run
anyway**. Windows 10/11 only.

## On the day

Open Pitch Poll. The start screen has three tabs.

**Event**

- **Start online event** (the usual way): opens the **Host** window and the **Big Screen** for the online website and
  starts the **laptop backup**, a full copy of the online event every 5 seconds. The first time, it asks for the online
  host password and saves it encrypted by Windows for this Windows user, so it is not asked again (it asks again only
  if the password was changed on the host page). The status bar shows "Backup: copied 3 s ago".
  If the online site stops answering, the status turns red. If it stays down, press **Switch to this laptop**: Host and
  Big Screen move to the laptop's copy and the event carries on. Phones and judges then need the laptop's address
  (the big screen shows its QR code).
- **Offline event**: everything runs on this laptop, as "Start Pitch Poll" did. **New session** saves the last one to
  the archive first; **Resume last session** carries on after a crash or power cut.
- **Stop event** closes the windows and saves everything. Closing the app while an event runs asks first.

With a projector connected, the Big Screen opens full screen on it (choose the display under Setup if needed). Sound
plays without a click. Press **F** on the big screen to leave or enter full screen.

If the background server ever stops, the app restarts it where it left off (Resume); no vote is lost (every vote is
saved within about a second). Once the laptop has taken over an online event it never copies the online site again.

**Control from your phone**: while an event runs, the start screen shows a QR code for the host page: the online
website during an online event, the laptop's internet address (or its wifi address) on the laptop. Scan it and log in
with the host password to run the show from your phone.

**Sharing on Zoom** (also under "Sharing on Zoom" on the Event tab): in Zoom choose **Share Screen → the window
"Pitch Poll: Big Screen"** (not the whole screen) and tick **Share sound**. Viewers see only the Big Screen; the Host
window stays private. With one screen, press F to make the Big Screen a window and keep it open (Zoom cannot show a
minimised window), or run the host from your phone. Post the voting link in the Zoom chat. Best: join Zoom from a
second device.

**Health check**: run it the day before. It checks that the website is live, the database answers, the app and the
online database are the same version, the host password is no longer `change-me`, and the laptop backup can log in.

**Setup and handover**: the online website address, the database address and publishable key (filled in with the
event's own site from version 1.0.2), app updates, the big-screen display, the archive folder, reports to the
developer, and the handover steps. The host password is never saved: the app asks for it each time an online event
starts and forgets it when the event stops.

**Updates** (from 1.0.2): the app checks the download page (https://github.com/DrARaj/pitch-poll-app/releases/latest)
when it opens and shows **Install update** when a newer version is out. The installer is checked against the
SHA-256 listed on the release before it runs; the portable copy opens the download page instead. Versions 1.0.0 and
1.0.1 have no update check: install 1.0.2 once by hand.

## Where things are kept

| What | Where |
|---|---|
| Working files (installed) | `%LOCALAPPDATA%\Pitch Poll` (settings, saved state, outbox) |
| Working files (portable) | `Pitch Poll data` next to the exe |
| Every session (CSV + JSON + full database copy) | `Documents\Pitch Poll Archive`. Never deleted by Pitch Poll. |

## Versions

The app carries its own copy of the website, the laptop server and `supabase/schema.sql`. The database version is the
number in `public.get_version()` in that file (raise it with every schema change). Before an online event and in the
Health check, the app compares its version with the online database's: if the online one is newer, install the latest
app; if it is older, update the online database (push to `master`; the GitHub Action re-runs the schema).

## Reports to the developer

To support this free app, it sends the developer (Dr Ankit Raj), to a database in the developer's own account:

- **Usage reports**: app version, start and stop, online or offline event, health-check results, takeovers, crashes
  and error messages, and a random install id per laptop. No votes, no names.
- **A copy of each event archive**: standings, every vote and score, judges' names, the host log with times. Phones are
  anonymous codes. Online archives are read with the host password typed for that event; laptop archives from the archive folder.
  Each archive is sent once (a resumed laptop session again).

The start screen says so on every page, and **Setup → Reports to the developer** switches it off (nothing is sent while
off). Items wait on the laptop while there is no internet and go later (at most 1000 waiting).

### Developer drop box (one time, developer only)

1. In **your own** Supabase account (not the college's), create a project, e.g. `pitch-poll-developer` (free plan).
2. SQL Editor → run `desktop/devbox.sql`. It creates `pp_reports` and `pp_archives`; the publishable key can only
   add rows (it cannot read, change or delete), so a key taken out of the app exposes nothing.
3. Project settings → API: put the Project URL and the publishable key into `desktop/dev-dropbox.json`, build the app
   again (`npm run dist` in `desktop/`) and hand out the new version.
4. Read the data in the Table Editor (or SQL Editor) of that project.

## Handover to the college (one time)

The code stays on the developer's GitHub. The database (Supabase) and the website (Netlify) move to accounts made with
the college's official email. The same steps, with Check buttons, are in the app under Setup.

1. **College accounts.** Create Supabase and Netlify accounts with the college's official email (best: a shared
   departmental address that does not belong to one person). Turn on two-factor login.
2. **Supabase.** The college creates an organisation (free plan) and invites the developer's Supabase account. The
   developer opens the project → Project settings → General → **Transfer project** → the college organisation (you
   must own the current organisation and be a member of the college one). The address and keys stay the same, so the
   website, the app and the schema Action keep working. See https://supabase.com/docs/guides/platform/project-transfer
3. **Netlify.** The college creates a team and invites the developer's Netlify account. The developer opens the site →
   Project configuration → General → **Transfer project** → the college team
   (https://docs.netlify.com/manage/projects/transfer-project/). Then push a small change to GitHub and check it
   deploys; if not, relink the repository (Project configuration → Build & deploy → Link repository).
4. **GitHub schema update.** The "Supabase schema" Action uses the repository secret `SUPABASE_DB_URL`; the transfer
   does not change it. If the college resets the database password, update the secret.
5. **Developer access.** The developer's accounts stay members of the college organisation and team (Developer role)
   for support, and the app sends reports and archive copies (above). Tell the college; it is written in the app.
6. **Host password.** Change it on the host page ("New event and archives"), save it in the app (Setup), and run the
   Health check.

## Building (developer)

```
cd desktop
npm install
npm test          # app logic, drop-box rules, server additions
npm run e2e       # launches the real app: offline event, host login, big screen, a vote, stop
npm start         # run the app from the source
npm run dist      # installer + portable exe in desktop/release
```

`npm start`, `e2e` and `dist` first run `scripts/stage.mjs`, which builds the website and copies it, `local/server.mjs`
and `supabase/schema.sql` into `desktop/bundle`. The old `.bat` launchers still work and are not needed with the app.

## See also

- [howto-run-a-new-event.md](howto-run-a-new-event.md): the student runbook for a new event, round or year
- [event-day.md](event-day.md): setups, backup takeover and Zoom
- [online-setup.md](online-setup.md): Supabase, Netlify and the schema
- [round-2.md](round-2.md): the Round 2 plan and go-live checklist
