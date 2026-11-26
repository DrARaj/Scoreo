<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:7c3aed,100:db2777&height=200&section=header&text=Pitch%20Poll&fontSize=60&fontColor=ffffff&fontAlignY=36&desc=Live%20jury%20and%20audience%20pitch%20scoring&descAlignY=58&descSize=18" alt="Pitch Poll" width="100%" />

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=500&size=20&duration=3000&pause=800&color=7c3aed&center=true&vCenter=true&width=640&lines=Jury-only+default+(weight+100)%2C+or+jury+%2B+audience+0%E2%80%9310;Every+score+and+vote+locked%2C+every+host+action+logged;Online%2C+on+a+Windows+laptop%2C+or+both+at+once" alt="Pitch Poll" />

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Supabase-Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Netlify-hosted-00C7B7?style=for-the-badge&logo=netlify&logoColor=white" alt="Netlify" />
  <img src="https://img.shields.io/badge/tests-30%20passing%20(node%20--test)-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="30 passing (node --test)" />
  <img src="https://img.shields.io/badge/licence-proprietary-b91c1c?style=for-the-badge" alt="Proprietary licence" />
</p>

<img src="https://user-images.githubusercontent.com/74038190/212284115-f47cd8ff-2ffb-4b04-b5bf-4d1c14c0247f.gif" width="100%" alt="" />

</div>

Live pitch scoring for the **Public Health Innovation Challenge** (`2nd-round` branch).

