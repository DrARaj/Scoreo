# How to run the event

Pick one setup. Online with a backup laptop is recommended for 500 people.

| Setup | Phones load from | Needs |
|---|---|---|
| **Online + backup laptop** (recommended) | Netlify (no limits) | Venue internet; [online setup](online-setup.md) done |
| Laptop only | The laptop, through its internet address or the venue wifi | Laptop on wifi or hotspot; best if people scan the QR over a few minutes |

## Before the day

- [ ] Online: load test passed ([online setup, step 4](online-setup.md#4-prove-it-holds-500-phones)).
- [ ] Rehearsal with 5–10 real phones (Android and iPhone) and 2 judges on the venue wifi.
- [ ] After the rehearsal, press **Start new event** in the host panel (archives the rehearsal, clears its votes).
- [ ] Change the host password if you shared it during the rehearsal (**New event and archives**).
- [ ] Open the Supabase project the day before (free projects pause after a week idle).
- [ ] Print a paper backup score sheet for the jury.
- [ ] On every laptop you'll use: turn off "PC boost" / memory-cleanup tools (they can close programs), and use
      Chrome or Edge with hardware acceleration on.

## Online + backup laptop

1. **Backup laptop:** double-click **Start Backup Laptop** in this folder, type the host password, and keep the
   black window open. It copies the online event every 5 s.
2. **Projector laptop** (any laptop): open `https://phic2026-vote.netlify.app/screen.html`, press **F** for full screen
   (that key press also turns the sound on).
3. **Host** (laptop or phone): open `https://phic2026-vote.netlify.app/host.html`.
4. Run the show (below).

### If the online site goes down

The backup's black window says so and shows how fresh its copy is (at most about 5 s old).

1. On the **backup laptop**, open the host panel (same password) and the projector screen (**Pitch Poll Projector**
   icon). The first change made there makes the laptop take over; it then never copies the online site again.
2. Phones and judges need the laptop's address. Its projector screen shows the new QR. Judges open their link from
   the host panel (their printed cards point at the online address; their code and scores are kept).
3. Repost the voting link in the Zoom chat.
4. If voting was open, press **+30 s** or open voting again for that team.

A phone that had already voted online for the team in progress can vote once more for that team on the laptop
(the browser treats it as a new site). Earlier teams are not affected.

## Laptop only

1. Double-click **Start Pitch Poll** on the desktop. It archives the previous session, starts a clean one, and opens
   the host panel and the projector screen (sound on). Keep the black window open.
2. After about 15 s the window prints an internet address (`https://….trycloudflare.com`). The QR switches to it,
   so phones on mobile data can vote too. Until then, only phones on the same wifi can.
3. Show the QR early (welcome screen, first pitch) so people scan over a few minutes, not all at once.
4. Don't run `npm run build` while the event is live.

A clean start keeps teams, judges (so printed jury cards keep working), criteria, branding and the password; it
clears votes, jury scores and the host log. If the venue wifi blocks phones from reaching each other, run the laptop
on a phone hotspot.

After a crash, power cut or closed window: double-click **Resume Last Session**. It carries on exactly where it
stopped (every confirmed vote is kept). The internet address changes after a laptop restart, so repost the link.

## Running the show

For each team, in the host panel:

**Show on screen** → (pitch) → **Open voting** → (60 s) → **Reveal result**

- **+30 s** if people need more time; **Close voting now** to end early.
- After the last team: **Show leaderboard**, then **Announce the winners**.
- Afterwards: **Excel record** downloads standings, every judge's scores, every ballot and the host log.

## Zoom

- **Post the voting link in the Zoom chat** (the same link as the QR, also printed under it on the welcome screen).
  Scanning a QR off a Zoom window is unreliable.
- Share the projector with **Share sound** ticked.
- Run Zoom on a different device from the projector laptop if you can.
- Use a Zoom meeting or webinar. A relay to YouTube or Facebook Live can lag long enough to eat into a 60 s vote.
- Decide whether Zoom viewers may vote. The system can't tell a phone in the hall from one at home.
