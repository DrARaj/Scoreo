# ADR-002: Adaptive HTTP Polling over Realtime WebSockets

## Status
Accepted

## Date
2026-10-13 (introduced in `8e98643`; adaptive cadence and payload slimming added on 2026-10-16 in `5d12975` and `d9d2639`)

## Context
During a live pitch event, 400 to 500 audience phones, 5 to 6 jury phones, the projector (`screen.html`), the host console (`host.html`), and optional results viewers (`results.html`) all observe live state changes (`screen`, `current_team`, `closes_at`, vote counts, and `revealed`).

Constraints discovered during development and load testing:
- Supabase's free tier caps concurrent Realtime WebSocket connections at **200**, below a full 400 to 500 person auditorium.
- Venue Wi-Fi networks, captive portals, mobile carrier handoffs, and Cloudflare quick tunnels frequently drop long-lived WebSocket connections or stall without cleanly firing reconnect events.
- On 2026-10-16, the initial `get_state` RPC computed an 11-bucket 0 to 10 score histogram on every request, causing 500-phone laptop polling latency to spike to `851 ms` p50 and `2955 ms` p95.
- Every client still needs synchronized second-accurate countdown timers (`+30 s` extensions and early closes) without drifting to each phone's local clock.

## Decision
Use stateless, jittered, visibility-aware HTTP `POST /rest/v1/rpc/*` polling (`app/src/lib/api.js:usePoll`) backed by a lightweight `get_state` query and RTT-filtered server clock offset calibration:

1. **Role-based polling intervals with random jitter:**
   - **Audience (`Audience.jsx:17`):** `1000 ms + [0..500 ms]` jitter while voting is open (`opened_at && !revealed`); `2500 ms + [0..1500 ms]` jitter while idle or waiting.
   - **Projector (`Screen.jsx:25-26`):** `1000 ms` `get_state` + `2000 ms` `get_results` (no jitter, single screen).
   - **Host (`Host.jsx:18-21`):** `1500 ms` (`admin_get` + `get_state`).
   - **Jury (`Jury.jsx:14`):** `4000 ms` (`jury_get`).
   - **Results (`Results.jsx:12`):** `5000 ms` (`get_results`).
   - Every `usePoll` hook pauses automatically when `document.hidden` is true and polls immediately on `visibilitychange` when the tab returns to foreground.
2. **Server clock synchronization (`api.js:timed`, `useNow`, `Screen.jsx:useSecondBoundary`):**
   - `timed()` updates `offset = Date.parse(r.now) - (t0 + t1) / 2` whenever round-trip time improves or stays within `50 ms` of `bestRtt`.
   - UI countdowns re-render on `useNow(250)` (and exact second boundaries on the projector) against `now() = Date.now() + offset`.
3. **Slimmed `get_state` payload (`d9d2639`):**
   - Removed the 11-bucket histogram from `get_state` and gated `avg_score` behind `now() >= t.closes_at`, dropping 500-phone laptop `get_state` latency from `851 ms` p50 (`2955 ms` p95) to `9 ms` p50 (`161 ms` p95; `2 ms` p50 / `14 ms` p95 in `docs/how-it-works.md`).

## Alternatives Considered

### Supabase Realtime (WebSocket channels)
- Pros: Sub-100 ms push updates when connections stay open; fewer idle HTTP requests.
- Cons: Exceeds Supabase's 200-connection free-plan limit at 400 to 500 audience phones; does not exist inside `local/server.mjs` (PGlite) without building a custom WebSocket broadcast server; breaks more often behind campus firewalls and mobile NAT timeouts.
- Rejected: Violates free-tier scaling and online/local parity.

### Server-Sent Events (SSE)
- Pros: Simpler than WebSockets over plain HTTP.
- Cons: Still holds 500 long-lived TCP streams open against `local/server.mjs` and the Cloudflare quick tunnel (which enforces a 200 in-flight request ceiling; see [ADR-004](ADR-004-cloudflare-quick-tunnel-http2-and-429-self-healing.md)).
- Rejected: Exhausts tunnel concurrency slots.

## Consequences
- **Resilient across hostile networks:** Every poll is an independent short-lived HTTP POST that recovers automatically after Wi-Fi drops or phone sleep.
- **Bounded propagation delay:** Host actions (`+30 s`, `Close voting now`, `Reveal`) reach phones within `1.0` to `1.5 s` during active voting and up to `4.0 s` when idle, rather than instantaneously.
- **Steady baseline QPS:** 500 active phones generate roughly 350 to 400 `get_state` queries per second during voting (`1000-1500 ms` cadence), requiring `get_state` to remain O(team) indexed/cheap (`supabase/schema.sql:293-315`) and never add heavy aggregations back into the poll path.
