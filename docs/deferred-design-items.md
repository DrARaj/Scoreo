# Deferred design items (parked on 2026-10-16)

From the design review of 2026-10-16 (20 numbered points). Points 1–8, 10, 12 and 15–19 were done
(see the git log for "Design review fixes"). The five below were deliberately **left untouched** at the
organiser's request. Each entry says what was proposed, why, exactly where the code is, and how to do it,
so the work can be picked up later without re-reading the whole project.

Run things the usual way: `npm run build`, then `npm run dev` (in-memory server on port 8787) and open
`/screen.html` (projector), `/` (phone), `/host.html` (host, password `change-me` until changed).
Browser test: `python tests/e2e.py http://127.0.0.1:8787/ <screenshot folder>` (note: on `2nd-round`, where `jury_weight` defaults to `100`, lower `jury_weight` below `100` in the host panel first because `tests/e2e.py` exercises the mixed-mode audience voting flow).

See also [design.md](design.md) and [../TODOS.md](../TODOS.md).

---

## 9. Subtitle wording ("Shark Tank-style Innovation Challenge")

**Status:** organiser chose to keep it for now.

**What was proposed.** Under the title "Public Health Innovation Challenge", the subtitle repeats
"Innovation Challenge". The competition poster's own line reads better:
**"A Shark-Tank-style national pitch competition"**.

**Where it lives.**
- It is data, not code: the `subtitle` column of `app.event` (database).
- Change it without touching code: host page → "Event, branding and scoring" → **Subtitle** → Save.
  It updates the projector welcome screen, the phone header and the results page at once.
- Default for brand-new databases: `supabase/schema.sql`, `create table app.event … subtitle … default`.
- One-off upgrade line in the same file (`update app.event set subtitle = 'Shark Tank-style Innovation Challenge' where subtitle = 'ACIES 2026 · …'`):
  if the default is changed, change this line too, or older databases keep the old text.
- Where it shows: `app/src/pages/Screen.jsx` (`Idle`, `<p className="s-sub">`, plus the `scr-title` header subtitle), `app/src/ui.jsx` (`Masthead`, the `<span>` under the title;
  hidden on phones while voting).
- **`2nd-round` note:** ACIES logo branding was removed from the on-screen credit rail (`alpha.svg` is favicon-only; `Screen.jsx` drops the ACIES conclave text line on the welcome screen), while fallback strings in `ui.jsx` (`Footer`), `Audience.jsx`, and `Jury.jsx` still carry `ACIES 2026` (tracked in [../TODOS.md](../TODOS.md)).

**Effort:** a minute (host settings). No rebuild needed.

---

## 11. Pitch screen: empty space and the moving background

**Status:** Partially implemented (`t.pitch` blur-text display done; still background mood deferred).

**What was observed.** Originally, the "Now pitching" scene showed only "Now pitching", the team name, and "Team N of M", leaving most of the screen empty while the animated shader background kept moving during a stage presentation.

**What is implemented vs. remaining.**
- **Implemented:** `app/src/pages/Screen.jsx` (`Pitch`) now renders `{t.pitch && <BlurText text={t.pitch} className="s-pitch" animateBy="words" delay={60} />}` (styled by `.s-pitch` in `app/src/pages/screen.css`), and hides `.mini-qr` when `juryOnly` (`jury_weight === 100`).
- **Remaining (deferred):** Keeping the background still during the pitch (`uSpeed: 0` in `ShaderBg.jsx`). `Screen.jsx` (`let mood = 'idle'`) still assigns the `'idle'` mood to `pitch`, and `app/src/pages/ShaderBg.jsx` defines only `idle`, `voting`, `urgent`, `reveal`, and `leaderboard` (no `'still'` mood yet).

**Where the code is.**
- Scene: `app/src/pages/Screen.jsx` → `function Pitch({ t, order, total, juryOnly })`.
- Background mood: `Screen.jsx`, the `let mood = 'idle'` block, and `app/src/pages/ShaderBg.jsx` (ShaderGradient props per mood).
- Small top-right QR during the pitch (mixed mode only): `Screen.jsx`, `{shown?.kind === 'pitch' && !juryOnly && <div className="mini-qr">…`; size in
  `app/src/pages/screen.css` (`.mini-qr i { width: 14vmin }`).
- Styles: `.s-team`, `.s-pitch`, `.s-meta` in `screen.css`.

**Effort:** ~10 minutes to add a `'still'` mood in `ShaderBg.jsx` if desired.

---

## 13. Too many simultaneous effects

**Status:** left as is.

