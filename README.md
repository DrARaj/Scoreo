<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:7c3aed,100:db2777&height=200&section=header&text=Scoreo&fontSize=60&fontColor=ffffff&fontAlignY=36&desc=Live%20jury%20and%20audience%20pitch%20scoring&descAlignY=58&descSize=18" alt="Scoreo (Pitch Poll)" width="100%" />

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=500&size=20&duration=3000&pause=800&color=7c3aed&center=true&vCenter=true&width=640&lines=Jury-only+default+(weight+100)%2C+or+jury+%2B+audience+0%E2%80%9310;Every+score+and+vote+locked%2C+every+host+action+logged;Online%2C+on+a+Windows+laptop%2C+or+both+at+once" alt="Pitch Poll" />

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Supabase-Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Netlify-hosted-00C7B7?style=for-the-badge&logo=netlify&logoColor=white" alt="Netlify" />
  <img src="https://img.shields.io/badge/tests-39%20passing%20(node%20--test)-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="39 passing (node --test)" />
  <img src="https://img.shields.io/badge/licence-proprietary-b91c1c?style=for-the-badge" alt="Proprietary licence" />
</p>

<img src="https://user-images.githubusercontent.com/74038190/212284115-f47cd8ff-2ffb-4b04-b5bf-4d1c14c0247f.gif" width="100%" alt="" />

</div>

# Scoreo

**Run live pitch competitions without spreadsheet chaos, leaked scores, or Wi-Fi panic.**

**Scoreo** (formerly *Pitch Poll*) is an open-source live pitch-scoring platform built for startup competitions, demo days, and academic pitch events (starting with the **Public Health Innovation Challenge**). Judges score on private links, the projector runs a live countdown and staged reveal, and a Windows laptop can mirror the online event every 5 seconds and take over mid-show if venue internet drops.

- **Jury-only or Jury + Audience (`jury_weight`):** Keep scoring jury-only by default (`jury_weight = 100`, where phone voting is hidden and rejected by the database), or blend in live audience 0–10 phone votes via one QR code—while keeping averages hidden behind a moving decoy bar until voting locks.
- **Tamper-locked & auditable:** Every judge score, phone vote, and host action is append-only in PostgreSQL (`31` locked `public.*` RPCs) and exported to CSV/JSON every 30 seconds.
- **Online, offline, or active-passive backup:** Run on Netlify + Supabase for large crowds, offline on a Windows laptop (local PGlite + Cloudflare quick tunnel), or both at once with one-click **Switch to this laptop** failover in the [desktop app](docs/desktop-app.md).
- **Zero-code event branding:** Edit the round label, welcome text, theme colours, criteria, and sponsor logos directly from the host panel with a live preview.

## Branches and the single database

- **`master` is the live site.** Merging into it deploys `phic2026-vote.netlify.app` and re-runs `supabase/schema.sql` on the Round 1 Supabase project (`xoxvpdpyxnlggovknqqs`).
- **`next` is where all new work happens.** Pushing it deploys nothing. See [ADR-012](docs/decisions/ADR-012-two-branches-master-live-next-development.md).
- **One database for every round.** The Round 1 project and site become the permanent home. Rounds are kept apart with **Start new event**, which archives the old session ([ADR-009](docs/decisions/ADR-009-one-database-for-every-round-audience-on-off-is-jury-weight-100.md)). The separate Round 2 project is retired after go-live.

## Quick start

- **Running an event for the first time (student team)?** Follow the runbook: [docs/howto-run-a-new-event.md](docs/howto-run-a-new-event.md). It works for any new round, stage or year.
- **Desktop app (recommended on the day):** install `Pitch Poll Setup 1.0.4.exe` and follow [docs/desktop-app.md](docs/desktop-app.md). It starts the host page, the big screen and the laptop backup, and has a health check and a handover guide.
- **New to running a local event?** Start with the step-by-step tutorial: [docs/tutorials/first-local-event.md](docs/tutorials/first-local-event.md).
- **Round 2 setup (old, separate project):** [docs/round-2.md](docs/round-2.md). It is kept as history until the go-live merge.
- **Online** (about 20 minutes, once): follow [docs/online-setup.md](docs/online-setup.md).
- **Laptop (Windows):** double-click **`Start Pitch Poll.bat`** in this repo folder (there are also `Resume Last Session.bat`, `Open Projector Screen.bat`, and `Start Backup Laptop.bat` in the repo root). It opens the host panel and the projector screen; keep the terminal window open. First run requires Node.js (`node` / `npm` on `PATH`); the launcher installs dependencies and builds `dist/` automatically.
  > **Windows-only assumptions for laptop mode:** The `.bat` launchers, Microsoft Edge kiosk projector (`msedge`), `taskkill` cleanup, and the auto-downloaded `cloudflared-windows-amd64.exe` tunnel binary target Windows. On macOS or Linux you can still run `npm test`, `npm run build`, and `node local/server.mjs --no-browser --no-tunnel`.
