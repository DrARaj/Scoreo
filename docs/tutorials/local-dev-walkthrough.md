# Local development walkthrough

You'll verify the in-memory database test suite, run the hot-reloading Vite React UI against the local API server, and confirm a clean 6-page production build.

## What you'll need

- **Node.js** (v20 or later) and **npm**
- **Git** and a local clone of `pitch-poll`

---

## Step 1: Install dependencies and run the test suite

Install packages from the repository root and run the unit and database test suite:

```bash
npm install
npm test
```

`npm test` runs `node --test tests/db.test.mjs tests/walk.test.mjs` against an in-memory PGlite instance (no network access or disk files are touched). You should see all 39 tests pass:

```text
tests 39
pass 39
fail 0
```

> **If a test fails immediately on module import:** make sure `npm install` completed without errors and you are running Node.js v20+.

---

## Step 2: Start the API server and Vite UI in two terminals

In **Terminal 1**, start the local server in in-memory mode:

```bash
npm run dev
```

This runs `node local/server.mjs --memory` on `http://localhost:8787` with default host password `change-me`, no disk snapshots, no Cloudflare tunnel, and no automatic browser launch.

In **Terminal 2**, start the Vite dev server:

```bash
npm run dev:ui
```

Vite serves the `app/` source files on `http://localhost:5173` and proxies `/rest` and `/config.js` to `http://localhost:8787` (configured in `vite.config.js`).

Open `http://localhost:5173/host.html` and log in with `change-me`, then open `http://localhost:5173/screen.html` in a second tab.

**Why open `:5173` instead of `:8787` during UI work?**
`local/server.mjs` redirects `http://localhost:8787/*.html` to your LAN Wi-Fi IP (`302`) so QR codes work on phones, and serves the already-built `dist/` folder. Opening `http://localhost:5173` stays on `localhost`, serves `/config.js` with `SUPABASE_URL: location.origin` (`http://localhost:5173`), and proxies `/rest/v1/rpc/*` cleanly to `:8787` with zero CORS errors.

---

## Step 3: Verify hot reload and the production build

1. With both terminals running, make a small temporary edit in `app/src/styles.css` or `app/src/pages/Host.jsx` and save,verify `http://localhost:5173/host.html` updates immediately via Vite HMR without restarting `npm run dev`, then revert your temporary edit.
2. Run the production build:

```bash
npm run build
```

Vite compiles all 6 entrypoints (`index.html`, `jury.html`, `screen.html`, `host.html`, `results.html`, `soundlab.html`) into `dist/` (which `local/server.mjs` serves in production/laptop mode).

---

## What you built

You now have a verified local development loop: a passing 39-test in-memory Postgres baseline, a hot-reloading Vite frontend proxied to the local RPC server, and a verified 6-page production bundle in `dist/`.

**Next steps:**
- [Contributing guide](../../CONTRIBUTING.md): branching (`master` is live, `next` is development), schema rules, and test expectations
- **The desktop app has its own folder and tests.** In `desktop/`, run `npm install`, then its tests with `npm test` (16 tests: app logic, drop-box rules, server additions). The end-to-end check is the `e2e` script in `desktop/package.json`: it launches the real app and runs an offline event and an online event with a failover. Details: [desktop-app.md](../desktop-app.md), section "Building (developer)".
- [Architecture overview](../../ARCHITECTURE.md): module boundaries, polling, PGlite snapshots, and mirror takeover
- [API, local server, storage, and library reference](../reference-api.md): all public RPCs, HTTP routes, CLI flags, and browser globals
- [Operator reference](../reference.md): launchers, pages, and test commands
