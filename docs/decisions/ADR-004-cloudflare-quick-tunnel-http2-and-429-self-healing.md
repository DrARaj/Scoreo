# ADR-004: Cloudflare Quick Tunnel HTTP/2 and 429 Self-Healing

## Status
Accepted

## Date
2026-10-14 (tunnel added in `31a2994`; dead-tunnel replacement added 2026-10-15 in `b18eb3c`; 429 self-healing added 2026-10-18 in `33f7a93`)

## Context
When Pitch Poll runs locally on a laptop (`local/server.mjs`), audience phones on cellular data and judges on remote video calls cannot reach a private LAN IP (`192.168.x.x`), and campus Wi-Fi networks often enable AP isolation (blocking phone-to-laptop traffic) and block outbound QUIC/UDP.

Three concrete failure modes were observed in testing:
1. **QUIC/UDP blocked on campus Wi-Fi:** Default `cloudflared` tunnel negotiation stalls when UDP is firewalled.
2. **Zombie tunnel advertisements (2026-10-15):** A detached `cloudflared` process from an earlier run or dropped network can keep reporting a dead `*.trycloudflare.com` hostname, sending QR scanners to "server not found" or Cloudflare HTTP 530.
3. **200 in-flight request limit and no edge cache (2026-10-18):** Measurements showed Cloudflare quick tunnels do not cache static assets (`CF-Cache-Status: DYNAMIC`) and reject concurrent bursts above **200 in-flight requests** with **HTTP 429**. Without recovery, only 46 of 300 simulated phones loaded the page when scanning the QR code simultaneously, because a single 429 on `config.js`, CSS, or a JS bundle left the page blank or unconfigured.

## Decision
Combine pinned HTTP/2 quick-tunnel management in `local/server.mjs` with client-side 429 recovery in `app/public/heal.js` and `app/src/lib/api.js`:

1. **Pinned HTTP/2 `cloudflared` binary (`local/server.mjs:280-347`):**
   - Auto-download `cloudflared-windows-amd64.exe` version `2026.9.3` into `local/bin/cloudflared.exe` on first run and verify its exact SHA-256 hash (`f096265ec2fcbe9bb6e2d64268db167ced3fcbb83d894bdb9e2fcdb26f2ea7e2`).
   - Spawn detached with `--no-autoupdate --protocol http2 --metrics 127.0.0.1:<20241 + port - 8787> --url http://127.0.0.1:<port>` so the tunnel survives a fast laptop `--resume` restart with the same public URL.
   - Poll tunnel health every 5 s (`tunnelTick`): query local `/quicktunnel` and `/ready`; after a 120 s DNS propagation warmup, probe public DNS (`1.1.1.1`, `8.8.8.8`) every 30 s for `ENOTFOUND` and probe `/public-url` for HTTP `530`. If disconnected > 30 s or dead, terminate with `taskkill /F /IM cloudflared.exe`, drop the QR back to LAN IP, and respawn a fresh tunnel (at most once per 60 s).
   - Redirect remote non-local GET requests to `/host.html` over LAN HTTP (`302`) to the HTTPS tunnel URL so the host password never traverses local Wi-Fi in cleartext (`local/server.mjs:497-500`).
2. **Synchronous `<head>` self-healer (`app/public/heal.js`, loaded on `app/index.html:10`):**
   - Classic non-module script running before Vite modules.
   - Tracks retry attempts in `window.name` (`pp_heal:<n>`, `MAX = 12`) so recovery works even if `localStorage` or cookies are restricted.
   - Captures load errors on `<script>` and `<link rel="stylesheet|modulepreload">` elements, triggers jittered reloads `(1500 + random * 2500) * min(tries + 1, 3)` ms (keeping already-fetched assets in browser cache), retries `<img>` failures up to 5 times, and reloads on `window.load` if `!window.PP_CONFIG` (`config.js` hit a 429).
3. **API-level 429 backoff (`app/src/lib/api.js:15-19`):**
   - `rpc()` retries HTTP `429` up to 4 times (5 total attempts, `i = 0..4`) with jittered delay `300 + random * 700 * (i + 1)` ms before throwing. Retrying is safe because tunnel 429s are rejected at Cloudflare's edge before reaching `local/server.mjs`.

## Alternatives Considered

### LAN Wi-Fi address only (no tunnel)
- Pros: Zero external dependency, lowest latency, no 200-request cap.
- Cons: Completely unusable for phones on cellular data, remote judges, or campus Wi-Fi networks with client isolation.
- Rejected: Breaks real-world venue connectivity when used without Netlify/Supabase.

### Paid / named Cloudflare Tunnel or ngrok account
- Pros: Higher limits, stable custom subdomains.
- Cons: Requires operator accounts, API tokens, and per-laptop provisioning before an event.
- Rejected: Breaks zero-account, one-click laptop launch.

### Default `cloudflared` QUIC protocol
- Pros: Slightly lower handshake latency when UDP is open.
- Cons: Fails silently on campus networks that block UDP/QUIC.
- Rejected: `--protocol http2` is required for campus reliability.

## Consequences
- **Burst survival proven:** Under a 500-phone / 15 s simultaneous burst through a live quick tunnel, `heal.js` recovered load rate from 46/300 to **500/500 phones** (p50 33 s bandwidth-bound; over a realistic 3-minute arrival window: p50 0.8 s, p95 4.3 s).
- **Online + Mirror remains preferred for 500+ crowds:** Because quick tunnels still do not cache static assets, running online (Netlify + Supabase) with `--mirror` backup ([ADR-005](ADR-005-active-passive-laptop-mirror-with-atomic-takeover.md)) is the recommended primary topology for very large halls.
- **Windows coupling and global kill:** Auto-download targets `cloudflared-windows-amd64.exe`, and `taskkill /F /IM cloudflared.exe` terminates all `cloudflared.exe` processes on the machine (fine for a dedicated event laptop, noted in `TODOS.md` for cross-platform support).
- **Host/Jury/Results pages omit `heal.js`:** Only `app/index.html` loads `heal.js` because audience phones generate the 200+ simultaneous asset burst.
