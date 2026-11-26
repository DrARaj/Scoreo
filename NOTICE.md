# Third-party notices

Pitch Poll is proprietary (see [LICENSE](LICENSE)). The parts listed here belong to others and stay under their
own licences. Pitch Poll's licence does not cover them.

## Libraries (npm, bundled into `dist/`)

| Package | Licence |
|---|---|
| `react`, `react-dom` | MIT |
| `three`, `@react-three/fiber`, `@react-spring/three`, `@shadergradient/react` | MIT |
| `motion`, `lenis`, `tone`, `exceljs`, `qrcode-generator` | MIT |
| `gsap`, `@gsap/react` | GreenSock "Standard no-charge" licence: https://gsap.com/standard-license |

### Development & local-server tools (`devDependencies`, not bundled into `dist/`)

| Package | Licence | Where used |
|---|---|---|
| `vite`, `@vitejs/plugin-react` | MIT | Build tooling and `npm run dev:ui` HMR server |
| `@electric-sql/pglite` | Apache-2.0 | Executed at runtime by `local/server.mjs` in laptop/local mode and by `npm test` |
| `@playwright/test` | Apache-2.0 | Browser end-to-end test tooling |

Each package's full licence text is in its folder under `node_modules/`.

### Desktop app (`desktop/`)

The Windows desktop app ([docs/desktop-app.md](docs/desktop-app.md)) has its own `desktop/package.json`.

| Package | Licence | Where used |
|---|---|---|
| `electron` | MIT | The program shell (Chromium and Node.js) that the installer and the portable file carry |
| `electron-builder` | MIT | Build tool that makes `Pitch Poll Setup 1.0.0.exe` and `PitchPoll-portable-1.0.0.exe`; not shipped inside the app |
| `@electric-sql/pglite` | Apache-2.0 | Bundled in the app: runs the laptop database |
| `qrcode-generator` | MIT | Bundled in the app: draws the "Control from your phone" QR code |

Electron also carries Chromium and other open-source parts under their own licences; Electron's licence files ship inside the installed app folder.

## UI components

`app/src/bits/` adapts components from [react-bits](https://github.com/DavidHDev/react-bits) by David Haz,
under MIT + Commons Clause ([copy](app/src/bits/LICENSE-react-bits.md)). The components themselves may not be
sold or redistributed on their own.

## Fonts

Gloock, Alegreya and Alegreya Sans (`app/src/fonts/`), from Google Fonts, under the SIL Open Font License 1.1.

## Sounds

- `app/public/sounds/`: 1 CC0 recording from Wikimedia Commons (`applause.wav`), 1 sound made by the event organiser (`drama-loop.ogg`), and
  "Running Fanfare" (`running-fanfare.ogg`) by Kevin MacLeod (incompetech.com), CC BY 4.0. Per-file sources:
  [CREDITS.md](app/public/sounds/CREDITS.md).
- `app/public/sound-lab/` (**gitignored and optional**): not checked into git; when populated locally with the optional Sound Lab pack (up to 103 alternatives — 96 CC0, 7 public domain — from [Kenney](https://kenney.nl) and Wikimedia Commons), `soundlab.html` reads its `manifest.json`. When absent, `soundlab.html` falls back gracefully to generated sounds and the core recordings above.
- All other sounds are generated live by Pitch Poll's own code (with Tone.js).

## Logos

`app/public/brand/` contains the event graphics:
- **On-screen credit rail (4 starting logos, seeded once into the `app.logos` table; the host can change them on the host page):** `iiph.png` (IIPH Gandhinagar), `phgtbi.png` (PHG-TBI), `sghi.svg` (SGHI, redrawn from the competition poster), and `nsphi.png` (NSPHI). They are shown only to credit the event's organisers and partners; get the owners' permission before using them anywhere else.
- **`alpha.svg` (ACIES 2026):** used **as the browser tab favicon only** (`app/*.html`) and as the desktop app icon, not in the on-screen credit rail or the Excel export. The app icon (`desktop/build/icon.png`, made by `desktop/scripts/icon.mjs`) is the ACIES alpha mark on a white background.
- **`campus.webp`:** IIPH Gandhinagar campus photograph displayed on the projector welcome screen.

## Hosted services and local tunnel

- **Online mode:** Supabase (database) and Netlify (static hosting) are used under their own terms of service.
- **Laptop mode:** Cloudflare's quick tunnel (`cloudflared`, Apache-2.0) gives the local server its public internet address. On first laptop run, `local/server.mjs` downloads the pinned Windows binary (`2026.9.3`, SHA-256 verified) to gitignored `local/bin/cloudflared.exe`.
