# ADR-005: Active-Passive Laptop Mirror with Atomic Takeover

## Status
Accepted

## Date
2026-10-18 (`31ebf91`)

## Context
Running exclusively on Netlify + Supabase delivers fast CDN asset loading for 500+ phones, but leaves the event vulnerable to venue internet outages or cloud downtime. Conversely, running solely on the laptop hits Cloudflare quick-tunnel asset bandwidth limits during massive simultaneous QR scans ([ADR-004](ADR-004-cloudflare-quick-tunnel-http2-and-429-self-healing.md)).

If the online stack goes down mid-event, the organizer needs a warm standby laptop that already holds:
- All teams, running order, timers (`opened_at`, `closes_at`), and revealed flags
- All judges and their exact `jurors.token` secret values (so already-printed jury QR cards continue working without reprinting)
- Every audience vote (`device_id` + `score`) and jury score cast so far
- The host password hash (`host_hash`), audit log, and uploaded `custom_sounds`

Once the operator switches to the backup laptop and accepts new writes (a host click, a jury submission, or a phone vote), a delayed online recovery must never overwrite the laptop's newer local state.

## Decision
Implement an active-passive replication and atomic one-way takeover protocol in `--mirror` mode (`Start Backup Laptop.bat` -> `node local/server.mjs --fresh --mirror --no-browser`):

1. **Authenticated full-state export (`public.admin_export(_pass, _sounds)` at `supabase/schema.sql:687-700`):**
   - Verifies `app.require_host(_pass)`.
   - Exports `event`, `teams`, `jurors`, `votes`, `scores`, `log`, and a `sounds_sig` MD5 digest of `custom_sounds` (`moment || mime || md5(b64)`).
   - Omits multi-megabyte base64 audio payloads unless `_sounds = true`, so regular 5 s polls stay lightweight and never stall vote replication.
2. **5 s passive polling and idempotent replacement (`local/server.mjs:350-437`, `supabase/schema.sql:262-284`):**
   - On startup (`startMirror`), the laptop reads `mirrorUrl` / `mirrorKey` from `app/public/config.js` (or `--mirror-url` / `--mirror-key`), prompts for the online host password (or reads `PP_HOST_PASS`), validates connectivity before listening, and runs `mirrorTick()` every **5 seconds**.
   - Changes are applied inside `serial()` via `app.import_state(_s)`, which replaces `event`, `teams`, `jurors`, `audience_votes`, `jury_scores`, `audit_log` (and `custom_sounds` when `sounds_sig` changes), preserves local `app.archive` rows, and advances `teams`, `jurors`, and `audit_log` serial sequences (`setval`) past imported IDs.
   - Read-only queries or failed calls (wrong password, `P0001` validation error) on the laptop never break mirror mode.
3. **Atomic one-way takeover (`local/server.mjs:114, 404-409`):**
   - Inside the single-connection `serial()` queue (`local/server.mjs:112-114`), the very first **successful** mutating RPC (`!READS.has(fn)`) calls `takeOver(fn)`, setting `mirroring = false` and logging `app.log('laptop_took_over', note)`.
   - Because `applyCopy()` also checks `if (!mirroring) return false;` inside `serial()`, no in-flight HTTP export from the online server can overwrite local state after takeover.

## Alternatives Considered

### Multi-master / bidirectional synchronization
- Pros: Both online and laptop could accept writes simultaneously and merge later.
- Cons: Requires conflict resolution for `current_team`, `closes_at`, `screen` transitions, and `forbid_change` append-only vote triggers across disconnected clocks.
- Rejected: High complexity and risk of split-brain projector state during a live show.

### Manual `pg_dump` / CSV import on failure
- Pros: Zero background polling code.
- Cons: Impossible when the online database is already unreachable; loses live timers, `jurors.token` continuity, or recent votes under pressure.
- Rejected: Does not provide warm standby failover.

## Consequences
- **Zero-downtime failover path:** Operators have a complete warm copy within 5 s of online state and can switch seamlessly by projecting the laptop's screen/QR (`tests/mirror_test.mjs` verifies all 12 assertions: password refusal, 5 s sync, failed-call non-takeover, password-change detection, offline warning, takeover, and post-takeover protection).
- **Origin-scoped `localStorage.pp_device`:** Audience device IDs live in `localStorage` per browser origin (`netlify.app` vs `trycloudflare.com`). Existing copied votes are preserved on the laptop, but a voter who already voted online for the *currently open* team could vote once more for that specific team after scanning the laptop's new QR URL.
- **Schema parity requirement:** Online Supabase and local `supabase/schema.sql` must share compatible table shapes; `applyCopy()` warns the operator if `app.import_state` fails due to schema drift (`local/server.mjs:374-377`).
- **One-way switch:** Resuming online hosting after a laptop takeover requires manually starting a new online event rather than pushing laptop rows back to Supabase.
