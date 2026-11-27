# How to run a new event, round or year

This is the runbook for a student team. Follow it each time you run a pitch event: a new round, a new year or a one-off.
You do not need to know the code. The site and the database stay the same for every event; you only change what the host page shows.

## Prerequisites

- The Pitch Poll desktop app installed on the event laptop (Windows 10 or 11). Download it from https://github.com/DrARaj/pitch-poll-app/releases/latest: `PitchPoll-Setup-<version>.exe` installs it, `PitchPoll-portable-<version>.exe` runs without installing. The app is not code-signed, so Windows asks once: click **More info → Run anyway**. See [desktop-app.md](desktop-app.md).
- The host password. Whoever ran the last event knows it. If nobody does, ask the developer (Dr Ankit Raj).
- Internet at the venue for an online event. Without it, use an Offline event ([event-day.md](event-day.md)).
- The list for this event: team names, judge names, the scoring criteria with their maximum marks, the logos as image files (PNG, JPG, SVG or WebP, each up to 1 MB), and the title, subtitle, round / stage and text lines you want.
- Two phones for testing: one for the audience page, one for a judge.

You can also run the host page in any browser, at `https://phic2026-vote.netlify.app/host.html`. The steps are the same.

## Steps

### Before the event

1. **Open the app.** Open **Pitch Poll** and look at the **Event** tab. (Without the app, open the host page and log in.)
2. **Run the Health check** (the **Health check** tab), ideally the day before. It checks that the website is live, the database answers, the app and the database are the same version, the host password is no longer `change-me`, and the laptop backup can log in. Fix anything it marks in red before you go on.
3. **Start the event.** Click **Start online event**. The **Host** window and the **Big Screen** open. Log in on the Host window with the host password.
4. **Start new event.** On the host page open **New event and archives**, type `RESET`, and click **Start new event**. This archives the last session (every vote, every jury score and the host log), then clears votes and scores. Teams, judges, criteria and branding stay. Do this first, so the old event's data does not mix with the new one.
5. **Set the event text.** Open **Event, branding and scoring**. The preview beside the form (the welcome page on the big screen, and a phone header and footer) updates while you type, before you save.
   - **Event**: **Event title**, **Subtitle** and **Round / stage** (for example "Round 2", "Semi-final", "Grand Finale"). An empty **Round / stage** is hidden.
   - **Big screen and pages**: **Welcome line**, **Theme line** and **Footer line**. An empty line is hidden everywhere.
   - **Colours**: **Main colour** and **Highlight colour**.
6. **Set the scoring.** Still in **Event, branding and scoring**, under **Scoring**:
   - **Audience voting**: **On** lets phones score each pitch from 0 to 10. **Off** is jury only: the big screen shows no QR code, phones cannot vote, and the database refuses audience votes. Turning it **On** starts the jury share at 75%; change **Jury share of the final score (%)** if you want another split (the audience gets the rest).
   - **Jury criteria**: one per line as `Name | max marks`, for example `Innovation | 10`.
   - Click **Save event settings**.
7. **Logos.** Open the **Logos** card. Click **Upload logo…** to add one (PNG, JPG, SVG or WebP, up to 1 MB, at most 16). Use the arrows to move a logo left or right. Set each logo's **Name**, **Heading** and **Size** (**Normal** or **Large**). Neighbouring logos with the same heading sit together under that heading (for example "Organised by"). **Replace image** swaps the picture, and **Delete** removes a logo. The preview above the table shows the row as the pages will show it.
8. **Teams.** Open **Teams**. Delete teams left over from the last event (a team that has scores cannot be deleted; run **Start new event** first). Add the new teams in presenting order, each with an optional one-line pitch.
9. **Judges and jury cards.** Open **Jury**. Add each new judge. Judges from the last event stay, and their card links keep working. Click **Print jury cards** and print them. Each card is one judge's personal link.
10. **Test the big screen and a phone.** On the Big Screen press **F** to go full screen (this also turns the sound on). Scan the QR code with a phone (with audience voting On) and check the title, logos and footer. Open one judge's card link on a second phone.
11. **Rehearse.** Show one team on screen, open voting, score as a judge (and as audience if it is On), close voting and reveal. Download the record (**Records and host log → Download record (Excel)**) to check it. Then run **Start new event** again (step 4) so no rehearsal data is left. If you shared the host password while rehearsing, change it under **New event and archives**.