- **Round 2 default (`jury_weight = 100`):** scored by the jury only via personal links (`jury.html?k=TOKEN`); audience QR codes and phone voting are hidden and rejected by the database (`cast_vote`). See [docs/round-2.md](docs/round-2.md).
- **Configurable mixed mode (`jury_weight < 100`, e.g. Round 1's `75`):** the audience scans one QR code to score each pitch 0–10 on their phone; the big screen runs the countdown, moving decoy bar, and staged reveal. Every score, vote, and host action is locked and logged.

Runs **online** (Netlify + Supabase, recommended for large crowds), **on a Windows laptop** (local PGlite server + Cloudflare quick tunnel), or **both at once**, with the laptop as a live `--mirror` backup that can take over mid-event.

## Quick start

- **New to running a local event?** Start with the step-by-step tutorial: [docs/tutorials/first-local-event.md](docs/tutorials/first-local-event.md).
- **Round 2 checklist:** [docs/round-2.md](docs/round-2.md).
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
| [Desktop app](docs/desktop-app.md) | Run the event from one Windows program; handover to the college; reports to the developer |
| [Online setup](docs/online-setup.md) | Set up Supabase + Netlify, understand `app/public/config.js`, and run `load.mjs` |
| [Event day](docs/event-day.md) | Run the live show (online + backup or laptop only), handle takeover, and stream on Zoom |
| [Round 2](docs/round-2.md) | Jury-only (`jury_weight = 100`) setup, Round 2 teams, manual Netlify deploy, and SQL checklist |
| [Customize sound and branding](docs/howto-customize-sound-and-branding.md) | Configure Sound Lab, 3 MB custom audio uploads, branding colours, and jury criteria |

### Reference (information-oriented)
| Document | Purpose |
|---|---|
| [Reference](docs/reference.md) | Pages, Windows launchers, `local/server.mjs` flags, npm scripts, 14 sound moments, archives, and tests |
| [API & storage reference](docs/reference-api.md) | Complete specification of all 25 `public.*` Postgres RPCs, local HTTP routes, env vars, and browser storage |

### Architecture & Explanation (understanding-oriented)
| Document | Purpose |
|---|---|
| [Architecture](ARCHITECTURE.md) | System overview, component boundaries, `app` vs `public` schema isolation, PGlite snapshots, and failover |
| [How it works](docs/how-it-works.md) | Plain-language explanation of scoring, DB locks, polling, crash safety, tunnel limits, and `--mirror` |
| [Design](docs/design.md) | Core design decisions, adaptive polling intervals, anti-bandwagon decoy bar, and branding |
| [Deferred design items](docs/deferred-design-items.md) | Parked post-review items (#9, #11, #13, #14, #20) and their current implementation status |
| [Architecture Decision Records](docs/decisions/README.md) | Index of ADRs (`ADR-001` through `ADR-007`) covering RPCs, polling, PGlite, Cloudflare HTTP/2, mirror takeover, WebGL/decoy bar, and `jury_weight` |

### Project & Governance
| Document | Purpose |
|---|---|
| [Contributing](CONTRIBUTING.md) | Branch workflow (`master` vs `2nd-round`), test suites, and `pg_safeupdate` schema rules |
| [Changelog](CHANGELOG.md) | Release and milestone history across Round 1 and Round 2 |
| [TODOs](TODOS.md) | Tracked deferred work, known bugs (`sounds.js` `BELLS`, stale Python tests), and debt |
| [Agent guide](CLAUDE.md) | Conventions and guardrails for AI coding agents working in this repository |
| [Environment example](.env.example) | Optional environment variables (`PP_HOST_PASS`, `SUPABASE_DB_URL`) |
| [Third-party notices](NOTICE.md) | Licences and attributions for npm packages, UI bits, fonts, sounds, logos, and `cloudflared` |
| [Licence](LICENSE) | Proprietary software licence |

## Architecture

Pitch Poll is a 6-page static React 19 + Vite 8 multi-page app (`app/` → `dist/`) whose runtime backend is selected solely by `window.PP_CONFIG` (`app/public/config.js` online, or `/config.js` served dynamically by `local/server.mjs` in laptop mode):

- **Strict Postgres RPC boundary (`supabase/schema.sql`):** All mutable tables live in a private `app` schema inaccessible to `anon`/`authenticated`; clients call only 25 `SECURITY DEFINER` `public.*` RPCs over `POST /rest/v1/rpc/<fn>` using server-clock authority and append-only triggers.
- **Local PGlite server (`local/server.mjs`):** Runs the exact same `schema.sql` inside an in-memory `@electric-sql/pglite` instance behind a serialized promise queue (`serial()`), with debounced atomic `snap-*.tar.gz` snapshots, `fsync`ed `journal.jsonl` vote WAL, 30 s external archive exports (`Documents\Pitch Poll Archive\`), pinned Cloudflare HTTP/2 quick tunnel, and 5 s `--mirror` active-passive takeover.

See [ARCHITECTURE.md](ARCHITECTURE.md) and [docs/decisions/README.md](docs/decisions/README.md) for diagrams and rationale.

## Development

```bash
npm install
npm test          # 30/30 passing: voting rules, security & decoy-bar tests in in-memory PGlite
npm run build     # builds static 6-page bundle → dist/
npm run dev       # local in-memory test server on http://localhost:8787 (password: change-me)
npm run dev:ui    # Vite HMR UI on http://localhost:5173 (proxies /rest and /config.js to :8787)
npm start         # local persistent server (--fresh)
npm run resume    # resume last local session (--resume)
```

**Test caveats on `2nd-round`:** `npm test` (`tests/db.test.mjs` + `tests/walk.test.mjs`) passes 30/30 out of the box. `tests/load.mjs`, `tests/mirror_test.mjs`, and the Python Playwright scripts (`tests/*.py`) exercise mixed-mode audience voting and require lowering `jury_weight < 100` in the host panel before running on `2nd-round`. See [docs/reference.md](docs/reference.md#tests) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Contributing

- **Branches:** `master` holds Round 1 (`phic2026-vote.netlify.app`, auto-deployed via Netlify + `.github/workflows/supabase-schema.yml`); `2nd-round` holds Round 2 (`jury_weight = 100`, `phic2026-round2`, manual Netlify deploy).
- **Database rules:** Every `UPDATE` or `DELETE` in `supabase/schema.sql` must include an explicit `WHERE` clause to satisfy Supabase `pg_safeupdate`, and `schema.sql` must remain idempotent.
- **Read before editing:** [CONTRIBUTING.md](CONTRIBUTING.md), [CLAUDE.md](CLAUDE.md), [TODOS.md](TODOS.md), [CHANGELOG.md](CHANGELOG.md), and [.env.example](.env.example).

## Licence

Proprietary. Copyright (c) 2026 Dr Ankit Raj. All rights reserved. See [LICENSE](LICENSE).
Third-party parts keep their own licences: [NOTICE.md](NOTICE.md).

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:db2777,100:7c3aed&height=100&section=footer" alt="" width="100%" />
