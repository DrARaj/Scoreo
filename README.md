# Pitch Poll

Live jury + audience voting for the **Public Health Innovation Challenge** (Shark Tank style).
The audience scans one QR code and scores each pitch 0–10 on their phone; judges score on personal links; the big
screen runs the countdown and a staged reveal. Every vote is locked and every host action is logged.

Runs **online** (Netlify + Supabase, recommended for big crowds), **on a laptop**, or **both at once**, with the laptop
as a live backup that can take over mid-event.

## Quick start

**Online** (about 20 minutes, once): follow [docs/online-setup.md](docs/online-setup.md).

**Laptop:** double-click **Start Pitch Poll** on the desktop. It opens the host panel and the projector screen; keep
the black window open. (First run: Node.js must be installed; the launcher does the rest.)

**On the day:** [docs/event-day.md](docs/event-day.md): checklist, running the show, switching to the backup, Zoom.

## Documentation

| Read this | When you want to |
|---|---|
| [Online setup](docs/online-setup.md) | Put the event online and load-test it |
| [Event day](docs/event-day.md) | Run the event: online + backup, laptop only, Zoom |
| [Reference](docs/reference.md) | Look up pages, launchers, options, sounds, archives, tests |
| [How it works](docs/how-it-works.md) | Understand scoring, the voting rules, crash safety, limits and the backup |
| [Design](docs/design.md) · [Deferred items](docs/deferred-design-items.md) | See the design decisions |

## Development

```
npm install
npm test          # voting rules in an in-memory Postgres
npm run build     # → dist/
npm run dev       # test server, in-memory database: http://localhost:8787 (password: change-me)
```

More commands and every test: [docs/reference.md](docs/reference.md).

## Licence

Proprietary. Copyright (c) 2026 Dr Ankit Raj. All rights reserved. See [LICENSE](LICENSE).
Third-party parts keep their own licences: [NOTICE.md](NOTICE.md).