### On the day

12. **Online event with a backup.** In the app click **Start online event**. It opens the Host window and the Big Screen and keeps a full copy of the event on the laptop every 5 seconds. If the online site stops answering, the status turns red; if it stays down, press **Switch to this laptop**.
13. **Control from your phone.** The Event tab shows a QR code for the host page. Scan it and log in with the host password to run the show from your phone.
14. **Zoom.** In Zoom choose **Share Screen**, then the window **Pitch Poll: Big Screen** (not the whole screen), and tick **Share sound**. Viewers see only the Big Screen; the Host window stays private. With one screen, press **F** on the Big Screen to make it a window and keep it open. Do not minimise it. If audience voting is On, post the voting link in the Zoom chat.
15. **Run each team.** On the host page: **Show on screen** → **Open voting** → **Reveal result**. Use **+30 s** for more time and **Close voting now** to end early. After the last team: **Show leaderboard**, then **Announce the winners**. Even in a jury-only round you must press **Open voting** for each team before judges can submit scores.

### After the event

16. **Results.** The public results page is `results.html`. Link to it from your announcement.
17. **Excel record.** On the host page open **Records and host log** and click **Download record (Excel)**. Save the file somewhere safe.
18. **Archives.** Every finished session is kept in the database. Open **New event and archives → Archives** to download any of them as Excel later. The app also keeps a copy of each session in `Documents\Pitch Poll Archive`. Never delete that folder.
19. **Stop event.** Click **Stop event** in the app.

## Verification

- The Big Screen welcome page shows the title, subtitle, round / stage, welcome line, theme line and the logos as in the preview.
- With audience voting On, the QR code is on the Big Screen and a phone scan opens the voting page with the footer line. With it Off, there is no QR code and phones show "This round is scored by the jury only".
- Each judge's card link opens a page with your criteria and maximum marks.
- The Health check shows no red items, and the status bar shows "Backup: copied" a few seconds ago.
- After **Start new event**, the host page shows no votes or scores, and the old session appears under **New event and archives → Archives**.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Windows says "Windows protected your PC" | The app is not code-signed | Click **More info → Run anyway**. |
| The Health check says the host password is still `change-me` | Nobody changed it | Change it on the host page under **New event and archives**, save it in the app under **Setup**, and run the check again. |
| The Health check says the online database is newer or older than the app | App and database versions differ | Newer database: install the latest app. Older database: ask the developer to update the database (a push to `master` re-runs the schema). |
| A logo will not upload | It is not PNG, JPG, SVG or WebP, it is over 1 MB, it is very long and thin, or 16 logos exist | Save a smaller or squarer image, or delete a logo first. |
| Logos or text did not change on a phone | The phone has not refreshed yet | Wait a few seconds or reload the page. Phones check for changes every 1 to 2.5 seconds. |
| Cannot delete a team | The team already has votes or scores | Run **Start new event** first (step 4), then delete it. |
| Phones cannot vote | Audience voting is **Off** | Set **Audience voting** to **On** and save. |
| Zoom viewers see the Host window | You shared the whole screen | Stop sharing and share only the window **Pitch Poll: Big Screen**. |
| Zoom viewers hear nothing | **Share sound** was not ticked | Stop sharing and share again with **Share sound** ticked. |
| The online site stops answering during the show | Venue internet or Supabase is down | Press **Switch to this laptop**, then give judges the laptop's address ([event-day.md](event-day.md)). |

## Related

- [event-day.md](event-day.md): Setups, backup takeover and Zoom in detail
- [desktop-app.md](desktop-app.md): The desktop app, Health check and handover to the college
- [howto-customize-sound-and-branding.md](howto-customize-sound-and-branding.md): Sounds, text lines, logos and colours
- [round-2.md](round-2.md): The Round 2 plan on 14 December 2026
- [online-setup.md](online-setup.md): Supabase, Netlify and the schema
- [reference.md](reference.md): Pages, launchers, sound moments and tests