- **On the day:** [docs/event-day.md](docs/event-day.md) — pre-show checklist, running the show, backup takeover, and Zoom.

## Documentation

Organized using [Diataxis](https://diataxis.fr/) so every guide is at most 1–2 clicks from this page:

### Tutorials (learning-oriented)
| Document | Purpose |
|---|---|
| [First local event](docs/tutorials/first-local-event.md) | Hands-on operator walkthrough from clean checkout to a running local rehearsal |
| [Local dev walkthrough](docs/tutorials/local-dev-walkthrough.md) | Developer onboarding: local in-memory server, Vite HMR, and running tests |

### How-to guides (task-oriented)
| Document | Purpose |
|---|---|
| [Run a new event, round or year](docs/howto-run-a-new-event.md) | Student runbook: Start new event, branding, logos, scoring, teams, judges, rehearsal and the day itself |
| [Desktop app](docs/desktop-app.md) | Run the event from one Windows program; health check; handover to the college; reports to the developer |
| [Online setup](docs/online-setup.md) | Set up Supabase + Netlify, understand `app/public/config.js`, and run `load.mjs` |
| [Event day](docs/event-day.md) | Run the live show (online + backup or laptop only), handle takeover, and stream on Zoom |
| [Round 2](docs/round-2.md) | The old Round 2 setup: jury-only (`jury_weight = 100`), separate Supabase project, manual Netlify deploy, and SQL checklist |
| [Customize sound and branding](docs/howto-customize-sound-and-branding.md) | Configure Sound Lab, 3 MB custom audio uploads, branding colours, and jury criteria |

### Reference (information-oriented)
| Document | Purpose |
|---|---|
| [Reference](docs/reference.md) | Pages, Windows launchers, `local/server.mjs` flags (including `--home` and `/status`), the scripts in `package.json`, 14 sound moments, archives, and tests |
| [API & storage reference](docs/reference-api.md) | Complete specification of all 31 `public.*` Postgres RPCs, local HTTP routes, env vars, and browser storage |

### Architecture & Explanation (understanding-oriented)
| Document | Purpose |
|---|---|
| [Architecture](ARCHITECTURE.md) | System overview, component boundaries, `app` vs `public` schema isolation, PGlite snapshots, and failover |
| [How it works](docs/how-it-works.md) | Plain-language explanation of scoring, DB locks, polling, crash safety, tunnel limits, and `--mirror` |
| [Design](docs/design.md) | Core design decisions, adaptive polling intervals, anti-bandwagon decoy bar, and branding |
| [Deferred design items](docs/deferred-design-items.md) | Parked post-review items (#9, #11, #13, #14, #20) and their current implementation status |
| [Architecture Decision Records](docs/decisions/README.md) | Index of ADRs (`ADR-001` through `ADR-012`) covering RPCs, polling, PGlite, Cloudflare HTTP/2, mirror takeover, WebGL/decoy bar, `jury_weight`, database branding, one database for every round, the Electron desktop app, the developer drop box, and the two branches |

### Project & Governance
| Document | Purpose |
|---|---|
| [Contributing](CONTRIBUTING.md) | Branch workflow (`master` live vs `next` development), go-live merge rule, test suites, and `pg_safeupdate` schema rules |
| [Changelog](CHANGELOG.md) | Release and milestone history: Round 1, the old `2nd-round` branch and the `next` work |
| [TODOs](TODOS.md) | Open work (go-live merge, code signing, drop box, account transfer), known bugs (`sounds.js` `BELLS`, stale Python tests), and debt |
| [Agent guide](CLAUDE.md) | Conventions and guardrails for AI coding agents working in this repository |
| [Environment example](.env.example) | Optional environment variables (`PP_HOST_PASS`, `SUPABASE_DB_URL`) |
| [Third-party notices](NOTICE.md) | Licences and attributions for libraries, UI bits, fonts, sounds, logos, the desktop app's parts, and `cloudflared` |
| [Licence](LICENSE) | Proprietary software licence |

## Architecture

Pitch Poll is a 6-page static React 19 + Vite 8 multi-page app (`app/` → `dist/`) whose runtime backend is selected solely by `window.PP_CONFIG` (`app/public/config.js` online, or `/config.js` served dynamically by `local/server.mjs` in laptop mode):

- **Strict Postgres RPC boundary (`supabase/schema.sql`):** All mutable tables live in a private `app` schema inaccessible to `anon`/`authenticated`; clients call only 31 `SECURITY DEFINER` `public.*` RPCs over `POST /rest/v1/rpc/<fn>` using server-clock authority and append-only triggers.
- **Local PGlite server (`local/server.mjs`):** Runs the exact same `schema.sql` inside an in-memory `@electric-sql/pglite` instance behind a serialized promise queue (`serial()`), with debounced atomic `snap-*.tar.gz` snapshots, `fsync`ed `journal.jsonl` vote WAL, 30 s external archive exports (`Documents\Pitch Poll Archive\`), pinned Cloudflare HTTP/2 quick tunnel, and 5 s `--mirror` active-passive takeover.

See [ARCHITECTURE.md](ARCHITECTURE.md) and [docs/decisions/README.md](docs/decisions/README.md) for diagrams and rationale.

## Development

```bash
npm install
npm test          # 39/39 passing: voting rules, branding, scoring, security & decoy-bar tests in in-memory PGlite
npm run build     # builds static 6-page bundle → dist/
npm run dev       # local in-memory test server on http://localhost:8787 (password: change-me)
npm run dev:ui    # Vite HMR UI on http://localhost:5173 (proxies /rest and /config.js to :8787)
npm start         # local persistent server (--fresh)
npm run resume    # resume last local session (--resume)
```

**Desktop app tests:** `cd desktop && npm test` runs 16 tests, and `npm run e2e` (in `desktop/`) runs the offline and online-failover end-to-end checks. `node --test tests/docs.test.mjs` checks these documents against the code (105 checks).

**Other test caveats:** `tests/load.mjs`, `tests/mirror_test.mjs`, and the Python Playwright scripts (`tests/*.py`) exercise mixed-mode audience voting; switch audience voting On in the host panel before running them (`tests/e2e.py` does this itself). Some Python scripts still assert old Round 1 or Round 2 screens. See [docs/reference.md](docs/reference.md#tests), [CONTRIBUTING.md](CONTRIBUTING.md) and [TODOS.md](TODOS.md).

## Contributing

- **Branches:** `master` is live (merging deploys Netlify and the Round 1 Supabase schema); `next` is development and deploys nothing. At go-live, `app/public/config.js` must point at `xoxvpdpyxnlggovknqqs`. See [CONTRIBUTING.md](CONTRIBUTING.md).
- **Database rules:** Every `UPDATE` or `DELETE` in `supabase/schema.sql` must include an explicit `WHERE` clause to satisfy Supabase `pg_safeupdate`, and `schema.sql` must remain idempotent.
- **Read before editing:** [CONTRIBUTING.md](CONTRIBUTING.md), [CLAUDE.md](CLAUDE.md), [TODOS.md](TODOS.md), [CHANGELOG.md](CHANGELOG.md), and [.env.example](.env.example).

## Code Signing & Downloads

Windows desktop installers are available on [GitHub Releases](https://github.com/DrARaj/pitch-poll/releases).
Free code signing on Windows is provided by [SignPath.io](https://signpath.io/), using a certificate by [SignPath Foundation](https://signpath.org/).

## Licence

MIT License. Copyright (c) 2026 Dr Ankit Raj. See [LICENSE](LICENSE).
Third-party parts keep their own licences: [NOTICE.md](NOTICE.md).

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:db2777,100:7c3aed&height=100&section=footer" alt="" width="100%" />
