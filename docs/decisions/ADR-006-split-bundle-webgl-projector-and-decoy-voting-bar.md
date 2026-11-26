# ADR-006: Split-Bundle WebGL Projector and Decoy Voting Bar

## Status
Accepted

## Date
2026-10-13 (multi-page bundle split and lazy WebGL in `8e98643`; decoy voting bar and lazy `exceljs` added on 2026-10-16 in `5d12975`, `d9d2639`, and `ba12dc5`)

## Context
Pitch Poll serves six distinct audiences from one codebase (`app/`): 400 to 500 audience phones on cellular or tunnel bandwidth, 5 to 6 judges, a projector laptop, a host operator, public results viewers, and a sound-audition tool.

Two problems emerged around bundle weight and live feedback:
1. **Heavy optional dependencies:** The projector background (`@shadergradient/react` `2.4.20`, `three` `0.186.1`, `@react-three/fiber` `9.8.1`, `@react-spring/three` `10.0.3`) compiles to ~1.16 MB, and Excel workbook export (`exceljs` `4.4.0`) compiles to ~929 KB. Shipping either to audience phones would slow page load dramatically and saturate Cloudflare quick tunnels ([ADR-004](ADR-004-cloudflare-quick-tunnel-http2-and-429-self-healing.md)). Additionally, low-end venue laptops without hardware WebGL acceleration stutter on 3D shaders.
2. **Voter anchoring and poll cost (`ee753a0`, `d9d2639`):** Showing the live average or a 0 to 10 histogram on the projector while voting is open anchors undecided voters toward the crowd's early score. Computing the histogram per poll also crushed 500-phone throughput (`851 ms` p50). Yet hiding all movement made the voting bar look frozen.

## Decision
Isolate heavy libraries per entrypoint/action and replace live mid-vote score averages with a client-side decoy walk:

1. **6-page Vite multi-page build + lazy chunks (`vite.config.js:16-21`, `Screen.jsx:18`, `record.js:100`):**
   - Build six separate HTML entrypoints (`index.html`, `jury.html`, `screen.html`, `host.html`, `results.html`, `soundlab.html`).
   - `ShaderBg.jsx` is `React.lazy(() => import('./ShaderBg.jsx'))`-loaded **only** on `screen.html`, and gated behind `!reduced() && gpuOk`. A `requestAnimationFrame` watchdog (`Screen.jsx:62-68`) measures FPS for 3 s after a 4 s warmup and automatically falls back to CSS gradients if FPS drops below 30.
   - `exceljs` is dynamically imported (`import('exceljs')`) **only** inside `downloadRecord()` (`app/src/lib/record.js:100`) when the Host clicks Excel download.
2. **Server-enforced score privacy + client-side decoy bar (`supabase/schema.sql:309-310`, `app/src/lib/walk.js`):**
   - When `jury_weight < 100`, `public.get_state` omits `avg_score` (`null`) until `now() >= t.closes_at` and computes no histogram.
   - While voting is open, `Screen.jsx:192-217` displays `?` for the numeric score and drives the bar width with `app/src/lib/walk.js` (`startWalk` / `stepWalk`), an Ornstein-Uhlenbeck mean-reverting random walk (`LO = 18`, `HI = 86`, `130-310 ms` steps, `crypto.getRandomValues` entropy, random target redraws, and edge bounces so the bar never camps on high or low).
   - Once `closes_at` passes (`left <= 0`), the next `get_state` poll delivers the real `avg_score` and snaps the bar to the true average.

## Alternatives Considered

### Single-page React Router bundle with all pages and libraries
- Pros: Client-side route transitions without page reloads.
- Cons: Audience phones pay the download and parse cost for `three`, `@shadergradient/react`, and `exceljs`, inflating tunnel burst failures.
- Rejected: Hostile to 500-phone cellular/tunnel page loads.

### Static placeholder bar or live audience average during voting
- Pros: Zero random-walk code (`walk.js`).
- Cons: A static bar looks broken during a 60 s countdown; a live average anchors voters and leaks unrevealed verdicts (and adding histograms back into `get_state` degrades 500-phone poll latency).
- Rejected: Compromises both UX energy and ballot neutrality.

## Consequences
- **Tiny audience footprint:** Audience phones download only `index` + shared React/GSAP primitives (avoiding >2 MB of WebGL and Excel chunks).
- **Graceful projector degradation:** Weak GPUs or `prefers-reduced-motion` users automatically drop WebGL without crashing the show.
- **Anti-spoiler guarantee:** Neither network inspection of `get_state` nor watching the projector bar reveals a team's average score before `closes_at` passes (`tests/walk.test.mjs` verifies bounds, mean reversion, and non-sticking edges; `tests/db.test.mjs` verifies `avg_score` is `null` while open).
- **Round 2 interaction:** When `jury_weight = 100` ([ADR-007](ADR-007-configurable-jury-weight-and-round-2-jury-only-default.md)), `Screen.jsx` hides the decoy bar and QR code entirely.