**What was observed.** Many separate effects run across scenes. Individually fine; together they compete,
and the biggest moments (reveal, winners) stand out less. Fewer effects also means less risk of stutter on a weak
event laptop.

**Inventory (where each effect lives).**
| Effect | Where |
|---|---|
| Animated gradient background (WebGL, @shadergradient/react) | `app/src/pages/ShaderBg.jsx`, used in `Screen.jsx`; auto-falls back to a static gradient if FPS < 30 (`gpuOk`) |
| Film grain | `screen.css`, `.scr-scrim::after`, strength `--grain: .05` on `.scr` |
| Gold star sparks (react-bits ClickSpark) | `app/src/bits/ClickSpark.jsx`; used in `Reveal` and `Winners` (Screen.jsx), wrapping the phone page (`Audience.jsx`) and the jury page (`Jury.jsx`) |
| Star border glow (react-bits StarBorder) | `app/src/bits/StarBorder.jsx`; welcome QR (`Idle`, hidden when `juryOnly`), phone "Lock my vote", jury "Review and submit" and "Submit scores" |
| Shine on text (react-bits ShinyText) | `app/src/bits/ShinyText.jsx`; reveal final score |
| Gold glint sweep on the logo plate | `app/src/ui.jsx` → `Credits` (`.sheen`); repeats every ~9 s on the welcome screen (`loop` prop) and once per scene change (`replay` prop) |
| Letter/word entrances (SplitText, BlurText) | `app/src/bits/SplitText.jsx`, `BlurText.jsx`; team names, welcome title |
| Number count-ups (CountUp / Live) | `app/src/bits/CountUp.jsx`, `ui.jsx` → `Live` |
| Campus photo rise | `screen.css`, `.s-campus` + `@keyframes campus-rise` |
| Scene transitions | `Screen.jsx`, the two effects around `setShown` (slide left; reveal and winners rise; leaderboard scales in) |

**What was proposed.** Pick one signature moment (the reveal and the winners podium) and calm the rest:
e.g. remove StarBorder from the phone lock button and jury submit (plain gold/navy buttons), drop the welcome-screen
glint loop (keep the single sweep on arrival), keep sparks only for the final score and the winner.

**Effort:** 1–2 hours, mostly removals. Re-run `tests/e2e.py` (with `jury_weight < 100`) afterwards; check the reveal still lands
(`.final b` text) and the podium still rises.

---

## 14. Final-seconds signal on the voting timer

**Status:** left as is.

**What exists now.** In the last 10 seconds the ring turns coral (`#ff7a5c`), the shader switches to the
`'urgent'` mood, and the sound plays a heartbeat (`app/src/lib/showSound.js`, `heartbeat` moment). The number
already slides in each second (`Voting` in `Screen.jsx`, `numRef` + the `useLayoutEffect` on `[left]`).

**What was proposed.** A gentle pulse on the countdown number each second in the last 10 seconds, so the hall
feels the urgency without more sound.

**How.** In `Screen.jsx` → `Voting`, inside the existing `useLayoutEffect(() => { … }, [left])`:
when `left <= 10`, add `gsap.fromTo(numRef.current, { scale: 1.12 }, { scale: 1, duration: 0.5, ease: 'power3.out' })`
(skip when `reduced()`). Optionally tint the number with the ring colour (`color: '#ff7a5c'`) in the same range.
Styles: `.ring-lg b` in `screen.css`.

**Effort:** 10 minutes.

---

## 20. PHG-TBI's colours in the show

**Status:** left as is (optional idea).

**What was observed.** PHG-TBI is the lead organiser, but its brand colours (green leaves, sky-teal figures,
red cross) appear only inside its logo; the whole show uses the ACIES navy + champagne-gold palette (on `2nd-round`, the ACIES logo itself was removed from the on-screen credit rail while the palette tokens remain in `app/src/styles.css`).

**What was proposed.** A very small touch of PHG-TBI green to tie the host brand to the big moments, e.g. a thin
green rule or glow on the winner's podium block, or on the first row of the leaderboard. Keep it tiny: a large area
of green would fight the gold.

**Colours (sampled from `app/public/brand/phgtbi.png` on 2026-10-16).** Leaf green `#379946`,
figure teal `#4cbdce`, navy text `#1b3046`, cross red `#e62837`.

**Where.**
- Theme tokens: `app/src/styles.css`, `:root` (add e.g. `--phg-green`).
- Winner podium block: `screen.css`, `.pod.first .pod-block`.
- Leaderboard first row: `screen.css`, `.board li.first`.

**Effort:** 15 minutes plus a look on the real projector (greens shift a lot on projectors).
