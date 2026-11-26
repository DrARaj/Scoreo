# How to put Pitch Poll online (about 20 minutes)

Online mode serves the site from Netlify and keeps votes in Supabase. Phones never touch a laptop, so any laptop
can run the projector and host panel, and 500+ phones load the page at once without slowing down.

> **Round 2 (`2nd-round`) note:** By default on `2nd-round`, `jury_weight` is `100` (jury-only scoring — audience voting and QR codes are off unless the host lowers `jury_weight` below `100`). See [round-2.md](round-2.md).

You need: a Supabase account and a Netlify account (both free), and this folder with `npm install` done once.

## 1. Create the database

1. Sign in at [supabase.com](https://supabase.com) → **New project**. It asks for a database password: that one is
   Supabase's own. Keep it private; it never goes into Pitch Poll.
2. In Supabase → **SQL Editor**, paste the whole of `supabase/schema.sql` **unchanged** and press **Run**.
   Pitch Poll's host password starts as `change-me`. You change it in step 5, so your real password never sits in a
   file or in git.

`supabase/schema.sql` starts fresh databases at `jury_weight = 100` and upgrades older databases once via `jury_only_r2` without overwriting a weight the host later sets. The file is safe to run again later: it only adds what a newer version needs and never deletes data or resets the password. Re-run it after every Pitch Poll update, so the online database matches the laptop.

## 2. Connect the site to the database

`app/public/config.js` is **already committed** per branch so builds and `--mirror` work out of the box:
- **`2nd-round` (this branch):** points to `phic2026-round2` (`https://amuumfbvjrjoptonmgja.supabase.co`).
- **`master` (Round 1):** points to Round 1's Supabase project (`https://xoxvpdpyxnlggovknqqs.supabase.co`).

Committing the Supabase **publishable** (`anon`) key in `config.js` is safe because all database tables live in a private `app` schema inaccessible to `anon`/`authenticated`; clients can only invoke the 25 `public.*` RPCs, and host RPCs require the host password (see [ADR-001](decisions/ADR-001-dual-mode-postgres-rpc-architecture.md)). **Only edit `app/public/config.js` if you are setting up a brand-new Supabase project:**

1. Supabase → **Project Settings → API**. Copy the **Project URL** and the **publishable** key (or the legacy
   **anon** key). Never use the secret / `service_role` key.
2. Put both into `app/public/config.js`, **keeping the single quotes** (`local/server.mjs` regex-parses single-quoted `SUPABASE_URL` and `SUPABASE_KEY` from `app/public/config.js` for `--mirror`):

   ```js
   window.PP_CONFIG = {
     SUPABASE_URL: 'https://abcdefgh.supabase.co',
     SUPABASE_KEY: '<publishable-key>',
   };
   ```

   The backup laptop reads the same file, so keep it filled in on every laptop you use.
3. Build: `npm run build`. The finished site is in `dist/` (it includes this `config.js` and `_headers`).

## 3. Publish

- **Round 1 (`master`):** auto-deploys from GitHub to `https://phic2026-vote.netlify.app`.
- **Round 2 (`2nd-round`):** uses the **separate Round 2 Netlify site**, updated manually by running `npm run build` and dragging `dist/` (or a copied `pitch-poll-round2-site` folder) onto that site's **Deploys** page.
- **Brand-new Netlify site:** go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the `dist` folder onto the page to create a new site. Netlify applies the CSP, HSTS, and security headers in `dist/_headers` (copied from `app/public/_headers`).

To update `master` automatically, see [Automatic updates from GitHub](#automatic-updates-from-github) (or, for manual deploys on `2nd-round`, run `npm run build` and drag `dist` onto the site's **Deploys** page).

## 4. Prove it holds 500 phones

**Prerequisite on `2nd-round`:** `tests/load.mjs` calls `cast_vote` as simulated audience phones. On `2nd-round` (`jury_weight = 100`), open `host.html` → **Event, branding and scoring**, temporarily set **Jury weight in final score (%)** below `100` (for example `75`), and click **Save event settings** — otherwise `cast_vote` rejects all test votes with `'this round is scored by the jury only'`.

From this folder (`phones` defaults to `400` and `seconds` defaults to `60` if omitted):

```
node tests/load.mjs https://amuumfbvjrjoptonmgja.supabase.co <publishable-key> change-me 600 60
```

(Replace the URL and `<publishable-key>` with your project's URL and publishable key from `app/public/config.js`; `change-me` is still the host password at this point — if you already changed it, use the new one.)

It must print `LOAD TEST PASSED`. Use your expected audience, including Zoom viewers, plus a margin. Afterwards:
1. Open **New event and archives**, type `RESET`, and click **Start new event** (archives the test votes and clears them).
2. Open **Teams** and click **Delete** on `"Load test"` (a team that still has votes can't be deleted, hence this order).
3. If running Round 2 jury-only, open **Event, branding and scoring** and set **Jury weight in final score (%)** back to `100`.

## 5. Set up the event

Open your Netlify site's `/host.html` (for Round 1: `https://phic2026-vote.netlify.app/host.html`; for Round 2: the separate Round 2 Netlify site) and log in with `change-me`. **First**, open **New event and archives** and
change the host password (8+ characters, a new one you choose; not your Supabase password). Then fill in **Event, branding and scoring**, **Teams**, and **Jury**, and click **Print jury cards**. The cards keep working because the online address never changes.

Next: [run the event](event-day.md), with a laptop as a live backup.

## Automatic updates from GitHub

The code lives in a private GitHub repo (`DrARaj/pitch-poll`). Auto-deploy and the schema GitHub Action apply **only to `master` (Round 1)** — pushing to `2nd-round` does **not** update the Round 2 site or `phic2026-round2` database (for `2nd-round`, run `npm run build` + drag `dist/` to Netlify **Deploys**, and paste `supabase/schema.sql` into `phic2026-round2`'s SQL Editor manually).

After the one-time setup below, `git push` to `master` updates Round 1:

- **Website:** Netlify builds and publishes `master` (`netlify.toml`) to `https://phic2026-vote.netlify.app`.
- **Database:** when `supabase/schema.sql` changes on `master`, `.github/workflows/supabase-schema.yml` runs `psql "$SUPABASE_DB_URL"` on Supabase. It's safe to re-run; it keeps the password and data.

One-time setup (for `master`):
1. **Netlify:** your Round 1 site → **Project configuration → Build & deploy → Link repository** → GitHub →
   `DrARaj/pitch-poll`, branch `master`. The build settings come from `netlify.toml`.
2. **Supabase secret:** Supabase → **Connect** → copy the **Session pooler** connection string (not "Direct
   connection": that needs IPv6, which GitHub's machines don't have) and put your database password in it.
   GitHub → the repo → **Settings → Secrets and variables → Actions → New repository secret**, name
   `SUPABASE_DB_URL`, paste it. It stays encrypted in GitHub; never put it in a file.
3. Test it: GitHub → **Actions → Supabase schema → Run workflow**. It should finish green.

**Don't push to `master` during the event:** every push republishes the site, and a changed `schema.sql` updates the live
database.

## Good to know

- Free Supabase projects pause after a week without use. Open the project the day before the event.
- If the venue has no internet, online mode can't work. Use the laptop on its own (see [event day](event-day.md)).

## See also

- [round-2.md](round-2.md) — Round 2 jury-only checklist and teams
- [event-day.md](event-day.md) — Event-day operations and backup takeover
- [reference.md](reference.md) — Pages, launchers, CLI flags, sounds, archives, and tests
- [reference-api.md](reference-api.md) — Full 25-RPC and HTTP API reference
- [ADR-001](decisions/ADR-001-dual-mode-postgres-rpc-architecture.md) — Why `app` is isolated behind `public.*` RPCs
