<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:7c3aed,100:db2777&height=200&section=header&text=Pitch%20Poll&fontSize=60&fontColor=ffffff&fontAlignY=36&desc=Live%20jury%20and%20audience%20voting&descAlignY=58&descSize=18" alt="Pitch Poll" width="100%" />

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=500&size=20&duration=3000&pause=800&color=7c3aed&center=true&vCenter=true&width=640&lines=Scan+one+QR+code+%E2%86%92+score+each+pitch+0%E2%80%9310;Every+vote+locked%2C+every+host+action+logged;Online%2C+on+a+laptop%2C+or+both+at+once" alt="Pitch Poll" />

<p>
  <img src="https://img.shields.io/badge/JavaScript-ES2022-F7DF1E?style=for-the-badge&logo=javascript&logoColor=white" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Vite-build-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Supabase-Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Netlify-hosted-00C7B7?style=for-the-badge&logo=netlify&logoColor=white" alt="Netlify" />
  <img src="https://img.shields.io/badge/tests-node%20--test-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="node --test" />
  <img src="https://img.shields.io/badge/licence-proprietary-b91c1c?style=for-the-badge" alt="Proprietary licence" />
</p>

<img src="https://user-images.githubusercontent.com/74038190/212284115-f47cd8ff-2ffb-4b04-b5bf-4d1c14c0247f.gif" width="100%" alt="" />

</div>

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
| [Desktop app](docs/desktop-app.md) | Run the event from one Windows program; handover to the college; reports to the developer |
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

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:db2777,100:7c3aed&height=100&section=footer" alt="" width="100%" />
