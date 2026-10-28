# Third-party notices

Pitch Poll is proprietary (see [LICENSE](LICENSE)). The parts listed here belong to others and stay under their
own licences. Pitch Poll's licence does not cover them.

## Libraries (npm, bundled into `dist/`)

| Package | Licence |
|---|---|
| react, react-dom | MIT |
| three, @react-three/fiber, @react-spring/three, @shadergradient/react | MIT |
| motion, lenis, tone, exceljs, qrcode-generator | MIT |
| gsap, @gsap/react | GreenSock "Standard no-charge" licence: https://gsap.com/standard-license |

Development-only tools (not shipped): vite, @vitejs/plugin-react, @electric-sql/pglite, @playwright/test.
Each package's full licence text is in its folder under `node_modules/`.

## UI components

`app/src/bits/` adapts components from [react-bits](https://github.com/DavidHDev/react-bits) by David Haz,
under MIT + Commons Clause ([copy](app/src/bits/LICENSE-react-bits.md)). The components themselves may not be
sold or redistributed on their own.

## Fonts

Gloock, Alegreya and Alegreya Sans (`app/src/fonts/`), from Google Fonts, under the SIL Open Font License 1.1.

## Sounds

- `app/public/sounds/`: 1 CC0 recording from Wikimedia Commons, 1 original sound made for this show, 1 sound
  made by the event organiser, and "Running Fanfare" by Kevin MacLeod (incompetech.com), CC BY 4.0. Per-file sources:
  [CREDITS.md](app/public/sounds/CREDITS.md).
- `app/public/sound-lab/`: 103 alternatives for the sound lab (96 CC0, 7 public domain), from
  [Kenney](https://kenney.nl) and Wikimedia Commons. Per-file licence and source: `manifest.json` in that folder.
- All other sounds are generated live by Pitch Poll's own code (with Tone.js).

## Logos

The logos in `app/public/brand/` (PHG-TBI, IIPH Gandhinagar, SGHI, NSPHI, ACIES 2026) belong to their
organisations. They are shown only to credit the event's organisers and partners. `sghi.svg` was redrawn from the
competition poster. Get the owners' permission before using them anywhere else.

## Hosted services (online mode)

Supabase (database) and Netlify (hosting) are used under their own terms of service. Cloudflare's quick tunnel
(`cloudflared`, Apache-2.0) gives the laptop its internet address and is downloaded on first run.
