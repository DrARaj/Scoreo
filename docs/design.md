# Pitch Poll — design (2026-10-13)

Live jury + audience voting for "Public Health Innovation Challenge — Shark Tank style".
10 teams, 6 jurors, ~400 audience, one day (29/30 Oct 2026).

## Decisions
- Website only (no app). Audience scans one QR → scores each pitch **0–10** (slider), no login.
- One vote per phone per team: random device id in localStorage (no expiry) + DB `primary key (team_id, device_id)`.
- Jury: 6 personal secret links (printable QR cards). Criteria + max marks editable by host.
- Final = jury% × w + (audience average × 10) × (100−w), w = 70 (host-editable). Tie-break: higher jury%.
- Jury% = mean over submitting jurors of (total / max_total × 100).
- Voting timer 60 s, enforced by the DB clock; host can extend, close now, re-open before reveal.
- Projector shows the live audience average and a 0–10 histogram while voting (changed from Invest/Pass on 2026-10-16); per-judge scores only at the reveal.
- Branding from the ACIES 2026 brochure (navy/petrol/champagne gold, α + IIPH logos, wave swoosh); colours editable by host.
- React + Vite. Projector: ShaderGradient (R3F) + GSAP. Phones: GSAP + react-bits, no WebGL. Lenis on scrolling pages.

## Architecture
Static site built from `app/` to `dist/` + Supabase Postgres (`supabase/schema.sql`).
- Tables live in private schema `app` (not exposed). Only `public` RPC functions are callable.
- Phones **poll** `get_state` every ~3 s (no realtime sockets: free plan caps 200 connections).
- Screen/host poll every 1 s (2–3 devices). `get_state` includes the live average and per-score counts.

## Transparency
- `audience_votes` / `jury_scores` are append-only: trigger blocks UPDATE/DELETE
  (only `admin_reset_all`, for wiping rehearsal data, bypasses it — and it is logged).
- Every host action is written to a public `audit_log`.
- `/results.html`: per-team numbers and each judge's scores, for revealed teams. The log and the formatted Excel record are on the host page (password).
  Unrevealed teams show vote counts only (no spoilers).

## Pages
`index.html` audience · `jury.html?k=TOKEN` · `screen.html` projector · `host.html` control · `results.html` public.

## Reference repos (ideas only; no code copied from unlicensed repos)
PollRoom (schema/RPC pattern), VOTR (server-clock sync, 3 screens), Live-Poll (presenter view),
PHP scoreboard (host-controlled display), OpenJury (MIT; category scoring, atomic reveal),
leafvote (MIT; per-voter secret QR tickets → jury cards).

## Verification
- `npm test`: schema + RPC behaviour in PGlite.
- `node tests/load.mjs`: 400 simulated phones against the real project.
- Rehearsal with real phones before the event.
